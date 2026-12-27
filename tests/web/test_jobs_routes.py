from __future__ import annotations

from datetime import datetime
from io import StringIO
from types import SimpleNamespace

import pytest
from rich.console import Console

from tweetnook.config import (
    AppConfig,
    AuthConfig,
    CheckConfig,
    ScheduleConfig,
    TaggingConfig,
    XDGPaths,
)
from tweetnook.jobs.catalog import (
    JOBS,
    JOBS_BY_KEY,
    JobOptionsError,
    job_cli_args,
    option_defaults,
)
from tweetnook.jobs.pipeline import PipelineReporter
from tweetnook.jobs.scheduler import ScheduleManager
from tweetnook.jobs.supervisor import JobConflictError, JobSupervisor
from tweetnook.web.deps import server_state
from tweetnook.web.jobs import jobs_payload
from tweetnook.web.routes import activity, jobs, status


def test_web_thread_options_do_not_offer_targetless_refresh():
    threads = JOBS_BY_KEY["threads"]
    assert "refresh" not in {option.key for option in threads.options}
    with pytest.raises(JobOptionsError, match="Unknown option"):
        job_cli_args(threads, {"refresh": True}, AppConfig())


@pytest.mark.parametrize(
    "options", [{}, {"limit": 1, "reply_linked_depth": True, "max_linked_depth": 0}]
)
def test_web_thread_argv_passes_real_cli_and_feature_validation(paths, monkeypatch, options):
    import httpx
    from typer.testing import CliRunner

    from tests.conftest import patch_cli
    from tweetnook.cli import app
    from tweetnook.storage import open_archive_store

    config = AppConfig(auth=AuthConfig(auth_token="synthetic", ct0="synthetic", user_id="42"))
    store = open_archive_store(paths, create=True, config=config)
    store.close()
    patch_cli(monkeypatch, "load_config", lambda: (config, paths))
    monkeypatch.setattr(
        httpx.AsyncClient,
        "send",
        lambda *args, **kwargs: pytest.fail("empty archive must not send provider requests"),
    )
    args = job_cli_args(JOBS_BY_KEY["threads"], options, config)

    result = CliRunner().invoke(app, args)

    assert result.exit_code == 0, result.output
    assert "--refresh" not in args
    assert "all thread candidates already being expanded or known" in result.output


@pytest.mark.parametrize("job", JOBS, ids=lambda job: job.key)
def test_every_job_names_a_real_command_and_its_flags(job):
    import click
    import typer.main

    from tweetnook.cli import app

    command = typer.main.get_command(app)
    for word in job.cli:
        assert isinstance(command, click.Group), f"{job.title}: {word} is not a subcommand"
        command = command.commands[word]
    flags = {opt for param in command.params for opt in (*param.opts, *param.secondary_opts)}
    for option in job.options:
        for flag in (option.flag, *(choice.flag for choice in option.choices)):
            if flag is not None:
                assert flag in flags, f"{job.title} has no {flag}"
    if any(option.flag is None and option.kind != "choice" for option in job.options):
        assert any(isinstance(param, click.Argument) for param in command.params), job.title


def _paths(tmp_path) -> XDGPaths:
    return XDGPaths(config_dir=tmp_path / "config", data_dir=tmp_path, cache_dir=tmp_path / "c")


def test_run_options_become_the_same_cli_flags() -> None:
    config = AppConfig()
    threads = JOBS_BY_KEY["threads"]

    assert job_cli_args(threads, {}, config) == ["threads", "expand"]
    # Defaults (taken from config) are left out; changed values become flags.
    assert job_cli_args(
        threads,
        {"reply_linked_depth": True, "max_linked_depth": 50, "limit": "200"},
        config,
    ) == ["threads", "expand", "--reply-linked-depth", "1", "--limit", "200"]
    assert job_cli_args(JOBS_BY_KEY["tagging"], {"target": "123", "test": True}, config) == [
        "tag",
        "--test",
        "123",
    ]
    imported = job_cli_args(
        JOBS_BY_KEY["import"],
        {"enrich": False, "detail_lookups": 10, "regen": True},
        config,
        staged_archive="/data/archive.zip",
    )
    # Detail lookups don't apply once enrichment is off.
    assert imported == ["import", "x-archive", "--no-enrich", "--regen", "/data/archive.zip"]
    for bad in ({"limit": 0}, {"limit": "many"}, {"refresh": "yes"}, {"nope": True}):
        with pytest.raises(JobOptionsError):
            job_cli_args(threads, bad, config)
    with pytest.raises(JobOptionsError):
        job_cli_args(JOBS_BY_KEY["tagging"], {"model": "--debug"}, config)
    with pytest.raises(JobOptionsError, match="Choose an archive"):
        job_cli_args(JOBS_BY_KEY["import"], {}, config)


def test_scheduled_job_options_become_their_cli_flags() -> None:
    config = AppConfig(check=CheckConfig(detail_budget=75, context_enabled=True))
    sync, check = JOBS_BY_KEY["sync"], JOBS_BY_KEY["check"]

    assert job_cli_args(sync, {}, config) == ["sync"]
    assert job_cli_args(sync, {"mode": "normal"}, config) == ["sync"]
    assert job_cli_args(
        sync,
        {
            "mode": "backfill",
            "limit": 5,
            "media": False,
            "unfurl": False,
            "ocr": False,
            "max_linked_depth": 3,
        },
        config,
    ) == [
        "sync",
        "--backfill",
        "--limit",
        "5",
        "--max-linked-depth",
        "3",
        "--skip-media",
        "--skip-unfurl",
        "--skip-ocr",
    ]
    # One mode at a time, so the CLI's mutually exclusive mode flags can't be combined.
    for mode, flag in (
        ("head_only", "--head-only"),
        ("catch_up", "--catch-up"),
        ("full", "--full"),
    ):
        assert job_cli_args(sync, {"mode": mode}, config) == ["sync", flag]
    with pytest.raises(JobOptionsError):
        job_cli_args(sync, {"mode": "--debug"}, config)
    # Depth options don't apply without thread expansion.
    assert job_cli_args(sync, {"threads": False, "reply_linked_depth": True}, config) == [
        "sync",
        "--skip-threads",
    ]

    assert job_cli_args(check, {"detail_budget": 75}, config) == ["check"]
    assert job_cli_args(check, {"saves": False, "context": False, "detail_budget": 0}, config) == [
        "check",
        "--skip-saves",
        "--skip-context",
        "--detail-budget",
        "0",
    ]


def test_check_context_option_follows_the_context_setting() -> None:
    check = JOBS_BY_KEY["check"]
    context = next(option for option in check.options if option.key == "context")
    on, off = (AppConfig(check=CheckConfig(context_enabled=value)) for value in (True, False))

    assert context.as_dict(on)["unavailable"] is None
    assert context.as_dict(off)["unavailable"] == "Turned off in Settings."
    assert option_defaults(check, on)["context"] is True
    assert option_defaults(check, off)["context"] is False
    # With context checks off there is nothing to skip, whatever the request says.
    assert job_cli_args(check, {"context": False}, off) == ["check"]
    assert job_cli_args(check, {"context": True}, off) == ["check"]


def test_jobs_wait_in_a_queue_behind_the_running_one(tmp_path) -> None:
    supervisor = JobSupervisor(_paths(tmp_path), AppConfig())
    started: list[str] = []
    busy = {"value": True}

    def start(*, kind, cli_args, origin, title, run_id=None):
        if busy["value"]:
            raise JobConflictError("busy")
        started.append(kind)
        return {"started": True, "kind": kind, "run_id": run_id}

    supervisor.start = start  # type: ignore[method-assign]
    try:
        first = supervisor.enqueue(
            kind="media", cli_args=["media", "download"], origin="web", title="m"
        )
        supervisor.enqueue(kind="urls", cli_args=["unfurl"], origin="web", title="u")
        with pytest.raises(JobConflictError):
            supervisor.enqueue(kind="urls", cli_args=["unfurl"], origin="web", title="u")

        assert first == {
            "started": False,
            "queued": True,
            "kind": "media",
            "position": 1,
            "origin": "web",
            "run_id": supervisor.queue[0]["run_id"],
            "queued_at": supervisor.queue[0]["queued_at"],
        }
        assert first["run_id"] != supervisor.queue[1]["run_id"]
        assert [item["kind"] for item in supervisor.queue] == ["media", "urls"]
        assert "cli_args" not in supervisor.queue[0]

        busy["value"] = False
        assert supervisor._start_next() == {
            "started": True,
            "kind": "media",
            "run_id": first["run_id"],
        }
        assert supervisor.dequeue("urls", supervisor.queue[0]["run_id"]) is True
        assert supervisor._start_next() is None
        assert started == ["media"]
        assert supervisor.queue == []

        # With nothing running, a job starts right away.
        assert supervisor.enqueue(kind="check", cli_args=["check"], origin="web", title="c")[
            "started"
        ]
    finally:
        supervisor.shutdown(timeout=0)


def test_a_deferred_check_shows_as_waiting_and_can_be_skipped(
    tmp_path, monkeypatch, make_web_client
) -> None:
    config = AppConfig(
        schedule=ScheduleConfig(timezone="UTC"), check=CheckConfig(enabled=True, cadence="daily")
    )

    class Busy:
        active_kind = "sync"
        active_run_id = "run"

        def start(self, **_kwargs):
            raise JobConflictError("busy")

    manager = ScheduleManager(_paths(tmp_path), config, Busy())
    due = 4 * 3600.0  # 04:00 UTC on day 0, when tonight's check was due
    manager._state["check_next_run_at"] = due
    monkeypatch.setattr("tweetnook.jobs.scheduler.time", SimpleNamespace(time=lambda: due + 60))
    manager.tick()
    assert manager.check_status()["deferred"] is True

    server_state.update(paths=_paths(tmp_path), config=config, schedule_manager=manager)
    client = make_web_client(jobs.router)
    listed = client.get("/api/jobs").json()["jobs"]
    waiting = next(job["queue"] for job in listed if job["key"] == "check")
    # As the page sends it: the time it shows, in seconds. An older page has an earlier one.
    retry = int(datetime.fromisoformat(waiting["retry_at"]).timestamp())
    assert retry > due
    stale = client.delete("/api/jobs/check/queue", params={"retry_at": int(due)})
    assert (stale.status_code, stale.json()["detail"]["code"]) == (409, "not_queued")
    assert manager.check_status()["deferred"] is True

    removed = client.delete("/api/jobs/check/queue", params={"retry_at": retry})
    assert removed.status_code == 204
    assert manager.check_status()["deferred"] is False
    # The next check is tomorrow's, at its usual time.
    assert manager._state["check_next_run_at"] == due + 86_400


def test_jobs_endpoint_lists_state_last_and_next_runs(
    monkeypatch, tmp_path, make_web_client
) -> None:
    paths = _paths(tmp_path)
    server_state["paths"] = paths
    server_state["config"] = AppConfig()
    with PipelineReporter(
        Console(file=StringIO()),
        "tweetnook media download",
        interactive=False,
        state_path=paths.activity_status_file,
    ) as pipeline:
        pipeline.final_note("412 files downloaded")
    server_state["job_supervisor"] = SimpleNamespace(
        queue=[
            {
                "run_id": "queued-urls",
                "kind": "urls",
                "title": "tweetnook unfurl",
                "origin": "web",
                "queued_at": 1.0,
            }
        ],
        active=False,
    )
    server_state["schedule_manager"] = SimpleNamespace(
        status=lambda: {"enabled": True, "next_run_at": 5_000.0},
        check_status=lambda: {"on": False, "next_run_at": None, "deferred": False},
        sync_deferred=lambda: False,
    )
    client = make_web_client(jobs.router)

    # Automated tagging is offered only where its package is installed.
    monkeypatch.setattr("tweetnook.web.jobs.automated_tagging_installed", lambda: False)
    assert "tagging" not in {job["key"] for job in client.get("/api/jobs").json()["jobs"]}
    monkeypatch.setattr("tweetnook.web.jobs.automated_tagging_installed", lambda: True)

    data = client.get("/api/jobs").json()
    by_key = {job["key"]: job for job in data["jobs"]}

    assert list(by_key) == [
        "sync",
        "check",
        "threads",
        "articles",
        "media",
        "urls",
        "tagging",
        "ocr",
        "import",
        "enrich",
    ]
    assert (by_key["sync"]["next_run_at"], by_key["sync"]["with_sync"]) == (
        "1970-01-01T01:23:20Z",
        False,
    )
    assert (by_key["check"]["next_run_at"], by_key["check"]["with_sync"]) == (None, False)
    assert by_key["media"]["state"] == "succeeded"
    last = by_key["media"]["last_run"]
    assert (last["job"], last["state"], last["summary"]) == (
        "media",
        "succeeded",
        "412 files downloaded",
    )
    assert (by_key["media"]["next_run_at"], by_key["media"]["with_sync"]) == (None, True)
    assert by_key["urls"]["state"] == "queued"
    assert by_key["urls"]["queue"] == {
        "job": "urls",
        "run_id": "queued-urls",
        "origin": "web",
        "position": 1,
        "queued_at": "1970-01-01T00:00:01Z",
        "retry_at": None,
        "removable": True,
    }
    assert (by_key["import"]["next_run_at"], by_key["import"]["with_sync"]) == (None, False)
    # Tagging runs with sync only when it is turned on.
    assert by_key["tagging"]["with_sync"] is False
    # OCR runs with sync only once its model is downloaded.
    assert by_key["ocr"]["available"] is False and by_key["ocr"]["with_sync"] is False
    assert by_key["threads"]["defaults"]["max_linked_depth"] == 50
    assert {option["key"] for option in by_key["media"]["options"]} == {
        "photos_only",
        "retry_failed",
        "limit",
    }
    assert data["runs_this_week"] == 1
    media_limit = next(option for option in by_key["media"]["options"] if option["key"] == "limit")
    assert media_limit["unit"] == "items"
    assert "poster files" in media_limit["help"]
    assert set(data) == {"jobs", "runs_this_week"}
    assert client.get("/api/v1/jobs").status_code == 404


def test_jobs_panel_describes_accepted_values(tmp_path, make_web_client):
    server_state["paths"] = _paths(tmp_path)
    client = make_web_client(jobs.router)
    panel = client.get("/api/jobs").json()
    catalog = {job["key"]: job for job in panel["jobs"]}
    for job in catalog.values():
        assert job["defaults"].keys() == {option["key"] for option in job["options"]}
    sync = {o["key"]: o for o in catalog["sync"]["options"]}
    assert sync["media"]["kind"] == "negflag"
    assert sync["reply_linked_depth"]["kind"] == "level"
    assert sync["limit"]["kind"] == "int"
    assert sync["limit"]["unit"] == "pages"
    assert sync["limit"]["minimum"] == 1
    assert sync["max_linked_depth"]["disabled_when"] == [["threads", False]]
    assert next(c for c in sync["mode"]["choices"] if c["value"] == "full")["danger"] is True
    assert sync["mode"]["kind"] == "choice"
    assert {c["value"] for c in sync["mode"]["choices"]} >= {"normal", "backfill"}
    assert catalog["sync"]["defaults"]["media"] is True
    assert next(job for job in panel["jobs"] if job["key"] == "sync")["command"] == "tweetnook sync"


def test_run_endpoint_validates_and_queues(tmp_path, make_web_client) -> None:
    server_state["paths"] = _paths(tmp_path)
    server_state["config"] = AppConfig()
    calls: list[dict] = []

    class Supervisor:
        def enqueue(self, **kwargs):
            calls.append(kwargs)
            # The worker may have already started by the time the endpoint responds.
            return {
                "started": False,
                "queued": True,
                "kind": kwargs["kind"],
                "position": 1,
                "run_id": "queued-media",
                "origin": "web",
                "queued_at": 1765249200.0,
            }

        def dequeue(self, kind, run_id):
            return kind == "media" and run_id == "queued-media"

    server_state["job_supervisor"] = Supervisor()
    server_state["schedule_manager"] = None
    client = make_web_client(jobs.router)

    response = client.post("/api/jobs/media/run", json={"options": {"photos_only": True}})

    assert response.status_code == 202
    assert response.json() == {
        "run": None,
        "queue": {
            "job": "media",
            "run_id": "queued-media",
            "origin": "web",
            "position": 1,
            "queued_at": "2025-12-09T03:00:00Z",
            "retry_at": None,
            "removable": True,
        },
    }
    assert calls == [
        {
            "kind": "media",
            "cli_args": ["media", "download", "--photos-only"],
            "origin": "web",
            "title": "tweetnook media download",
        }
    ]
    assert client.post("/api/jobs/media/run", json={"optinos": {"limit": 1}}).status_code == 422
    assert len(calls) == 1
    negative = client.post("/api/jobs/media/run", json={"options": {"limit": -1}})
    assert negative.status_code == 422
    assert negative.json()["detail"]["code"] == "invalid_options"
    assert [issue["loc"] for issue in negative.json()["detail"]["errors"]] == [
        ["body", "options", "limit"]
    ]
    unknown = client.post("/api/jobs/media/run", json={"options": {"b": 1, "a": 2}})
    assert [issue["loc"][-1] for issue in unknown.json()["detail"]["errors"]] == ["a", "b"]
    assert client.post("/api/v1/jobs/import/run", json={}).status_code == 404
    no_archive = client.post("/api/jobs/import/run", json={}).json()["detail"]
    assert (no_archive["code"], no_archive["errors"][0]["loc"]) == (
        "invalid_options",
        ["body", "options", "archive"],
    )
    staged = server_state["paths"].staged_archive_file
    staged.parent.mkdir(parents=True, exist_ok=True)
    staged.write_bytes(b"fixture")
    assert client.post("/api/v1/jobs/import/run", json={}).status_code == 404
    assert len(calls) == 1
    assert (
        client.post("/api/jobs/import/run", json={"options": {"offline": True}}).status_code == 202
    )
    assert calls[-1]["cli_args"] == ["import", "x-archive", "--offline", str(staged)]
    assert client.post("/api/jobs/nope/run", json={}).status_code == 404
    removed = client.delete("/api/jobs/media/queue?run_id=queued-media")
    assert (removed.status_code, removed.content) == (204, b"")
    waiting = client.delete("/api/jobs/urls/queue?run_id=queued-urls")
    assert (waiting.status_code, waiting.json()["detail"]["code"]) == (409, "not_queued")


def test_queue_identity_across_endpoints_and_resubmission(tmp_path, make_web_client, monkeypatch):
    paths = _paths(tmp_path)
    supervisor = JobSupervisor(paths, AppConfig())
    monkeypatch.setattr(supervisor, "external_activity_is_running", lambda: True)
    server_state.update(paths=paths, job_supervisor=supervisor)
    client = make_web_client(
        [jobs.router, status.router, activity.router, activity.internal_router]
    )
    try:
        path = "/api/jobs/media"
        entry = client.post(f"{path}/run", json={}).json()["queue"]
        assert entry["run_id"] and entry["position"] == 1
        assert client.get("/api/v1/status").json()["queue"] == [entry]
        catalog = client.get("/api/jobs").json()["jobs"]
        assert next(job["queue"] for job in catalog if job["key"] == "media") == entry
        run_path = f"/api/v1/runs/{entry['run_id']}"
        run = client.get(run_path).json()
        assert run["run_id"] == entry["run_id"]
        assert (run["job"], run["state"], run["started_at"]) == ("media", "queued", None)
        assert run["progress"] == {"active_step": None, "steps": [], "issues": []}
        assert (
            client.post(f"/api/activity/runs/{entry['run_id']}/stop").json()["detail"]["code"]
            == "not_running"
        )
        before = supervisor.change_key
        assert client.delete(f"{path}/queue").status_code == 422
        removal = f"{path}/queue?run_id={entry['run_id']}"
        assert client.delete(removal).status_code == 204
        replacement = client.post(f"{path}/run", json={}).json()["queue"]
        assert replacement["run_id"] != entry["run_id"]
        assert client.delete(removal).status_code == 409
        assert supervisor.queue[0]["run_id"] == replacement["run_id"]
        assert supervisor.change_key != before
        assert client.get(run_path).status_code == 404
    finally:
        supervisor.shutdown(timeout=0)


def test_run_endpoint_answers_with_the_started_run(tmp_path, make_web_client) -> None:
    server_state["paths"] = _paths(tmp_path)
    server_state["config"] = AppConfig()

    class Supervisor:
        def enqueue(self, **kwargs):
            return {"started": True, "kind": kwargs["kind"], "run_id": "run-1"}

    server_state["job_supervisor"] = Supervisor()
    server_state["schedule_manager"] = None
    client = make_web_client(jobs.router)

    response = client.post("/api/jobs/media/run", json={})

    assert response.status_code == 202
    body = response.json()
    # Both keys are always present; the one that doesn't apply is null.
    assert body["queue"] is None
    assert (body["run"]["run_id"], body["run"]["state"]) == ("run-1", "running")


@pytest.mark.parametrize("key", ["import", "enrich"])
@pytest.mark.parametrize("failed", [False, True])
def test_setup_jobs_retain_steps_and_errors_after_finishing(
    tmp_path, make_web_client, key, failed
) -> None:
    paths = _paths(tmp_path)
    server_state["paths"] = paths
    server_state["config"] = AppConfig()
    job = JOBS_BY_KEY[key]
    with PipelineReporter(
        Console(file=StringIO()),
        job.title,
        interactive=False,
        state_path=paths.activity_status_file,
    ) as pipeline:
        pipeline.add_step("archive-enrich", "Enrichment", total=12, unit="posts")
        pipeline.start_step("archive-enrich", activity="Looking up posts")
        if failed:
            pipeline.fail_step("archive-enrich", "Replay source unavailable")
        else:
            pipeline.complete_step("archive-enrich", "12 posts enriched")
    # A later job replaces the current activity file, as Setup's media job does.
    with PipelineReporter(
        Console(file=StringIO()),
        "tweetnook media download",
        interactive=False,
        state_path=paths.activity_status_file,
    ):
        pass
    client = make_web_client(jobs.router)

    for _ in range(2):  # New requests recover the run from durable history.
        data = client.get("/api/jobs").json()
        retained = next(item for item in data["jobs"] if item["key"] == key)
        assert retained["state"] == ("failed" if failed else "succeeded")
        run = retained["last_run"]
        assert (run["job"], run["command"]) == (key, job.title)
        assert run["state"] == ("failed" if failed else "succeeded")
        step = run["progress"]["steps"][0]
        assert step["state"] == ("failed" if failed else "complete")
        if failed:
            assert "Replay source unavailable" in step["reason"]


def test_tagging_and_ocr_run_with_sync_once_they_are_set_up(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr("tweetnook.web.jobs.automated_tagging_installed", lambda: True)

    def with_sync(config: AppConfig) -> dict[str, bool]:
        payload = jobs_payload(
            config=config,
            data_dir=tmp_path,
            active=None,
            queue=[],
            schedule={},
            check={},
            sync_deferred=False,
        )
        return {
            job["key"]: job["with_sync"]
            for job in payload["jobs"]
            if job["key"] in {"tagging", "ocr"}
        }

    on = AppConfig(tagging=TaggingConfig(enabled=True))
    assert with_sync(AppConfig()) == {"tagging": False, "ocr": False}
    assert with_sync(on) == {"tagging": True, "ocr": False}
    monkeypatch.setattr("tweetnook.web.jobs.missing_reason", lambda _dir, _model: None)
    assert with_sync(AppConfig()) == {"tagging": False, "ocr": True}


def test_a_first_sync_shows_the_jobs_it_covers_as_running() -> None:
    def states(title: str, step: str) -> dict[str, str]:
        payload = jobs_payload(
            config=AppConfig(),
            data_dir=None,
            active={"title": title, "steps": [{"key": step, "state": "active"}]},
            queue=[],
            schedule={"enabled": False, "next_run_at": None},
            check={"deferred": False, "next_run_at": None},
            sync_deferred=False,
        )
        return {job["key"]: job["state"] for job in payload["jobs"]}

    first = states("tweetnook import enrich", "threads")
    assert (first["enrich"], first["sync"]) == ("running", "in_sync")
    assert (first["threads"], first["media"]) == ("in_sync", "never")
    # An import only saves the archive; collecting from X comes after it.
    assert states("tweetnook import x-archive", "archive-likes")["sync"] == "never"


def test_deferred_runs_show_as_queued_jobs_without_a_place_in_line() -> None:
    payload = jobs_payload(
        config=AppConfig(),
        data_dir=None,
        active=None,
        queue=[],
        schedule={"enabled": True, "next_run_at": 1765260000},
        check={"deferred": True, "next_run_at": 1765249200},
        sync_deferred=True,
    )
    by_key = {job["key"]: job for job in payload["jobs"]}

    assert by_key["check"]["queue"] == {
        "job": "check",
        "origin": "schedule",
        "position": None,
        "run_id": None,
        "queued_at": None,
        "retry_at": "2025-12-09T03:00:00Z",
        "removable": True,
    }
    assert by_key["sync"]["queue"] == {
        "job": "sync",
        "origin": "schedule",
        "position": None,
        "run_id": None,
        "queued_at": None,
        "retry_at": "2025-12-09T06:00:00Z",
        "removable": False,
    }


def test_a_job_the_supervisor_refuses_answers_with_its_reason(tmp_path, make_web_client) -> None:
    server_state["paths"] = _paths(tmp_path)
    server_state["config"] = AppConfig()

    class Supervisor:
        def enqueue(self, **kwargs):
            raise JobConflictError("Media download is already queued.", "already_queued")

    server_state["job_supervisor"] = Supervisor()
    response = make_web_client(jobs.router).post("/api/jobs/media/run", json={})

    assert response.status_code == 409
    assert response.json() == {
        "detail": {"code": "already_queued", "message": "Media download is already queued."}
    }
