from __future__ import annotations

import tomllib
from pathlib import Path
from types import SimpleNamespace

import pytest

from tweetnook.config import AppConfig, load_config, update_config_values
from tweetnook.jobs.scheduler import ScheduleManager
from tweetnook.storage import open_archive_store
from tweetnook.web.avatar_cache import AvatarCacheManager
from tweetnook.web.deps import server_state
from tweetnook.web.routes import config as config_routes


def _env(tmp_path: Path) -> dict[str, str]:
    return {
        "XDG_CONFIG_HOME": str(tmp_path / "config-home"),
        "XDG_DATA_HOME": str(tmp_path / "data-home"),
        "XDG_CACHE_HOME": str(tmp_path / "cache-home"),
    }


def _use_temp_config(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    env = _env(tmp_path)
    from tweetnook.config import ensure_paths, resolve_paths, upgrade_config

    upgrade_config(ensure_paths(resolve_paths(env)))
    config, paths = load_config(env)
    monkeypatch.setattr("tweetnook.config.load_config", lambda: load_config(env))
    monkeypatch.setattr("tweetnook.web.runtime_config.load_config", lambda: load_config(env))
    return config, paths


def test_get_config_returns_masked_values_and_explicit(
    monkeypatch, make_web_client, tmp_path: Path
) -> None:
    _, paths = _use_temp_config(monkeypatch, tmp_path)
    paths.config_file.write_text(
        """
[auth]
auth_token = "auth-secret"
ct0 = "csrf-secret"
user_id = "123"

[web]
password_hash = "password-secret"
app_password = "app-password-secret"
read_only_app_password = "reader-secret"
port = 9000

[database]
cache_size_kb = 786432

[tagging]
api_key = "gemini-secret"
""".lstrip(),
        encoding="utf-8",
    )
    client = make_web_client(config_routes.router)

    response = client.get("/api/config")

    assert response.status_code == 200
    data = response.json()
    assert data["values"]["auth"]["auth_token"] == "********"
    assert data["values"]["auth"]["ct0"] == "********"
    assert data["values"]["web"]["password_hash"] == "********"
    assert data["values"]["web"]["read_only_app_password"] == "********"
    assert data["values"]["web"]["app_password"] == "********"
    assert data["values"]["tagging"]["api_key"] == "********"
    assert data["values"]["web"]["port"] == 9000
    assert data["explicit"] == [
        "auth.auth_token",
        "auth.ct0",
        "auth.user_id",
        "database.cache_size_kb",
        "tagging.api_key",
        "web.port",
    ]


def test_get_config_blank_auth_placeholders_are_unset(
    monkeypatch, make_web_client, tmp_path: Path
) -> None:
    _use_temp_config(monkeypatch, tmp_path)
    client = make_web_client(config_routes.router)

    data = client.get("/api/config").json()

    assert data["values"]["auth"]["auth_token"] is None
    assert data["values"]["auth"]["ct0"] is None
    assert data["values"]["auth"]["user_id"] is None
    assert data["explicit"] == []


def test_get_defaults_returns_complete_valid_config(make_web_client) -> None:
    client = make_web_client(config_routes.router)
    response = client.get("/api/config/defaults")
    assert response.status_code == 200
    assert AppConfig.model_validate(response.json()) == AppConfig()


def test_get_schema_returns_ui_contract(make_web_client) -> None:
    client = make_web_client(config_routes.router)
    response = client.get("/api/config/schema")
    assert response.status_code == 200
    schema = response.json()
    assert "tagging.api_key" in schema["blacklist"]
    grouped = [path for group in schema["groups"] for path in group["fields"]]
    assert not set(grouped) & set(schema["blacklist"])
    assert "auth.auth_token" in schema["blacklist"]
    assert "web.password_hash" in schema["blacklist"]
    assert "web.read_only_app_password" in schema["blacklist"]
    assert "web.app_password" in schema["blacklist"]


def test_post_config_accepts_one_field_and_returns_refreshed_state(
    monkeypatch, make_web_client, tmp_path: Path
) -> None:
    _, paths = _use_temp_config(monkeypatch, tmp_path)
    client = make_web_client(config_routes.router)

    response = client.post("/api/config", json={"changes": {"web.port": 8123}})

    assert response.status_code == 200
    assert response.json()["values"]["web"]["port"] == 8123
    assert response.json()["explicit"] == ["web.port"]
    raw = tomllib.loads(paths.config_file.read_text(encoding="utf-8"))
    assert raw["web"] == {"port": 8123}


def test_post_check_settings_reloads_schedule_without_moving_sync(
    monkeypatch, make_web_client, tmp_path: Path
) -> None:
    _, paths = _use_temp_config(monkeypatch, tmp_path)
    update_config_values(paths, {"schedule.enabled": True, "check.enabled": True})
    config, _ = load_config(_env(tmp_path))
    monkeypatch.setattr("tweetnook.jobs.scheduler.load_config", lambda: load_config(_env(tmp_path)))
    manager = ScheduleManager(paths, config, SimpleNamespace(config=config))
    client = make_web_client(config_routes.router)
    monkeypatch.setitem(server_state, "schedule_manager", manager)
    sync_next = manager._state["next_run_at"]
    manager._state["check_next_run_at"] = 1_000

    response = client.post(
        "/api/config",
        json={"changes": {"check.cadence": "monthly", "check.context_enabled": True}},
    )

    assert response.status_code == 200
    assert manager.config.check.cadence == "monthly"
    assert manager.config.check.context_enabled is True
    assert manager._state["check_next_run_at"] > 1_000
    assert manager._state["next_run_at"] == sync_next
    response = client.post("/api/config", json={"changes": {"check.enabled": False}})
    assert response.status_code == 200
    assert manager.check_status()["on"] is False
    assert manager._state["check_next_run_at"] is None


def test_post_config_null_resets_field(monkeypatch, make_web_client, tmp_path: Path) -> None:
    _, paths = _use_temp_config(monkeypatch, tmp_path)
    paths.config_file.write_text(
        '[auth]\nauth_token = ""\nct0 = ""\nuser_id = ""\n\n[web]\nport = 8123\n',
        encoding="utf-8",
    )
    client = make_web_client(config_routes.router)

    response = client.post("/api/config", json={"changes": {"web.port": None}})

    assert response.status_code == 200
    assert response.json()["values"]["web"]["port"] == 8000
    assert response.json()["explicit"] == []
    assert "[web]" not in paths.config_file.read_text(encoding="utf-8")


def test_save_updates_runtime_services_and_preserves_an_active_job_snapshot(
    monkeypatch, make_web_client, tmp_path
):
    config, paths = _use_temp_config(monkeypatch, tmp_path)
    active_config = config.model_copy(deep=True)
    worker = object()
    supervisor = SimpleNamespace(config=config, active_config=active_config, _process=worker)
    avatars = AvatarCacheManager(paths, config)
    manager = ScheduleManager(paths, config, supervisor)
    store = open_archive_store(paths, create=True, config=config)
    server_state.update(
        config=config,
        paths=paths,
        job_supervisor=supervisor,
        avatar_cache_manager=avatars,
        schedule_manager=manager,
        store=store,
    )
    client = make_web_client(config_routes.router)
    try:
        response = client.post(
            "/api/config",
            json={"changes": {"web.fetch_avatars": False, "sync.page_delay": 7.0}},
        )
        assert response.status_code == 200
        assert server_state["config"].web.fetch_avatars is False
        assert avatars.config.web.fetch_avatars is False
        assert manager.config.sync.page_delay == 7.0
        assert supervisor.config.sync.page_delay == 7.0
        assert supervisor._process is worker
        assert active_config.web.fetch_avatars is True
        assert active_config.sync.page_delay == config.sync.page_delay
        assert store.config.web.fetch_avatars is False
    finally:
        store.close()


def test_restore_defaults_disables_running_schedule_and_preserves_credentials(
    monkeypatch, make_web_client, tmp_path
):
    _, paths = _use_temp_config(monkeypatch, tmp_path)
    update_config_values(
        paths,
        {"schedule.enabled": True, "auth.auth_token": "synthetic", "tagging.api_key": "key"},
    )
    config, _ = load_config(_env(tmp_path))
    supervisor = SimpleNamespace(config=config)
    manager = ScheduleManager(paths, config, supervisor)
    server_state.update(config=config, job_supervisor=supervisor, schedule_manager=manager)
    client = make_web_client(config_routes.router)

    response = client.post("/api/config", json={"changes": {"schedule.enabled": None}})

    assert response.status_code == 200
    assert manager.status()["enabled"] is False
    assert manager._state["next_run_at"] is None
    assert supervisor.config.auth.auth_token == "synthetic"
    assert server_state["config"].tagging.api_key == "key"


def test_invalid_save_leaves_runtime_services_unchanged(monkeypatch, make_web_client, tmp_path):
    config, paths = _use_temp_config(monkeypatch, tmp_path)
    avatars = AvatarCacheManager(paths, config)
    supervisor = SimpleNamespace(config=config)
    server_state.update(config=config, avatar_cache_manager=avatars, job_supervisor=supervisor)
    client = make_web_client(config_routes.router)

    response = client.post(
        "/api/config",
        json={"changes": {"web.avatar_cache_limit_mb": 0, "web.fetch_avatars": False}},
    )

    assert response.status_code == 400
    assert server_state["config"] is config
    assert avatars.config is config
    assert supervisor.config is config
    assert load_config(_env(tmp_path))[0].web.fetch_avatars is True


def test_database_tuning_applies_to_open_store_and_new_readers(
    monkeypatch, make_web_client, tmp_path
):
    config, paths = _use_temp_config(monkeypatch, tmp_path)
    store = open_archive_store(paths, create=True, config=config)
    server_state.update(config=config, store=store)
    client = make_web_client(config_routes.router)
    try:
        response = client.post(
            "/api/config",
            json={"changes": {"database.cache_size_kb": 2048, "database.mmap_size_bytes": 0}},
        )
        assert response.status_code == 200
        assert store.conn.execute("PRAGMA cache_size").fetchone()[0] == -2048
        assert store.conn.execute("PRAGMA mmap_size").fetchone()[0] == 0
        reader = store.open_reader()
        try:
            assert reader.conn.execute("PRAGMA cache_size").fetchone()[0] == -2048
            assert reader.conn.execute("PRAGMA mmap_size").fetchone()[0] == 0
        finally:
            reader.close()
    finally:
        store.close()


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"web.password_hash": "new-hash"}, "cannot be changed"),
        (
            {"web.read_only_app_password": "new-hash"},
            "web.read_only_app_password cannot be changed",
        ),
        ({"web.app_password": "new-hash"}, "web.app_password cannot be changed"),
        ({"web.auto_start": True}, "Unknown configuration field"),
        ({"tagging.free_rpd": 0}, "greater than or equal to 1"),
    ],
)
def test_post_config_rejects_blocked_unknown_and_invalid_values(
    monkeypatch, make_web_client, tmp_path: Path, changes: dict, message: str
) -> None:
    _use_temp_config(monkeypatch, tmp_path)
    client = make_web_client(config_routes.router)

    response = client.post("/api/config", json={"changes": changes})

    assert response.status_code == 400
    assert message in response.json()["detail"]["message"]


def test_post_config_keeps_saved_secrets_that_come_back_masked(
    monkeypatch, make_web_client, tmp_path: Path
) -> None:
    _, paths = _use_temp_config(monkeypatch, tmp_path)
    paths.config_file.write_text(
        '[auth]\nauth_token = "auth-secret"\n\n[tagging]\napi_key = "gemini-secret"\n'
    )
    client = make_web_client(config_routes.router)

    response = client.post(
        "/api/config",
        json={
            "changes": {
                "auth.auth_token": "********",
                "tagging.api_key": "********",
                "web.port": 9001,
            }
        },
    )

    assert response.status_code == 200
    saved = load_config(_env(tmp_path))[0]
    assert (saved.auth.auth_token, saved.tagging.api_key, saved.web.port) == (
        "auth-secret",
        "gemini-secret",
        9001,
    )
    assert response.json()["values"]["auth"]["auth_token"] == "********"


@pytest.mark.parametrize(
    ("changes", "kept"),
    [
        ({"replay.url": "http://other:8000", "replay.password": "********"}, False),
        ({"replay.url": "http://other:8000"}, False),
        ({"replay.url": "http://source:8000", "replay.password": "********"}, True),
    ],
)
def test_post_config_sends_the_saved_replay_password_only_to_its_own_source(
    monkeypatch, make_web_client, tmp_path: Path, changes, kept
) -> None:
    _, paths = _use_temp_config(monkeypatch, tmp_path)
    paths.config_file.write_text(
        '[replay]\nurl = "http://source:8000"\npassword = "source-secret"\n'
    )
    client = make_web_client(config_routes.router)

    response = client.post("/api/config", json={"changes": changes})

    assert response.status_code == 200
    saved = load_config(_env(tmp_path))[0].replay
    assert saved.url == changes["replay.url"]
    assert saved.password == ("source-secret" if kept else None)


def test_post_config_leaves_unrelated_raw_settings_untouched(
    monkeypatch, make_web_client, tmp_path: Path
) -> None:
    _, paths = _use_temp_config(monkeypatch, tmp_path)
    paths.config_file.write_text(
        """
[auth]
auth_token = ""
ct0 = ""
user_id = ""

[sync]
page_delay = 1

[tagging]
enabled = true
""".lstrip(),
        encoding="utf-8",
    )
    client = make_web_client(config_routes.router)

    response = client.post("/api/config", json={"changes": {"web.port": 9123}})

    assert response.status_code == 200
    raw = tomllib.loads(paths.config_file.read_text(encoding="utf-8"))
    assert raw["sync"] == {"page_delay": 1}
    assert raw["tagging"] == {"enabled": True}
    assert raw["web"] == {"port": 9123}


def test_post_config_translates_write_failure_to_400(
    monkeypatch, make_web_client, tmp_path: Path
) -> None:
    _use_temp_config(monkeypatch, tmp_path)
    monkeypatch.setattr(
        "tweetnook.config.update_config_values",
        lambda *_args: (_ for _ in ()).throw(OSError("read-only config")),
    )
    client = make_web_client(config_routes.router)
    response = client.post("/api/config", json={"changes": {"web.port": 8123}})
    assert response.status_code == 400
    assert response.json() == {"detail": {"code": "bad_request", "message": "read-only config"}}


def test_config_endpoints_require_authentication(make_web_client) -> None:
    client = make_web_client(config_routes.router, password="secret")
    assert client.get("/api/config/defaults").status_code == 401
    assert client.post("/api/config", json={"changes": {"web.port": 8123}}).status_code == 401


@pytest.mark.parametrize("endpoint", ["/api/config", "/api/automated-tagging"])
def test_validation_errors_do_not_echo_saved_secret(
    monkeypatch, make_web_client, tmp_path, capsys, endpoint
):
    from tweetnook.web.routes import automated_tagging

    _, paths = _use_temp_config(monkeypatch, tmp_path)
    secret = "k123"
    update_config_values(paths, {"tagging.api_key": secret})
    monkeypatch.setattr(automated_tagging, "automated_tagging_installed", lambda: True)
    client = make_web_client(
        config_routes.router if endpoint == "/api/config" else automated_tagging.router
    )
    payload = (
        {"changes": {"tagging.enabled": True, "tagging.api_mode": "paid"}}
        if endpoint == "/api/config"
        else {"values": {"enabled": True, "api_mode": "paid"}}
    )
    response = (
        client.post(endpoint, json=payload)
        if endpoint == "/api/config"
        else client.put(endpoint, json=payload)
    )
    assert response.status_code == 400
    assert "daily spending limit" in response.json()["detail"]["message"]
    assert secret not in response.text
    assert secret not in capsys.readouterr().err
    assert load_config(_env(tmp_path))[0].tagging.enabled is False


@pytest.mark.parametrize(
    "path", ["sync.timeout", "fxtwitter.timeout", "tagging.daily_spend_limit_usd"]
)
@pytest.mark.parametrize("value", ["inf", "-inf", "nan"])
def test_config_api_rejects_nonfinite_strings_without_saving(
    monkeypatch, make_web_client, tmp_path, path, value
):
    _, paths = _use_temp_config(monkeypatch, tmp_path)
    env = _env(tmp_path)
    paths.config_file.write_text("[sync]\npage_delay = 4.0\n", encoding="utf-8")
    original = paths.config_file.read_bytes()
    monkeypatch.setattr("tweetnook.config.load_config", lambda: load_config(env))
    client = make_web_client(config_routes.router)

    response = client.post("/api/config", json={"changes": {path: value}})

    assert response.status_code == 400
    assert paths.config_file.read_bytes() == original
    response = client.get("/api/config")
    assert response.status_code == 200
    assert response.json()["values"]["sync"]["page_delay"] == 4.0
