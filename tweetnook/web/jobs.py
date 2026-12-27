"""The Web jobs list: every job the CLI can run, with its state, last and next run."""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any

from tweetnook.config import OCR_MODELS_DIRNAME, AppConfig
from tweetnook.enrichment.ocr_models import OcrModel, missing_reason
from tweetnook.jobs.activity_history import list_runs, read_run
from tweetnook.jobs.catalog import JOBS, JOBS_BY_TITLE, option_defaults
from tweetnook.tagging.sdk import automated_tagging_installed
from tweetnook.web.runs import iso_time, run_state, saved_run_model


def queued_job(
    item: dict[str, Any], position: int | None, *, retry_at: Any = None, removable: bool = True
) -> dict[str, Any]:
    """A waiting job as the API shows it, from a supervisor queue item or a stand-in."""
    return {
        "job": item["kind"],
        "run_id": item.get("run_id"),
        "origin": item.get("origin"),
        "position": position,
        "queued_at": iso_time(item.get("queued_at")),
        "retry_at": iso_time(retry_at),
        "removable": removable,
    }


def jobs_payload(
    *,
    config: AppConfig,
    data_dir: Any,
    active: dict[str, Any] | None,
    queue: list[dict[str, Any]],
    schedule: dict[str, Any],
    check: dict[str, Any],
    sync_deferred: bool,
    setup_queue: list[str] | None = None,
) -> dict[str, Any]:
    """Every job with its state, last run and next run, for the Web jobs list.

    Automated tagging is listed only where its package is installed.

    ``setup_queue`` holds jobs Setup starts on its own after the current one.
    """

    last: dict[str, dict[str, Any]] = {}
    runs = list_runs(data_dir, limit=None) if data_dir is not None else []
    for run in runs:
        job = JOBS_BY_TITLE.get(str(run.get("title") or ""))
        if job is None or job.key in last or run.get("status") in {"starting", "running"}:
            continue
        last[job.key] = run
    running_key = JOBS_BY_TITLE.get(str((active or {}).get("title") or ""))
    running_key = running_key.key if running_key else None
    active_steps = {
        step.get("key"): step.get("state") for step in (active or {}).get("steps") or []
    }
    queued = {item["kind"]: (index, item) for index, item in enumerate(queue)}
    jobs = []
    for job in JOBS:
        if job.key == "tagging" and not automated_tagging_installed():
            continue
        record = last.get(job.key)
        # An idle job shows how its last run ended, in the runs' own words.
        state = "never" if record is None else run_state(record)
        queue_info = None
        if job.key in queued:
            state = "queued"
            index, item = queued[job.key]
            queue_info = queued_job(item, index + 1)
        elif job.key in (setup_queue or []):
            state = "queued"
            # Setup starts it from the web app's request, after the job it is running.
            queue_info = queued_job({"kind": job.key, "origin": "web"}, None, removable=False)
        elif job.key == "check" and check.get("deferred"):
            state = "queued"
            queue_info = queued_job(
                {"kind": job.key, "origin": "schedule"}, None, retry_at=check.get("next_run_at")
            )
        elif job.key == "sync" and sync_deferred and schedule.get("next_run_at"):
            state = "queued"
            queue_info = queued_job(
                {"kind": job.key, "origin": "schedule"},
                None,
                retry_at=schedule.get("next_run_at"),
                removable=False,
            )
        if running_key == job.key:
            state = "running"
        elif running_key == "enrich" and job.key == "sync":
            # A first sync ends with a sync of every collection.
            state = "in_sync"
        elif (
            running_key in {"sync", "enrich"}
            and job.sync_step
            and active_steps.get(job.sync_step) == "active"
        ):
            state = "in_sync"
        next_at = None
        if job.key == "sync":
            next_at = schedule.get("next_run_at") if schedule.get("enabled") else None
        elif job.key == "check":
            next_at = check.get("next_run_at")
        with_sync = bool(job.sync_step) and (job.key != "tagging" or config.tagging.enabled)
        available, reason = True, None
        if job.key == "check" and not config.fx_enabled:
            available, reason = False, "Needs FxTwitter"
        elif job.key == "ocr" and data_dir is not None:
            models_dir = Path(data_dir) / OCR_MODELS_DIRNAME
            reason = missing_reason(models_dir, OcrModel.from_config(config.ocr))
            available = reason is None
        if job.key == "ocr":
            # Syncs read with OCR only once its model is in.
            with_sync = with_sync and available
        last_run = None
        if record:
            try:
                saved = read_run(data_dir, str(record["run_id"]))
            except ValueError:
                saved = None
            last_run = saved_run_model(saved or record)
        jobs.append(
            {
                "key": job.key,
                "name": job.name,
                "description": job.description,
                "command": job.title,
                "scheduled": job.scheduled,
                "state": state,
                "available": available,
                "unavailable_reason": reason,
                "last_run": last_run,
                "next_run_at": iso_time(next_at),
                "with_sync": with_sync,
                "queue": queue_info,
                "options": [option.as_dict(config) for option in job.options],
                "defaults": option_defaults(job, config),
            }
        )
    week_ago = time.time() - 7 * 86400
    return {
        "jobs": jobs,
        "runs_this_week": sum(1 for run in runs if (run.get("started_at") or 0) >= week_ago),
    }
