"""Tags, authors, jobs, runs and status in the public API."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import Field

from tweetnook.jobs.pipeline import IssueLevel, StepState
from tweetnook.web.schemas.common import ApiModel, Time


class TagCount(ApiModel):
    tag: str
    count: int = Field(description="Posts carrying the tag.")


class TagList(ApiModel):
    tags: list[TagCount] = Field(description="Most-used first.")
    next_cursor: str | None = Field(
        description="Pass as `cursor` for the next page; null on the last."
    )


class AuthorMatch(ApiModel):
    id: str = Field(description="The author's X user ID.")
    username: str | None
    display_name: str | None


class AuthorList(ApiModel):
    authors: list[AuthorMatch] = Field(
        description="The exact handle first, then handles starting with `q`, then the rest."
    )


class ProfileSnapshot(ApiModel):
    display_name: str | None
    username: str | None
    description: str
    followers_count: int
    following_count: int
    fetched_at: Time | None = Field(description="When this state was last captured. ISO 8601 UTC.")


class AuthorProfile(ApiModel):
    id: str = Field(description="The author's X user ID.")
    username: str | None = Field(description="The handle on the author's newest capture.")
    display_name: str | None
    snapshots: list[ProfileSnapshot] = Field(
        description="Distinct profile states, newest capture first. Captures without profile "
        "details, such as those from an official X export, add none."
    )


TIME = "ISO 8601 UTC, to the millisecond."


class RunStep(ApiModel):
    """One step of a run. `title`, `activity`, `counters`, `detail`, `summary` and `reason`
    are display-only text, as the CLI shows them; the numbers are the data."""

    key: str = Field(description="Stable within a job, such as `sync:likes:head` or `media`.")
    title: str
    state: StepState
    completed: int | float
    total: int | float | None = Field(description="Null when the amount of work is unknown.")
    unit: str = Field(description="What `completed` counts, such as `pages`. Display-only.")
    activity: str
    counters: str
    detail: str
    summary: str
    reason: str = Field(description="Why the step failed or was skipped.")
    paused: bool = Field(description="Stopped at a limit the next run resumes from.")
    recoverable: bool
    metrics: dict[str, Any] = Field(
        description="Named counts, such as `downloaded`. The names depend on the step, and "
        "new ones may appear."
    )
    elapsed_seconds: float | None
    rate: float | None
    rate_unit: str = Field(description="What `rate` counts per second. Display-only.")
    eta_seconds: float | None
    progress_at: Time | None = Field(description="When the step last made progress. " + TIME)
    show_progress: bool = Field(description="Whether `completed` of `total` is meaningful.")


class RunIssue(ApiModel):
    level: IssueLevel
    message: str
    count: int = Field(description="How many times it happened.")
    latest: str | None = Field(description="The newest occurrence's message, when it differs.")
    step: str | None = Field(description="The step's `key`.")


class RunProgress(ApiModel):
    active_step: str | None = Field(description="The running step's `key`.")
    steps: list[RunStep]
    issues: list[RunIssue]


RunState = Literal["queued", "running", "succeeded", "failed", "stopped", "interrupted"]


class RunSummary(ApiModel):
    run_id: str | None = Field(description="Null only when the run's history couldn't be saved.")
    job: str | None = Field(
        description="The job's `key`, or null for a command outside the jobs list, such as "
        "Setup's archive migration."
    )
    command: str | None = Field(description="The CLI command, such as `tweetnook sync`.")
    origin: str | None = Field(description="`web`, `schedule` or `cli`.")
    state: RunState = Field(
        description="`queued`, `running`, `succeeded`, `failed`, `stopped`, or `interrupted` when "
        "its worker ended without recording a result. A run that stopped at a limit it resumes "
        "from succeeded."
    )
    started_at: Time | None = Field(description=TIME)
    finished_at: Time | None = Field(description=TIME)
    summary: str = Field(description="Display-only.")


class Run(RunSummary):
    updated_at: Time | None = Field(description="When its worker last reported. " + TIME)
    progress: RunProgress


class ArchiveState(ApiModel):
    state: Literal["none", "initializing", "ready", "error"] = Field(
        description="`none` before an archive exists, `initializing` while Setup creates or "
        "imports it, `ready`, or `error` when it can't be opened."
    )
    last_synced_at: Time | None = Field(description="When a sync last saved a page.")
    pending_enrichment: int | None = Field(
        description="Saved posts whose details haven't been fetched yet. Null until the "
        "archive is ready; counted again when a job starts or ends, and every 30 seconds "
        "while one runs."
    )


class QueuedJob(ApiModel):
    """A job waiting to run, the same wherever it appears."""

    run_id: str | None = Field(
        description="Use with GET /runs/{run_id} immediately. Null for a planned job "
        "that Setup or the scheduler has yet to submit."
    )
    job: str = Field(description="The job's key, as in `/jobs`.")
    origin: str | None = Field(description="`web` (including a job Setup starts) or `schedule`.")
    position: int | None = Field(
        description="Its place behind the running job, from 1. Null for a job Setup or the "
        "scheduler will start, which isn't in that line."
    )
    queued_at: Time | None = Field(
        description="When it joined the line. ISO 8601 UTC; null when `position` is."
    )
    retry_at: Time | None = Field(description="When a deferred run is due. ISO 8601 UTC.")
    removable: bool = Field(description="Whether `DELETE /jobs/{key}/queue` can remove it.")


class ScheduleState(ApiModel):
    enabled: bool
    next_run_at: Time | None = Field(description="Null when off, or while it is being worked out.")


class Status(ApiModel):
    archive: ArchiveState
    run: Run | None = Field(description="The running job.")
    last_run: Run | None = Field(
        description="The last finished job's result while nothing runs; null while a job runs."
    )
    queue: list[QueuedJob] = Field(description="Jobs waiting behind the running one, in order.")
    schedule: ScheduleState


class RunList(ApiModel):
    runs: list[RunSummary] = Field(description="Newest first.")
    next_cursor: str | None = Field(
        description="Pass as `cursor` for the next page; null on the last."
    )


class RunAccepted(ApiModel):
    """The run a request acted on, as it stands when the request is accepted."""

    run: RunSummary


class JobChoice(ApiModel):
    value: str
    description: str
    danger: bool = Field(description="This choice deletes or overwrites data.")


class JobOption(ApiModel):
    """An accepted value in RunRequest.options, keyed by the option name."""

    key: str
    kind: str = Field(
        description="boolean, integer, string or choice. Omit unknown kinds to use their defaults."
    )
    description: str
    unit: str | None
    minimum: int | None
    maximum: int | None
    danger: bool = Field(description="This option deletes or overwrites data.")
    disabled_when: list[tuple[str, Any]] = Field(
        description="The option is ignored when any [key, value] pair matches."
    )
    choices: list[JobChoice]
    unavailable: str | None = Field(description="Reason the server ignores this option, if any.")


class Job(ApiModel):
    key: str = Field(description="Used in `/jobs/{key}/run`.")
    name: str
    description: str
    scheduled: bool
    state: Literal[RunState, "in_sync", "never"] = Field(
        description="`running`, `in_sync` (running as a step of a sync) or `queued`; when "
        "idle, its last run's state (`succeeded`, `failed`, `stopped` or `interrupted`), or "
        "`never`."
    )
    available: bool
    unavailable_reason: str | None
    last_run: RunSummary | None
    next_run_at: Time | None = Field(description="Its next scheduled run. ISO 8601 UTC.")
    with_sync: bool = Field(description="Runs as a step of each sync.")
    queue: QueuedJob | None
    options: list[JobOption] = Field(description="The options `run` accepts.")
    defaults: dict[str, Any] = Field(
        description="Each option's value when a run leaves it out, by `key`."
    )


class JobList(ApiModel):
    jobs: list[Job]


class JobRun(ApiModel):
    """Exactly one of the two is set."""

    run: RunSummary | None = Field(description="The run, when the job started; otherwise null.")
    queue: QueuedJob | None = Field(
        description="Its place, when it waits behind the running job; otherwise null."
    )
