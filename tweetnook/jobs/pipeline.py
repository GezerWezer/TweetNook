"""Shared progress reporting for interactive commands and unattended jobs."""

from __future__ import annotations

import json
import os
import platform
import random
import shlex
import time
import traceback
from contextlib import suppress
from contextvars import ContextVar, Token
from dataclasses import dataclass, field
from io import StringIO
from pathlib import Path
from typing import Any, ClassVar, Literal

from rich import box
from rich.cells import cell_len
from rich.console import Console, ConsoleOptions, Group, RenderableType, RenderResult
from rich.live import Live
from rich.panel import Panel
from rich.progress_bar import ProgressBar
from rich.table import Table
from rich.text import Text

from tweetnook import __version__
from tweetnook.config import COMMAND_LOCK_FILENAME
from tweetnook.core.exceptions import APIResponseError
from tweetnook.core.fileio import atomic_write_text
from tweetnook.core.process_identity import ProcessIdentity, process_identity
from tweetnook.jobs.outcome import Outcome
from tweetnook.jobs.resource_failure import STORAGE_RECOVERY, is_storage_exhausted

TWITTER_BLUE = "#1DA1F2"
SPINNER_INTERVAL_MS = 80
SPINNER_FRAMES: dict[str, tuple[str, ...]] = {
    "wave": (
        "⠁⠂⠄⡀",
        "⠂⠄⡀⢀",
        "⠄⡀⢀⠠",
        "⡀⢀⠠⠐",
        "⢀⠠⠐⠈",
        "⠠⠐⠈⠁",
        "⠐⠈⠁⠂",
        "⠈⠁⠂⠄",
    ),
    "wave2": ("⡀⠀⠀", "⠄⡀⠀", "⠂⠄⡀", "⠁⠂⠄", "⠈⠁⠂", "⠐⠈⠁", "⠠⠐⠈", "⡀⠠⠐", "⠄⡀⠠", "⠂⠄⡀"),
    "bounce": ("⠄", "⠆", "⠇", "⠋", "⠙", "⠸", "⠰", "⠠", "⠰", "⠸", "⠙", "⠋", "⠇", "⠆"),
    "scan": ("⠀⠀⠀⠀", "⡇⠀⠀⠀", "⣿⠀⠀⠀", "⢸⡇⠀⠀", "⠀⣿⠀⠀", "⠀⢸⡇⠀", "⠀⠀⣿⠀", "⠀⠀⢸⡇", "⠀⠀⠀⣿", "⠀⠀⠀⢸"),
    "sand": tuple(
        "⠁.⠂.⠄.⡀.⡈.⡐.⡠.⣀.⣁.⣂.⣄.⣌.⣔.⣤.⣥.⣦.⣮.⣶.⣷.⣿.⡿.⠿.⢟.⠟.⡛.⠛.⠫.⢋.⠋.⠍.⡉.⠉.⠑.⠡.⢁".split(".")
    ),
    "rain": (
        "⢁⠂⠔⠈",
        "⠂⠌⡠⠐",
        "⠄⡐⢀⠡",
        "⡈⠠⠀⢂",
        "⠐⢀⠁⠄",
        "⠠⠁⠊⡀",
        "⢁⠂⠔⠈",
        "⠂⠌⡠⠐",
        "⠄⡐⢀⠡",
        "⡈⠠⠀⢂",
        "⠐⢀⠁⠄",
        "⠠⠁⠊⡀",
    ),
    "breath": ("⠀", "⠂", "⠌", "⡑", "⢕", "⢝", "⣫", "⣟", "⣿", "⣟", "⣫", "⢝", "⢕", "⡑", "⠌", "⠂", "⠀"),
    "cascade": (
        "⠀⠀⠀⠀",
        "⠀⠀⠀⠀",
        "⠁⠀⠀⠀",
        "⠋⠀⠀⠀",
        "⠞⠁⠀⠀",
        "⡴⠋⠀⠀",
        "⣠⠞⠁⠀",
        "⢀⡴⠋⠀",
        "⠀⣠⠞⠁",
        "⠀⢀⡴⠋",
        "⠀⠀⣠⠞",
        "⠀⠀⢀⡴",
        "⠀⠀⠀⣠",
        "⠀⠀⠀⢀",
    ),
    "flip": ("_", "_", "_", "-", "`", "`", "'", "´", "-", "_", "_", "_"),  # noqa: RUF001
    "spin": tuple(
        "⢀⠀.⡀⠀.⠄⠀.⢂⠀.⡂⠀.⠅⠀.⢃⠀.⡃⠀.⠍⠀.⢋⠀.⡋⠀.⠍⠁.⢋⠁.⡋⠁.⠍⠉.⠋⠉.⠋⠉.⠉⠙.⠉⠙.⠉⠩.⠈⢙.⠈⡙.⢈⠩.⡀⢙.⠄⡙.⢂⠩.⡂⢘.⠅⡘.⢃⠨.⡃⢐.⠍⡐.⢋⠠.⡋⢀.⠍⡁.⢋⠁.⡋⠁.⠍⠉.⠋⠉.⠋⠉.⠉⠙.⠉⠙.⠉⠩.⠈⢙.⠈⡙.⠈⠩.⠀⢙.⠀⡙.⠀⠩.⠀⢘.⠀⡘.⠀⠨.⠀⢐.⠀⡐.⠀⠠.⠀⢀.⠀⡀".split(
            "."
        )
    ),
    "gradient": (
        "░░░░░░",
        "▓░░░░░",
        "▒▓░░░░",
        "░▒▓░░░",
        "░░▒▓░░",
        "░░░▒▓░",
        "░░░░▒▓",
        "░░░░░▒",
        "░░░░░░",
    ),
    "progressDots": (
        "⠀⠀⠀⠀",
        "⣀⠀⠀⠀",
        "⣿⠀⠀⠀",
        "⣿⣀⠀⠀",
        "⣿⣿⠀⠀",
        "⣿⣿⣀⠀",
        "⣿⣿⣿⠀",
        "⣿⣿⣿⣀",
        "⣿⣿⣿⣿",
        "⠛⣿⣿⣿",
        "⠀⣿⣿⣿",
        "⠀⠛⣿⣿",
        "⠀⠀⣿⣿",
        "⠀⠀⠛⣿",
        "⠀⠀⠀⣿",
        "⠀⠀⠀⠛",
        "⠀⠀⠀⠀",
    ),
}

StepState = Literal["pending", "active", "complete", "skipped", "failed"]
IssueLevel = Literal["warning", "error"]
# The run log samples a repeated issue; the full log keeps this many occurrences of each.
FULL_LOG_ISSUE_LIMIT = 1_000
_SERVICE_ENV_VARS = ("INVOCATION_ID", "JOURNAL_STREAM")


class NullPipeline:
    """The reporter when no command owns one, so reporting code never has to ask.

    `active` is for the few branches that do different work without a live display, such as
    printing plain progress instead.
    """

    active = False
    run_id = None
    active_step = None
    has_final_note = False
    elapsed = 0.0

    def add_step(self, *_args, **_kwargs) -> None:
        pass

    def has_step(self, _key: str) -> bool:
        return False

    def step_state(self, _key: str) -> None:
        return None

    def start_step(self, *_args, **_kwargs) -> None:
        pass

    def update_step(self, *_args, **_kwargs) -> None:
        pass

    def status(self, *_args, **_kwargs) -> None:
        pass

    def detail(self, *_args, **_kwargs) -> None:
        pass

    def issue(self, *_args, **_kwargs) -> None:
        pass

    def record_error(self, *_args, **_kwargs) -> None:
        pass

    def complete_step(self, *_args, **_kwargs) -> None:
        pass

    def revise_step(self, *_args, **_kwargs) -> None:
        pass

    def skip_step(self, *_args, **_kwargs) -> None:
        pass

    def fail_step(self, *_args, **_kwargs) -> None:
        pass

    def finish(self, *_args, **_kwargs) -> None:
        pass

    def final_note(self, *_args, **_kwargs) -> None:
        pass


NULL_PIPELINE = NullPipeline()
_CURRENT_PIPELINE: ContextVar[PipelineReporter | NullPipeline] = ContextVar(
    "tweetnook_pipeline", default=NULL_PIPELINE
)


def current_pipeline() -> PipelineReporter | NullPipeline:
    """Return the reporter for this command lifecycle, or one that discards every report."""

    return _CURRENT_PIPELINE.get()


def _clean_line(value: str) -> str:
    return " ".join(value.split())


def _exception_chain(exc: BaseException) -> list[BaseException]:
    chain: list[BaseException] = []
    current: BaseException | None = exc
    while current is not None and current not in chain:
        chain.append(current)
        current = current.__cause__ or current.__context__
    return chain


def _format_duration(seconds: float) -> str:
    whole = max(round(seconds), 0)
    hours, remainder = divmod(whole, 3600)
    minutes, seconds = divmod(remainder, 60)
    if hours:
        return f"{hours}:{minutes:02d}:{seconds:02d}"
    return f"{minutes:02d}:{seconds:02d}"


@dataclass(slots=True)
class PipelineIssue:
    level: IssueLevel
    message: str
    count: int = 1
    latest: str | None = None
    # The step that was running when the issue first happened, if any.
    step: str | None = None


@dataclass(slots=True)
class PipelineStep:
    key: str
    title: str
    total: int
    unit: str
    detail: str = ""
    rate_unit: str | None = None
    show_rate: bool = True
    show_eta: bool = True
    show_progress: bool = True
    state: StepState = "pending"
    completed: int = 0
    activity: str = ""
    counters: str = ""
    summary: str = ""
    # Why a step was skipped or stopped, without the summary's wording around it.
    reason: str = ""
    # A failed step that stopped on purpose (a budget or quota) rather than on an error.
    paused: bool = False
    # Preserve stage diagnostics without overturning completed core work.
    recoverable: bool = False
    metrics: dict[str, int] = field(default_factory=dict)
    started_at: float | None = None
    # When its counted items began. A step that starts by looking for its items starts again
    # once it has them, so the search doesn't make each item look slow.
    work_started_at: float | None = None
    finished_at: float | None = None
    # Wall-clock time `completed` last changed, so a viewer can tell a fresh item from a stall.
    progress_at: float | None = None
    # Seconds left as the step itself last estimated them, and the monotonic time it did,
    # for a step whose items differ too much in cost for the average rate to predict.
    estimate: float | None = None
    estimated_at: float = 0.0
    last_log_at: float = 0.0
    last_log_bucket: int = -1

    @property
    def elapsed(self) -> float:
        if self.started_at is None:
            return 0.0
        return max((self.finished_at or time.monotonic()) - self.started_at, 0.0)

    @property
    def rate(self) -> float | None:
        started = self.work_started_at or self.started_at
        if not self.show_rate or self.completed <= 0 or started is None:
            return None
        elapsed = (self.finished_at or time.monotonic()) - started
        return self.completed / elapsed if elapsed > 0 else None

    @property
    def eta(self) -> float | None:
        if not self.show_eta or self.completed >= self.total:
            return None
        if self.estimate is not None:
            # Counts down between updates, as the rate-based estimate does while an item runs.
            return max(self.estimate - (time.monotonic() - self.estimated_at), 0.0)
        rate = self.rate
        if rate is None:
            return None
        return max(self.total - self.completed, 0) / rate


class _FrameSpinner:
    def __init__(self, name: str) -> None:
        self.name = name

    def __rich__(self) -> Text:
        frames = SPINNER_FRAMES[self.name]
        index = int(time.monotonic() * 1000 / SPINNER_INTERVAL_MS) % len(frames)
        return Text(frames[index], style=TWITTER_BLUE)


class _ResponsivePipeline:
    def __init__(self, pipeline: RenderableType, issues: RenderableType) -> None:
        self.pipeline = pipeline
        self.issues = issues

    def __rich_console__(self, console: Console, options: ConsoleOptions) -> RenderResult:
        if options.max_width >= 104:
            sidebar_width = min(42, max(34, options.max_width // 3))
            layout = Table.grid(expand=True, padding=(0, 2))
            layout.add_column(ratio=1)
            layout.add_column(width=sidebar_width)
            layout.add_row(self.pipeline, self.issues)
            yield layout
            return
        yield self.pipeline
        yield Text()
        yield self.issues


class _CapturedPipelineConsole:
    """Small Console-compatible sink for legacy workers inside a live pipeline."""

    def __init__(self, reporter: PipelineReporter, step_key: str) -> None:
        self.reporter = reporter
        self.step_key = step_key
        self.file = reporter.console.file
        self.is_terminal = False

    def print(self, *objects, **kwargs) -> None:
        buffer = StringIO()
        capture = Console(file=buffer, force_terminal=False, color_system=None, width=160)
        capture.print(*objects, **kwargs)
        message = _clean_line(buffer.getvalue())
        if not message:
            return
        style_tokens: list[str] = []
        for item in objects:
            style = getattr(item, "style", None)
            if style:
                style_tokens.append(str(style))
            for span in getattr(item, "spans", ()):
                style_tokens.append(str(span.style))
        raw = " ".join(map(str, objects)).lower()
        styles = " ".join(style_tokens).lower()
        if "[red]" in raw or "red" in styles or "error" in raw or "failed" in raw:
            self.reporter.issue(
                message,
                level="error",
                dedupe_key=f"{self.step_key}:captured-error",
            )
        elif "[yellow]" in raw or "yellow" in styles or "warning" in raw or "retry" in raw:
            self.reporter.issue(
                message,
                dedupe_key=f"{self.step_key}:captured-warning",
            )
        elif self.step_key in self.reporter._step_by_key:
            self.reporter.status(self.step_key, message, important=True)


@dataclass(slots=True)
class PipelineReporter:
    """Render one live pipeline or emit bounded plain records for a whole command."""

    active: ClassVar[bool] = True

    console: Console
    title: str
    spinner_name: str | None = None
    interactive: bool | None = None
    log_interval_seconds: float = 30.0
    state_path: Path | None = None
    steps: list[PipelineStep] = field(default_factory=list, init=False)
    issues: list[PipelineIssue] = field(default_factory=list, init=False)
    _step_by_key: dict[str, PipelineStep] = field(default_factory=dict, init=False)
    _issue_by_key: dict[str, PipelineIssue] = field(default_factory=dict, init=False)
    _live: Live | None = field(default=None, init=False)
    _token: Token[PipelineReporter | NullPipeline] | None = field(default=None, init=False)
    _finished: bool = field(default=False, init=False)
    _outcome: Outcome | None = field(default=None, init=False)
    _final_summary: str = field(default="", init=False)
    _started_at: float | None = field(default=None, init=False)
    _finished_at: float | None = field(default=None, init=False)
    _started_at_unix: float | None = field(default=None, init=False)
    _finished_at_unix: float | None = field(default=None, init=False)
    _run_writer: Any | None = field(default=None, init=False)
    _command_lock: Any | None = field(default=None, init=False)
    _process_identity: ProcessIdentity | None = field(default=None, init=False)

    def __post_init__(self) -> None:
        if self.spinner_name is None:
            self.spinner_name = random.choice(tuple(SPINNER_FRAMES))
        if self.spinner_name not in SPINNER_FRAMES:
            raise ValueError(f"Unknown spinner '{self.spinner_name}'.")
        service_environment = any(os.environ.get(name) for name in _SERVICE_ENV_VARS)
        if self.interactive is None:
            self.interactive = self.console.is_terminal and not service_environment

    @property
    def run_id(self) -> str | None:
        """Return the durable activity-run identifier when history is active."""
        return str(self._run_writer.run_id) if self._run_writer is not None else None

    def __enter__(self) -> PipelineReporter:
        # Outside the cleanup below: the status file belongs to whoever holds this lock, so a
        # reporter that lost it must not publish its failure over the running command's state.
        if self.state_path is not None:
            from tweetnook.core.locking import ProcessLock

            command_lock = ProcessLock(
                self.state_path.with_name(COMMAND_LOCK_FILENAME),
                conflict_message=(
                    "Another tweetnook command is already running. Wait for it to finish "
                    "before starting sync, import, or enrichment work."
                ),
            )
            command_lock.acquire()
            self._command_lock = command_lock
        try:
            self._started_at = time.monotonic()
            self._started_at_unix = time.time()
            self._process_identity = process_identity(os.getpid())
            if self.state_path is not None:
                try:
                    from tweetnook.jobs.activity_history import ActivityRunWriter

                    self._run_writer = ActivityRunWriter(self.state_path, self.title)
                    self._run_writer.start(pid=os.getpid(), started_at=self._started_at_unix)
                except (OSError, ValueError):
                    self._run_writer = None
            self._token = _CURRENT_PIPELINE.set(self)
            if self.interactive:
                self._record_history("command", "start", self._environment())
                self._live = Live(
                    self,
                    console=self.console,
                    refresh_per_second=20,
                    transient=False,
                )
                self._live.start(refresh=True)
            else:
                self._log("command", "start", self._environment())
            self._log_command_line()
            return self
        except BaseException as error:
            # Python does not call __exit__ when __enter__ fails.
            with suppress(Exception):
                self.__exit__(type(error), error, error.__traceback__)
            raise

    def __exit__(self, exc_type, exc, _traceback) -> None:
        try:
            if exc is not None:
                active = self.active_step
                stopped = isinstance(exc, KeyboardInterrupt)
                message = (
                    "Stopped by user"
                    if stopped
                    else (_clean_line(str(exc)) or exc.__class__.__name__)
                )
                if is_storage_exhausted(exc):
                    message = STORAGE_RECOVERY
                if not stopped:
                    with suppress(Exception):
                        self.record_error(exc)
                if active is not None and active.state == "active":
                    self.fail_step(active.key, message)
                self.issue(
                    message,
                    level="error",
                    dedupe_key="command:failure",
                    step=active.key if active is not None else None,
                )
                self.finish(message, success=False, stopped=stopped)
            elif not self._finished:
                self.finish(success=True)
        finally:
            if self._live is not None:
                with suppress(Exception):
                    self._live.stop()
                self._live = None
            if self._token is not None:
                with suppress(Exception):
                    _CURRENT_PIPELINE.reset(self._token)
                self._token = None
            if self._command_lock is not None:
                with suppress(Exception):
                    self._command_lock.release()
                self._command_lock = None

    @property
    def active_step(self) -> PipelineStep | None:
        return next((step for step in self.steps if step.state == "active"), None)

    @property
    def has_final_note(self) -> bool:
        return bool(self._final_summary)

    @property
    def elapsed(self) -> float:
        if self._started_at is None:
            return 0.0
        return max((self._finished_at or time.monotonic()) - self._started_at, 0.0)

    def add_step(
        self,
        key: str,
        title: str,
        *,
        total: int,
        unit: str,
        detail: str = "",
        rate_unit: str | None = None,
        show_rate: bool = True,
        show_eta: bool = True,
        show_progress: bool = True,
    ) -> PipelineStep:
        if key in self._step_by_key:
            step = self._step_by_key[key]
            step.total = max(total, 1)
            step.unit = unit
            step.detail = detail or step.detail
            step.show_progress = show_progress
            return step
        step = PipelineStep(
            key=key,
            title=title,
            total=max(total, 1),
            unit=unit,
            detail=detail,
            rate_unit=rate_unit,
            show_rate=show_rate,
            show_eta=show_eta,
            show_progress=show_progress,
        )
        self.steps.append(step)
        self._step_by_key[key] = step
        self._refresh()
        return step

    def has_step(self, key: str) -> bool:
        return key in self._step_by_key

    def step_state(self, key: str) -> StepState | None:
        step = self._step_by_key.get(key)
        return step.state if step is not None else None

    def capture_console(self, step_key: str) -> _CapturedPipelineConsole:
        return _CapturedPipelineConsole(self, step_key)

    def start_step(
        self,
        key: str,
        *,
        activity: str,
        counters: str = "",
        detail: str | None = None,
    ) -> None:
        step = self._step_by_key[key]
        active = self.active_step
        if active is not None and active is not step and active.state == "active":
            raise RuntimeError(f"Pipeline step '{active.key}' is still active.")
        step.state = "active"
        step.activity = activity
        step.counters = counters
        if detail is not None:
            step.detail = detail
        if step.started_at is None:
            step.started_at = time.monotonic()
        if step.completed <= 0:
            step.work_started_at = time.monotonic()
        fields = [activity]
        if step.show_progress and step.total > 0:
            fields.append(f"total={step.total:,} {step.unit}")
        if step.detail:
            fields.append(step.detail)
        if self.interactive:
            self._record_history(step.title, "start", " · ".join(fields))
        else:
            self._log(step.title, "start", " · ".join(fields))
        self._refresh()

    def update_step(
        self,
        key: str,
        *,
        completed: int | None = None,
        total: int | None = None,
        activity: str | None = None,
        counters: str | None = None,
        detail: str | None = None,
        metrics: dict[str, int] | None = None,
        estimate: float | None = None,
        important: bool = False,
    ) -> None:
        """estimate is the seconds left, from a step that predicts its own better than the
        average rate can; once given, it replaces the rate-based estimate."""
        step = self._step_by_key[key]
        if step.state == "pending":
            self.start_step(
                key,
                activity=activity or step.activity or f"Processing {step.title.lower()}",
                counters=counters or "",
                detail=detail,
            )
        if total is not None:
            step.total = max(total, 1)
        if completed is not None:
            completed = max(min(completed, step.total), 0)
            if completed != step.completed:
                step.completed = completed
                step.progress_at = time.time()
        if activity is not None:
            step.activity = activity
        if counters is not None:
            step.counters = counters
        if detail is not None:
            step.detail = detail
        if metrics is not None:
            step.metrics = {name: max(int(value), 0) for name, value in metrics.items()}
        if estimate is not None:
            step.estimate = max(estimate, 0.0)
            step.estimated_at = time.monotonic()
        if self._should_log_progress(step, important=important):
            fields = (
                [f"{step.completed:,}/{step.total:,} {step.unit}"] if step.show_progress else []
            )
            # Progress can be logged as an item starts, so the activity names what the
            # step is working on if it then hangs.
            fields.extend(part for part in (step.counters, step.activity) if part)
            if self.interactive:
                self._record_history(step.title, "progress", " · ".join(fields))
            else:
                self._log(step.title, "progress", " · ".join(fields))
        self._refresh()

    def status(self, key: str, message: str, *, important: bool = False) -> None:
        step = self._step_by_key[key]
        step.activity = message
        if important:
            if self.interactive:
                self._record_history(step.title, "status", message)
            else:
                self._log(step.title, "status", message)
        self._refresh()

    def detail(self, scope: str, message: str) -> None:
        """Emit an explicit diagnostic without placing it in the issues panel."""

        if self.interactive and self._live is not None:
            self._record_history(scope, "detail", message)
            self._live.console.print(
                " | ".join((self.title, scope, "detail", _clean_line(message))),
                markup=False,
                highlight=False,
                soft_wrap=True,
            )
        else:
            self._log(scope, "detail", message)

    def issue(
        self,
        message: str,
        *,
        level: IssueLevel = "warning",
        dedupe_key: str | None = None,
        step: str | None = None,
    ) -> None:
        message = _clean_line(message)
        key = dedupe_key or f"{level}:{message}"
        issue = self._issue_by_key.get(key)
        if issue is None:
            active = self.active_step
            owner = step if step is not None else (active.key if active is not None else None)
            issue = PipelineIssue(level=level, message=message, step=owner)
            self._issue_by_key[key] = issue
            self.issues.append(issue)
        else:
            issue.count += 1
            issue.latest = message
        suffix = "" if issue.count == 1 else f" · occurrences={issue.count}"
        if issue.count <= 3 or issue.count == 10 or issue.count % 25 == 0:
            if self.interactive:
                self._record_history("issue", level, message + suffix)
            else:
                self._log("issue", level, message + suffix)
        elif issue.count <= FULL_LOG_ISSUE_LIMIT:
            self._record_full("issue", level, f"{level.upper()}: {message}{suffix}")
        elif issue.count == FULL_LOG_ISSUE_LIMIT + 1:
            self._record_full(
                "issue",
                level,
                f"{level.upper()}: later occurrences are only counted · {message}{suffix}",
            )
        self._refresh()

    def record_error(self, exc: BaseException) -> None:
        """Log what a caught error carries beyond its message.

        The run log gets X's answer for an API error. The full log also gets the traceback
        and its causes, which a handled error's message never shows.
        """

        api_error = next(
            (item for item in _exception_chain(exc) if isinstance(item, APIResponseError)), None
        )
        if api_error is not None and (api_error.operation or api_error.response_excerpt):
            fields = [f"HTTP {api_error.status_code}"]
            fields.extend(
                part for part in (api_error.operation, api_error.response_excerpt) if part
            )
            self.detail("X response", " · ".join(fields))
        trace = "".join(traceback.format_exception(exc)).rstrip()
        self._record_full("traceback", "detail", f"Traceback for {type(exc).__name__}:\n{trace}")

    def complete_step(
        self,
        key: str,
        summary: str,
        *,
        counters: str | None = None,
        metrics: dict[str, int] | None = None,
    ) -> None:
        step = self._step_by_key[key]
        step.state = "complete"
        step.completed = step.total
        step.summary = summary
        if counters is not None:
            step.counters = counters
        if metrics is not None:
            step.metrics = {name: max(int(value), 0) for name, value in metrics.items()}
        step.finished_at = time.monotonic()
        fields = [summary, f"elapsed {_format_duration(step.elapsed)}"]
        if self.interactive:
            self._record_history(step.title, "complete", " · ".join(fields))
        else:
            self._log(step.title, "complete", " · ".join(fields))
        self._refresh()

    def revise_step(self, key: str, summary: str) -> None:
        """Replace a finished step's summary and counters after a later correction."""

        step = self._step_by_key[key]
        step.summary = summary
        step.counters = summary
        self._refresh()

    def skip_step(self, key: str, reason: str) -> None:
        """Resolve a planned step that has no work without treating it as success work."""

        step = self._step_by_key[key]
        if step.state in {"complete", "skipped", "failed"}:
            return
        step.state = "skipped"
        step.completed = 0
        clean_reason = _clean_line(reason).rstrip(".")
        step.reason = clean_reason
        step.summary = f"skipped due to {clean_reason}"
        if step.started_at is not None:
            step.finished_at = time.monotonic()
        if self.interactive:
            self._record_history(step.title, "skipped", step.summary)
        else:
            self._log(step.title, "skipped", step.summary)
        self._refresh()

    def fail_step(
        self,
        key: str,
        message: str,
        *,
        metrics: dict[str, int] | None = None,
        reason: str | None = None,
        paused: bool = False,
        recoverable: bool = False,
    ) -> None:
        step = self._step_by_key[key]
        step.state = "failed"
        step.summary = message
        step.reason = _clean_line(reason if reason is not None else message)
        step.paused = paused
        step.recoverable = recoverable or paused
        if metrics is not None:
            step.metrics = {name: max(int(value), 0) for name, value in metrics.items()}
        step.finished_at = time.monotonic()
        if self.interactive:
            self._record_history(step.title, "failed", message)
        else:
            self._log(step.title, "failed", message)
        self._refresh()

    def finish(self, summary: str = "", *, success: bool = True, stopped: bool = False) -> None:
        """The one terminal transition: no step stays open and the outcome is decided here."""
        if self._finished:
            return
        self._finished_at = time.monotonic()
        self._finished_at_unix = time.time()
        if success and any(step.state == "failed" and not step.recoverable for step in self.steps):
            success = False
            summary = (
                "Some selected stages did not finish. Saved progress is preserved. "
                "Review Activity and resume."
            )
        if summary:
            self._final_summary = summary
        pending_reason = (
            "an earlier failure stopped the command"
            if not success
            else "no work being found for this run"
        )
        for step in self.steps:
            if step.state == "pending":
                self.skip_step(step.key, pending_reason)
            elif step.state == "active" and success:
                # Keeps its progress: finishing the command doesn't mean every item was reached.
                step.state = "complete"
                step.finished_at = self._finished_at
            elif step.state == "active":
                self.fail_step(step.key, self._final_summary or pending_reason)
        # Resolving the steps above publishes snapshots, and a snapshot that isn't running is read
        # as the run's result. The run only stops running here, once its outcome exists.
        self._outcome = self._terminal_outcome(success=success, stopped=stopped)
        self._finished = True
        if self.interactive:
            self._record_history(
                "command",
                "complete" if success else "failed",
                self._final_summary,
            )
        else:
            self._log(
                "command",
                "complete" if success else "failed",
                self._final_summary,
            )
        self._refresh()

    def _terminal_outcome(self, *, success: bool, stopped: bool) -> Outcome:
        if stopped:
            return Outcome.STOPPED
        if not success:
            finished_some = any(step.state == "complete" for step in self.steps)
            return Outcome.PARTIAL if finished_some else Outcome.FAILED
        if any(step.paused for step in self.steps):
            return Outcome.PAUSED
        if self.steps and all(step.state == "skipped" for step in self.steps):
            return Outcome.NO_WORK
        return Outcome.SUCCEEDED

    def final_note(self, summary: str) -> None:
        """Set a useful command-level note without ending the lifecycle."""

        self._final_summary = _clean_line(summary)
        self._refresh()

    def _should_log_progress(self, step: PipelineStep, *, important: bool) -> bool:
        now = time.monotonic()
        if important:
            step.last_log_at = now
            return True
        percent = step.completed / step.total if step.total else 1.0
        bucket = min(int(percent * 10), 10)
        should_log = (
            step.last_log_bucket < 0
            or bucket > step.last_log_bucket
            or now - step.last_log_at >= self.log_interval_seconds
        )
        if should_log:
            step.last_log_bucket = bucket
            step.last_log_at = now
        return should_log

    def _format_log_line(self, scope: str, event: str, message: str = "") -> tuple[str, str]:
        clean_message = _clean_line(message)
        if scope == "command":
            if event == "start":
                line = f"{self.title}: started"
                if clean_message:
                    line += f" · {clean_message}"
            elif event == "detail":
                line = f"{self.title}: command · {clean_message}"
            else:
                line = f"{self.title}: {event} · elapsed {_format_duration(self.elapsed)}"
                if clean_message:
                    line += f" · {clean_message}"
        elif scope == "issue":
            line = f"{event.upper()}: {clean_message}"
        else:
            event_label = {
                "start": "starting",
                "complete": "complete",
                "failed": "failed",
                "skipped": "skipped",
                "progress": "progress",
                "status": "status",
                "detail": "detail",
            }.get(event, event)
            if event == "skipped" and clean_message.startswith("skipped "):
                line = f"{scope}: {clean_message}"
            else:
                line = f"{scope}: {event_label}"
            if clean_message and not (event == "skipped" and clean_message.startswith("skipped ")):
                line += f" · {clean_message}"
        return clean_message, line

    def _record_history(self, scope: str, event: str, message: str = "") -> str:
        clean_message, line = self._format_log_line(scope, event, message)
        if self._run_writer is not None:
            self._run_writer.append(
                scope=scope,
                event=event,
                message=clean_message,
                line=line,
            )
        return line

    def _record_full(self, scope: str, event: str, line: str) -> None:
        """Keep a line only in the run's full log, which the console and run log leave out."""

        if self._run_writer is not None:
            self._run_writer.append(
                scope=scope, event=event, message=line, line=line, full_only=True
            )

    def _environment(self) -> str:
        origin = self._run_writer.origin if self._run_writer is not None else "cli"
        return (
            f"TweetNook {__version__} · Python {platform.python_version()} · "
            f"{platform.system()} {platform.release()} · {origin} · pid {os.getpid()}"
        )

    def _log_command_line(self) -> None:
        from tweetnook.jobs.activity_history import sanitized_argv

        argv = sanitized_argv()
        if argv:
            # Managed workers run as `python -m tweetnook`, whose argv[0] is a full path.
            name = Path(argv[0]).name
            argv[0] = "tweetnook" if name in {"__main__.py", "tweetnook"} else name
        if self.interactive:
            self._record_history("command", "detail", shlex.join(argv))
        else:
            self._log("command", "detail", shlex.join(argv))

    def _log(self, scope: str, event: str, message: str = "") -> None:
        line = self._record_history(scope, event, message)
        try:
            self.console.print(line, markup=False, highlight=False, soft_wrap=True)
        except OSError:
            # A full worker console log must not prevent terminal snapshots.
            pass

    def _refresh(self) -> None:
        snapshot = self._state_snapshot()
        self._write_state_snapshot(snapshot)
        if self._run_writer is not None:
            self._run_writer.snapshot(snapshot)
        if self._live is not None:
            try:
                self._live.update(self, refresh=True)
            except OSError:
                pass

    def _state_snapshot(self) -> dict[str, object]:
        active = self.active_step
        return {
            "version": 1,
            "run_id": self._run_writer.run_id if self._run_writer is not None else None,
            "origin": self._run_writer.origin if self._run_writer is not None else "cli",
            "pid": os.getpid(),
            "title": self.title,
            "running": self._started_at is not None and not self._finished,
            "success": self._outcome.ok if self._outcome is not None else None,
            "outcome": self._outcome,
            "stopped": self._outcome is Outcome.STOPPED,
            "summary": self._final_summary,
            "started_at": self._started_at_unix,
            "completed_at": self._finished_at_unix,
            "updated_at": time.time(),
            "elapsed_seconds": self.elapsed,
            "active_step": active.key if active is not None else None,
            "steps": [
                {
                    "key": step.key,
                    "title": step.title,
                    "state": step.state,
                    "completed": step.completed,
                    "total": step.total,
                    "unit": step.unit,
                    "activity": step.activity,
                    "counters": step.counters,
                    "detail": step.detail,
                    "summary": step.summary,
                    "reason": step.reason,
                    "paused": step.paused,
                    "recoverable": step.recoverable,
                    "metrics": step.metrics,
                    "elapsed_seconds": step.elapsed,
                    "rate": step.rate,
                    "rate_unit": step.rate_unit or f"{step.unit}/s",
                    "eta_seconds": step.eta,
                    "progress_at": step.progress_at,
                    "show_progress": step.show_progress,
                }
                for step in self.steps
            ],
            "issues": [
                {
                    "level": issue.level,
                    "message": issue.message,
                    "count": issue.count,
                    "latest": issue.latest,
                    "step": issue.step,
                }
                for issue in self.issues
            ],
        }

    def _write_state_snapshot(self, snapshot: dict[str, object] | None = None) -> None:
        if self.state_path is None or self._started_at is None:
            return
        snapshot = dict(snapshot or self._state_snapshot())
        snapshot["process_identity"] = (
            self._process_identity.record() if self._process_identity is not None else None
        )
        try:
            atomic_write_text(
                self.state_path,
                json.dumps(snapshot, separators=(",", ":")),
                # Rewritten on every progress update and only ever describes the live command.
                fsync=False,
                follow_umask=True,
            )
        except OSError:
            # Status publishing must never break the underlying archive command.
            pass

    def _progress_renderable(self, step: PipelineStep) -> RenderableType:
        progress = Table.grid(expand=True, padding=(0, 1))
        progress.add_column(ratio=1)
        progress.add_column(justify="right", no_wrap=True)
        percent = step.completed / step.total * 100 if step.total else 100.0
        progress.add_row(
            ProgressBar(
                total=max(step.total, 1),
                completed=min(step.completed, step.total),
                style="grey23",
                complete_style=TWITTER_BLUE,
                finished_style=TWITTER_BLUE,
            ),
            f"{step.completed:,}/{step.total:,} {step.unit} · {percent:.1f}%",
        )

        detail = Table.grid(expand=True, padding=(0, 1))
        detail.add_column(ratio=1, overflow="fold")
        detail.add_column(justify="right", no_wrap=True)
        rate_parts: list[str] = []
        rate = step.rate
        if rate is not None:
            rate_parts.append(f"{rate:.2f} {step.rate_unit or f'{step.unit}/s'}")
        eta = step.eta
        if eta is not None:
            rate_parts.append(f"ETA ~{_format_duration(eta)}")
        detail.add_row(Text(step.detail, style="dim"), Text(" · ".join(rate_parts), style="dim"))
        return Group(progress, detail)

    def _issues_panel(self) -> Panel:
        if not self.issues:
            body: RenderableType = Text("No issues.", style="dim")
            border_style = "grey42"
        else:
            rows = Table.grid(expand=True, padding=(0, 1))
            rows.add_column(width=1, no_wrap=True)
            rows.add_column(ratio=1, overflow="fold")
            for issue in self.issues[-4:]:
                color = "red" if issue.level == "error" else "yellow"
                message = issue.message
                if issue.count > 1:
                    message += f" ({issue.count} occurrences"
                    if issue.latest and issue.latest != issue.message:
                        message += f"; latest: {issue.latest}"
                    message += ")"
                rows.add_row(Text("!", style=color), Text(message, style=color))
            hidden = len(self.issues) - 4
            if hidden > 0:
                rows.add_row("", Text(f"+{hidden} earlier issue groups", style="dim"))
            body = rows
            border_style = "yellow"
        issue_count = sum(issue.count for issue in self.issues)
        label = "issue" if issue_count == 1 else "issues"
        return Panel(
            body,
            title="[bold]Issues[/bold]",
            subtitle=f"[dim]{issue_count} {label}[/dim]",
            border_style=border_style,
            box=box.ROUNDED,
            padding=(0, 1),
        )

    def __rich__(self) -> RenderableType:
        header = Table.grid(expand=True)
        header.add_column(ratio=1)
        header.add_column(justify="right", no_wrap=True)
        active = self.active_step
        succeeded = self._outcome is not None and self._outcome.ok
        if self._finished:
            status = "complete" if succeeded else "failed"
            status_style = "green" if succeeded else "red"
        elif active is not None:
            active_index = self.steps.index(active) + 1
            status = f"step {active_index}/{len(self.steps)}"
            status_style = "dim"
        else:
            status = "preparing"
            status_style = "dim"
        status = f"{status} · elapsed {_format_duration(self.elapsed)}"
        header.add_row(Text(self.title, style="bold"), Text(status, style=status_style))

        steps = Table.grid(expand=True, padding=(0, 1))
        spinner_width = max(
            cell_len(frame) for frame in SPINNER_FRAMES[self.spinner_name or "wave"]
        )
        steps.add_column(width=spinner_width, no_wrap=True)
        steps.add_column(width=15, no_wrap=True)
        steps.add_column(ratio=1, overflow="ellipsis")
        steps.add_column(justify="right", no_wrap=True)
        for step in self.steps:
            if step.state == "complete":
                steps.add_row(
                    Text("✓", style="green"),
                    step.title,
                    Text(step.summary, style="dim"),
                    Text(_format_duration(step.elapsed), style="dim"),
                )
            elif step.state == "skipped":
                steps.add_row(
                    Text("─", style="grey50"),
                    Text(step.title, style="grey50"),
                    Text(step.summary, style="grey50"),
                    "",
                )
            elif step.state == "failed":
                elapsed = _format_duration(step.elapsed) if step.started_at is not None else ""
                steps.add_row(
                    Text("!", style="red"),
                    step.title,
                    Text(step.summary, style="red"),
                    Text(elapsed, style="red"),
                )
            elif step.state == "active":
                steps.add_row(
                    _FrameSpinner(self.spinner_name or "wave"),
                    Text(step.title, style=f"bold {TWITTER_BLUE}"),
                    Text(step.activity),
                    "",
                )
                if step.counters:
                    steps.add_row("", "", Text(step.counters, style="dim"), "")
                if step.show_progress:
                    steps.add_row("", "", self._progress_renderable(step), "")
                elif step.detail:
                    steps.add_row("", "", Text(step.detail, style="dim"), "")
            else:
                steps.add_row(Text("·", style="grey50"), Text(step.title, style="grey50"), "", "")

        parts: list[RenderableType] = [header, Text(), steps]
        if self._finished and self._final_summary:
            style = "green" if succeeded else "red"
            parts.extend((Text(), Text(self._final_summary, style=style)))
        return _ResponsivePipeline(Group(*parts), self._issues_panel())
