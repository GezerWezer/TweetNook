"""How SetupCoordinator starts, follows and recovers Setup's jobs, with a fake supervisor."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

from tests.web.conftest import Supervisor, full_disk
from tweetnook.config import AppConfig
from tweetnook.core.exceptions import ARCHIVE_UPGRADE_NOTICE, ArchiveUpgradeError
from tweetnook.jobs.supervisor import JobConflictError
from tweetnook.web import setup_coordinator
from tweetnook.web.deps import server_state
from tweetnook.web.notices import NoticeStore
from tweetnook.web.setup_coordinator import SetupCoordinator


@pytest.fixture
def coordinator(first_run, monkeypatch):
    supervisor = Supervisor(first_run, server_state["config"])
    server_state["job_supervisor"] = supervisor
    store = SimpleNamespace(
        has_completed_archive_import=lambda: True,
        count_incomplete_initial_enrichment=lambda: 3,
        close=lambda: None,
    )

    def attach():
        if first_run.database_path.exists():
            server_state["store"] = store

    monkeypatch.setattr("tweetnook.web.setup_coordinator.open_archive_store", lambda *a, **k: store)
    notices = NoticeStore(first_run.notices_file)
    coordinator = SetupCoordinator(first_run, server_state, attach, lambda: None, notices)
    supervisor.callbacks["on_complete"] = coordinator.job_completed
    return coordinator, supervisor, store


def test_failed_archive_upgrade_waits_for_a_restart_instead_of_retrying(first_run):
    first_run.database_path.write_bytes(b"saved archive")
    attempts = []

    def attach():
        attempts.append(1)
        raise ArchiveUpgradeError("Upgrading needs 2.7 GB")

    server_state["job_supervisor"] = Supervisor(first_run, server_state["config"])
    notices = NoticeStore(first_run.notices_file)
    coord = SetupCoordinator(first_run, server_state, attach, lambda: None, notices)
    coord.reconcile()
    coord.reconcile()
    coord.status()
    assert len(attempts) == 1
    assert coord.status()["archive"]["upgrade_error"] == "Upgrading needs 2.7 GB"
    saved = json.loads(first_run.notices_file.read_text())
    assert [(item["id"], item["message"]) for item in saved] == [
        (ARCHIVE_UPGRADE_NOTICE, "Upgrading needs 2.7 GB")
    ]

    # A later start that fails again raises a notice the user had dismissed.
    notices.dismiss(ARCHIVE_UPGRADE_NOTICE)
    restarted = SetupCoordinator(first_run, server_state, attach, lambda: None, notices)
    restarted.reconcile()
    assert len(attempts) == 2
    assert [item["dismissed"] for item in notices.list()] == [False]

    # The start that succeeds clears it, which the updater and installer read as success.
    def attached():
        server_state["store"] = SimpleNamespace(
            has_completed_archive_import=lambda: True,
            count_incomplete_initial_enrichment=lambda: 0,
        )

    fixed = SetupCoordinator(first_run, server_state, attached, lambda: None, notices)
    fixed.reconcile()
    assert notices.list() == []
    assert fixed.status()["archive"]["upgrade_error"] is None
    server_state.pop("store")


@pytest.mark.parametrize("auth_first", [True, False])
def test_import_auth_order_enriches_exactly_once(coordinator, auth_first):
    coord, jobs, store = coordinator
    coord.begin("import")
    assert jobs.calls[0]["cli_args"][-1] == "--defer-followup"
    server_state["config"].auth.auth_token = "candidate"
    server_state["config"].auth.ct0 = "candidate-csrf"
    if auth_first:
        coord.auth_was_verified()
        assert len(jobs.calls) == 1
    coord.paths.database_path.touch()
    jobs.finish()
    # The import downloaded media as its last step, so no separate media job follows.
    assert coord.status()["archive"]["media_state"] == "complete"
    if not auth_first:
        assert len(jobs.calls) == 1
        coord.auth_was_verified()
    assert len(jobs.calls) == 1  # Connecting must not snapshot default collections.
    coord.complete_walkthrough()
    coord.reconcile()
    assert jobs.calls[-1]["cli_args"] == ["import", "enrich"]
    for _ in range(3):
        coord.reconcile()
    assert len(jobs.calls) == 2
    jobs.finish(1)
    coord.reconcile()
    assert len(jobs.calls) == 2
    assert coord.notices.list()


@pytest.mark.parametrize("empty_field", ["auth_token", "ct0"])
def test_replay_import_waits_for_both_cookies_then_starts_first_sync(coordinator, empty_field):
    coord, jobs, _ = coordinator
    config = server_state["config"]
    config.replay.url = "http://source.test"
    config.auth.auth_token = "anything"
    config.auth.ct0 = "anything"
    coord.begin("import")
    coord.paths.database_path.touch()
    jobs.finish()
    assert coord.state.auth_verified is True
    assert len(jobs.calls) == 1

    setattr(config.auth, empty_field, "")
    coord.reconcile()
    assert coord.state.auth_verified is False
    coord.complete_walkthrough(skip_auth=True)
    assert coord.status()["archive"]["followup_state"] == "waiting_for_auth"
    assert coord.pending_jobs() == []
    assert len(jobs.calls) == 1

    setattr(config.auth, empty_field, "anything")
    coord.reconcile()
    assert coord.state.auth_verified is True
    assert coord.state.auth_skipped is False
    assert jobs.calls[-1]["cli_args"] == ["import", "enrich"]
    coord.reconcile()
    assert len(jobs.calls) == 2


def test_completing_setup_records_when_it_first_finished(coordinator, monkeypatch):
    coord, _, store = coordinator
    server_state["store"] = store
    times = iter(["2026-03-01T12:00:00+00:00", "2026-04-01T12:00:00+00:00"])
    monkeypatch.setattr("tweetnook.web.setup_coordinator.utc_now", lambda: next(times))

    coord.complete_walkthrough(skip_auth=True)
    assert coord.state.completed_at == "2026-03-01T12:00:00+00:00"
    saved = json.loads(coord.paths.setup_state_file.read_text())
    assert saved["completed_at"] == "2026-03-01T12:00:00+00:00"

    # Finishing the walkthrough again keeps the first completion time.
    coord.complete_walkthrough(skip_auth=True)
    assert coord.state.completed_at == "2026-03-01T12:00:00+00:00"


def test_restart_completed_import_waits_for_verified_auth(coordinator):
    coord, jobs, _ = coordinator
    coord.begin("import")
    jobs.callbacks.clear()
    coord.paths.database_path.touch()
    jobs.finish()
    coord.state.auth_verified = True
    coord.state.completed = True
    coord.save()
    server_state["config"].auth.auth_token = "candidate"
    server_state["config"].auth.ct0 = "candidate-csrf"
    restarted = SetupCoordinator(
        coord.paths, server_state, coord.attach, lambda: None, coord.notices
    )
    restarted.reconcile()
    assert jobs.calls[-1]["kind"] == "enrich"


def test_enrichment_exit_waits_for_monitor_before_raising_notice(coordinator):
    coord, jobs, _ = coordinator
    jobs.start(kind="enrich", cli_args=["import", "enrich"], origin="web", title="Enrich")
    coord.state.auto_enrich_run_id = jobs.active_run_id
    jobs.active = False  # Process exited, but monitor has not recorded its result.
    coord.reconcile()
    assert coord.notices.list() == []
    finished_id = jobs.finish()
    assert coord.state.auto_enrich_run_id == finished_id
    assert coord.notices.list() == []
    coord.reconcile()
    assert coord.notices.list() == []


def test_successful_enrichment_dismisses_prior_spurious_notice(coordinator):
    coord, jobs, _ = coordinator
    jobs.start(kind="enrich", cli_args=["import", "enrich"], origin="web", title="Enrich")
    coord.state.auto_enrich_run_id = jobs.active_run_id
    coord.notices.add(f"enrich-{jobs.active_run_id}", "Enrichment needs attention", "Stale warning")
    finished_id = jobs.finish()
    assert coord.state.auto_enrich_run_id == finished_id
    assert all(notice["dismissed"] for notice in coord.notices.list())


def test_failed_followups_remain_visible_when_imported_details_are_complete(coordinator):
    coord, jobs, store = coordinator
    server_state["store"] = store
    store.count_incomplete_initial_enrichment = lambda: 0
    coord.state.initialization_mode = "import"
    coord.state.initialization_result = "complete"
    coord.state.completed = True
    jobs.start(
        kind="enrich", cli_args=["import", "enrich"], origin="web", title="tweetnook import enrich"
    )
    coord.state.auto_enrich_run_id = jobs.active_run_id
    coord.save()
    failed_id = jobs.finish(2)

    status = coord.status()["archive"]
    assert status["browsable"] is True
    assert status["details_complete"] is True
    assert status["enriched"] is False
    assert status["enrichment_state"] == "failed"
    assert status["followup_state"] == "failed"
    assert status["all_followups_complete"] is False
    assert status["warnings"]
    restarted = SetupCoordinator(
        coord.paths, server_state, coord.attach, lambda: None, coord.notices
    )
    assert restarted.state.auto_enrich_run_id == failed_id
    assert restarted.status()["archive"]["followup_state"] == "failed"


def test_interrupted_import_does_not_attach_partial_database(coordinator):
    coord, jobs, _ = coordinator
    coord.begin("import")
    coord.paths.database_path.touch()
    jobs.active = False
    jobs.active_run_id = None
    coord.reconcile()
    assert coord.state.initialization_result == "interrupted"
    assert server_state.get("store") is None
    assert len(jobs.calls) == 1


def test_zero_pending_details_still_waits_for_confirmed_first_sync(coordinator):
    coord, jobs, store = coordinator
    store.count_incomplete_initial_enrichment = lambda: 0
    coord.begin("import")
    coord.paths.database_path.touch()
    jobs.finish()
    assert coord.state.auto_enrich_requested
    assert coord.status()["archive"]["enrichment_state"] == "complete"
    server_state["config"].auth.auth_token = "candidate"
    server_state["config"].auth.ct0 = "candidate-csrf"
    coord.auth_was_verified()
    assert len(jobs.calls) == 1
    coord.complete_walkthrough()
    coord.reconcile()
    assert jobs.calls[-1]["kind"] == "enrich"


def test_migration_never_arms_enrichment(coordinator):
    coord, jobs, _ = coordinator
    coord.begin("migration")
    coord.paths.database_path.touch()
    jobs.finish()
    assert server_state["store"] is not None
    assert not coord.state.auto_enrich_requested
    assert "media_requested" not in coord.state.model_dump()
    assert coord.status()["archive"]["media_state"] == "not_applicable"
    assert len(jobs.calls) == 1


def test_success_exit_without_import_manifest_is_not_ready(coordinator):
    coord, jobs, store = coordinator
    store.has_completed_archive_import = lambda: False
    coord.begin("import")
    coord.paths.database_path.touch()
    jobs.finish()
    assert coord.state.initialization_result == "failed"
    assert server_state.get("store") is None


def test_first_sync_uses_final_collection_choice(coordinator):
    coord, jobs, _ = coordinator
    coord.begin("import")
    coord.paths.database_path.touch()
    jobs.finish()
    server_state["config"].auth.auth_token = "synthetic"
    server_state["config"].auth.ct0 = "synthetic"
    coord.auth_was_verified()
    assert len(jobs.calls) == 1
    server_state["config"].sync.collections = ["bookmarks"]
    coord.reconcile()
    assert len(jobs.calls) == 1
    coord.complete_walkthrough()
    coord.reconcile()
    assert len(jobs.calls) == 2
    assert server_state["config"].sync.collections == ["bookmarks"]
    assert jobs.calls[-1]["kind"] == "enrich"
    assert not server_state["config"].schedule.enabled


def _stop_import_during(
    jobs,
    paths,
    step_key,
    *,
    code=130,
    stopped=True,
    summary="Stopped by user",
    enrich_skipped=False,
):
    """Finish the active import as a worker stopped in ``step_key`` would leave it."""

    order = ["archive-inspect", "archive-source", "archive-media", "archive-enrich", "media"]
    stopped_at = order.index(step_key)
    steps = [
        {
            "key": key,
            "state": "complete" if i < stopped_at else "failed" if i == stopped_at else "skipped",
        }
        for i, key in enumerate(order)
    ]
    if enrich_skipped:
        next(step for step in steps if step["key"] == "archive-enrich")["state"] = "skipped"
    filename = "snapshot.json" if stopped else "final.json"
    (paths.activity_runs_dir / jobs.active_run_id / filename).write_text(
        json.dumps({"running": False, "success": False, "summary": summary, "steps": steps})
    )
    jobs.finish(code, stopped=stopped)


@pytest.mark.parametrize("step_key", ["archive-enrich", "media"])
def test_stopping_after_the_local_import_waits_for_manual_resume(coordinator, step_key):
    coord, jobs, _ = coordinator
    coord.begin("import")
    coord.paths.database_path.touch()
    _stop_import_during(jobs, coord.paths, step_key)
    assert coord.state.initialization_result == "complete"
    assert server_state["store"] is not None
    assert len(jobs.calls) == 1
    assert not coord.state.auto_enrich_requested
    status = coord.status()["archive"]
    assert status["media_state"] == ("stopped" if step_key == "media" else "not_started")
    assert status["followup_state"] == "failed"
    assert status["warnings"][0].startswith("Stopped by user")


def test_stopping_the_local_import_needs_setup_attention(coordinator):
    coord, jobs, _ = coordinator
    coord.begin("import")
    coord.paths.database_path.touch()
    _stop_import_during(jobs, coord.paths, "archive-source")
    assert coord.state.initialization_result == "failed"
    assert len(jobs.calls) == 1
    assert coord.pending_jobs() == []


@pytest.mark.parametrize("connected", [False, True])
@pytest.mark.parametrize("enrich_skipped", [False, True])
def test_disk_full_import_does_not_start_media_or_first_sync(
    coordinator, connected, enrich_skipped
):
    from tweetnook.jobs.resource_failure import STORAGE_RECOVERY

    coord, jobs, _ = coordinator
    coord.begin("import")
    coord.paths.database_path.touch()
    if connected:
        server_state["config"].auth.auth_token = "synthetic"
        server_state["config"].auth.ct0 = "synthetic"
        coord.auth_was_verified()
        coord.complete_walkthrough()
    import_id = jobs.active_run_id
    _stop_import_during(
        jobs,
        coord.paths,
        "media",
        code=2,
        stopped=False,
        summary=STORAGE_RECOVERY,
        enrich_skipped=enrich_skipped,
    )
    assert len(jobs.calls) == 1
    assert not jobs.active
    assert coord.state.initialization_result == "complete"
    assert not coord.state.auto_enrich_requested
    status = coord.status()["archive"]
    assert status["browsable"]
    assert status["media_state"] == "failed"
    assert status["followup_state"] == "failed"
    assert status["warnings"] == [STORAGE_RECOVERY]
    assert [notice["run_id"] for notice in coord.notices.list()] == [import_id]
    # Neither reconnecting, finishing Setup nor restarting should retry the failed work.
    server_state["config"].auth.auth_token = "synthetic"
    server_state["config"].auth.ct0 = "synthetic"
    coord.auth_was_verified()
    coord.complete_walkthrough()
    restarted = SetupCoordinator(
        coord.paths, server_state, coord.attach, lambda: None, coord.notices
    )
    for _ in range(3):
        restarted.reconcile()
    assert len(jobs.calls) == 1
    assert restarted.status()["archive"]["media_state"] == "failed"
    assert restarted.pending_jobs() == []


@pytest.mark.parametrize("recorded", [False, True])
def test_old_saved_media_intent_is_ignored_after_failed_import(coordinator, recorded):
    coord, jobs, _ = coordinator
    coord.begin("import")
    coord.paths.database_path.touch()
    if not recorded:
        jobs.callbacks.clear()  # Server exited before its completion callback recorded the result.
    _stop_import_during(jobs, coord.paths, "media", code=2, stopped=False)
    saved = coord.state.model_dump()
    saved.update(media_requested=True, media_run_id=None, auto_enrich_requested=True)
    coord.paths.setup_state_file.write_text(json.dumps(saved))
    restarted = SetupCoordinator(
        coord.paths, server_state, coord.attach, lambda: None, coord.notices
    )
    server_state["config"].auth.auth_token = "synthetic"
    server_state["config"].auth.ct0 = "synthetic"
    restarted.auth_was_verified()
    restarted.complete_walkthrough()
    restarted.reconcile()
    assert len(jobs.calls) == 1
    assert not restarted.state.auto_enrich_requested
    assert restarted.status()["archive"]["media_state"] == "failed"
    assert restarted.pending_jobs() == []


def test_manual_sync_recovers_after_failed_import_media(coordinator):
    coord, jobs, _ = coordinator
    coord.begin("import")
    coord.paths.database_path.touch()
    _stop_import_during(jobs, coord.paths, "media", code=2, stopped=False)
    jobs.start(kind="sync", cli_args=["sync"], origin="web", title="tweetnook sync")
    assert coord.status()["archive"]["followup_state"] == "running"
    jobs.finish(steps=[{"key": "media", "state": "complete"}])
    status = coord.status()["archive"]
    assert status["followup_state"] == "complete"
    assert status["media_state"] == "complete"
    assert status["warnings"] == []
    assert all(notice["dismissed"] for notice in coord.notices.list())
    assert len(jobs.calls) == 2


def test_jobs_list_shows_what_setup_starts_next(coordinator, monkeypatch):
    from tweetnook.web.jobs import jobs_payload

    coord, jobs, _ = coordinator
    coord.begin("import")
    assert coord.pending_jobs() == []
    coord.paths.database_path.touch()
    server_state["config"].auth.auth_token = "synthetic"
    server_state["config"].auth.ct0 = "synthetic"
    coord.auth_was_verified()
    coord.complete_walkthrough()

    def busy(**kwargs):
        raise JobConflictError("Another command is running.")

    monkeypatch.setattr(jobs, "start", busy)
    jobs.finish()
    assert coord.status()["archive"]["media_state"] == "complete"
    assert coord.pending_jobs() == ["enrich"]
    payload = jobs_payload(
        config=AppConfig(),
        data_dir=None,
        active=None,
        queue=[],
        schedule={},
        check={},
        sync_deferred=False,
        setup_queue=coord.pending_jobs(),
    )
    by_key = {job["key"]: job for job in payload["jobs"]}
    assert by_key["enrich"]["state"] == "queued"
    assert by_key["enrich"]["queue"] == {
        "job": "enrich",
        "origin": "web",
        "position": None,
        "run_id": None,
        "queued_at": None,
        "retry_at": None,
        "removable": False,
    }
    assert by_key["media"]["state"] != "queued"


def test_failed_setup_state_write_keeps_the_finished_archive(coordinator, monkeypatch):
    coord, jobs, _ = coordinator
    coord.begin("import")
    finished = jobs.active_run_id
    coord.paths.database_path.touch()
    jobs.finish()
    saved = coord.paths.setup_state_file.read_bytes()

    with monkeypatch.context() as full:
        full.setattr(setup_coordinator, "atomic_write_json", full_disk)
        with pytest.raises(OSError):
            coord.begin("import")

    assert len(jobs.calls) == 1
    assert coord.paths.setup_state_file.read_bytes() == saved
    assert coord.state.archive_init_run_id == finished
    coord.reconcile()
    assert coord.state.initialization_result == "complete"
    assert coord.notices.list() == []


def test_failed_rollback_does_not_replace_the_start_conflict(coordinator, monkeypatch):
    coord, jobs, _ = coordinator
    writes = []
    real_write = setup_coordinator.atomic_write_json

    def first_write_only(*args, **kwargs):
        writes.append(args)
        if len(writes) > 1:
            full_disk()
        real_write(*args, **kwargs)

    def busy(**_kwargs):
        raise JobConflictError("Another command is running.")

    monkeypatch.setattr(setup_coordinator, "atomic_write_json", first_write_only)
    monkeypatch.setattr(jobs, "start", busy)
    with pytest.raises(JobConflictError):
        coord.begin("import")
    assert coord.state.archive_init_run_id is None
    assert len(writes) == 2


def test_finished_job_is_recorded_when_setup_state_cannot_be_saved(coordinator, monkeypatch):
    coord, jobs, _ = coordinator
    coord.begin("migration")
    coord.paths.database_path.touch()
    monkeypatch.setattr(setup_coordinator, "atomic_write_json", full_disk)
    jobs.finish()
    assert coord.state.initialization_result == "complete"
    assert server_state["store"] is not None
    assert coord.status()["archive"]["initialization_state"] == "complete"


def test_first_sync_stays_pending_when_its_intent_cannot_be_saved(coordinator, monkeypatch):
    coord, jobs, _ = coordinator
    coord.begin("import")
    coord.paths.database_path.touch()
    server_state["config"].auth.auth_token = "synthetic"
    server_state["config"].auth.ct0 = "synthetic"
    coord.auth_was_verified()
    coord.complete_walkthrough()
    with monkeypatch.context() as full:
        full.setattr(setup_coordinator, "atomic_write_json", full_disk)
        jobs.finish()
        coord.reconcile()
        assert coord.state.auto_enrich_requested is True
        assert len(jobs.calls) == 1
        assert coord.notices.list() == []
    coord.reconcile()
    assert jobs.calls[-1]["kind"] == "enrich"


@pytest.mark.parametrize("worker_alive", [True, False])
def test_followup_run_with_no_snapshot_does_not_break_setup_status(coordinator, worker_alive):
    coord, jobs, _ = coordinator
    jobs.start(
        kind="enrich", cli_args=["import", "enrich"], origin="web", title="tweetnook import enrich"
    )
    run_id = jobs.active_run_id
    coord.state.auto_enrich_run_id = run_id
    # A restarted server owns no process; the worker hasn't published anything yet.
    jobs.active = False
    jobs.active_run_id = None
    metadata_file = coord.paths.activity_runs_dir / run_id / "metadata.json"
    if not worker_alive:
        metadata = json.loads(metadata_file.read_text())
        metadata["status"] = "failed"
        metadata_file.write_text(json.dumps(metadata))

    coord.reconcile()

    notices = coord.notices.list()
    if worker_alive:
        assert notices == []
    else:
        assert [notice["id"] for notice in notices] == [f"enrich-{run_id}"]
    assert isinstance(coord.status()["archive"]["warnings"], list)


@pytest.mark.parametrize("server_restarted", [False, True])
def test_saved_failure_with_a_clean_exit_is_not_a_finished_initialization(
    coordinator, server_restarted
):
    coord, jobs, _ = coordinator
    coord.begin("migration")
    coord.paths.database_path.touch()
    if server_restarted:
        jobs.callbacks.clear()
    run_id = jobs.active_run_id
    (coord.paths.activity_runs_dir / run_id / "final.json").write_text(
        json.dumps({"running": False, "outcome": "failed", "success": False, "steps": []})
    )
    jobs.finish(1)
    if server_restarted:
        coord.reconcile()
    assert coord.state.initialization_result in {"failed", "interrupted"}
    assert server_state.get("store") is None
