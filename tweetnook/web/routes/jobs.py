"""Every job the CLI can run: status for the Web jobs list, runs with options, the queue."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from pydantic import BaseModel, Field

from tweetnook.config import AppConfig
from tweetnook.jobs.activity_history import read_run
from tweetnook.jobs.catalog import JOBS_BY_KEY, JobOptionsError, JobSpec, job_cli_args
from tweetnook.jobs.supervisor import JobConflictError
from tweetnook.web.deps import API_V1, server_state, verify_api_credentials, verify_credentials
from tweetnook.web.jobs import PUBLIC_JOBS, jobs_payload, queued_job
from tweetnook.web.responses import json_response
from tweetnook.web.runs import run_summary
from tweetnook.web.schemas.archive import JobList, JobRun
from tweetnook.web.schemas.common import errors
from tweetnook.web.status import read_active_snapshot

router = APIRouter(prefix=f"{API_V1}/jobs", tags=["Jobs"], responses=errors(401, 503))
internal_router = APIRouter(
    prefix="/api/jobs", include_in_schema=False, dependencies=[Depends(verify_credentials)]
)


class RunRequest(BaseModel):
    options: dict[str, Any] = Field(
        default_factory=dict,
        description="Option values by name, as the job's `options` list describes them.",
    )


def _config() -> AppConfig:
    return server_state.get("config") or AppConfig()


@router.get("", response_model=JobList, operation_id="listJobs", summary="List jobs")
def list_jobs(_auth: Annotated[bool, Depends(verify_api_credentials)]) -> Response:
    """Jobs that can be submitted through this API, with their options and latest result."""
    return _list_jobs(for_browser=False)


@internal_router.get("")
def jobs_panel() -> Response:
    """Include command previews, form controls, staged imports and the last run's steps."""
    return _list_jobs(for_browser=True)


def _list_jobs(*, for_browser: bool) -> Response:
    paths = server_state.get("paths")
    if paths is None:
        raise HTTPException(status_code=503, detail="The job service is not initialized.")
    supervisor = server_state.get("job_supervisor")
    manager = server_state.get("schedule_manager")
    coordinator = server_state.get("setup_coordinator")
    payload = jobs_payload(
        for_browser=for_browser,
        config=_config(),
        data_dir=paths.data_dir,
        active=read_active_snapshot(),
        queue=getattr(supervisor, "queue", []) if supervisor is not None else [],
        schedule=manager.status() if manager is not None else {},
        check=manager.check_status() if manager is not None else {},
        sync_deferred=bool(manager and manager.sync_deferred()),
        setup_queue=coordinator.pending_jobs() if coordinator is not None else [],
    )
    return json_response(payload)


@router.post(
    "/{key}/run",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=JobRun,
    operation_id="runJob",
    summary="Run a job",
    responses=errors(
        404,
        409,
        422,
        503,
        codes={
            409: "`already_running`, `already_queued` or `server_stopping`",
            503: "`unavailable`, or `start_failed` when the worker couldn't start",
            422: "`invalid_options` for rejected options at `body.options.<name>`",
        },
    ),
)
def run_job(
    key: str,
    request: RunRequest,
    _auth: Annotated[bool, Depends(verify_api_credentials)],
) -> Response:
    """Start a job now (`run`), or queue it behind the one that's running (`queue`)."""

    job = PUBLIC_JOBS.get(key)
    if job is None:
        raise HTTPException(status_code=404, detail="Unknown job.")
    return _submit(job, request)


@internal_router.post("/import/run", status_code=status.HTTP_202_ACCEPTED)
def run_import(request: RunRequest) -> Response:
    # Only Setup can stage the upload this job consumes.
    return _submit(JOBS_BY_KEY["import"], request)


def _submit(job: JobSpec, request: RunRequest) -> Response:
    supervisor = server_state.get("job_supervisor")
    paths = server_state.get("paths")
    if supervisor is None or paths is None:
        raise HTTPException(status_code=503, detail="The job service is not initialized.")
    staged = paths.staged_archive_file if job.key == "import" else None
    try:
        args = job_cli_args(
            job,
            request.options,
            _config(),
            staged_archive=str(staged) if staged and staged.is_file() else None,
        )
    except JobOptionsError as exc:
        issues = [
            {"loc": ["body", "options", option], "msg": str(exc), "type": "invalid_option"}
            for option in exc.options
        ]
        detail = {"code": "invalid_options", "message": str(exc), "errors": issues}
        raise HTTPException(status_code=422, detail=detail) from exc
    try:
        result = supervisor.enqueue(kind=job.key, cli_args=args, origin="web", title=job.title)
    except JobConflictError as exc:
        raise HTTPException(
            status_code=409, detail={"code": exc.code, "message": str(exc)}
        ) from exc
    except OSError as exc:
        raise HTTPException(
            status_code=503,
            detail={"code": "start_failed", "message": f"Could not start the job: {exc}"},
        ) from exc
    if not result.get("started"):
        # The queue can advance or the same job can be resubmitted as soon as enqueue returns.
        body: dict[str, Any] = {"run": None, "queue": queued_job(result, result["position"])}
    else:
        try:
            run = read_run(paths.data_dir, str(result["run_id"]))
        except ValueError:
            run = None
        body = {
            "run": run_summary(
                run
                or {
                    "run_id": result["run_id"],
                    "running": True,
                    "title": job.title,
                    "origin": "web",
                }
            ),
            "queue": None,
        }
    return json_response(body, status_code=status.HTTP_202_ACCEPTED)


@router.delete(
    "/{key}/queue",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    operation_id="unqueueJob",
    summary="Take a job out of the queue",
    responses=errors(404, 409, codes={409: "`not_queued`"}),
)
def unqueue_job(
    key: str,
    _auth: Annotated[bool, Depends(verify_api_credentials)],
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
        raise HTTPException(
            status_code=409, detail={"code": "not_queued", "message": "That job isn't waiting."}
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
