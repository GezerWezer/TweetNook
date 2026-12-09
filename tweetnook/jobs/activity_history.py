"""Durable command activity history shared by CLI, Web, and scheduled jobs."""

from __future__ import annotations

import heapq
import json
import os
import re
import signal
import sys
import time
import uuid
from collections import OrderedDict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from tweetnook.core.fileio import atomic_write_text
from tweetnook.jobs.outcome import Outcome, recorded_outcome

ACTIVITY_ORIGIN_ENV = "TWEETNOOK_ACTIVITY_ORIGIN"
ACTIVITY_RUN_ID_ENV = "TWEETNOOK_ACTIVITY_RUN_ID"
RUN_ID_RE = re.compile(r"^[0-9]{8}T[0-9]{6}Z-[a-f0-9]{12}$")
SECRET_ARGUMENTS = {
    "--auth-token",
    "--ct0",
    "--password",
    "--api-key",
}
_FINAL_RESERVE_BYTES = 256 * 1024
_TERMINAL_RESULTS: OrderedDict[tuple[str, str], dict[str, Any]] = OrderedDict()
# Finished runs read back from disk, keyed like _TERMINAL_RESULTS, with the run directory's
# mtime when they were read. Every run file is replaced atomically, which changes that
# mtime, so a later rewrite is noticed. Status and the jobs list read every run, and a
# server keeps up to 200, so re-reading them all on each request cost tens of milliseconds.
_FINISHED_RUNS: dict[tuple[str, str], tuple[int, dict[str, Any]]] = {}
# A directory changed this recently may be changed again within the same timestamp tick
# (the kernel's file clock is coarse), so its run is read again rather than cached.
_SETTLED_NS = 1_000_000_000


def _cache_result(data_dir: Path, run_id: str, result: dict[str, Any]) -> None:
    key = (str(data_dir.resolve()), run_id)
    _TERMINAL_RESULTS[key] = result
    _TERMINAL_RESULTS.move_to_end(key)
    while len(_TERMINAL_RESULTS) > 100:
        _TERMINAL_RESULTS.popitem(last=False)


def _release_reserve(run_dir: Path) -> None:
    try:
        (run_dir / "final.reserve").unlink(missing_ok=True)
    except OSError:
        pass


def new_run_id(now: datetime | None = None) -> str:
    stamp = (now or datetime.now(UTC)).strftime("%Y%m%dT%H%M%SZ")
    return f"{stamp}-{uuid.uuid4().hex[:12]}"


def activity_root(data_dir: Path) -> Path:
    return data_dir / "activity"


def runs_root(data_dir: Path) -> Path:
    return activity_root(data_dir) / "runs"


def _atomic_json(path: Path, payload: dict[str, Any]) -> None:
    # Rewritten on every progress update; readers treat a torn record as missing.
    atomic_write_text(
        path, json.dumps(payload, separators=(",", ":")), fsync=False, follow_umask=True
    )


def _read_json(path: Path) -> dict[str, Any] | None:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return value if isinstance(value, dict) else None


def sanitized_argv(argv: list[str] | None = None) -> list[str]:
    values = list(sys.argv if argv is None else argv)
    sanitized: list[str] = []
    redact_next = False
    for value in values:
        if redact_next:
            sanitized.append("********")
            redact_next = False
            continue
        option, separator, _option_value = value.partition("=")
        if option in SECRET_ARGUMENTS:
            sanitized.append(f"{option}=********" if separator else option)
            redact_next = not separator
            continue
        sanitized.append(value)
    return sanitized


def _terminal_status(record: dict[str, Any]) -> str:
    outcome = recorded_outcome(record)
    return outcome.run_status if outcome is not None else "interrupted"


def reserve_run(
    data_dir: Path,
    *,
    run_id: str,
    title: str,
    command: list[str],
    origin: str,
    started_at: float | None = None,
) -> Path:
    if not RUN_ID_RE.fullmatch(run_id):
        raise ValueError("Invalid activity run ID.")
    run_dir = runs_root(data_dir) / run_id
    run_dir.mkdir(parents=True, exist_ok=True)
    metadata_path = run_dir / "metadata.json"
    current = _read_json(metadata_path) or {}
    current.update(
        {
            "version": 1,
            "run_id": run_id,
            "title": title,
            "command": sanitized_argv(command),
            "origin": origin,
            "status": current.get("status", "starting"),
            "started_at": current.get("started_at", started_at or time.time()),
            "completed_at": current.get("completed_at"),
            "pid": current.get("pid"),
            "exit_code": current.get("exit_code"),
            "success": current.get("success"),
            "summary": current.get("summary", ""),
        }
    )
    _atomic_json(metadata_path, current)
    # Real allocated bytes on the data volume, released before terminal metadata.
    # The worker reuses the supervisor's reservation instead of allocating twice.
    reserve = run_dir / "final.reserve"
    if not reserve.exists():
        with reserve.open("wb") as handle:
            handle.write(b"\0" * _FINAL_RESERVE_BYTES)
            handle.flush()
            os.fsync(handle.fileno())
    return run_dir


class ActivityRunWriter:
    """Append-only semantic log plus atomic snapshots for one pipeline run."""

    def __init__(self, state_path: Path, title: str) -> None:
        self.data_dir = state_path.parent
        supplied_id = os.environ.get(ACTIVITY_RUN_ID_ENV, "")
        self.run_id = supplied_id if RUN_ID_RE.fullmatch(supplied_id) else new_run_id()
        self.origin = os.environ.get(ACTIVITY_ORIGIN_ENV, "cli").strip() or "cli"
        self.run_dir = reserve_run(
            self.data_dir,
            run_id=self.run_id,
            title=title,
            command=list(sys.argv),
            origin=self.origin,
        )
        self.metadata_path = self.run_dir / "metadata.json"
        self.events_path = self.run_dir / "events.jsonl"
        self.output_path = self.run_dir / "output.log"

    def start(self, *, pid: int, started_at: float) -> None:
        self.update_metadata(status="running", pid=pid, started_at=started_at)

    def append(
        self, *, scope: str, event: str, message: str, line: str, full_only: bool = False
    ) -> None:
        """Record a log line. A ``full_only`` line goes to events.jsonl alone, so it appears
        in the full log but not the run log."""

        timestamp = time.time()
        payload: dict[str, Any] = {
            "timestamp": timestamp,
            "scope": scope,
            "event": event,
            "message": message,
            "line": line,
        }
        if full_only:
            payload["full"] = True
        try:
            with self.events_path.open("a", encoding="utf-8") as handle:
                handle.write(json.dumps(payload, separators=(",", ":")) + "\n")
            if full_only:
                return
            with self.output_path.open("a", encoding="utf-8") as handle:
                stamp = datetime.fromtimestamp(timestamp, UTC).isoformat().replace("+00:00", "Z")
                handle.write(f"{stamp} {line}\n")
        except OSError:
            pass

    def snapshot(self, snapshot: dict[str, Any]) -> None:
        payload = dict(snapshot)
        payload["run_id"] = self.run_id
        payload["origin"] = self.origin
        terminal = not payload.get("running")
        if terminal:
            _release_reserve(self.run_dir)
        try:
            if terminal:
                _atomic_json(self.run_dir / "final.json", payload)
                self.update_metadata(
                    status=_terminal_status(payload),
                    outcome=payload.get("outcome"),
                    completed_at=payload.get("completed_at") or time.time(),
                    success=payload.get("success"),
                    summary=payload.get("summary", ""),
                )
            _atomic_json(self.run_dir / "snapshot.json", payload)
        except OSError:
            pass

    def update_metadata(self, **changes: Any) -> None:
        try:
            metadata = _read_json(self.metadata_path) or {"run_id": self.run_id}
            metadata.update(changes)
            _atomic_json(self.metadata_path, metadata)
        except OSError:
            pass


def mark_run_process_result(
    data_dir: Path,
    run_id: str,
    *,
    exit_code: int,
    stopped: bool = False,
) -> dict[str, Any]:
    run_dir = get_run_dir(data_dir, run_id)
    metadata_path = run_dir / "metadata.json"
    metadata = _read_json(metadata_path) or {"run_id": run_id}
    _release_reserve(run_dir)
    final = _read_json(run_dir / "final.json")
    if final is None:
        snapshot = _read_json(run_dir / "snapshot.json") or {}
        _log_unrecorded_exit(run_dir, snapshot, exit_code=exit_code, stopped=stopped)
        snapshot.update(
            {
                "run_id": run_id,
                "running": False,
                "success": False if exit_code or stopped else None,
                "completed_at": time.time(),
                "updated_at": time.time(),
                "summary": (
                    "Stopped by user."
                    if stopped
                    else f"Worker exited with status {exit_code}; completion was not recorded. "
                    "Saved progress is preserved. Review the log before resuming."
                ),
            }
        )
        final = snapshot
    stopped = stopped or recorded_outcome(final) is Outcome.STOPPED
    final = terminal_snapshot(final, stopped=stopped)
    outcome = recorded_outcome(final)
    if stopped:
        outcome = Outcome.STOPPED
    elif exit_code != 0 and (outcome is None or outcome.ok):
        # The exit status outranks whatever the worker managed to publish before it.
        outcome = Outcome.FAILED
    final["outcome"] = outcome
    if outcome is not None:
        final["success"] = outcome.ok
    metadata.update(
        {
            "status": outcome.run_status if outcome is not None else "interrupted",
            "outcome": outcome,
            "completed_at": final.get("completed_at") or time.time(),
            "exit_code": exit_code,
            "success": final.get("success"),
            "summary": final.get("summary", ""),
        }
    )
    result = {**metadata, "snapshot": final}
    _cache_result(data_dir, run_id, result)
    try:
        _atomic_json(run_dir / "final.json", final)
        _atomic_json(metadata_path, metadata)
    except OSError:
        final["history_warning"] = (
            "The final result could not be saved to disk. Free disk space; "
            "this result is available until the server restarts."
        )
        final["summary"] = f"{final.get('summary', '')} {final['history_warning']}".strip()
        result["summary"] = final["summary"]
    return result


def _exit_description(exit_code: int) -> str:
    if exit_code < 0:
        try:
            return f"{signal.Signals(-exit_code).name} (exit status {exit_code})"
        except ValueError:
            pass
    return f"exit status {exit_code}"


def _log_unrecorded_exit(
    run_dir: Path, snapshot: dict[str, Any], *, exit_code: int, stopped: bool
) -> None:
    """End the run's log with how the worker ended when it couldn't record that itself.

    The worker writes its own last line when it finishes; a killed one can't, and without
    this the log just stops mid-step.
    """

    if stopped:
        line = f"Worker stopped by request · {_exit_description(exit_code)}"
    else:
        line = f"Worker ended by {_exit_description(exit_code)} before recording completion"
        if exit_code < 0:
            # The supervisor marks every signal it sends as a stop, so this one came from
            # outside TweetNook.
            line += " · the signal didn't come from TweetNook"
    _append_last_line(run_dir, line + _last_activity(snapshot))


def _last_activity(snapshot: dict[str, Any]) -> str:
    active = snapshot.get("active_step")
    step = next(
        (
            item
            for item in snapshot.get("steps") or []
            if isinstance(item, dict) and active is not None and item.get("key") == active
        ),
        None,
    )
    text = ""
    if step is not None:
        text += f" · last step: {step.get('title') or active}"
        if step.get("activity"):
            text += f" · {step['activity']}"
    updated_at = snapshot.get("updated_at")
    if isinstance(updated_at, int | float) and not isinstance(updated_at, bool):
        # The worker refreshes its snapshot on every step update, so a long gap means it
        # hung before it ended rather than being cut off while it was busy.
        text += f" · last update {_format_age(time.time() - updated_at)} earlier"
    return text


def _format_age(seconds: float) -> str:
    whole = max(round(seconds), 0)
    hours, remainder = divmod(whole, 3600)
    minutes, seconds = divmod(remainder, 60)
    if hours:
        return f"{hours}h {minutes}m"
    if minutes:
        return f"{minutes}m {seconds}s"
    return f"{seconds}s"


def _append_last_line(run_dir: Path, line: str) -> None:
    console_log = run_dir / "console.log"
    log_path = console_log if console_log.exists() else run_dir / "output.log"
    stamp = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    try:
        with log_path.open("a", encoding="utf-8") as handle:
            handle.write(f"{stamp} {line}\n")
    except OSError:
        pass


def terminal_snapshot(snapshot: dict[str, Any], *, stopped: bool | None = None) -> dict[str, Any]:
    """Never retain active steps after their worker has exited."""
    snapshot = {
        **snapshot,
        "running": False,
        "active_step": None,
        "stopped": bool(snapshot.get("stopped")) if stopped is None else stopped,
    }
    steps = []
    for item in snapshot.get("steps") or []:
        step = dict(item)
        if step.get("state") == "active":
            step.update(state="failed", reason="The worker stopped before this step finished.")
        elif step.get("state") == "pending":
            step.update(state="skipped", reason="An earlier failure stopped the command.")
        steps.append(step)
    snapshot["steps"] = steps
    return snapshot


def update_run_metadata(data_dir: Path, run_id: str, **changes: Any) -> None:
    run_dir = get_run_dir(data_dir, run_id)
    metadata_path = run_dir / "metadata.json"
    metadata = _read_json(metadata_path) or {"run_id": run_id}
    metadata.update(changes)
    _atomic_json(metadata_path, metadata)


def get_run_dir(data_dir: Path, run_id: str) -> Path:
    if not RUN_ID_RE.fullmatch(run_id):
        raise ValueError("Invalid activity run ID.")
    root = runs_root(data_dir).resolve()
    candidate = (root / run_id).resolve()
    if not candidate.is_relative_to(root):
        raise ValueError("Invalid activity run ID.")
    return candidate


def read_run(data_dir: Path, run_id: str) -> dict[str, Any] | None:
    """The run's metadata with its final, or latest, snapshot. Callers must not modify it."""
    run_dir = get_run_dir(data_dir, run_id)
    return _read_run_dir(data_dir, str(data_dir.resolve()), run_dir.name, run_dir)


def _read_run_dir(
    data_dir: Path, root_key: str, run_id: str, path: str | Path, stamp: int | None = None
) -> dict[str, Any] | None:
    key = (root_key, run_id)
    cached = _TERMINAL_RESULTS.get(key)
    if cached is not None:
        return cached
    if stamp is None:
        try:
            stamp = os.stat(path).st_mtime_ns
        except OSError:
            return None
    finished = _FINISHED_RUNS.get(key)
    if finished is not None and finished[0] == stamp:
        return finished[1]
    # Only now, past the caches: list_runs looks up every retained run on each status read,
    # and building a Path costs more than a cached lookup.
    run_dir = Path(path)
    metadata = _read_json(run_dir / "metadata.json")
    if metadata is None:
        return None
    final = _read_json(run_dir / "final.json")
    snapshot = final or _read_json(run_dir / "snapshot.json")
    if metadata.get("status") in {"starting", "running"}:
        if final is not None:
            metadata.update(
                status=_terminal_status(final),
                outcome=final.get("outcome"),
                success=final.get("success"),
                completed_at=final.get("completed_at"),
                summary=final.get("summary", ""),
            )
        elif _worker_disappeared(metadata):
            # No supervisor saw this worker exit (a CLI run, or a server that died with it),
            # so nothing else will end the log.
            _append_last_line(
                run_dir,
                "Worker is gone and its exit status is unknown; completion was not recorded"
                + _last_activity(snapshot or {}),
            )
            snapshot = terminal_snapshot(snapshot or {})
            snapshot.update(
                run_id=run_id,
                title=metadata.get("title"),
                origin=metadata.get("origin"),
                success=None,
                completed_at=time.time(),
                updated_at=time.time(),
                summary="The worker ended before its final result was saved. "
                "Saved progress is preserved. Check disk space and review the log, then resume.",
                history_warning="Completion could not be verified; this run was interrupted.",
            )
            metadata.update(
                status="interrupted",
                success=None,
                completed_at=snapshot["completed_at"],
                summary=snapshot["summary"],
            )
        else:
            return {**metadata, "snapshot": snapshot}
        result = {**metadata, "snapshot": snapshot}
        _cache_result(data_dir, run_id, result)
        _release_reserve(run_dir)
        try:
            _atomic_json(run_dir / "final.json", snapshot or {})
            _atomic_json(run_dir / "metadata.json", metadata)
        except OSError:
            pass
        return result
    result = {**metadata, "snapshot": snapshot}
    if time.time_ns() - stamp > _SETTLED_NS:
        _FINISHED_RUNS[key] = (stamp, result)
        # Cleanup forgets the runs it deletes; this bounds runs removed some other way.
        if len(_FINISHED_RUNS) > 1000:
            del _FINISHED_RUNS[next(iter(_FINISHED_RUNS))]
    return result


def _worker_disappeared(metadata: dict[str, Any]) -> bool:
    pid = metadata.get("pid")
    if not isinstance(pid, int) or pid <= 0:
        return time.time() - (metadata.get("started_at") or time.time()) > 120
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return True
    except OSError:
        return False
    return False


def list_runs(data_dir: Path, *, limit: int | None = 50) -> list[dict[str, Any]]:
    """List newest-started runs; ``limit=None`` selects all retained history."""
    root = runs_root(data_dir)
    if not root.is_dir():
        return []
    records: list[dict[str, Any]] = []
    root_key = str(data_dir.resolve())
    # One lstat per run: read_run's path checks resolve every component, which cost more
    # than reading a cached run. Runs are always created in place, so symlinks are skipped.
    with os.scandir(root) as entries:
        for entry in entries:
            if not RUN_ID_RE.fullmatch(entry.name) or not entry.is_dir(follow_symlinks=False):
                continue
            try:
                stamp = entry.stat(follow_symlinks=False).st_mtime_ns
            except OSError:
                continue
            run = _read_run_dir(data_dir, root_key, entry.name, entry.path, stamp)
            if run is not None:
                record = dict(run)
                record.pop("snapshot", None)
                records.append(record)
    records.sort(
        key=lambda item: (item.get("started_at") or 0, item.get("run_id", "")),
        reverse=True,
    )
    return records if limit is None else records[:limit]


def latest_finished_snapshot(
    data_dir: Path,
    *,
    title: str | None = None,
    titles: set[str] | None = None,
) -> dict[str, Any] | None:
    for record in list_runs(data_dir, limit=None):
        if record.get("status") in {"starting", "running"}:
            continue
        if title is not None and record.get("title") != title:
            continue
        if titles is not None and record.get("title") not in titles:
            continue
        run = read_run(data_dir, str(record["run_id"]))
        if run and isinstance(run.get("snapshot"), dict):
            return run["snapshot"]
    return None


def _run_log_path(data_dir: Path, run_id: str) -> Path | None:
    """The run's log: worker console output for Web runs, else the CLI's output.log."""

    run_dir = get_run_dir(data_dir, run_id)
    for path in (run_dir / "console.log", run_dir / "output.log"):
        try:
            if path.stat().st_size > 0:
                return path
        except OSError:
            continue
    return None


def read_run_log_since(
    data_dir: Path, run_id: str, offset: int, *, max_bytes: int = 2_000_000
) -> tuple[str, int]:
    """Return complete log lines written after byte ``offset`` and the offset to ask for next.

    A partly written last line is held back until it ends. If the log is now shorter than
    ``offset`` (it was replaced), reading starts over from the beginning.
    """

    path = _run_log_path(data_dir, run_id)
    if path is None:
        return "", 0
    try:
        with path.open("rb") as handle:
            size = handle.seek(0, os.SEEK_END)
            start = offset if 0 <= offset <= size else 0
            start = max(start, size - max_bytes)
            handle.seek(start)
            data = handle.read(size - start)
    except OSError:
        return "", offset
    complete = data.rfind(b"\n") + 1
    return data[:complete].decode("utf-8", errors="replace"), start + complete


def read_run_log(data_dir: Path, run_id: str, *, max_bytes: int = 2_000_000) -> str:
    run_dir = get_run_dir(data_dir, run_id)
    candidates = (run_dir / "console.log", run_dir / "output.log")
    for path in candidates:
        try:
            with path.open("rb") as handle:
                size = handle.seek(0, os.SEEK_END)
                handle.seek(max(0, size - max_bytes))
                data = handle.read(max_bytes)
        except OSError:
            continue
        if not data:
            continue
        prefix = ""
        if size > max_bytes:
            prefix = "[earlier log output truncated]\n"
        return (prefix + data.decode("utf-8", errors="replace")).strip()
    return ""


def _line_time(line: str) -> float | None:
    stamp = line.split(" ", 1)[0]
    if not stamp.endswith("Z"):
        return None
    try:
        return datetime.fromisoformat(stamp[:-1] + "+00:00").timestamp()
    except ValueError:
        return None


def _full_only_entries(run_dir: Path) -> list[tuple[float, str]]:
    entries: list[tuple[float, str]] = []
    try:
        handle = (run_dir / "events.jsonl").open(encoding="utf-8", errors="replace")
    except OSError:
        return entries
    with handle:
        for raw in handle:
            try:
                event = json.loads(raw)
            except json.JSONDecodeError:
                # A worker killed mid-write leaves a partial last line.
                continue
            if not isinstance(event, dict) or not event.get("full"):
                continue
            timestamp = event.get("timestamp")
            if not isinstance(timestamp, int | float):
                continue
            stamp = datetime.fromtimestamp(timestamp, UTC).isoformat().replace("+00:00", "Z")
            entries.append((float(timestamp), f"{stamp} {event.get('line', '')}"))
    return entries


def read_full_run_log(data_dir: Path, run_id: str, *, max_bytes: int = 20_000_000) -> str:
    """The run log with the lines only the full log keeps merged in by time.

    Those are every occurrence of a repeated issue, which the run log samples, and the
    tracebacks of handled errors. Unstamped run-log lines, such as a stack dump, stay with
    the stamped line before them.
    """

    run_dir = get_run_dir(data_dir, run_id)
    extra = _full_only_entries(run_dir)
    base = read_run_log(data_dir, run_id, max_bytes=max_bytes)
    if not extra:
        return base
    blocks: list[tuple[float, str]] = []
    for line in base.splitlines():
        when = _line_time(line)
        if when is None and blocks:
            blocks[-1] = (blocks[-1][0], f"{blocks[-1][1]}\n{line}")
        else:
            blocks.append((when if when is not None else float("-inf"), line))
    # Ties keep run-log lines first: heapq.merge prefers the earlier iterable.
    merged = "\n".join(text for _, text in heapq.merge(blocks, extra, key=lambda item: item[0]))
    encoded = merged.encode("utf-8")
    if len(encoded) <= max_bytes:
        return merged
    tail = encoded[-max_bytes:].decode("utf-8", errors="ignore")
    return "[earlier log output truncated]\n" + tail.partition("\n")[2]


def cleanup_runs(data_dir: Path, *, max_runs: int, retention_days: int) -> None:
    records = list_runs(data_dir, limit=100_000)
    cutoff = time.time() - max(retention_days, 1) * 86400
    for index, record in enumerate(records):
        if record.get("status") in {"starting", "running"}:
            continue
        if index < max(max_runs, 1) and (record.get("completed_at") or time.time()) >= cutoff:
            continue
        run_dir = get_run_dir(data_dir, str(record["run_id"]))
        for child in run_dir.iterdir():
            if child.is_file():
                child.unlink(missing_ok=True)
        # The cache outlives a run only while its files do, for a result disk couldn't hold.
        _TERMINAL_RESULTS.pop((str(data_dir.resolve()), str(record["run_id"])), None)
        _FINISHED_RUNS.pop((str(data_dir.resolve()), str(record["run_id"])), None)
        try:
            run_dir.rmdir()
        except OSError:
            pass
