"""Tags, authors, jobs, runs and status in the public API."""

from __future__ import annotations

from typing import Any

from pydantic import Field

from tweetnook.web.schemas.common import ApiModel, OpenModel


class TagCount(ApiModel):
    tag: str
    count: int = Field(description="Posts carrying the tag.")


class TagList(ApiModel):
    tags: list[TagCount] = Field(description="Most-used first.")


class AuthorMatch(ApiModel):
    id: str | None
    username: str | None
    display_name: str | None


class AuthorList(ApiModel):
    authors: list[AuthorMatch]


class ProfileSnapshot(ApiModel):
    display_name: str | None
    username: str | None
    description: str
    followers_count: int
    following_count: int
    fetched_at: str | None = Field(description="When this state was captured.")


class AuthorProfile(ApiModel):
    author_id: str | None = Field(description="Null when the handle matches no saved post.")
    snapshots: list[ProfileSnapshot] = Field(description="Distinct states, newest capture first.")


class About(ApiModel):
    version: str = Field(description="TweetNook's version, or `unknown` in a source checkout.")
    python: str
    archiving_since: str | None


class ActivitySnapshot(OpenModel):
    """A run's progress, as its worker last reported it."""

    run_id: str | None = None
    title: str | None = None
    origin: str | None = Field(None, description="`web`, `schedule` or `cli`.")
    running: bool | None = None
    success: bool | None = None
    outcome: str | None = None
    stopped: bool | None = None
    summary: str | None = None
    started_at: float | None = None
    updated_at: float | None = None
    completed_at: float | None = None
    elapsed_seconds: float | None = None
    active_step: str | None = None
    steps: list[dict[str, Any]] | None = None
    issues: list[dict[str, Any]] | None = None


class ArchiveState(ApiModel):
    state: str = Field(
        description="`none` before an archive exists, `initializing` while Setup creates or "
        "imports it, `ready`, or `error` when it can't be opened."
    )
    last_synced_at: str | None = Field(description="When a sync last saved a page.")
    pending_enrichment: int | None = Field(
        description="Saved posts whose details haven't been fetched yet. Null until the "
        "archive is ready; counted again when a job starts or ends, and every 30 seconds "
        "while one runs."
    )


class QueuedJob(ApiModel):
    job: str = Field(description="The job's key, as in `/jobs`.")
    origin: str | None = Field(description="`web` or `schedule`.")
    queued_at: str | None


class ScheduleState(ApiModel):
    enabled: bool
    next_run_at: str | None = Field(description="Null when off, or while it is being worked out.")


class Status(ApiModel):
    archive: ArchiveState
    run: ActivitySnapshot | None = Field(description="The running job's progress.")
    last_run: ActivitySnapshot | None = Field(
        description="The last finished job's result while nothing runs; null while a job runs."
    )
    queue: list[QueuedJob] = Field(description="Jobs waiting behind the running one, in order.")
    schedule: ScheduleState


class StopResult(ApiModel):
    stopping: bool
    run_id: str | None


class Run(OpenModel):
    run_id: str
    title: str | None = None
    command: list[str] | None = Field(None, description="Arguments, secrets redacted.")
    origin: str | None = None
    status: str | None = Field(
        None, description="`starting`, `running`, `completed`, `failed`, `stopped`, ..."
    )
    success: bool | None = None
    outcome: str | None = None
    started_at: float | None = None
    completed_at: float | None = None
    pid: int | None = None
    exit_code: int | None = None
    summary: str | None = None


class RunList(ApiModel):
    runs: list[Run] = Field(description="Newest first.")


class RunDetail(Run):
    snapshot: ActivitySnapshot | None = None


class RunSummary(ApiModel):
    run_id: str | None
    title: str | None
    origin: str | None
    status: str | None
    success: bool | None
    started_at: float | None
    completed_at: float | None
    summary: str | None


class NextRun(ApiModel):
    at: float | None
    label: str | None = Field(description="Shown instead of a time: `Off`, `With sync`.")


class QueuePlace(ApiModel):
    position: int | None
    retry_at: float | None
    removable: bool


class Job(ApiModel):
    key: str = Field(description="Used in `/jobs/{key}/run`.")
    name: str
    description: str
    command: str = Field(description="The CLI command the job runs.")
    scheduled: bool
    state: str = Field(
        description="`never`, `ok`, `failed`, `queued`, `running` or `in_sync` (running as a "
        "step of a sync)."
    )
    available: bool
    unavailable_reason: str | None
    last: RunSummary | None
    last_snapshot: ActivitySnapshot | None
    next: NextRun
    queue: QueuePlace | None
    options: list[dict[str, Any]] = Field(description="The options `run` accepts.")
    defaults: dict[str, Any]


class RunningJob(ApiModel):
    key: str
    run_id: str | None
    origin: str | None
    started_at: float | None


class StagedArchive(ApiModel):
    uploaded: bool
    filename: str | None
    size: int | None


class JobList(ApiModel):
    jobs: list[Job]
    running: RunningJob | None
    runs_this_week: int
    now: float
    archive: StagedArchive = Field(description="An X archive Setup uploaded for import.")


class JobStarted(ApiModel):
    started: bool
    kind: str
    command: str
    run_id: str | None = Field(None, description="When it started.")
    pid: int | None = None
    queued: bool | None = Field(None, description="When it waits behind the running job.")
    position: int | None = None


class Unqueued(ApiModel):
    removed: bool
    key: str
