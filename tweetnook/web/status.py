"""The state `/status` and the event stream report: the archive, the running job, the last
finished one, the queue and the schedule."""

from __future__ import annotations

import json
import os
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from tweetnook.jobs.activity_history import latest_finished_snapshot, runs_root, terminal_snapshot
from tweetnook.jobs.catalog import JOBS
from tweetnook.web.deps import server_state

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


_snapshot_cache: tuple[Any, dict[str, Any] | None] = (None, None)


def _read_snapshot() -> dict[str, Any] | None:
    """The activity status file, parsed again only when it is replaced. Don't modify it."""
    global _snapshot_cache
    paths = server_state.get("paths")
    if paths is None:
        return None
    path = paths.activity_status_file
    try:
        stat = path.stat()
    except OSError:
        return None
    # Each write replaces the file. While a job runs it changes faster than the file clock
    # ticks, so only a file left alone for a second is served from the cache.
    stamp = (str(path), stat.st_ino, stat.st_mtime_ns, stat.st_size)
    if _snapshot_cache[0] == stamp:
        return _snapshot_cache[1]
    try:
        snapshot = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    snapshot = snapshot if isinstance(snapshot, dict) else None
    if time.time_ns() - stat.st_mtime_ns > 1_000_000_000:
        _snapshot_cache = (stamp, snapshot)
    return snapshot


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


def _iso(value: Any) -> str | None:
    """An epoch number or ISO string as ISO 8601 UTC with Z, the API's time format."""
    if value is None or value == "":
        return None
    if isinstance(value, int | float):
        moment = datetime.fromtimestamp(value, UTC)
    else:
        try:
            moment = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        except ValueError:
            return None
        if moment.tzinfo is None:
            moment = moment.replace(tzinfo=UTC)
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _run_snapshots(
    finished_snapshot: Callable[..., dict[str, Any] | None] | None = None,
) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    """The running job's snapshot, and else the last finished job's."""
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
    return (
        {key: value for key, value in snapshot.items() if key != "process_identity"}
        if snapshot is not None
        else None
    ), (
        {key: value for key, value in last_snapshot.items() if key != "process_identity"}
        if last_snapshot is not None
        else None
    )


def _archive_state(store: Any) -> str:
    if store is not None:
        return "ready"
    coordinator = server_state.get("setup_coordinator")
    if coordinator is None:
        return "none"
    if coordinator.archive_upgrade_error:
        return "error"
    supervisor = server_state.get("job_supervisor")
    init_run = coordinator.state.archive_init_run_id
    if init_run and supervisor is not None and supervisor.active_run_id == init_run:
        return "initializing"
    return "none"


_facts_cache: tuple[Any, dict[str, Any]] = (None, {})
# While a job runs, its counts are refreshed this often rather than on every status read.
_FACTS_REFRESH_SECONDS = 30


def _archive_facts(store: Any, run: dict | None, last_run: dict | None) -> dict[str, Any]:
    """Archive counts change only through jobs, so they are counted again when a job starts or
    ends, and every half minute while one runs."""
    global _facts_cache
    if store is None:
        return {"last_synced_at": None, "pending_enrichment": None}
    key = (
        store,
        (run or {}).get("run_id"),
        (last_run or {}).get("run_id"),
        (last_run or {}).get("completed_at"),
        int(time.monotonic() // _FACTS_REFRESH_SECONDS) if run else None,
    )
    if _facts_cache[0] == key:
        return _facts_cache[1]
    facts = {
        "last_synced_at": _iso(store.latest_sync_at()),
        "pending_enrichment": store.count_incomplete_initial_enrichment(),
    }
    _facts_cache = (key, facts)
    return facts


def _queue_status() -> list[dict[str, Any]]:
    supervisor = server_state.get("job_supervisor")
    if supervisor is None:
        return []
    return [
        {
            "job": item["kind"],
            "origin": item.get("origin"),
            "queued_at": _iso(item.get("queued_at")),
        }
        for item in supervisor.queue
    ]


def _schedule_summary() -> dict[str, Any]:
    manager = server_state.get("schedule_manager")
    if manager is None:
        return {"enabled": False, "next_run_at": None}
    schedule = manager.status()
    return {
        "enabled": bool(schedule.get("enabled")),
        "next_run_at": _iso(schedule.get("next_run_at")),
    }


def status_payload(
    *, finished_snapshot: Callable[..., dict[str, Any] | None] | None = None
) -> dict[str, Any]:
    """What `/status` returns and the event stream sends."""
    run, last_run = _run_snapshots(finished_snapshot)
    store = server_state.get("store")
    return {
        "archive": {"state": _archive_state(store), **_archive_facts(store, run, last_run)},
        "run": run,
        "last_run": last_run,
        "queue": _queue_status(),
        "schedule": _schedule_summary(),
    }


def stream_events_reader() -> Callable[[], tuple[dict[str, Any], bool]]:
    """The event stream's reader: each named event's payload, and whether a job is running.

    `status` is the public event. `notices` carries the notice list's version, so the web
    app fetches notices only when they change; other clients don't listen for it.
    """
    finished = _finished_snapshot_reader()

    def read() -> tuple[dict[str, Any], bool]:
        status = status_payload(finished_snapshot=finished)
        notices = server_state.get("notices")
        events = {
            "status": status,
            "notices": {"version": getattr(notices, "version", 0)},
        }
        return events, status["run"] is not None

    return read


def wake_key() -> tuple[Any, ...]:
    """In-memory state whose change starts the stream's next read at once rather than at
    its idle pace: a job starting or stopping, the queue, notices, or the archive opening."""
    supervisor = server_state.get("job_supervisor")
    notices = server_state.get("notices")
    return (
        supervisor.change_key if supervisor is not None else None,
        getattr(notices, "version", 0),
        server_state.get("store") is not None,
    )


def _finished_snapshot_reader() -> Callable[..., dict[str, Any] | None]:
    # Retained history is listed again only when a run directory appears or goes, the
    # activity status file changes, or every five seconds, which picks up history repaired
    # by another process.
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

    return read_history
