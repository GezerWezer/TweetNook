"""Tags, authors, runs and status in the public API."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import Field

from tweetnook.jobs.outcome import Outcome
from tweetnook.jobs.pipeline import IssueLevel, StepState
from tweetnook.web.schemas.common import ApiModel, Time


class TagCount(ApiModel):
    """A tag and how many posts currently carry it."""

    tag: str = Field(description="Tag name as stored.")
    count: int = Field(description="Number of posts carrying this tag.")


class TagList(ApiModel):
    """A page of tags returned by `GET /api/v1/tags`."""

    tags: list[TagCount] = Field(description="Tags ordered from most used to least used.")
    next_cursor: str | None = Field(
        description="Pass as `cursor` for the next page; `null` on the final page."
    )


# The badge X shows beside a name: blue for people, gold for businesses, grey for governments.
VerifiedType = Literal["blue", "business", "government"]


class AuthorMatch(ApiModel):
    """Compact author identity returned in author search and facet results."""

    id: str = Field(description="Numeric X user ID.")
    username: str | None = Field(description="Handle without leading `@`.")
    display_name: str | None = Field(description="Display name.")


class AuthorList(ApiModel):
    """Matching authors returned by `GET /api/v1/authors`."""

    authors: list[AuthorMatch] = Field(
        description="Matches ordered with exact handle first, then handles starting with `q`, "
        "then remaining substring matches."
    )


class ProfileSnapshot(ApiModel):
    """A distinct captured state of an author's X profile."""

    display_name: str | None = Field(description="Display name in this snapshot.")
    username: str | None = Field(description="Handle without leading `@` in this snapshot.")
    description: str = Field(description="Profile bio text.")
    followers_count: int = Field(description="Follower count.")
    following_count: int = Field(description="Following count.")
    verified_type: VerifiedType | None = Field(
        description="Verified badge in this snapshot, or `null` for none."
    )
    fetched_at: Time | None = Field(
        description="When this profile state was last captured (ISO 8601 UTC)."
    )


class AuthorProfile(ApiModel):
    """An author and their distinct captured profile snapshots."""

    id: str = Field(description="Numeric X user ID.")
    username: str | None = Field(description="Handle from the author's most recent capture.")
    display_name: str | None = Field(
        description="Display name from the author's most recent capture."
    )
    snapshots_truncated: bool = Field(
        description="`true` when older distinct profile snapshots exceeded `limit`."
    )
    snapshots: list[ProfileSnapshot] = Field(
        description="Distinct profile states, newest capture first. Captures without profile "
        "details (such as official X exports) do not add snapshots."
    )


TIME = "ISO 8601 UTC, to the millisecond"


class RunStep(ApiModel):
    """Progress for a single step within a job run. Text fields (`title`, `unit`, `activity`,
    `counters`, `detail`, `summary`, `rate_unit`) are formatted for display and may change
    wording; use the numeric fields and `metrics` programmatically."""

    key: str = Field(
        description="Step identifier, stable within a job (for example, `sync:likes:head` or "
        "`media`)."
    )
    title: str = Field(default="", description="Human-readable step title (display text).")
    state: StepState = Field(description="Current step lifecycle state.")
    completed: int | float = Field(description="Units of work completed so far.")
    total: int | float | None = Field(
        description="Estimated total units of work, or `null` when unknown."
    )
    unit: str = Field(
        description="Unit label for `completed` and `total`, such as `pages` (display text)."
    )
    activity: str = Field(
        default="", description="Short description of current step activity (display text)."
    )
    counters: str = Field(default="", description="Formatted progress counter text (display text).")
    detail: str = Field(default="", description="Supplemental status line (display text).")
    summary: str = Field(default="", description="Short completion summary (display text).")
    reason: str = Field(
        default="", description="Explanation of why the step failed or was skipped."
    )
    paused: bool = Field(
        description="`true` if the step paused at a limit that the next run will resume from."
    )
    recoverable: bool = Field(
        description="`true` if a failure or pause in this step can be retried on a later run."
    )
    metrics: dict[str, Any] = Field(
        description="Named step counters (such as `downloaded`). Keys vary by step and new keys "
        "may appear."
    )
    elapsed_seconds: float | None = Field(description="Elapsed runtime for this step, in seconds.")
    rate: float | None = Field(description="Current processing throughput per second.")
    rate_unit: str = Field(
        default="", description="Unit label for `rate`, such as `items` (display text)."
    )
    eta_seconds: float | None = Field(
        description="Estimated remaining time in seconds, or `null` when unavailable."
    )
    progress_at: Time | None = Field(
        description="When this step last reported progress (" + TIME + ")."
    )
    show_progress: bool = Field(
        default=True,
        description="Whether `completed` out of `total` represents a meaningful progress bar.",
    )


class RunIssue(ApiModel):
    """A warning or error recorded during a job run."""

    level: IssueLevel = Field(description="Issue severity level.")
    message: str = Field(description="Primary message for this issue.")
    count: int = Field(description="Number of times this issue occurred during the run.")
    latest: str | None = Field(
        description="Message from the most recent occurrence, when it differs from `message`."
    )
    step: str | None = Field(description="`key` of the step that reported the issue, if any.")


class RunProgress(ApiModel):
    """Step-by-step progress and issues for a job run."""

    active_step: str | None = Field(
        description="`key` of the currently running step, or `null` when not running."
    )
    steps: list[RunStep] = Field(description="Steps executed or planned for this run.")
    issues: list[RunIssue] = Field(description="Aggregated warnings and errors from this run.")


RunState = Literal["queued", "running", "succeeded", "failed", "stopped", "interrupted"]


class RunSummary(ApiModel):
    """Summary metadata for a queued, running, or finished job run."""

    run_id: str | None = Field(
        description="Unique run identifier, or `null` only if run history could not be saved."
    )
    job: str | None = Field(
        description="Job key (such as `sync` or `media`), or `null` for commands outside the "
        "standard job catalog (such as Setup's archive migration)."
    )
    command: str | None = Field(
        default=None, description="Equivalent CLI command (for example, `tweetnook sync`)."
    )
    origin: str | None = Field(
        description="How the run was triggered: `web`, `schedule`, or `cli`."
    )
    state: RunState = Field(
        description="Lifecycle state: `queued`, `running`, `succeeded`, `failed`, `stopped`, or "
        "`interrupted` (worker exited without recording a final result). Runs that pause at a "
        "resumable limit finish with state `succeeded` and outcome `paused`."
    )
    outcome: Outcome | None = Field(
        description="Final outcome once finished; `null` while queued, running, or interrupted. "
        "`paused` stopped at a resumable limit, `no_work` found nothing due, and `partial` failed "
        "after completing some work."
    )
    started_at: Time | None = Field(description="When the run started (" + TIME + ").")
    finished_at: Time | None = Field(description="When the run finished (" + TIME + ").")
    summary: str = Field(default="", description="Human-readable run summary (display text).")


class Run(RunSummary):
    """Full job run record including live or final progress."""

    updated_at: Time | None = Field(
        description="When the worker last published a progress update (" + TIME + ")."
    )
    progress: RunProgress = Field(description="Detailed step progress and reported issues.")


class ArchiveState(ApiModel):
    """Readiness and sync state of the local SQLite archive."""

    state: Literal["none", "initializing", "ready", "error"] = Field(
        description="`none` before an archive exists, `initializing` while Setup creates or "
        "imports it, `ready` when open for queries, or `error` if the archive cannot be opened."
    )
    last_synced_at: Time | None = Field(
        description="When a sync job last saved a timeline page (ISO 8601 UTC)."
    )
    pending_enrichment: int | None = Field(
        description="Count of archived posts waiting for detail enrichment. `null` until the "
        "archive is ready; refreshed when jobs start or finish and every 30 seconds while a job "
        "runs."
    )
    empty_filters: list[str] | None = Field(
        description="Search filters nothing in the archive can match yet, such as `tag:` before "
        "any post is tagged or `in:media` before any image text is read. Only filters that depend "
        "on an optional feature or an uncommon post are checked. `null` until the archive is "
        "ready."
    )


class QueuedJob(ApiModel):
    """A job waiting in the server's execution queue."""

    run_id: str | None = Field(
        description="Pre-assigned run ID usable immediately with `GET /api/v1/runs/{run_id}`, "
        "or `null` for a planned job that Setup or the scheduler has not submitted yet."
    )
    job: str = Field(description="Job key, matching the `job` filter on `GET /api/v1/runs`.")
    origin: str | None = Field(
        description="Source that queued the job: `web` (including Setup jobs) or `schedule`."
    )
    position: int | None = Field(
        description="1-based position behind the active job, or `null` for a planned Setup or "
        "scheduled job not yet in the queue."
    )
    queued_at: Time | None = Field(
        description="When the job entered the queue (ISO 8601 UTC); `null` when `position` is "
        "`null`."
    )
    retry_at: Time | None = Field(
        description="Scheduled retry time for a deferred run (ISO 8601 UTC)."
    )
    removable: bool = Field(
        False, description="Whether the web UI allows removing this job from the queue."
    )


class ScheduleState(ApiModel):
    """Automatic sync schedule status."""

    enabled: bool = Field(description="Whether scheduled syncing is turned on.")
    next_run_at: Time | None = Field(
        description="Next scheduled sync time (ISO 8601 UTC), or `null` when disabled or not yet "
        "calculated."
    )


class Status(ApiModel):
    """Live server status returned by `GET /api/v1/status` and `GET /api/v1/events`."""

    archive: ArchiveState = Field(description="Local archive readiness and sync metadata.")
    run: Run | None = Field(description="Currently running job, or `null` when idle.")
    last_run: Run | None = Field(
        description="Most recently finished job while idle; `null` while a job is running."
    )
    queue: list[QueuedJob] = Field(
        description="Jobs waiting behind the active job, in execution order."
    )
    schedule: ScheduleState = Field(description="Automatic sync schedule state.")


class RunList(ApiModel):
    """A page of job run summaries returned by `GET /api/v1/runs`."""

    runs: list[RunSummary] = Field(description="Retained job runs, newest first.")
    next_cursor: str | None = Field(
        description="Pass as `cursor` for the next page; `null` on the final page."
    )
