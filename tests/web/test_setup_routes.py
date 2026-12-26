from __future__ import annotations

import asyncio
import io
import json
import subprocess
import tomllib
import zipfile
from pathlib import Path
from types import SimpleNamespace

import pytest

from tweetnook import config as config_module
from tweetnook.config import XDGPaths, ensure_paths
from tweetnook.web.deps import server_state
from tweetnook.web.notices import NoticeStore
from tweetnook.web.routes import setup
from tweetnook.web.setup_coordinator import SetupCoordinator


class SetupStore:
    def __init__(self, *, imported: bool = False, pending: int = 0) -> None:
        self.imported = imported
        self.pending = pending

    def has_completed_archive_import(self) -> bool:
        return self.imported

    def count_incomplete_initial_enrichment(self) -> int:
        return self.pending

    def get_archive_owner_id(self):
        return getattr(self, "owner_id", None)

    def apply_config(self, config):
        self.config = config


def _paths(tmp_path: Path) -> XDGPaths:
    return ensure_paths(
        XDGPaths(
            config_dir=tmp_path / "config",
            data_dir=tmp_path / "data",
            cache_dir=tmp_path / "cache",
        )
    )


def _install_coordinator(paths):
    server_state["config"] = config_module.AppConfig()
    server_state["setup_coordinator"] = SetupCoordinator(
        paths, server_state, lambda: None, lambda: None, NoticeStore(paths.notices_file)
    )


def _zip_bytes() -> bytes:
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w") as archive:
        archive.writestr("data/manifest.js", "window.__THAR_CONFIG = {};\n")
    return output.getvalue()


def test_setup_status_masks_auth_and_reports_import_readiness(
    monkeypatch, tmp_path: Path, make_web_client
) -> None:
    paths = _paths(tmp_path)
    monkeypatch.setattr(
        setup,
        "load_config",
        lambda: (
            config_module.AppConfig.model_validate(
                {
                    "auth": {"auth_token": "secret", "ct0": "csrf", "user_id": "42"},
                    "schedule": {"enabled": True},
                    "sync": {"collections": ["tweets"]},
                }
            ),
            paths,
        ),
    )
    server_state.update({"paths": paths, "store": SetupStore()})
    client = make_web_client(setup.router)

    response = client.get("/api/setup")

    assert response.status_code == 200
    payload = response.json()
    assert payload["auth"]["configured"] is True
    assert payload["auth"]["verified"] is False
    assert payload["auth"]["values"]["auth_token"] == "********"
    assert payload["archive"]["imported"] is False
    assert payload["archive"]["enriched"] is False
    assert payload["archive"]["warnings"]
    assert payload["schedule"] == {"enabled": True, "collections": ["tweets"]}


def test_archive_upload_import_and_clear_are_real_guarded_actions(
    tmp_path, make_web_client
) -> None:
    paths = _paths(tmp_path)
    store = SetupStore(imported=True, pending=7)

    class Supervisor:
        active = False
        active_run_id = None
        active_kind = None

        def external_activity_is_running(self):
            return False

        @staticmethod
        def start(**kwargs):
            kwargs.pop("run_id")
            assert kwargs == {
                "kind": "import",
                "cli_args": [
                    "import",
                    "x-archive",
                    str(paths.staged_archive_file),
                    "--defer-followup",
                ],
                "origin": "web",
                "title": "tweetnook import x-archive",
            }
            return {"started": True, "kind": "import", "run_id": "run", "pid": 42}

    server_state.update({"paths": paths, "store": store, "job_supervisor": Supervisor()})
    _install_coordinator(paths)
    client = make_web_client(setup.router)

    invalid = client.put("/api/setup/archive", content=b"not a zip")
    assert invalid.status_code == 422
    assert not paths.staged_archive_file.exists()

    uploaded = client.put(
        "/api/setup/archive",
        content=_zip_bytes(),
        headers={"Content-Type": "application/zip"},
    )
    assert uploaded.status_code == 200
    assert uploaded.json()["uploaded"] is True
    assert uploaded.json()["pending_enrichment"] == 7

    started = client.post("/api/setup/archive/import")
    assert started.status_code == 202
    assert started.json()["kind"] == "import"

    cleared = client.delete("/api/setup/archive")
    assert cleared.status_code == 200
    assert cleared.json()["uploaded"] is False
    assert not paths.staged_archive_file.exists()


def test_setup_import_can_skip_all_live_followup(tmp_path, make_web_client) -> None:
    paths = _paths(tmp_path)

    class Supervisor:
        active = False
        active_run_id = None
        active_kind = None

        def external_activity_is_running(self):
            return False

        @staticmethod
        def start(**kwargs):
            assert kwargs["cli_args"] == [
                "import",
                "x-archive",
                str(paths.staged_archive_file),
                "--defer-followup",
            ]
            return {"started": True, "kind": "import", "run_id": kwargs["run_id"]}

    server_state.update({"paths": paths, "store": SetupStore(), "job_supervisor": Supervisor()})
    _install_coordinator(paths)
    client = make_web_client(setup.router)
    assert client.put("/api/setup/archive", content=_zip_bytes()).status_code == 200
    assert client.post("/api/setup/archive/import?offline=true").status_code == 202


def test_setup_auth_is_saved_only_after_successful_candidate_probe(
    monkeypatch, tmp_path: Path, make_web_client
) -> None:
    paths = _paths(tmp_path)
    paths.config_file.write_text(
        '[auth]\nauth_token = "secret"\nct0 = "csrf"\nuser_id = ""\n',
        encoding="utf-8",
    )

    def load_test_config():
        raw = tomllib.loads(paths.config_file.read_text(encoding="utf-8"))
        return config_module.AppConfig.model_validate(raw), paths

    monkeypatch.setattr(setup, "load_config", load_test_config)
    probe_results = [
        subprocess.CompletedProcess([], 2, "", "candidate rejected"),
        subprocess.CompletedProcess([], 0, "bookmarks: ready\nlikes: ready\n", ""),
    ]
    probe_envs: list[dict[str, str]] = []
    probe_configs: list[dict[str, object]] = []

    def run_probe(*args, **kwargs):
        probe_envs.append(kwargs["env"])
        config_path = Path(kwargs["env"]["XDG_CONFIG_HOME"]) / "tweetnook" / "config.toml"
        probe_configs.append(tomllib.loads(config_path.read_text(encoding="utf-8")))
        return probe_results.pop(0)

    monkeypatch.setattr(setup.subprocess, "run", run_probe)
    verification = SimpleNamespace(auth_verified=False)

    def mark_verified():
        verification.auth_verified = True

    server_state.update(
        {
            "paths": paths,
            "store": SetupStore(),
            "setup_coordinator": SimpleNamespace(
                state=verification,
                auth_was_verified=mark_verified,
            ),
        }
    )
    client = make_web_client(setup.router)

    failed = client.put(
        "/api/setup/auth",
        json={
            "auth_token": "bad-token",
            "ct0": "bad-csrf",
            "user_id": "99",
        },
    )
    assert failed.status_code == 422
    assert "candidate rejected" in failed.json()["detail"]["message"]
    assert verification.auth_verified is False
    config, _ = load_test_config()
    assert config.auth.auth_token == "secret"
    assert config.auth.ct0 == "csrf"
    assert config.auth.user_id == ""

    saved = client.put(
        "/api/setup/auth",
        json={
            "auth_token": "********",
            "ct0": "********",
            "user_id": "42",
        },
    )
    assert saved.status_code == 200
    assert saved.json()["configured"] is True
    assert saved.json()["verified"] is True
    config, _ = load_test_config()
    assert config.auth.auth_token == "secret"
    assert config.auth.ct0 == "csrf"
    assert config.auth.user_id == "42"
    assert probe_envs[0]["XDG_CONFIG_HOME"] != str(paths.config_dir.parent)
    assert "TWEETNOOK_AUTH_TOKEN" not in probe_envs[0]
    assert "TWEETNOOK_CT0" not in probe_envs[0]
    assert "TWEETNOOK_USER_ID" not in probe_envs[0]
    assert probe_configs[0]["auth"] == {
        "auth_token": "bad-token",
        "ct0": "bad-csrf",
        "user_id": "99",
    }
    assert probe_configs[1]["auth"] == {
        "auth_token": "secret",
        "ct0": "csrf",
        "user_id": "42",
    }

    rejected = client.put("/api/setup/auth", json={"browser": "firefox"})
    assert rejected.status_code == 422


def test_setup_schedule_saves_before_the_scheduler_starts(
    monkeypatch, tmp_path: Path, make_web_client
) -> None:
    paths = _paths(tmp_path)
    paths.config_file.write_text("", encoding="utf-8")

    def load_test_config():
        raw = tomllib.loads(paths.config_file.read_text(encoding="utf-8"))
        return config_module.AppConfig.model_validate(raw), paths

    monkeypatch.setattr(setup, "load_config", load_test_config)
    server_state.update({"paths": paths, "schedule_manager": None})
    client = make_web_client(setup.router)

    initial = client.get("/api/setup/schedule").json()
    assert initial["config"]["enabled"] is False
    assert initial["collections"] == ["bookmarks", "likes"]

    schedule = {**initial["config"], "enabled": True, "cadence": "weekly", "weekday": 2}
    response = client.put(
        "/api/setup/schedule",
        json={"schedule": schedule, "collections": ["tweets", "bookmarks"]},
    )

    assert response.status_code == 200
    assert response.json()["config"]["cadence"] == "weekly"
    assert response.json()["collections"] == ["bookmarks", "tweets"]
    saved = tomllib.loads(paths.config_file.read_text(encoding="utf-8"))
    assert saved["schedule"]["enabled"] is True
    assert saved["schedule"]["weekday"] == 2
    assert saved["sync"]["collections"] == ["bookmarks", "tweets"]
    assert server_state["config"].sync.collections == ["bookmarks", "tweets"]

    rejected = client.put("/api/setup/schedule", json={"schedule": schedule, "collections": []})
    assert rejected.status_code == 422


def test_a_finished_agent_setup_is_recorded_once_and_survives_a_restart(tmp_path, make_web_client):
    paths = _paths(tmp_path)
    server_state["job_supervisor"] = SimpleNamespace(
        active=False, active_run_id=None, active_kind=None, queue=()
    )
    _install_coordinator(paths)
    client = make_web_client(setup.router)
    assert client.get("/api/setup").json()["addons"] == []

    first = client.post("/api/setup/addons/agent-tagging/done")
    assert first.json()["addons"] == ["agent-tagging"]
    client.post("/api/setup/addons/agent-search/done")
    again = client.post("/api/setup/addons/agent-tagging/done")
    assert again.json()["addons"] == ["agent-tagging", "agent-search"]
    # The other add-ons are set up by what they need, so there is nothing to record.
    assert client.post("/api/setup/addons/ocr/done").status_code == 422

    # A new coordinator reads only what was saved, as after a restart.
    _install_coordinator(paths)
    assert client.get("/api/setup").json()["addons"] == ["agent-tagging", "agent-search"]


@pytest.mark.parametrize("state_file", ["released", "missing"])
def test_an_install_from_before_addons_is_shown_them_once(state_file, tmp_path, make_web_client):
    paths = _paths(tmp_path)
    paths.database_path.touch()
    if state_file == "released":
        # What 1.6.0 saved: Setup finished, and nothing about add-ons.
        saved = {"version": 1, "completed": True, "initialization_mode": "import"}
        paths.setup_state_file.parent.mkdir(parents=True, exist_ok=True)
        paths.setup_state_file.write_text(json.dumps(saved), encoding="utf-8")
    server_state["job_supervisor"] = SimpleNamespace(
        active=False, active_run_id=None, active_kind=None, queue=()
    )
    _install_coordinator(paths)
    client = make_web_client(setup.router)
    assert client.get("/api/setup").json()["introduce_addons"] is True

    # It stays until it's closed, across a restart too.
    _install_coordinator(paths)
    assert client.get("/api/setup").json()["introduce_addons"] is True
    assert client.post("/api/setup/extras/done").status_code == 200
    assert client.get("/api/setup").json()["introduce_addons"] is False

    _install_coordinator(paths)
    status = client.get("/api/setup").json()
    assert status["introduce_addons"] is False
    assert status["completed"] is True


@pytest.mark.parametrize(
    ("tagging", "active"),
    [
        ({"enabled": True, "api_key": "made-up-key"}, True),
        # A sync tags only with both, so neither of these is using it.
        ({"enabled": False, "api_key": "made-up-key"}, False),
        ({"enabled": True}, False),
        ({}, False),
    ],
)
def test_setup_status_says_whether_syncs_tag_with_gemini(
    tagging, active, monkeypatch, tmp_path, make_web_client
):
    paths = _paths(tmp_path)
    config = config_module.AppConfig.model_validate({"tagging": tagging})
    monkeypatch.setattr(setup, "load_config", lambda: (config, paths))
    server_state.update({"paths": paths, "store": SetupStore()})
    response = make_web_client(setup.router).get("/api/setup")

    assert response.json()["automated_tagging"] == {"active": active}
    assert "made-up-key" not in response.text


def _start_tagging(paths, **tagging):
    """Start up as the server does, with this tagging configuration."""
    _install_coordinator(paths)
    server_state["config"] = config_module.AppConfig.model_validate({"tagging": tagging})
    coordinator = server_state["setup_coordinator"]
    server_state["notices"] = coordinator.notices
    coordinator.announce_tagging_retirement()
    return coordinator.notices


def test_tagging_with_gemini_raises_its_retirement_notice_once(tmp_path):
    paths = _paths(tmp_path)
    paths.database_path.touch()
    gemini = {"enabled": True, "api_key": "made-up-key"}
    assert _start_tagging(paths).list() == []
    assert _start_tagging(paths, enabled=False, api_key="made-up-key").list() == []

    notices = _start_tagging(paths, **gemini)
    [notice] = notices.list()
    assert (notice["title"], notice["action"], notice["dismissed"]) == (
        "Automated tagging is being retired",
        "agent-tagging",
        False,
    )
    assert len(_start_tagging(paths, **gemini).list()) == 1

    # Dismissed and cleared, it's gone for good, though tagging with Gemini is still on.
    notices = _start_tagging(paths, **gemini)
    notices.dismiss_all()
    notices.clear_dismissed()
    assert _start_tagging(paths, **gemini).list() == []


def test_turning_gemini_tagging_off_withdraws_its_retirement_notice(monkeypatch, tmp_path):
    from tweetnook.web import runtime_config

    paths = _paths(tmp_path)
    paths.database_path.touch()
    notices = _start_tagging(paths, enabled=True, api_key="made-up-key")
    notices.add("job-1", "Sync failed", "Its log has the details.")
    still_on = config_module.AppConfig.model_validate(
        {"tagging": {"enabled": True, "api_key": "another-key"}}
    )
    monkeypatch.setattr(runtime_config, "config_snapshot_is_current", lambda config: True)
    runtime_config.reload_server_config(still_on)
    assert len(notices.list()) == 2

    runtime_config.reload_server_config(config_module.AppConfig())
    assert [item["id"] for item in notices.list()] == ["job-1"]


@pytest.mark.parametrize(("addon", "still_on"), [("agent-tagging", False), ("agent-search", True)])
def test_setting_up_agent_tagging_turns_gemini_tagging_off(
    addon, still_on, tmp_path, make_web_client
):
    paths = _paths(tmp_path)
    paths.database_path.touch()
    notices = _start_tagging(paths, enabled=True, api_key="made-up-key")
    paths.config_file.write_text(
        '[tagging]\nenabled = true\napi_key = "made-up-key"\nmodel = "gemini-test"\n',
        encoding="utf-8",
    )
    response = make_web_client(setup.router).post(f"/api/setup/addons/{addon}/done")

    assert response.json() == {"addons": [addon], "automated_tagging": {"active": still_on}}
    # The rest of its settings stay, for someone who turns it back on.
    saved = tomllib.loads(paths.config_file.read_text(encoding="utf-8"))["tagging"]
    assert (saved["api_key"], saved["model"]) == ("made-up-key", "gemini-test")
    assert server_state["config"].tagging.active is still_on
    assert len(notices.list()) == (1 if still_on else 0)


def test_gemini_tagging_that_could_not_be_turned_off_fails_the_setup(
    monkeypatch, tmp_path, make_web_client
):
    paths = _paths(tmp_path)
    _start_tagging(paths, enabled=True, api_key="made-up-key")

    def disk_full(*_args, **_kwargs):
        raise OSError("No space left on device")

    monkeypatch.setattr(setup, "save_server_config", disk_full)
    response = make_web_client(setup.router).post("/api/setup/addons/agent-tagging/done")

    assert response.status_code == 503
    assert server_state["config"].tagging.active is True


def test_archive_owner_prefills_and_persists_connection_id(monkeypatch, tmp_path, make_web_client):
    paths = _paths(tmp_path)
    paths.config_file.write_text("", encoding="utf-8")
    store = SetupStore(imported=True)
    store.owner_id = "4242"
    server_state.update(paths=paths, store=store)

    def load():
        return config_module.AppConfig.model_validate(
            tomllib.loads(paths.config_file.read_text())
        ), paths

    monkeypatch.setattr(setup, "load_config", load)
    candidates = []

    def probe(candidate):
        candidates.append(candidate)
        return subprocess.CompletedProcess([], 0, "OK", "")

    monkeypatch.setattr(setup, "_test_auth_candidate", probe)
    client = make_web_client(setup.router)
    assert client.get("/api/setup").json()["auth"]["values"]["user_id"] == "4242"
    response = client.put(
        "/api/setup/auth", json={"auth_token": "synthetic", "ct0": "synthetic", "user_id": ""}
    )
    assert response.status_code == 200
    assert candidates[-1].user_id == "4242"
    assert load()[0].auth.user_id == "4242"
    response = client.put("/api/setup/auth", json={"user_id": "5151"})
    assert response.status_code == 200
    assert candidates[-1].user_id == "5151"  # Explicit choices remain editable.


def test_replay_owner_is_an_id_fallback(monkeypatch, tmp_path, make_web_client):
    paths = _paths(tmp_path)
    monkeypatch.setattr(setup, "load_config", lambda: (config_module.AppConfig(), paths))
    server_state.update(paths=paths)
    setup._write_replay_status(paths, {"owner_user_id": "4242"})
    client = make_web_client(setup.router)
    assert client.get("/api/setup").json()["auth"]["values"]["user_id"] == "4242"


def test_confirmed_collections_require_id_only_when_connected(
    monkeypatch, tmp_path, make_web_client
):
    paths = _paths(tmp_path)
    paths.config_file.write_text("", encoding="utf-8")

    def load():
        return config_module.AppConfig.model_validate(
            tomllib.loads(paths.config_file.read_text())
        ), paths

    monkeypatch.setattr(setup, "load_config", load)
    server_state.update(
        paths=paths, setup_coordinator=SimpleNamespace(state=SimpleNamespace(auth_verified=True))
    )
    client = make_web_client(setup.router)
    payload = {"schedule": config_module.ScheduleConfig().model_dump(), "collections": ["likes"]}
    response = client.put("/api/setup/schedule", json=payload)
    assert response.status_code == 422
    assert "numeric X user ID" in response.json()["detail"]["message"]
    payload["collections"] = ["bookmarks"]
    assert client.put("/api/setup/schedule", json=payload).status_code == 200
    server_state["setup_coordinator"].state.auth_verified = False
    payload["collections"] = ["likes"]
    assert client.put("/api/setup/schedule", json=payload).status_code == 200


def test_archive_publication_runs_off_the_event_loop(
    tmp_path, make_web_client, monkeypatch
) -> None:
    paths = _paths(tmp_path)

    class Supervisor:
        active = False
        active_run_id = None
        active_kind = None

        def external_activity_is_running(self):
            return False

    server_state.update({"paths": paths, "store": SetupStore(), "job_supervisor": Supervisor()})
    _install_coordinator(paths)
    client = make_web_client(setup.router)
    original = setup.publish_file
    on_event_loop = []

    def recording(*args, **kwargs):
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            on_event_loop.append(False)
        else:
            on_event_loop.append(True)
        return original(*args, **kwargs)

    monkeypatch.setattr(setup, "publish_file", recording)
    response = client.put(
        "/api/setup/archive", content=_zip_bytes(), headers={"Content-Type": "application/zip"}
    )
    assert response.status_code == 200
    assert on_event_loop == [False]
    assert paths.staged_archive_file.exists()
