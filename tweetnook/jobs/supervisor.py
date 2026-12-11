"""Production subprocess supervisor for Web and scheduled maintenance jobs."""

from __future__ import annotations

import json
import logging
import os
import signal
import subprocess
import sys
import threading
import time
from collections.abc import Callable
from contextlib import suppress
from dataclasses import dataclass
from typing import Any

from tweetnook.config import AppConfig, XDGPaths
from tweetnook.core.exceptions import ProcessLockError
from tweetnook.core.locking import ProcessLock
from tweetnook.jobs.activity_history import (
    ACTIVITY_ORIGIN_ENV,
    ACTIVITY_RUN_ID_ENV,
    cleanup_runs,
    mark_run_process_result,
    new_run_id,
    reserve_run,
    update_run_metadata,
)
from tweetnook.jobs.outcome import Outcome, finished_cleanly, recorded_outcome

WORKER_INTERRUPT_TIMEOUT = 45
WORKER_TERMINATE_TIMEOUT = 10
WORKER_KILL_TIMEOUT = 5
WEB_STOP_TIMEOUT = 70
# A queued job waiting on a command this supervisor didn't start (a CLI run) looks again
# this often.
QUEUE_RETRY_SECONDS = 30
SERVICE_STOP_TIMEOUT = 90


@dataclass(frozen=True, slots=True)
class JobCompletion:
    """A worker's exit status and what it reported; the two can disagree in either direction."""

    run_id: str
    exit_code: int
    outcome: Outcome | None

    @property
    def clean(self) -> bool:
        return finished_cleanly(self.exit_code, self.outcome)


class JobConflictError(RuntimeError):
    """Raised when the supervisor can't take the request now. ``code`` says why, in the
    API's error codes: ``server_stopping``, ``already_running``, ``already_queued`` or
    ``not_running``."""

    def __init__(self, message: str, code: str = "already_running") -> None:
        super().__init__(message)
        self.code = code


class JobSupervisor:
    """Launch one guarded tweetnook worker process at a time.

    Jobs started while another runs can wait in a queue; each starts when the one before
    it finishes, in order.
    """

    def __init__(
        self,
        paths: XDGPaths,
        config: AppConfig,
        *,
        on_complete: Callable[[JobCompletion], None] | None = None,
        on_start: Callable[[str, int], None] | None = None,
        on_launch_failure: Callable[[str, str, OSError], None] | None = None,
    ) -> None:
        self.paths = paths
        self.config = config
        self.on_complete = on_complete
        self.on_start = on_start
        self.on_launch_failure = on_launch_failure
        self._lock = threading.RLock()
        self._process: subprocess.Popen[bytes] | None = None
        self._run_id: str | None = None
        self._kind: str | None = None
        self._title: str | None = None
        self._origin: str | None = None
        self._stopping = False
        self._console_handle: Any | None = None
        self._monitor_thread: threading.Thread | None = None
        self._monitors: set[threading.Thread] = set()
        self._shutdown = False
        self._queue: list[dict[str, Any]] = []
        self._retry_timer: threading.Timer | None = None
        self.last_result: dict[str, Any] | None = None

    @property
    def active(self) -> bool:
        with self._lock:
            return self._process is not None and self._process.poll() is None

    @property
    def active_run_id(self) -> str | None:
        with self._lock:
            return self._run_id

    @property
    def change_key(self) -> tuple[Any, ...]:
        """The current run and the queued jobs, read without the lock, which a launch holds.

        For callers on an event loop that only need to notice a change; the value can be a
        moment out of date.
        """
        return (self._run_id, tuple(item["run_id"] for item in list(self._queue)))

    @property
    def active_pid(self) -> int | None:
        with self._lock:
            return self._process.pid if self.active and self._process is not None else None

    @property
    def active_kind(self) -> str | None:
        with self._lock:
            return self._kind if self.active else None

    @property
    def active_title(self) -> str | None:
        with self._lock:
            return self._title if self.active else None

    @property
    def active_origin(self) -> str | None:
        with self._lock:
            return self._origin if self.active else None

    def start(
        self,
        *,
        kind: str,
        cli_args: list[str],
        origin: str,
        title: str,
        run_id: str | None = None,
    ) -> dict[str, Any]:
        with self._lock:
            if self._shutdown:
                raise JobConflictError("The server is stopping.", "server_stopping")
            if self._run_id is not None or self.external_activity_is_running():
                raise JobConflictError(
                    "Another Web or scheduled command is already running.", "already_running"
                )
            run_id = run_id or new_run_id()
            command = [sys.executable, "-m", "tweetnook", *cli_args]
            console_handle = None
            process = None
            monitor = None
            try:
                run_dir = reserve_run(
                    self.paths.data_dir,
                    run_id=run_id,
                    title=title,
                    command=command,
                    origin=origin,
                )
                console_handle = (run_dir / "console.log").open("ab")
                env = os.environ.copy()
                env[ACTIVITY_RUN_ID_ENV] = run_id
                env[ACTIVITY_ORIGIN_ENV] = origin
                env["PYTHONUNBUFFERED"] = "1"
                process = subprocess.Popen(
                    command,
                    stdin=subprocess.DEVNULL,
                    stdout=console_handle,
                    stderr=subprocess.STDOUT,
                    env=env,
                    start_new_session=True,
                )
                self._process = process
                self._run_id = run_id
                self._kind = kind
                self._title = title
                self._origin = origin
                self._stopping = False
                self._console_handle = console_handle
                try:
                    update_run_metadata(
                        self.paths.data_dir,
                        run_id,
                        status="starting",
                        pid=process.pid,
                        process_group=process.pid,
                    )
                except OSError:
                    # Once launched, a worker must always have its monitor installed.
                    logging.getLogger(__name__).exception("Could not save worker PID")
                monitor = threading.Thread(
                    target=self._monitor_owned,
                    args=(process, run_id),
                    daemon=True,
                    name=f"tweetnook-job-{kind}",
                )
                self._monitor_thread = monitor
                self._monitors.add(monitor)
                monitor.start()
            except BaseException:
                if monitor is not None:
                    self._monitors.discard(monitor)
                if process is not None:
                    with suppress(Exception):
                        terminate_owned_process(process)
                if console_handle is not None:
                    with suppress(Exception):
                        console_handle.close()
                with suppress(Exception):
                    mark_run_process_result(self.paths.data_dir, run_id, exit_code=127)
                self._process = None
                self._run_id = None
                self._kind = None
                self._title = None
                self._origin = None
                self._console_handle = None
                self._monitor_thread = None
                raise
            result = {"started": True, "kind": kind, "run_id": run_id, "pid": process.pid}
        logging.getLogger(__name__).info(
            "Started %s (%s, run %s, pid %d)", title, origin, run_id, process.pid
        )
        if self.on_start is not None:
            try:
                self.on_start(run_id, process.pid)
            except Exception:
                logging.getLogger(__name__).exception("Worker start notification failed")
        return result

    def _monitor_owned(self, process: subprocess.Popen[bytes], run_id: str) -> None:
        try:
            self._monitor(process, run_id)
        finally:
            with self._lock:
                self._monitors.discard(threading.current_thread())

    @property
    def queue(self) -> list[dict[str, Any]]:
        with self._lock:
            return [
                {key: value for key, value in item.items() if key != "cli_args"}
                for item in self._queue
            ]

    def enqueue(
        self,
        *,
        kind: str,
        cli_args: list[str],
        origin: str,
        title: str,
    ) -> dict[str, Any]:
        """Start the job now if nothing runs, otherwise queue it behind what does."""

        with self._lock:
            if self._shutdown:
                raise JobConflictError("The server is stopping.", "server_stopping")
            if any(item["kind"] == kind for item in self._queue):
                raise JobConflictError(f"{title} is already queued.", "already_queued")
            item = {
                "run_id": new_run_id(),
                "kind": kind,
                "cli_args": list(cli_args),
                "origin": origin,
                "title": title,
                "queued_at": time.time(),
            }
            self._queue.append(item)
            started = self._start_next(requested=item)
            if started is not None and started.get("kind") == kind:
                return started
            # Counted now: a failed launch ahead of this job can have moved it up.
            position = self._queue.index(item) + 1
        logging.getLogger(__name__).info("Queued %s (%s, position %d)", title, origin, position)
        return {
            "started": False,
            "queued": True,
            "kind": kind,
            "position": position,
            "run_id": item["run_id"],
            "origin": origin,
            "queued_at": item["queued_at"],
        }

    def dequeue(self, kind: str, run_id: str) -> bool:
        """A delayed click must not remove a later submission of the same job."""
        with self._lock:
            for index, item in enumerate(self._queue):
                if item["kind"] == kind and item["run_id"] == run_id:
                    self._queue.pop(index)
                    return True
            return False

    def _start_next(self, *, requested: dict[str, Any] | None = None) -> dict[str, Any] | None:
        """Start the queue's head. An idle queue always has a running job or a timer afterwards.

        A failed launch drops that item and moves on, since retrying a command that can't start
        would hold back everything behind it. The caller waiting on `requested` gets its failure.
        """
        with self._lock:
            if self._retry_timer is not None:
                self._retry_timer.cancel()
                self._retry_timer = None
            while self._queue and not self._shutdown and self._run_id is None:
                item = self._queue[0]
                run_id = item["run_id"]
                try:
                    started = self.start(
                        kind=item["kind"],
                        cli_args=item["cli_args"],
                        origin=item["origin"],
                        title=item["title"],
                        run_id=run_id,
                    )
                except JobConflictError:
                    # Another process holds the archive; look again shortly.
                    self._retry_timer = threading.Timer(QUEUE_RETRY_SECONDS, self._start_next)
                    self._retry_timer.daemon = True
                    self._retry_timer.start()
                    return None
                except OSError as exc:
                    self._queue.pop(0)
                    if item is requested:
                        raise
                    logging.getLogger(__name__).exception("Could not start a queued job")
                    self._report_launch_failure(run_id, item["title"], exc)
                    continue
                self._queue.pop(0)
                return started
            return None

    def _report_launch_failure(self, run_id: str, title: str, error: OSError) -> None:
        if self.on_launch_failure is None:
            return
        # The queue still has to advance, and this callback only writes a notice.
        try:
            self.on_launch_failure(run_id, title, error)
        except OSError:
            logging.getLogger(__name__).exception("Queued job failure notification failed")

    def external_activity_is_running(self) -> bool:
        try:
            snapshot = json.loads(self.paths.activity_status_file.read_text(encoding="utf-8"))
            pid = snapshot.get("pid")
            if snapshot.get("running") and isinstance(pid, int) and pid > 0:
                os.kill(pid, 0)
                return True
        except (OSError, ValueError, json.JSONDecodeError, AttributeError):
            pass

        probe = ProcessLock(self.paths.command_lock_file)
        try:
            probe.acquire()
        except ProcessLockError:
            return True
        else:
            probe.release()
            return False

    def stop(self, *, run_id: str | None = None) -> dict[str, Any]:
        with self._lock:
            if run_id is not None and self._run_id != run_id:
                raise JobConflictError("That run has finished.", "not_running")
            process = self._process
            if process is None or process.poll() is not None:
                raise JobConflictError("No Web or scheduled task is running.", "not_running")
            self._stopping = True
            try:
                os.killpg(process.pid, signal.SIGINT)
            except ProcessLookupError:
                pass
            return {"stopping": True, "run_id": self._run_id}

    def shutdown(self, *, timeout: float = WORKER_INTERRUPT_TIMEOUT) -> None:
        """Stop managed workers cooperatively, escalating only after bounded waits."""
        with self._lock:
            self._shutdown = True
            self._queue.clear()
            if self._retry_timer is not None:
                self._retry_timer.cancel()
                self._retry_timer = None
            process = self._process
            if process is not None and process.poll() is None:
                self._stopping = True
        if process is not None:
            for sig, grace in (
                (signal.SIGINT, timeout),
                (signal.SIGTERM, WORKER_TERMINATE_TIMEOUT),
                (signal.SIGKILL, WORKER_KILL_TIMEOUT),
            ):
                if process.poll() is not None:
                    break
                try:
                    os.killpg(process.pid, sig)
                except ProcessLookupError:
                    break
                try:
                    process.wait(timeout=grace)
                    break
                except subprocess.TimeoutExpired:
                    continue
        # The monitor closes logs, records stopped status and delivers the callback.
        # Never hold the supervisor lock while joining it.
        deadline = time.monotonic() + WORKER_KILL_TIMEOUT
        with self._lock:
            monitors = tuple(self._monitors)
        for monitor in monitors:
            if monitor is not threading.current_thread():
                monitor.join(timeout=max(0.0, deadline - time.monotonic()))

    def _monitor(self, process: subprocess.Popen[bytes], run_id: str) -> None:
        exit_code = process.wait()
        with self._lock:
            stopped = (self._stopping and self._run_id == run_id) or exit_code in {
                130,
                -signal.SIGINT,
            }
            handle = self._console_handle if self._run_id == run_id else None
            title = self._title if self._run_id == run_id else None
            try:
                self.last_result = mark_run_process_result(
                    self.paths.data_dir,
                    run_id,
                    exit_code=exit_code,
                    stopped=stopped,
                )
            except OSError:
                logging.getLogger(__name__).exception("Could not record worker result")
                self.last_result = {
                    "run_id": run_id,
                    "snapshot": {
                        "run_id": run_id,
                        "running": False,
                        "stopped": stopped,
                        "outcome": (
                            Outcome.STOPPED if stopped else Outcome.FAILED if exit_code else None
                        ),
                        "success": False if exit_code else None,
                        "summary": "The worker ended, but its final result could not be saved. "
                        "Check disk space, then resume. Saved progress is preserved.",
                        "steps": [],
                    },
                }
            finally:
                if self._run_id == run_id:
                    self._process = None
                    self._run_id = None
                    self._kind = None
                    self._title = None
                    self._origin = None
                    self._stopping = False
                    self._console_handle = None
            # A new worker may finish during history cleanup below.
            completion = JobCompletion(
                run_id=run_id,
                exit_code=exit_code,
                outcome=recorded_outcome(self.last_result["snapshot"]),
            )
        logging.getLogger(__name__).info(
            "%s ended (run %s, exit code %d, %s)",
            title or "Worker",
            run_id,
            exit_code,
            completion.outcome or "no recorded outcome",
        )
        if handle is not None:
            try:
                handle.close()
            except OSError:
                pass
        try:
            cleanup_runs(
                self.paths.data_dir,
                max_runs=self.config.activity.max_runs,
                retention_days=self.config.activity.retention_days,
            )
        except OSError:
            logging.getLogger(__name__).exception("Could not clean activity history")
        finally:
            try:
                if self.on_complete is not None:
                    self.on_complete(completion)
            finally:
                self._start_next()


def terminate_owned_process(process: subprocess.Popen[bytes]) -> None:
    for sig, timeout in (
        (signal.SIGTERM, WORKER_TERMINATE_TIMEOUT),
        (signal.SIGKILL, WORKER_KILL_TIMEOUT),
    ):
        if process.poll() is None:
            with suppress(ProcessLookupError):
                os.killpg(process.pid, sig)
        try:
            process.wait(timeout=timeout)
            return
        except subprocess.TimeoutExpired:
            continue
