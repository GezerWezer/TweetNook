"""Runs as the public API shows them: one model for `/status`, the runs list, a run's detail
and each job's last run, mapped from the run's saved metadata and its worker's snapshot."""

from __future__ import annotations

import functools
import math
from datetime import UTC, datetime
from typing import Any

from tweetnook.jobs.catalog import JOBS_BY_TITLE
from tweetnook.jobs.outcome import Outcome, recorded_outcome
from tweetnook.web.cursors import decode_cursor, encode_cursor


def iso_time(value: Any, *, milliseconds: bool = False) -> str | None:
    """An epoch number or ISO string as ISO 8601 UTC with Z, the API's time format. Run times
    keep milliseconds: the web app times a step's items from them."""
    if value is None or value == "":
        return None
    if isinstance(value, int | float):
        return _epoch_time(value, milliseconds)
    try:
        moment = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    return _format(moment, milliseconds)


# Every status read, run list and jobs list formats each run's times again, and a finished
# run's never change. Formatting costs more than the rest of mapping a run.
@functools.lru_cache(maxsize=4096)
def _epoch_time(value: float, milliseconds: bool) -> str | None:
    try:
        return _format(datetime.fromtimestamp(value, UTC), milliseconds)
    except (OverflowError, OSError, ValueError):
        return None


def _format(moment: datetime, milliseconds: bool) -> str:
    moment = moment.astimezone(UTC)
    if milliseconds:
        return moment.isoformat(timespec="milliseconds").replace("+00:00", "Z")
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def run_state(record: dict[str, Any]) -> str:
    """`queued`, `running`, `succeeded`, `failed`, `stopped`, or `interrupted` when the worker ended
    without a recorded result. A run that stopped at a limit it resumes from, or found
    nothing to do, succeeded; one that failed after saving some work failed."""
    if record.get("status") == "queued":
        return "queued"
    if record.get("running") or record.get("status") in {"starting", "running"}:
        return "running"
    outcome = recorded_outcome(record)
    if outcome is None:
        return "interrupted"
    if outcome is Outcome.STOPPED:
        return "stopped"
    return "succeeded" if outcome.ok else "failed"


def run_summary(record: dict[str, Any]) -> dict[str, Any]:
    """A run without its progress. `record` is run metadata or a worker snapshot."""
    command = record.get("title") or None
    job = JOBS_BY_TITLE.get(command or "")
    state = run_state(record)
    return {
        "run_id": record.get("run_id"),
        "job": job.key if job is not None else None,
        "command": command,
        "origin": record.get("origin"),
        "state": state,
        "outcome": recorded_outcome(record)
        if state in {"succeeded", "failed", "stopped"}
        else None,
        "started_at": iso_time(record.get("started_at"), milliseconds=True),
        "finished_at": iso_time(record.get("completed_at"), milliseconds=True),
        "summary": record.get("summary") or "",
    }


# Every field a step or issue reports, with what it reports when a run saved before the
# field existed lacks it. Keys the worker writes beyond these stay internal.
_STEP_DEFAULTS: dict[str, Any] = {
    "key": "",
    "title": "",
    "state": "pending",
    "completed": 0,
    "total": None,
    "unit": "",
    "activity": "",
    "counters": "",
    "detail": "",
    "summary": "",
    "reason": "",
    "paused": False,
    "recoverable": False,
    "metrics": {},
    "elapsed_seconds": None,
    "rate": None,
    "rate_unit": "",
    "eta_seconds": None,
    "progress_at": None,
    "show_progress": True,
}
_ISSUE_DEFAULTS: dict[str, Any] = {
    "level": "warning",
    "message": "",
    "count": 1,
    "latest": None,
    "step": None,
}


def _documented(item: dict[str, Any], defaults: dict[str, Any]) -> dict[str, Any]:
    # The current worker writes exactly the documented keys, so a copy is enough.
    if item.keys() == defaults.keys():
        return dict(item)
    return {key: item.get(key, default) for key, default in defaults.items()}


def _step(step: dict[str, Any]) -> dict[str, Any]:
    model = _documented(step, _STEP_DEFAULTS)
    model["progress_at"] = iso_time(model["progress_at"], milliseconds=True)
    return model


def run_model(record: dict[str, Any], snapshot: dict[str, Any] | None = None) -> dict[str, Any]:
    """A run with its progress: from a worker snapshot alone, or from run metadata and the
    snapshot saved with it, whose result the metadata records."""
    if snapshot is None:
        snapshot = record
    model = run_summary(record)
    model["updated_at"] = iso_time(snapshot.get("updated_at"), milliseconds=True)
    model["progress"] = {
        "active_step": snapshot.get("active_step") if model["state"] == "running" else None,
        "steps": [_step(step) for step in snapshot.get("steps") or []],
        "issues": [_documented(issue, _ISSUE_DEFAULTS) for issue in snapshot.get("issues") or []],
    }
    return model


def saved_run_model(run: dict[str, Any]) -> dict[str, Any]:
    """A run as `read_run` returns it: metadata with its snapshot under `snapshot`."""
    return run_model(run, run.get("snapshot") or {})


def run_cursor(record: dict[str, Any], job: str | None) -> str:
    return encode_cursor("runs", job, [record.get("started_at") or 0, record.get("run_id") or ""])


def cursor_key(cursor: str, job: str | None) -> tuple[float, str]:
    started_at, run_id = decode_cursor(cursor, "runs", job, 2)
    if type(started_at) not in {int, float} or not isinstance(run_id, str):
        raise ValueError("Invalid cursor.")
    try:
        timestamp = float(started_at)
    except OverflowError as exc:
        raise ValueError("Invalid cursor.") from exc
    if not math.isfinite(timestamp):
        raise ValueError("Invalid cursor.")
    return timestamp, run_id
