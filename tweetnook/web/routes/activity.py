"""Job runs and their logs, stopping a run, and the Settings schedule and server log."""

from __future__ import annotations

import signal
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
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
from tweetnook.jobs.catalog import JOBS_BY_KEY
from tweetnook.jobs.supervisor import JobConflictError
from tweetnook.web.deps import (
    API_V1,
    server_state,
    verify_api_credentials,
    verify_credentials,
)
from tweetnook.web.errors import invalid_cursor
from tweetnook.web.responses import json_response
from tweetnook.web.runs import cursor_key, run_cursor, run_model, run_summary, saved_run_model
from tweetnook.web.runtime_config import save_server_config
from tweetnook.web.schemas.archive import Run, RunList
from tweetnook.web.schemas.common import errors
from tweetnook.web.server_log import read_full_server_log, read_server_log
from tweetnook.web.status import read_active_snapshot

router = APIRouter(prefix=API_V1, tags=["Runs"], responses=errors(401))
# Scheduling and diagnostic logs belong to Settings.
internal_router = APIRouter(prefix="/api/activity", include_in_schema=False)


@router.get(
    "/runs",
    response_model=RunList,
    response_description="Page of retained job run summaries, newest first.",
    operation_id="listRuns",
    summary="List job runs",
    responses=errors(
        400,
        404,
        descriptions={
            400: "Cursor is malformed or does not match the `job` filter (code `invalid_cursor`).",
            404: "Unknown job key in the `job` filter (code `not_found`).",
        },
    ),
)
def activity_runs(
    _auth: Annotated[bool, Depends(verify_api_credentials)],
    job: Annotated[
        str | None,
        Query(
            description="Optional job key to filter by (for example, `sync`, `media`, `check`, "
            "`threads`, `articles`, `urls`, `tagging`, `import`, or `enrich`)."
        ),
    ] = None,
    limit: Annotated[
        int,
        Query(ge=1, le=200, description="Maximum number of runs to return per page (1 to 200)."),
    ] = 50,
    cursor: Annotated[
        str | None,
        Query(
            description="Opaque `next_cursor` from the previous page, using the same `job` "
            "filter. Omit or leave empty for the first page."
        ),
    ] = None,
) -> Response:
    """List retained job runs from newest to oldest. Filter by a job key with `job`, or omit
    `job` to list all retained runs."""
    if job is not None and job not in JOBS_BY_KEY:
        raise HTTPException(status_code=404, detail="Unknown job.")
    title = JOBS_BY_KEY[job].title if job is not None else None
    after = None
    if cursor:  # an empty cursor asks for the first page, as on the post list
        try:
            after = cursor_key(cursor, job)
        except ValueError as exc:
            raise invalid_cursor(exc) from exc
    paths = server_state.get("paths")
    records = list_runs(paths.data_dir, limit=None) if paths is not None else []
    page: list[dict[str, Any]] = []
    more = False
    for record in records:
        if title is not None and record.get("title") != title:
            continue
        key = (record.get("started_at") or 0, record.get("run_id") or "")
        if after is not None and key >= after:
            continue
        if len(page) == limit:
            more = True
            break
        page.append(record)
    return json_response(
        {
            "runs": [run_summary(record) for record in page],
            "next_cursor": run_cursor(page[-1], job) if more else None,
        }
    )


def _queued_run(run_id: str) -> dict[str, Any] | None:
    supervisor = server_state.get("job_supervisor")
    return next(
        (item for item in getattr(supervisor, "queue", ()) if item.get("run_id") == run_id), None
    )


@router.get(
    "/runs/{run_id}",
    response_model=Run,
    response_description="Full job run record including step progress and reported issues.",
    operation_id="getRun",
    summary="Get a job run",
    responses=errors(404, descriptions={404: "Run not found (code `not_found`)."}),
)
def activity_run(
    run_id: Annotated[
        str,
        Path(description="Run identifier returned by `GET /api/v1/runs` or `GET /api/v1/status`."),
    ],
    _auth: Annotated[bool, Depends(verify_api_credentials)],
) -> Response:
    """Fetch a single job run by ID while it is queued, running, or retained after finishing,
    including step-by-step progress and issues. Queued runs removed before starting, failed
    launches, or server restarts may leave no saved run history."""
    # A launch reserves its run file before leaving the queue, under the same lock.
    if item := _queued_run(run_id):
        return json_response(run_model({**item, "status": "queued"}))
    paths = server_state.get("paths")
    try:
        run = read_run(paths.data_dir, run_id) if paths is not None else None
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Run not found.") from exc
    if run is None:
        raise HTTPException(status_code=404, detail="Run not found.")
    return json_response(saved_run_model(run))


def _stopping(run_id: str) -> Response:
    paths = server_state.get("paths")
    try:
        run = read_run(paths.data_dir, run_id) if paths is not None else None
    except ValueError:
        run = None
    # The worker reserved its run before it started, so a missing record is a gone data dir.
    record = run if run is not None else {"run_id": run_id, "running": True}
    summary = run_summary(record)
    return json_response({"run": summary}, status_code=status.HTTP_202_ACCEPTED)


@internal_router.post("/runs/{run_id}/stop", status_code=status.HTTP_202_ACCEPTED)
def stop_run(run_id: str, _auth: Annotated[bool, Depends(verify_credentials)]) -> Response:
    """Ask the run's worker to stop; it saves its progress first. The run stays `running`
    until its worker exits."""
    supervisor = server_state.get("job_supervisor")
    if supervisor is not None and supervisor.active_run_id == run_id:
        try:
            supervisor.stop(run_id=run_id)
            return _stopping(run_id)
        except JobConflictError:
            pass

    if _queued_run(run_id):
        raise HTTPException(
            status_code=409,
            detail={"code": "not_running", "message": "That run is still queued."},
        )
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
        # Setup's own commands stop through Setup.
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "not_stoppable", "message": "Only a job's run can be stopped here."},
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
            detail={"code": "stop_failed", "message": "The run could not be stopped."},
        ) from exc
    return _stopping(run_id)


@internal_router.get("/runs/{run_id}/log", response_class=PlainTextResponse)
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
