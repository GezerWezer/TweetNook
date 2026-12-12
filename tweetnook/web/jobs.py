"""The Web jobs list: every job the CLI can run, with its state, last and next run."""

from __future__ import annotations

import time
from typing import Any

from tweetnook.config import AppConfig
from tweetnook.jobs.activity_history import list_runs, read_run
from tweetnook.jobs.catalog import JOBS, JOBS_BY_KEY, JOBS_BY_TITLE, JobOption, option_defaults
from tweetnook.web.runs import iso_time, run_state, run_summary, saved_run_model

# New CLI jobs need an explicit public contract. Import depends on Setup's staged upload.
PUBLIC_JOBS = {
    key: JOBS_BY_KEY[key]
    for key in ("sync", "check", "threads", "articles", "media", "urls", "tagging", "enrich")
}
_OPTION_KINDS = {
    "flag": "boolean",
    "negflag": "boolean",
    "level": "boolean",
    "int": "integer",
    "text": "string",
    "choice": "choice",
}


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


def _public_option(option: JobOption, config: AppConfig) -> dict[str, Any]:
    return {
        "key": option.key,
        "kind": _OPTION_KINDS[option.kind],
        "description": option.help,
        "unit": option.unit or None,
        "minimum": option.minimum,
        "maximum": option.maximum,
        "danger": option.danger,
        "disabled_when": option.disabled_when,
        "choices": [
            {"value": choice.value, "description": choice.help, "danger": choice.danger}
            for choice in option.choices
        ],
        "unavailable": option.unavailable_reason(config),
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
    for_browser: bool = False,
) -> dict[str, Any]:
    """Every job with its state, last run and next run, for the Web jobs list.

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
    catalog = JOBS if for_browser else PUBLIC_JOBS.values()
    for job in catalog:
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
        elif (
            running_key == "sync" and job.sync_step and active_steps.get(job.sync_step) == "active"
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
        last_run = None
        if record and not for_browser:
            last_run = run_summary(record)
        elif record:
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
                **({"command": job.title} if for_browser else {}),
                "scheduled": job.scheduled,
                "state": state,
                "available": available,
                "unavailable_reason": reason,
                "last_run": last_run,
                "next_run_at": iso_time(next_at),
                "with_sync": with_sync,
                "queue": queue_info,
                "options": [
                    option.as_dict(config) if for_browser else _public_option(option, config)
                    for option in job.options
                ],
                "defaults": option_defaults(job, config),
            }
        )
    if not for_browser:
        return {"jobs": jobs}
    week_ago = time.time() - 7 * 86400
    return {
        "jobs": jobs,
        "runs_this_week": sum(1 for run in runs if (run.get("started_at") or 0) >= week_ago),
    }
