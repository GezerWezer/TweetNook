"""Live command status, production job controls, schedules, and retained logs."""

from __future__ import annotations

import json
import os
import signal
import time
from collections.abc import Callable
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import PlainTextResponse, Response, StreamingResponse

from tweetnook.config import ScheduleConfig, config_error_message
from tweetnook.core.process_identity import ProcessIdentity
from tweetnook.jobs.activity_history import (
    latest_finished_snapshot,
    list_runs,
    read_full_run_log,
    read_run,
    read_run_log,
    read_run_log_since,
    runs_root,
    terminal_snapshot,
)
from tweetnook.jobs.catalog import JOBS
from tweetnook.jobs.supervisor import JobConflictError
from tweetnook.web.activity_stream import ActivityStream
from tweetnook.web.deps import API_V1, server_state, verify_credentials
from tweetnook.web.responses import json_response
from tweetnook.web.runtime_config import save_server_config
from tweetnook.web.schemas.archive import ActivityStatus, RunDetail, RunList, StopResult
from tweetnook.web.schemas.common import errors
from tweetnook.web.server_log import read_full_server_log, read_server_log

router = APIRouter(prefix=API_V1, tags=["Activity"], responses=errors(401))
# The schedule and the server log belong to Settings forms, outside the public API.
internal_router = APIRouter(prefix="/api/activity", include_in_schema=False)
# Every job the Web jobs list can run reports through the same pipeline.
ARCHIVE_PIPELINE_TITLES = {job.title for job in JOBS}


def _process_is_running(pid: Any) -> bool:
    if not isinstance(pid, int) or pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except (OSError, ValueError):
        return False
    return True


def _read_snapshot() -> dict[str, Any] | None:
    paths = server_state.get("paths")
    if paths is None or not paths.activity_status_file.is_file():
        return None
    try:
        snapshot = json.loads(paths.activity_status_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return snapshot if isinstance(snapshot, dict) else None


def read_active_snapshot() -> dict[str, Any] | None:
    snapshot = _read_snapshot()
    if (
        snapshot is not None
        and snapshot.get("running")
        and _process_is_running(snapshot.get("pid"))
    ):
        return snapshot

    supervisor = server_state.get("job_supervisor")
    if supervisor is None or not supervisor.active:
        return None
    started_at = server_state.get("activity_worker_started_at", time.time())
    kind = supervisor.active_kind or "sync"
    return {
        "version": 1,
        "run_id": supervisor.active_run_id,
        "origin": supervisor.active_origin or "web",
        "pid": supervisor.active_pid,
        "title": getattr(supervisor, "active_title", None) or f"tweetnook {kind}",
        "running": True,
        "success": None,
        "outcome": None,
        "stopped": False,
        "summary": "Starting worker process",
        "started_at": started_at,
        "updated_at": time.time(),
        "elapsed_seconds": max(time.time() - started_at, 0),
        "active_step": None,
        "steps": [],
        "issues": [],
    }


def _schedule_status() -> dict[str, Any]:
    schedule_manager = server_state.get("schedule_manager")
    if schedule_manager is not None:
        return schedule_manager.status()
    return {
        "configured": False,
        "enabled": False,
        "relative": "Not configured",
        "date": "Set up scheduling in Settings",
    }


def activity_status_payload(
    *, finished_snapshot: Callable[..., dict[str, Any] | None] | None = None
) -> dict[str, Any]:
    """Build the same current-state snapshot for polling and stream clients."""
    snapshot = read_active_snapshot()
    paths = server_state.get("paths")
    data_dir = getattr(paths, "data_dir", None)
    last_snapshot = None
    if snapshot is None:
        last_snapshot = (
            (finished_snapshot or latest_finished_snapshot)(
                data_dir, titles=ARCHIVE_PIPELINE_TITLES
            )
            if data_dir is not None
            else None
        )
        candidate = _read_snapshot()
        if candidate is not None and candidate.get("title") in ARCHIVE_PIPELINE_TITLES:
            if last_snapshot is None or (
                candidate.get("run_id") != last_snapshot.get("run_id")
                and (candidate.get("started_at") or 0) > (last_snapshot.get("started_at") or 0)
            ):
                last_snapshot = terminal_snapshot(candidate)
                if candidate.get("running"):
                    last_snapshot.update(
                        success=None,
                        summary="The worker ended before its final result was saved. "
                        "Check disk space and review the log, then resume.",
                    )
        supervisor = server_state.get("job_supervisor")
        result = getattr(supervisor, "last_result", None)
        if result and isinstance(result.get("snapshot"), dict):
            fallback = result["snapshot"]
            if (
                last_snapshot is None
                or fallback.get("run_id") == last_snapshot.get("run_id")
                or (fallback.get("updated_at") or 0) > (last_snapshot.get("updated_at") or 0)
            ):
                last_snapshot = fallback
    return {
        "active": snapshot is not None,
        "snapshot": (
            {key: value for key, value in snapshot.items() if key != "process_identity"}
            if snapshot is not None
            else None
        ),
        "last_snapshot": (
            {key: value for key, value in last_snapshot.items() if key != "process_identity"}
            if last_snapshot is not None
            else None
        ),
        "schedule": _schedule_status(),
    }


@router.get(
    "/activity",
    response_model=ActivityStatus,
    operation_id="getActivity",
    summary="Get the running job's progress",
)
def get_activity_status(
    _auth: Annotated[bool, Depends(verify_credentials)],
) -> Response:
    """The running job, or else the last finished one, and the next scheduled sync."""
    return json_response(activity_status_payload())


@router.get(
    "/activity/events",
    operation_id="streamActivity",
    summary="Follow job progress",
    response_class=StreamingResponse,
    responses={
        200: {
            "content": {"text/event-stream": {"schema": {"type": "string"}}},
            "description": "Server-sent events, each carrying `/activity`'s JSON as it changes.",
        }
    },
)
async def activity_events(
    _auth: Annotated[bool, Depends(verify_credentials)],
) -> StreamingResponse:
    stream = server_state.get("activity_stream")
    if stream is None:
        stream = ActivityStream(_stream_snapshot_reader())
        server_state["activity_stream"] = stream
    return StreamingResponse(
        stream.events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


def _stream_snapshot_reader() -> Callable[[], dict[str, Any]]:
    # Idle clients should not scan retained history four times a second. Current
    # snapshot replacement / new run directories invalidate immediately; the
    # bounded refresh also picks up history repaired by another process.
    history_key = None
    history = None

    def read_history(data_dir: Path, **kwargs) -> dict[str, Any] | None:
        nonlocal history_key, history
        paths = server_state.get("paths")
        files = [runs_root(data_dir), getattr(paths, "activity_status_file", None)]
        stamps = []
        for path in files:
            try:
                stat = path.stat() if path is not None else None
                stamps.append((stat.st_mtime_ns, stat.st_size) if stat else None)
            except OSError:
                stamps.append(None)
        key = (data_dir, tuple(stamps), int(time.monotonic() // 5))
        if key != history_key:
            history = latest_finished_snapshot(data_dir, **kwargs)
            history_key = key
        return history

    return lambda: activity_status_payload(finished_snapshot=read_history)


@router.post(
    "/activity/stop",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=StopResult,
    operation_id="stopActivity",
    summary="Stop the running job",
    responses=errors(409),
)
def stop_activity(
    _auth: Annotated[bool, Depends(verify_credentials)],
) -> Response:
    """Ask the running job to stop; it saves its progress first."""
    supervisor = server_state.get("job_supervisor")
    if supervisor is not None:
        try:
            return json_response(supervisor.stop(), status_code=status.HTTP_202_ACCEPTED)
        except JobConflictError:
            pass

    snapshot = read_active_snapshot()
    if snapshot is None or snapshot.get("origin") not in {"web", "schedule", "cli"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No Web or scheduled task is running.",
        )
    try:
        pid = int(snapshot["pid"])
        identity = ProcessIdentity.from_record(snapshot.get("process_identity"))
        if identity is None or identity.pid != pid:
            raise ValueError("The worker identity is not recorded.")
        identity.send_signal(
            signal.SIGINT, process_group=snapshot.get("origin") in {"web", "schedule"}
        )
    except (KeyError, TypeError, ValueError, ProcessLookupError, PermissionError, OSError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The task could not be stopped.",
        ) from exc
    return json_response(
        {"stopping": True, "run_id": snapshot.get("run_id")}, status_code=status.HTTP_202_ACCEPTED
    )


@router.get("/runs", response_model=RunList, operation_id="listRuns", summary="List job runs")
def activity_runs(
    _auth: Annotated[bool, Depends(verify_credentials)],
    limit: Annotated[int, Query(description="1 to 200.")] = 50,
    offset: int = 0,
) -> Response:
    """Retained runs of every job, newest first."""
    paths = server_state.get("paths")
    if paths is None:
        return json_response({"runs": []})
    return json_response(
        {
            "runs": list_runs(
                paths.data_dir,
                limit=min(max(limit, 1), 200),
                offset=max(offset, 0),
            )
        }
    )


@router.get(
    "/runs/{run_id}",
    response_model=RunDetail,
    operation_id="getRun",
    summary="Get a job run",
    responses=errors(404),
)
def activity_run(
    run_id: str,
    _auth: Annotated[bool, Depends(verify_credentials)],
) -> Response:
    """The run and its final, or latest, progress snapshot."""
    paths = server_state.get("paths")
    try:
        run = read_run(paths.data_dir, run_id) if paths is not None else None
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Run not found.") from exc
    if run is None:
        raise HTTPException(status_code=404, detail="Run not found.")
    return json_response(run)


@router.get(
    "/runs/{run_id}/log",
    response_class=PlainTextResponse,
    operation_id="getRunLog",
    summary="Get a job run's log",
    responses={
        200: {
            "content": {"text/plain": {"schema": {"type": "string"}}},
            "headers": {
                "X-Log-Offset": {
                    "description": "With `offset`: the offset to ask for next.",
                    "schema": {"type": "integer"},
                }
            },
            "description": "The log as text.",
        },
        **errors(404),
    },
)
def activity_run_log(
    run_id: str,
    _auth: Annotated[bool, Depends(verify_credentials)],
    offset: Annotated[int | None, Query(ge=0)] = None,
    full: bool = False,
) -> PlainTextResponse:
    """The run's log. With ``offset``, only complete lines written since that byte offset;
    ``X-Log-Offset`` gives the offset to pass next, so a live view can follow a long run.
    With ``full``, the whole log with every occurrence of repeated issues and the tracebacks
    of handled errors."""

    paths = server_state.get("paths")
    try:
        if paths is None or read_run(paths.data_dir, run_id) is None:
            raise ValueError
        if full:
            return PlainTextResponse(read_full_run_log(paths.data_dir, run_id))
        if offset is None:
            return PlainTextResponse(read_run_log(paths.data_dir, run_id))
        text, next_offset = read_run_log_since(paths.data_dir, run_id, offset)
        return PlainTextResponse(text, headers={"X-Log-Offset": str(next_offset)})
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Run not found.") from exc


@internal_router.get("/server-log", response_class=PlainTextResponse)
def activity_server_log(
    _auth: Annotated[bool, Depends(verify_credentials)],
    full: bool = False,
) -> PlainTextResponse:
    """The end of the Web server's own log, or with ``full`` all of it, rotated files included."""

    paths = server_state.get("paths")
    if paths is None:
        return PlainTextResponse("")
    log_file = paths.server_log_file
    return PlainTextResponse(read_full_server_log(log_file) if full else read_server_log(log_file))


@internal_router.get("/schedule")
def get_schedule(_auth: Annotated[bool, Depends(verify_credentials)]) -> dict[str, Any]:
    manager = server_state.get("schedule_manager")
    if manager is None:
        raise HTTPException(status_code=503, detail="The scheduler is not initialized.")
    return manager.status()


@internal_router.put("/schedule")
def put_schedule(
    request: ScheduleConfig,
    _auth: Annotated[bool, Depends(verify_credentials)],
) -> dict[str, Any]:
    manager = server_state.get("schedule_manager")
    paths = server_state.get("paths")
    if manager is None or paths is None:
        raise HTTPException(status_code=503, detail="The scheduler is not initialized.")
    try:
        save_server_config(
            paths,
            {f"schedule.{key}": value for key, value in request.model_dump().items()},
            reset_schedule=True,
        )
    except (OSError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=config_error_message(exc)) from exc
    return manager.status()
