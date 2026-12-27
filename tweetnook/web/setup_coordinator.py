"""Coordinate Setup's import (including enrichment/media) → verified-auth first sync."""

from __future__ import annotations

import logging
import threading
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ValidationError

from tweetnook.core.exceptions import ARCHIVE_UPGRADE_NOTICE, ArchiveUpgradeError
from tweetnook.core.fileio import atomic_write_json
from tweetnook.core.utils import utc_now
from tweetnook.jobs.activity_history import latest_finished_snapshot, new_run_id, read_run
from tweetnook.jobs.catalog import JOBS_BY_KEY, command_title
from tweetnook.jobs.context import archive_job
from tweetnook.jobs.outcome import Outcome, finished_cleanly, recorded_outcome
from tweetnook.jobs.steps import ARCHIVE_ENRICH, MEDIA
from tweetnook.jobs.supervisor import JobConflictError
from tweetnook.storage import open_archive_store
from tweetnook.web.notices import TAGGING_RETIRED_NOTICE

logger = logging.getLogger(__name__)


class SetupState(BaseModel):
    version: Literal[1] = 1
    completed: bool = False
    # When the walkthrough finished; installs that finished Setup before this was recorded
    # have none.
    completed_at: str | None = None
    initialization_mode: Literal["import", "migration", "empty"] | None = None
    archive_init_run_id: str | None = None
    initialization_result: Literal["complete", "failed", "interrupted"] | None = None
    archive_previously_ready: bool = False
    # Import's Media result, or a standalone media run persisted by an older version.
    media_run_id: str | None = None
    # The first sync runs as ``import enrich``, which also finishes rows FxTwitter couldn't.
    auto_enrich_requested: bool = False
    auto_enrich_run_id: str | None = None
    auth_verified: bool = False
    auth_skipped: bool = False
    # The first Finish leads to the extras page, the walkthrough's last, uncounted step. Setup
    # stays open there, across reloads, until the user moves past it.
    extras_pending: bool = False
    # Whether the user has moved past the extras page, in the walkthrough or in the one-time
    # update popup. An install that finished Setup before add-ons existed has neither.
    addons_introduced: bool = False
    # Whether the notification that automated tagging is being retired was raised, so one the
    # user cleared doesn't come back at the next start.
    tagging_retirement_announced: bool = False
    # The add-ons whose setup the user finished. Only the agent connections are recorded: OCR
    # has its model and automated tagging its key, but an agent may get through only later, in a
    # new session.
    addons: list[str] = []


# Steps after the local import; stopping in one of them still leaves a usable archive.
_FOLLOWUP_STEPS = {ARCHIVE_ENRICH.key, MEDIA.key}


def staged_archive_info(path: Path) -> dict[str, Any]:
    """Whether Setup holds an uploaded archive waiting to import, with its name and size."""
    try:
        size = path.stat().st_size if path.is_file() else None
    except OSError:  # removed between the check and the stat
        size = None
    return {
        "uploaded": size is not None,
        "filename": path.name if size is not None else None,
        "size": size,
    }


def _saved_before_enrichment(run) -> bool:
    """Whether an import that didn't exit cleanly still saved everything before enrichment.

    Stopped follow-up work leaves the saved archive browsable and waits for manual resume.
    """

    steps = ((run or {}).get("snapshot") or {}).get("steps") or []
    if not any(
        step.get("key") in _FOLLOWUP_STEPS and step.get("state") in {"active", "complete", "failed"}
        for step in steps
    ):
        return False
    return all(
        step.get("state") in {"complete", "skipped"}
        for step in steps
        if step.get("key") not in _FOLLOWUP_STEPS
    )


class SetupCoordinator:
    def __init__(self, paths, state, attach, start_scheduler, notices):
        self.paths = paths
        self.server = state
        self.attach = attach
        self.start_scheduler = start_scheduler
        self.notices = notices
        self.lock = threading.RLock()
        self.archive_upgrade_error: str | None = None
        try:
            self.state = SetupState.model_validate_json(paths.setup_state_file.read_text())
        except FileNotFoundError:
            self.state = SetupState(completed=paths.database_path.is_file())
            self.save()  # Persist before a worker has a chance to create SQLite.
        except (OSError, ValueError, ValidationError):
            self.state = SetupState()
            notices.add(
                "setup-state",
                "Setup needs attention",
                "Setup state could not be read. Review Setup before continuing.",
                action="setup",
            )

    def save(self):
        atomic_write_json(self.paths.setup_state_file, self.state.model_dump())

    def _commit(self, **changes):
        """Record a decision only if it reaches disk, so memory never outlives a failed write."""
        updated = self.state.model_copy(update=changes)
        atomic_write_json(self.paths.setup_state_file, updated.model_dump())
        self.state = updated

    def _save_derived(self):
        """Save state reconciliation worked out from a run; the next start derives it again.

        A status read or a finished job must still report what happened when the disk is full.
        """
        try:
            self.save()
        except OSError:
            logger.exception("Could not save Setup state")

    def _run(self, run_id):
        try:
            return read_run(self.paths.data_dir, run_id) if run_id else None
        except ValueError:
            return None

    def _followup_result(self):
        run = self._run(self.state.auto_enrich_run_id)
        latest = latest_finished_snapshot(
            self.paths.data_dir, titles={JOBS_BY_KEY["sync"].title, JOBS_BY_KEY["enrich"].title}
        )
        initialization = self._run(self.state.archive_init_run_id)
        if (
            latest
            and initialization
            and ((latest.get("started_at") or 0) < (initialization.get("started_at") or 0))
        ):
            latest = None
        if latest and (not run or (latest.get("started_at") or 0) >= (run.get("started_at") or 0)):
            outcome = recorded_outcome(latest)
            return {
                "status": "stopped"
                if outcome is Outcome.STOPPED
                else ("completed" if outcome is not None and outcome.ok else "failed"),
                "success": latest.get("success"),
                "snapshot": latest,
            }
        return run

    def begin(self, mode):
        with self.lock:
            supervisor = self.server["job_supervisor"]
            if self.server.get("shutting_down"):
                raise JobConflictError("The server is stopping.", "server_stopping")
            if mode == "import":
                cli = JOBS_BY_KEY["import"].cli
                args = [*cli, str(self.paths.staged_archive_file), "--defer-followup"]
            else:
                cli = ("migrate",)
                args = list(cli)
            # Persist intent and the exact run ID before spawning; restart cannot lose the chain.
            previous = self.state
            run_id = new_run_id()
            self._commit(
                initialization_mode=mode,
                archive_previously_ready=self.server.get("store") is not None,
                archive_init_run_id=run_id,
                initialization_result=None,
                media_run_id=None,
                auto_enrich_requested=mode == "import",
                auto_enrich_run_id=None,
            )
            try:
                return supervisor.start(
                    kind=mode,
                    cli_args=args,
                    origin="web",
                    title=command_title(cli),
                    run_id=run_id,
                )
            except (JobConflictError, OSError):
                self.state = previous
                # The start failure is what the caller needs; a failed rollback only leaves a
                # saved run ID that the next start reads as an interrupted initialization.
                self._save_derived()
                raise

    def create_empty_archive(self):
        from tweetnook.core.locking import ProcessLock

        with self.lock:
            probe = ProcessLock(self.paths.command_lock_file)
            probe.acquire()
            try:
                if self.server["job_supervisor"].active:
                    raise JobConflictError("Wait for the active command to finish.")
                if self.paths.database_path.exists():
                    raise JobConflictError(
                        "An archive already exists; keep it or retry its import."
                    )
                with archive_job(config=self.server["config"], paths=self.paths, create=True):
                    pass
                self._commit(
                    initialization_mode="empty",
                    initialization_result="complete",
                    archive_init_run_id=None,
                    media_run_id=None,
                    auto_enrich_requested=False,
                )
            finally:
                probe.release()
            self.reconcile()

    def auth_was_verified(self):
        with self.lock:
            self._commit(auth_verified=True, auth_skipped=False)
            self.reconcile()

    def job_completed(self, completion):
        with self.lock:
            if completion.run_id == self.state.archive_init_run_id:
                self._record_initialization(completion.clean, self._run(completion.run_id))
            self.reconcile()

    def _record_initialization(
        self, clean, run, *, failure: Literal["failed", "interrupted"] = "failed"
    ):
        saved = clean or (
            self.state.initialization_mode == "import" and _saved_before_enrichment(run)
        )
        self.state.initialization_result = "complete" if saved else failure
        if self.state.initialization_mode == "import":
            # Media belongs to this run even when it failed or never got to start.
            self.state.media_run_id = self.state.archive_init_run_id
        if not clean:
            self.state.auto_enrich_requested = False
        self._save_derived()

    def _initial_followup_failed(self, run):
        return bool(
            self.state.initialization_mode == "import"
            and self.state.initialization_result == "complete"
            and run
            and run.get("status") in {"failed", "interrupted", "stopped"}
        )

    def _start_first_sync(self, supervisor):
        run_id = new_run_id()
        try:
            self._commit(auto_enrich_requested=False, auto_enrich_run_id=run_id)
        except OSError:
            # Still requested, so the next reconciliation tries again once the disk has room.
            logger.exception("Could not record the first sync")
            return
        try:
            enrich = JOBS_BY_KEY["enrich"]
            supervisor.start(
                kind=enrich.key,
                cli_args=list(enrich.cli),
                origin="web",
                title=enrich.title,
                run_id=run_id,
            )
        except JobConflictError:
            self.state.auto_enrich_requested = True
            self.state.auto_enrich_run_id = None
            self._save_derived()
        except OSError:
            self.notices.add(
                f"enrich-{run_id}",
                "First sync could not start",
                "Run Sync from Jobs to catch up with X.",
            )

    def reconcile(self):
        with self.lock:
            if self.server.get("shutting_down"):
                return
            config = self.server["config"]
            if config.replay.url:
                connected = all(
                    (value or "").strip() for value in (config.auth.auth_token, config.auth.ct0)
                )
                if self.state.auth_verified != connected:
                    self.state.auth_verified = connected
                    self.state.auth_skipped = not connected
                    self._save_derived()
            supervisor = self.server["job_supervisor"]
            run = self._run(self.state.archive_init_run_id)
            init_running = bool(
                self.state.archive_init_run_id
                and supervisor.active_run_id == self.state.archive_init_run_id
            )
            if (
                self.state.archive_init_run_id
                and not init_running
                and self.state.initialization_result is None
            ):
                # A separately surviving worker/command lock wins over stale metadata.
                if supervisor.external_activity_is_running():
                    return
                clean = bool(run) and finished_cleanly(run.get("exit_code"), recorded_outcome(run))
                self._record_initialization(clean, run, failure="interrupted")
            # Every status poll reconciles. Trying again would rewrite the archive on each one, so
            # a failed upgrade waits for the restart its message asks for.
            if self.archive_upgrade_error:
                return
            if self.state.archive_previously_ready or (
                not init_running
                and self.state.initialization_result not in {"failed", "interrupted"}
            ):
                try:
                    if (
                        self.state.initialization_mode == "import"
                        and self.state.initialization_result == "complete"
                        and self.server.get("store") is None
                    ):
                        candidate = open_archive_store(
                            self.paths, create=False, config=self.server["config"]
                        )
                        try:
                            valid = (
                                candidate is not None and candidate.has_completed_archive_import()
                            )
                        finally:
                            if candidate is not None:
                                candidate.close()
                        if not valid:
                            self.state.initialization_result = "failed"
                            self._save_derived()
                    if (
                        self.state.initialization_result != "failed"
                        or self.state.archive_previously_ready
                    ):
                        self.attach()
                except ArchiveUpgradeError as error:
                    logger.error("%s", error, exc_info=error.__cause__ is not None)
                    self.archive_upgrade_error = str(error)
                    # A notice dismissed after an earlier failure must still appear for this one.
                    self.notices.remove(ARCHIVE_UPGRADE_NOTICE)
                    self.notices.add(
                        ARCHIVE_UPGRADE_NOTICE, "Archive upgrade needs attention", str(error)
                    )
                    return
                except Exception:
                    logger.exception("Could not attach archive storage")
                    self.notices.add(
                        "archive-open",
                        "Archive needs attention",
                        "The archive could not be opened. Check the server log and retry Setup.",
                        action="setup",
                    )
                    return
            store = self.server.get("store")
            if store is not None:
                self.notices.remove(ARCHIVE_UPGRADE_NOTICE)
            if (
                self.state.initialization_mode == "import"
                and self.state.initialization_result == "complete"
            ):
                if store is None or not store.has_completed_archive_import():
                    self.state.initialization_result = "failed"
                    self._save_derived()
            if self.state.initialization_result in {"failed", "interrupted"}:
                if not run or run.get("status") != "stopped":
                    self.notices.add(
                        f"init-{self.state.archive_init_run_id}",
                        "Archive setup failed",
                        "Imported data is kept. Open Setup to try again.",
                        action="setup",
                        run_id=self.state.archive_init_run_id,
                    )
            import_ready = (
                store is not None
                and self.state.initialization_mode == "import"
                and self.state.initialization_result == "complete"
            )
            if not init_running and run is not None and self._initial_followup_failed(run):
                # Also cancel first-sync intent persisted by older versions after failure.
                if self.state.auto_enrich_requested:
                    self.state.auto_enrich_requested = False
                    self._save_derived()
                if run.get("status") != "stopped":
                    self.notices.add(
                        f"import-followup-{self.state.archive_init_run_id}",
                        "Archive preparation failed",
                        (run.get("snapshot") or {}).get("summary")
                        or "Imported posts are kept. Run Sync from Jobs to catch up with X.",
                        run_id=self.state.archive_init_run_id,
                    )
            media_run = self._run(self.state.media_run_id)
            if (
                self.state.media_run_id
                and self.state.media_run_id != self.state.archive_init_run_id
                and supervisor.active_run_id != self.state.media_run_id
                and media_run
                and media_run.get("status") in {"failed", "interrupted"}
            ):
                self.notices.add(
                    f"media-{self.state.media_run_id}",
                    "Media download failed",
                    "Downloaded files are kept. Run Download media again from Jobs.",
                    run_id=self.state.media_run_id,
                )
            if import_ready and self.state.auto_enrich_requested:
                config = self.server["config"]
                if (
                    self.state.completed
                    and self.state.auth_verified
                    and config.auth.auth_token
                    and config.auth.ct0
                    and not supervisor.active
                ):
                    self._start_first_sync(supervisor)
            enrich_run = self._followup_result()
            enrich_finishing = bool(
                self.state.auto_enrich_run_id
                and supervisor.active_run_id == self.state.auto_enrich_run_id
            )
            if (
                self.state.auto_enrich_run_id
                and not supervisor.active
                and not enrich_finishing
                # A run still marked live can be a worker that outlived a server restart.
                and (
                    not enrich_run
                    or enrich_run.get("status")
                    not in {"completed", "stopped", "starting", "running"}
                )
            ):
                self.notices.add(
                    f"enrich-{self.state.auto_enrich_run_id}",
                    "First sync failed",
                    ((enrich_run or {}).get("snapshot") or {}).get("summary")
                    # First sync is only listed in Jobs once it has a run to resume.
                    or "Saved progress is kept. Check disk space, then run "
                    f"{'First sync' if enrich_run else 'Sync'} from Jobs to resume.",
                    run_id=self.state.auto_enrich_run_id,
                )
            elif enrich_run and enrich_run.get("status") in {"completed", "stopped"}:
                self.notices.dismiss(f"enrich-{self.state.auto_enrich_run_id}")
                # Keep the successful identity so readiness survives browser reloads.
            if enrich_run and enrich_run.get("success") is True:
                self.notices.dismiss(f"import-followup-{self.state.archive_init_run_id}")
            self.start_scheduler()

    def archive_chosen(self):
        """Whether Setup has an archive: one it initialized, or one already attached.

        An archive copied into a fresh install's data directory after the server first
        started has no recorded initialization, but it is the archive the user chose.
        """
        return bool(self.state.initialization_mode) or self.server.get("store") is not None

    def complete_walkthrough(self, *, skip_auth=False):
        with self.lock:
            if not self.state.completed:
                if not self.archive_chosen():
                    raise ValueError("Choose an archive initialization option first.")
                if not self.state.auth_verified and not skip_auth:
                    raise ValueError("Connect Twitter/X or explicitly continue without connecting.")
            self._commit(
                auth_skipped=skip_auth and not self.state.auth_verified,
                completed=True,
                completed_at=self.state.completed_at or utc_now(),
                extras_pending=self.state.extras_pending or not self.state.completed,
            )

    def leave_extras(self):
        with self.lock:
            if self.state.extras_pending or not self.state.addons_introduced:
                self._commit(extras_pending=False, addons_introduced=True)

    def announce_tagging_retirement(self):
        """Notify someone whose syncs still tag with Gemini, once, that it's being retired."""
        with self.lock:
            if not self.server["config"].tagging.active:
                self.notices.remove(TAGGING_RETIRED_NOTICE)
                return
            if not self.state.completed or self.state.tagging_retirement_announced:
                return
            self.notices.add(
                TAGGING_RETIRED_NOTICE,
                "Automated tagging is being retired",
                "Tagging with Gemini is no longer maintained and will be removed in a future "
                "update. Use agent tagging instead, which gives better results.",
                severity="warning",
                action="agent-tagging",
            )
            self.state.tagging_retirement_announced = True
            self._save_derived()

    def finish_addon(self, addon: str):
        with self.lock:
            if addon not in self.state.addons:
                self._commit(addons=[*self.state.addons, addon])

    def pending_jobs(self):
        """Job keys Setup will start on its own, in order, for the Web jobs list."""

        with self.lock:
            if self.state.initialization_mode != "import" or self.state.initialization_result in {
                "failed",
                "interrupted",
            }:
                return []
            if (
                self.state.auto_enrich_requested
                and self.state.completed
                and self.state.auth_verified
            ):
                return ["enrich"]
            return []

    def status(self):
        with self.lock:
            self.reconcile()
            store = self.server.get("store")
            supervisor = self.server["job_supervisor"]
            archive = self.paths.staged_archive_file
            imported = bool(store and store.has_completed_archive_import())
            pending = store.count_incomplete_initial_enrichment() if imported else 0
            running = bool(
                self.state.archive_init_run_id
                and supervisor.active_run_id == self.state.archive_init_run_id
            )
            init_state = (
                "running"
                if running
                else self.state.initialization_result or ("ready" if store else "missing")
            )
            enrichment = "not_applicable"
            initialization = self._run(self.state.archive_init_run_id)
            followup_run = self._followup_result()
            followup_state = "not_started"
            if supervisor.active_kind in {"enrich", "sync"}:
                followup_state = "running"
            elif self.state.auto_enrich_requested:
                followup_state = (
                    "waiting_for_setup"
                    if not self.state.completed
                    else "waiting_for_auth"
                    if not self.state.auth_verified
                    else "waiting_for_worker"
                )
            elif followup_run:
                followup_state = "complete" if followup_run.get("success") is True else "failed"
            elif not running and self._initial_followup_failed(initialization):
                followup_state = "failed"
            followup_failed = followup_state == "failed"
            if self.state.initialization_mode == "import" or imported:
                if running or not imported:
                    enrichment = "waiting_for_import"
                elif supervisor.active_kind == "enrich":
                    enrichment = "running"
                elif followup_failed:
                    enrichment = "failed"
                elif not pending:
                    # Import already enriched everything; the first sync is tracked separately.
                    enrichment = "complete"
                elif self.state.auto_enrich_requested:
                    enrichment = followup_state
                else:
                    run = self._run(self.state.auto_enrich_run_id)
                    enrichment = (
                        "failed"
                        if self.state.auto_enrich_run_id
                        and (not run or run.get("status") != "completed")
                        else "pending"
                    )
            media = "not_applicable"
            if self.state.initialization_mode == "import":
                media_run = self._run(self.state.media_run_id) or initialization
                media_steps = ((media_run or {}).get("snapshot") or {}).get("steps") or []
                media_step = next(
                    (step for step in media_steps if step.get("key") == MEDIA.key), {}
                )
                # An explicit sync/enrichment can finish the media left by a failed import.
                followup = followup_run or {}
                resumed_media = next(
                    (
                        step
                        for step in (followup.get("snapshot") or {}).get("steps", [])
                        if step.get("key") == MEDIA.key
                        and (
                            step.get("state") in {"complete", "failed"}
                            or (step.get("state") == "skipped" and followup.get("success") is True)
                        )
                    ),
                    None,
                )
                if resumed_media:
                    media_run, media_step = followup_run, resumed_media
                if running:
                    media = (
                        "running" if media_step.get("state") == "active" else "waiting_for_import"
                    )
                elif media_run:
                    state = media_step.get("state")
                    if state == "complete" or (
                        state in {None, "skipped"} and media_run.get("success") is True
                    ):
                        media = "complete"
                    elif state == "failed":
                        media = "stopped" if media_run.get("status") == "stopped" else "failed"
                    elif (
                        self.state.media_run_id
                        and supervisor.active_run_id == self.state.media_run_id
                    ):
                        media = "running"
                    else:
                        media = "not_started"
                else:
                    media = "not_started"
            return {
                "required": not self.state.completed,
                "completed": self.state.completed,
                "extras_pending": self.state.extras_pending,
                "introduce_addons": self.state.completed
                and not self.state.extras_pending
                and not self.state.addons_introduced,
                "addons": list(self.state.addons),
                "web": {"password_configured": bool(self.server.get("password_hash"))},
                "archive": {
                    "database_exists": self.paths.database_path.is_file(),
                    "ready": store is not None,
                    "upgrade_error": self.archive_upgrade_error,
                    **staged_archive_info(archive),
                    "imported": imported,
                    "official_import_completed": imported,
                    "enriched": imported and pending == 0 and not followup_failed,
                    "details_complete": imported and pending == 0,
                    "browsable": store is not None,
                    "followup_state": followup_state,
                    "all_followups_complete": followup_state == "complete",
                    "pending_enrichment": pending,
                    "enrichment_state": enrichment,
                    "media_state": media,
                    "initialization_state": init_state,
                    "initialization_mode": self.state.initialization_mode,
                    "legacy_migration_available": (
                        self.paths.data_dir / "archive.lancedb"
                    ).exists(),
                    "warnings": [
                        ((followup_run or initialization or {}).get("snapshot") or {}).get(
                            "summary"
                        )
                        or "Archive preparation did not finish. Open Activity to review and resume."
                    ]
                    if followup_failed
                    else []
                    if imported
                    else ["Importing your official Twitter/X archive first is recommended."],
                },
            }
