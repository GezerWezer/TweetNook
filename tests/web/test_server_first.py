from __future__ import annotations

import errno
import io
import json
import re
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from tests.web.conftest import full_disk
from tweetnook.core.locking import ProcessLock
from tweetnook.storage import open_archive_store
from tweetnook.web import deps, server, setup_coordinator
from tweetnook.web.deps import (
    SESSION_COOKIE,
    WebSessionMiddleware,
    server_state,
    verify_credentials,
)
from tweetnook.web.notices import NoticeStore


def test_the_reference_lists_the_setup_gate_on_exactly_the_routes_it_refuses(first_run):
    with TestClient(server.app) as client:
        document = client.get("/api/v1/openapi.json").json()
        for path, operations in document["paths"].items():
            if path == "/api/v1/events":
                continue  # A stream; it is open before Setup like /status.
            url = re.sub(r"\{[^}]+\}", "1", path)
            for method, operation in operations.items():
                listed = "setup_required" in operation["responses"].get("409", {}).get(
                    "description", ""
                )
                response = client.request(method, url)
                refused = (
                    response.status_code == 409
                    and response.json()["detail"]["code"] == "setup_required"
                )
                assert refused == listed, f"{method.upper()} {path}"


def test_fresh_server_empty_choice_password_and_live_attachment(first_run):
    with TestClient(server.app) as client:
        assert not first_run.database_path.exists()
        status = client.get("/api/setup").json()
        assert status["required"] and not status["archive"]["ready"]
        root = client.get("/")
        for path in ("/search?q=cats", "/post/123", "/post/123/quotes"):
            detail = client.get(path)
            assert detail.status_code == 200
            assert detail.content == root.content
            assert "text/html" in detail.headers["content-type"]
        assert client.get("/api/v1/status").status_code == 200
        assert client.get("/api/about").status_code == 200
        assert client.get("/api/v1/tweets").json()["detail"]["code"] == "setup_required"
        assert client.get("/post/not-a-number").json()["detail"]["code"] == "setup_required"
        assert client.post("/api/setup/complete", json={"skip_auth": True}).status_code == 409
        assert client.post("/api/setup/archive/empty").status_code == 200
        assert first_run.database_path.exists()
        assert "schedule_manager" not in server_state
        assert client.post("/api/setup/complete", json={"skip_auth": True}).status_code == 422
        response = client.post(
            "/api/setup/complete",
            json={"skip_auth": True, "password": "test-secret", "confirm_password": "test-secret"},
        )
        assert response.status_code == 200
        assert response.json() == {"completed": True, "reload": False}
        assert "HttpOnly" in response.headers["set-cookie"]
        assert server_state["schedule_manager"] is not None
        assert client.get("/api/setup").status_code == 200
        assert client.get("/api/v1/tweets").status_code == 200
        client.cookies.clear()
        assert client.get("/api/setup").status_code == 401
        # The web password is the browser's login, not the API's: it logs in on the app's
        # own routes, and the cookie that issues then reaches the API.
        assert client.get("/api/v1/tweets", auth=("any", "test-secret")).status_code == 401
        before = first_run.setup_state_file.read_bytes()
        assert client.get("/api/setup", auth=("any", "test-secret")).json()["completed"]
        assert first_run.setup_state_file.read_bytes() == before
        assert client.get("/api/v1/tweets").status_code == 200


def test_the_first_finish_leaves_the_extras_page_pending_until_continue(first_run):
    with TestClient(server.app) as client:
        assert client.get("/api/setup").json()["extras_pending"] is False
        assert client.post("/api/setup/archive/empty").status_code == 200
        finish = {"skip_auth": True, "no_password": True}
        assert client.post("/api/setup/complete", json=finish).status_code == 200
        assert client.get("/api/setup").json()["extras_pending"] is True
        # They are seeing the add-ons now, so the update popup isn't for them.
        assert client.get("/api/setup").json()["introduce_addons"] is False
        # Saved, so a reload or a restart returns to the extras page.
        assert json.loads(first_run.setup_state_file.read_text())["extras_pending"] is True

        response = client.post("/api/setup/extras/done")

        assert response.status_code == 200
        assert client.get("/api/setup").json()["extras_pending"] is False
        assert json.loads(first_run.setup_state_file.read_text())["extras_pending"] is False
        assert client.get("/api/setup").json()["introduce_addons"] is False
        # Rerunning Setup later shows the extras page as an ordinary, closable one.
        assert client.post("/api/setup/complete", json={"no_password": True}).status_code == 200
        assert client.get("/api/setup").json()["extras_pending"] is False


def test_setup_can_finish_without_a_password_and_later_remove_one(first_run):
    with TestClient(server.app) as client:
        assert client.get("/api/setup").json()["web"] == {"password_configured": False}
        assert client.post("/api/setup/archive/empty").status_code == 200
        both = {"skip_auth": True, "no_password": True, "password": "x", "confirm_password": "x"}
        assert client.post("/api/setup/complete", json=both).status_code == 422

        response = client.post("/api/setup/complete", json={"skip_auth": True, "no_password": True})

        assert response.status_code == 200
        assert response.json() == {"completed": True, "reload": False}
        assert "set-cookie" not in response.headers
        assert client.get("/api/v1/tweets").status_code == 200
        assert client.get("/api/setup").json()["web"]["password_configured"] is False

        # Rerunning Setup can add a password, then remove it again.
        added = {"password": "test-secret", "confirm_password": "test-secret"}
        assert client.post("/api/setup/complete", json=added).json()["reload"] is False
        assert client.get("/api/v1/tweets").status_code == 200
        client.cookies.clear()
        assert client.get("/api/v1/tweets").status_code == 401
        removed = client.post(
            "/api/setup/complete", json={"no_password": True}, auth=("any", "test-secret")
        )
        assert removed.json() == {"completed": True, "reload": False}
        assert client.get("/api/v1/tweets").status_code == 200
        assert "password_hash" not in first_run.config_file.read_text(encoding="utf-8")


def test_setup_password_change_keeps_only_the_current_browser_authenticated(first_run):
    endpoint = "/api/setup/complete"
    with TestClient(server.app, base_url="https://testserver") as client:
        submit = client.post
        assert client.post("/api/setup/archive/empty").status_code == 200
        body = {"skip_auth": True, "password": "first", "confirm_password": "first"}
        assert submit(endpoint, json=body).status_code == 200
        previous_session = client.cookies[SESSION_COOKIE]

        body.update(password="second", confirm_password="second")
        changed = submit(endpoint, json=body)
        assert changed.json() == {"completed": True, "reload": False}
        assert "; Secure" in changed.headers["set-cookie"]
        assert client.cookies[SESSION_COOKIE] != previous_session
        assert client.get("/api/setup").status_code == 200
        assert client.get("/api/v1/tweets").status_code == 200

        # A failed change must not replace the session or weaken authentication.
        body.update(password="third", confirm_password="mismatch")
        failed = submit(endpoint, json=body)
        assert failed.status_code == 422
        assert "set-cookie" not in failed.headers
        assert client.get("/api/v1/tweets").status_code == 200
        client.cookies.clear()
        client.cookies.set(SESSION_COOKIE, previous_session)
        assert client.get("/api/setup").status_code == 401
        assert submit(endpoint, json=body).status_code == 401


@pytest.mark.parametrize("login", ["cookie", "basic"])
def test_pending_login_cannot_renew_across_password_rotation(first_run, monkeypatch, login):
    authenticated = Event()
    release_response = Event()
    pending_app = FastAPI()
    pending_app.add_middleware(WebSessionMiddleware)

    @pending_app.get("/pending")
    def pending(_auth: bool = Depends(verify_credentials)):
        authenticated.set()
        assert release_response.wait(2)
        return {"ok": True}

    with TestClient(server.app) as owner, TestClient(pending_app) as other:
        assert owner.post("/api/setup/archive/empty").status_code == 200
        assert (
            owner.post(
                "/api/setup/complete",
                json={"skip_auth": True, "password": "first", "confirm_password": "first"},
            ).status_code
            == 200
        )
        now = time.time()
        with monkeypatch.context() as issued:
            issued.setattr(deps.time, "time", lambda: now - deps.SESSION_RENEW_AGE - 10)
            old_cookie = deps.create_session_token(server_state["password_hash"])
        credentials = (
            {"headers": {"Cookie": f"{SESSION_COOKIE}={old_cookie}"}}
            if login == "cookie"
            else {"auth": ("user", "first")}
        )
        with ThreadPoolExecutor(max_workers=1) as executor:
            response = executor.submit(other.get, "/pending", **credentials)
            try:
                assert authenticated.wait(2)
                changed = owner.post(
                    "/api/setup/complete",
                    json={"password": "second", "confirm_password": "second"},
                )
                assert changed.status_code == 200
                assert "set-cookie" in changed.headers
                assert owner.get("/api/setup").status_code == 200
            finally:
                release_response.set()
            finished = response.result(timeout=2)
        assert finished.status_code == 200
        assert "set-cookie" not in finished.headers
        assert other.get("/pending", **credentials).status_code == 401


def test_upgrade_recognizes_existing_sqlite(first_run):
    store = open_archive_store(first_run, create=True)
    store.close()
    with TestClient(server.app) as client:
        status = client.get("/api/setup").json()
        assert status["completed"] and not status["required"]
        assert status["archive"]["ready"]
        scheduler = server_state["schedule_manager"]
        server.start_scheduler_if_ready()
        assert server_state["schedule_manager"] is scheduler


def test_archive_copied_in_after_first_start_can_finish_setup(first_run):
    # The installer starts the server before the user copies an archive from another
    # machine, so Setup state exists, unfinished, with no initialization recorded.
    with TestClient(server.app) as client:
        assert client.get("/api/setup").json()["required"]
    store = open_archive_store(first_run, create=True)
    store.close()

    with TestClient(server.app) as client:
        status = client.get("/api/setup").json()
        assert status["required"] and status["archive"]["ready"]
        assert status["archive"]["initialization_mode"] is None
        response = client.post("/api/setup/complete", json={"skip_auth": True, "no_password": True})
        assert response.status_code == 200
        assert client.get("/api/v1/tweets").status_code == 200


def test_attached_archive_warms_at_start_and_after_each_job(first_run, monkeypatch):
    events = []

    class Warmer:
        def __init__(self, _store):
            events.append("init")

        def request(self):
            events.append("request")

        def stop(self):
            events.append("stop")

    monkeypatch.setattr(server, "ArchiveWarmer", Warmer)
    open_archive_store(first_run, create=True).close()
    with TestClient(server.app):
        assert events == ["init", "request"]
        supervisor = server_state["job_supervisor"]
        supervisor.start(kind="sync", title="Sync", cli_args=["sync"], origin="web")
        supervisor.finish()
        assert events == ["init", "request", "request"]

    assert events == ["init", "request", "request", "stop"]


def test_attached_archive_keeps_its_daily_analytics_report_after_jobs(first_run, monkeypatch):
    events = []

    class Refresher:
        def __init__(self, _store, refresh_time):
            events.append(f"init {refresh_time}")

        def start(self):
            events.append("start")

        def stop(self):
            events.append("stop")

    monkeypatch.setattr(server, "DailyStatsRefresher", Refresher)
    monkeypatch.setattr(server.web_stats_cache, "clear", lambda: events.append("clear"))
    monkeypatch.setattr(
        server.web_stats_cache, "start_refresh", lambda _store: events.append("refresh")
    )
    open_archive_store(first_run, create=True).close()
    with TestClient(server.app):
        assert events == ["clear", "init 05:00", "start"]
        supervisor = server_state["job_supervisor"]
        supervisor.start(kind="sync", title="Sync", cli_args=["sync"], origin="web")
        supervisor.finish()
        assert events == ["clear", "init 05:00", "start"]

    assert events[3] == "stop"


def test_notice_dismissal_survives_restart(first_run):
    notices = NoticeStore(first_run.notices_file)
    notices.add("one", "Import failed", "Retry from Setup", action="setup")
    notices.dismiss("one")
    restarted = NoticeStore(first_run.notices_file)
    restarted.add("one", "Duplicate", "Ignored")
    assert len(restarted.list()) == 1
    assert restarted.list()[0]["dismissed"]


def test_scheduled_skip_callback_writes_one_warning_per_blocking_run(first_run):
    notices = NoticeStore(first_run.notices_file)
    server_state["notices"] = notices
    context = {
        "scheduled_at": 1_000.0,
        "active_run_id": "long-import",
        "active_kind": "import",
    }

    server._record_schedule_skip(context)
    server._record_schedule_skip({**context, "scheduled_at": 2_000.0})
    server._record_schedule_skip(
        {"scheduled_at": 3_000.0, "active_run_id": "long-enrich", "active_kind": "enrich"}
    )

    items = notices.list()
    assert len(items) == 2
    assert items[0]["id"] == "schedule-skipped-long-enrich"
    assert items[1]["id"] == "schedule-skipped-long-import"
    assert items[1]["title"] == "Scheduled sync skipped"
    assert items[1]["severity"] == "warning"
    assert items[1]["action"] == "schedule"


def test_failed_job_notice_carries_the_runs_own_reason(first_run):
    with TestClient(server.app):
        jobs = server_state["job_supervisor"]
        jobs.start(kind="sync", cli_args=["sync"], origin="web", title="tweetnook sync")
        run_id = jobs.active_run_id
        run_dir = first_run.activity_runs_dir / run_id
        run = json.loads((run_dir / "metadata.json").read_text())
        final = {**run, "running": False, "success": False, "completed_at": time.time()}
        (run_dir / "final.json").write_text(json.dumps({**final, "summary": "X said no."}))
        jobs.finish(1)
        [notice] = server_state["notices"].list()
    # The web app names the job from its command and adds that it failed.
    assert (notice["title"], notice["message"]) == ("tweetnook sync", "X said no.")
    assert (notice["action"], notice["run_id"]) == ("activity", run_id)


def test_setup_can_finish_while_import_runs_and_scheduler_waits(first_run):
    with TestClient(server.app) as client:
        coord = server_state["setup_coordinator"]
        coord.begin("import")
        result = client.post(
            "/api/setup/complete",
            json={"skip_auth": True, "password": "secret", "confirm_password": "secret"},
        )
        assert result.status_code == 200
        assert "schedule_manager" not in server_state
        assert client.get("/api/stats", auth=("x", "secret")).status_code == 503
        store = open_archive_store(first_run, create=True)
        store.set_import_manifest("test", archive_generation_date=None, status="completed")
        store.close()
        server_state["job_supervisor"].finish()
        assert server_state["store"] is not None
        assert server_state["schedule_manager"] is not None
        assert client.get("/api/v1/tweets").status_code == 200


def test_auth_endpoint_works_while_import_is_active(first_run, monkeypatch):
    import subprocess

    from tweetnook.web.routes import setup

    monkeypatch.setattr(
        setup,
        "_test_auth_candidate",
        lambda candidate: subprocess.CompletedProcess([], 0, "OK", ""),
    )
    with TestClient(server.app) as client:
        coordinator = server_state["setup_coordinator"]
        coordinator.begin("import")
        jobs = server_state["job_supervisor"]
        result = client.put("/api/setup/auth", json={"auth_token": "fixture", "ct0": "fixture"})
        assert result.status_code == 200
        assert result.json()["values"]["auth_token"] == "********"
        assert jobs.active and len(jobs.calls) == 1
        assert coordinator.state.auth_verified


def test_real_offline_import_worker_attaches_archive(first_run, tmp_path, monkeypatch):
    import time

    from tests.archive_import.conftest import _write_archive_dir, _write_archive_zip
    from tweetnook.jobs.supervisor import JobSupervisor

    source = _write_archive_dir(tmp_path / "source")
    archive = _write_archive_zip(source, tmp_path / "fixture.zip")
    monkeypatch.setattr(server, "JobSupervisor", JobSupervisor)
    # The worker is a separate process, so keep its enrichment off the real FxTwitter API.
    first_run.config_file.write_text('[fxtwitter]\nbase_url = "http://127.0.0.1:9"\n')
    with TestClient(server.app) as client:
        assert client.put("/api/setup/archive", content=archive.read_bytes()).status_code == 200
        result = client.post("/api/setup/archive/import")
        assert result.status_code == 202
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            status = client.get("/api/setup").json()
            if status["archive"]["ready"] and status["archive"]["media_state"] == "complete":
                break
            time.sleep(0.05)
        assert status["archive"]["ready"], status
        assert status["archive"]["imported"]
        # FxTwitter couldn't answer, so the tweet waits for the connected first sync.
        assert status["archive"]["enrichment_state"] == "waiting_for_setup"
        assert status["archive"]["pending_enrichment"] == 1
        assert status["archive"]["media_state"] == "complete", status
        assert status["archive"]["followup_state"] == "waiting_for_setup"
        # Import, enrichment and media are one run.
        (run_dir,) = first_run.activity_runs_dir.iterdir()
        steps = json.loads((run_dir / "final.json").read_text())["steps"]
        keys = [step["key"] for step in steps]
        assert keys[-3:] == ["archive-media", "archive-enrich", "media"]
        assert steps[-1]["state"] in {"complete", "skipped"}  # Skipped: files came in the ZIP.
        assert first_run.media_dir.exists()


def test_real_import_media_disk_full_keeps_archive_ready_without_retry(
    first_run, tmp_path, monkeypatch
):
    from typer.testing import CliRunner

    import tweetnook.cli as cli
    from tests.archive_import.conftest import _write_archive_dir, _write_archive_zip
    from tests.conftest import patch_cli
    from tweetnook.jobs.activity_history import read_run
    from tweetnook.jobs.resource_failure import STORAGE_RECOVERY

    source = _write_archive_dir(tmp_path / "source", media_kind="video")
    archive = _write_archive_zip(source, tmp_path / "fixture.zip")
    downloads = []

    async def full(_client, *, url, destination):
        downloads.append(url)
        raise OSError(errno.ENOSPC, "No space left on device")

    monkeypatch.setattr("tweetnook.enrichment.media._download_file", full)
    with TestClient(server.app) as client:
        coord = server_state["setup_coordinator"]
        jobs = server_state["job_supervisor"]
        config = server_state["config"]
        config.fxtwitter.enabled = False
        patch_cli(monkeypatch, "load_config", lambda: (config, first_run))
        assert client.put("/api/setup/archive", content=archive.read_bytes()).status_code == 200
        assert client.post("/api/setup/archive/import").status_code == 202
        run_id = jobs.active_run_id
        with monkeypatch.context() as worker:
            worker.setenv("TWEETNOOK_ACTIVITY_RUN_ID", run_id)
            worker.setenv("TWEETNOOK_ACTIVITY_ORIGIN", "web")
            result = CliRunner().invoke(cli.app, jobs.calls[0]["cli_args"])
        assert result.exit_code == 2, result.output
        jobs.finish(result.exit_code)
        status = client.get("/api/setup").json()["archive"]
        assert status["browsable"] and status["imported"]
        assert status["initialization_state"] == "complete"
        assert status["media_state"] == "failed"
        assert status["followup_state"] == "failed"
        assert status["warnings"] == [STORAGE_RECOVERY]
        saved = read_run(first_run.data_dir, run_id)
        assert saved["status"] == "failed"
        media = next(step for step in saved["snapshot"]["steps"] if step["key"] == "media")
        assert media["state"] == "failed"
        assert STORAGE_RECOVERY in media["reason"]
        assert server_state["store"].list_media_rows(states={"pending"})
        assert len(downloads) == 1
        for _ in range(3):
            coord.reconcile()
        assert len(jobs.calls) == 1
        assert coord.pending_jobs() == []


def test_empty_archive_waits_for_the_archive_lock(first_run):
    held = ProcessLock(first_run.lock_file)
    held.acquire()
    try:
        with TestClient(server.app) as client:
            response = client.post("/api/setup/archive/empty")
            assert response.status_code == 409
            assert server_state["setup_coordinator"].state.initialization_mode is None
    finally:
        held.release()
    assert not first_run.database_path.exists()


def test_empty_archive_reports_a_full_disk(first_run, monkeypatch):
    monkeypatch.setattr("tweetnook.jobs.context.open_archive_store", full_disk)
    with TestClient(server.app) as client:
        response = client.post("/api/setup/archive/empty")
        assert response.status_code == 503
        coordinator = server_state["setup_coordinator"]
        assert coordinator.state.initialization_mode is None
        assert [n["id"] for n in coordinator.notices.list()] == ["initialization-start"]


def test_password_change_stays_current_when_setup_state_cannot_be_saved(first_run, monkeypatch):
    with TestClient(server.app, raise_server_exceptions=False) as client:
        assert client.post("/api/setup/archive/empty").status_code == 200
        monkeypatch.setattr(setup_coordinator, "atomic_write_json", full_disk)
        response = client.post(
            "/api/setup/complete",
            json={"skip_auth": True, "password": "test-secret", "confirm_password": "test-secret"},
        )
        assert response.status_code == 503
        assert "password_hash" in first_run.config_file.read_text(encoding="utf-8")
        assert server_state["setup_coordinator"].state.completed is False
        client.cookies.clear()
        assert client.get("/api/setup").status_code == 401
        assert client.get("/api/setup", auth=("any", "test-secret")).status_code == 200


def test_archive_upload_reports_a_full_disk(first_run, monkeypatch):
    monkeypatch.setattr("tweetnook.web.routes.setup.publish_file", full_disk)
    with TestClient(server.app) as client:
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w") as archive:
            archive.writestr("data/manifest.js", "window.__THAR_CONFIG = {};\n")
        response = client.put("/api/setup/archive", content=output.getvalue())
        assert response.status_code == 503
        assert "storage" in response.json()["detail"]["message"]
        assert not first_run.staged_archive_file.exists()
