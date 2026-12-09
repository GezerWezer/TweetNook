"""Job runs and their logs, stopping a run, and the Settings schedule and server log."""

from __future__ import annotations

import signal
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import PlainTextResponse, Response

from tweetnook.config import ScheduleConfig, config_error_message
from tweetnook.core.process_identity import ProcessIdentity
from tweetnook.jobs.activity_history import (
    list_runs,
    read_full_run_log,
    read_run,
    read_run_log,
    read_run_log_since,
)
from tweetnook.jobs.supervisor import JobConflictError
from tweetnook.web.deps import API_V1, server_state, verify_credentials
from tweetnook.web.responses import json_response
from tweetnook.web.runtime_config import save_server_config
from tweetnook.web.schemas.archive import RunDetail, RunList, StopResult
from tweetnook.web.schemas.common import errors
from tweetnook.web.server_log import read_full_server_log, read_server_log
from tweetnook.web.status import read_active_snapshot

router = APIRouter(prefix=API_V1, tags=["Activity"], responses=errors(401))
# The schedule and the server log belong to Settings forms, outside the public API.
internal_router = APIRouter(prefix="/api/activity", include_in_schema=False)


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


@router.post(
    "/runs/{run_id}/stop",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=StopResult,
    operation_id="stopRun",
    summary="Stop a running job",
    responses=errors(404, 409),
)
def stop_run(
    run_id: str,
    _auth: Annotated[bool, Depends(verify_credentials)],
) -> Response:
    """Ask the run's worker to stop; it saves its progress first."""
    supervisor = server_state.get("job_supervisor")
    if supervisor is not None and supervisor.active_run_id == run_id:
        try:
            return json_response(supervisor.stop(), status_code=status.HTTP_202_ACCEPTED)
        except JobConflictError:
            pass

    snapshot = read_active_snapshot()
    if snapshot is None or snapshot.get("run_id") != run_id:
        paths = server_state.get("paths")
        try:
            known = paths is not None and read_run(paths.data_dir, run_id) is not None
        except ValueError:
            known = False
        if not known:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Run not found.")
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "not_running", "message": "That run has finished."},
        )
    if snapshot.get("origin") not in {"web", "schedule", "cli"}:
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
