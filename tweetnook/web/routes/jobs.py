"""Every job the CLI can run: status for the Web jobs list, runs with options, the queue."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from pydantic import BaseModel, Field

from tweetnook.config import AppConfig
from tweetnook.jobs.catalog import JOBS_BY_KEY, JobOptionsError, job_cli_args
from tweetnook.jobs.supervisor import JobConflictError
from tweetnook.web.deps import API_V1, server_state, verify_credentials
from tweetnook.web.jobs import jobs_payload
from tweetnook.web.responses import json_response
from tweetnook.web.routes.activity import read_active_snapshot
from tweetnook.web.schemas.archive import JobList, JobStarted, Unqueued
from tweetnook.web.schemas.common import errors
from tweetnook.web.setup_coordinator import staged_archive_info

router = APIRouter(prefix=f"{API_V1}/jobs", tags=["Jobs"], responses=errors(401, 503))


class RunRequest(BaseModel):
    options: dict[str, Any] = Field(
        default_factory=dict,
        description="Option values by name, as the job's `options` list describes them.",
    )


def _config() -> AppConfig:
    return server_state.get("config") or AppConfig()


@router.get("", response_model=JobList, operation_id="listJobs", summary="List jobs")
def list_jobs(_auth: Annotated[bool, Depends(verify_credentials)]) -> Response:
    """Every job the CLI can run, with its state, options, last run and next run."""
    paths = server_state.get("paths")
    if paths is None:
        raise HTTPException(status_code=503, detail="The job service is not initialized.")
    supervisor = server_state.get("job_supervisor")
    manager = server_state.get("schedule_manager")
    coordinator = server_state.get("setup_coordinator")
    payload = jobs_payload(
        config=_config(),
        data_dir=paths.data_dir,
        active=read_active_snapshot(),
        queue=getattr(supervisor, "queue", []) if supervisor is not None else [],
        schedule=manager.status() if manager is not None else {},
        check=manager.check_status() if manager is not None else {},
        sync_deferred=bool(manager and manager.sync_deferred()),
        setup_queue=coordinator.pending_jobs() if coordinator is not None else [],
    )
    # The archive Setup staged for import (uploaded through /api/setup/archive).
    payload["archive"] = staged_archive_info(paths.staged_archive_file)
    return json_response(payload)


@router.post(
    "/{key}/run",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=JobStarted,
    operation_id="runJob",
    summary="Run a job",
    responses=errors(404, 409, 422),
)
def run_job(
    key: str,
    request: RunRequest,
    _auth: Annotated[bool, Depends(verify_credentials)],
) -> Response:
    """Start a job now, or queue it behind the one that's running."""

    job = JOBS_BY_KEY.get(key)
    if job is None:
        raise HTTPException(status_code=404, detail="Unknown job.")
    supervisor = server_state.get("job_supervisor")
    paths = server_state.get("paths")
    if supervisor is None or paths is None:
        raise HTTPException(status_code=503, detail="The job service is not initialized.")
    staged = paths.staged_archive_file
    try:
        args = job_cli_args(
            job,
            request.options,
            _config(),
            staged_archive=str(staged) if staged.is_file() else None,
        )
    except JobOptionsError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    try:
        result = supervisor.enqueue(kind=job.key, cli_args=args, origin="web", title=job.title)
    except JobConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except OSError as exc:
        raise HTTPException(status_code=503, detail=f"Could not start the job: {exc}") from exc
    return json_response(
        {**result, "command": " ".join(("tweetnook", *args))}, status_code=status.HTTP_202_ACCEPTED
    )


@router.delete(
    "/{key}/queue",
    response_model=Unqueued,
    operation_id="unqueueJob",
    summary="Take a job out of the queue",
    responses=errors(404, 409),
)
def unqueue_job(
    key: str,
    _auth: Annotated[bool, Depends(verify_credentials)],
) -> Response:
    """Take a waiting job out of the queue; a deferred check skips the due run."""

    if key not in JOBS_BY_KEY:
        raise HTTPException(status_code=404, detail="Unknown job.")
    supervisor = server_state.get("job_supervisor")
    manager = server_state.get("schedule_manager")
    removed = bool(supervisor and supervisor.dequeue(key))
    if not removed and key == "check" and manager is not None:
        removed = manager.skip_deferred_check()
    if not removed:
        raise HTTPException(status_code=409, detail="That job isn't waiting.")
    return json_response({"removed": True, "key": key})
