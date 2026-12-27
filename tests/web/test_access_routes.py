from __future__ import annotations

import time
import tomllib
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tweetnook.config import ensure_paths, load_config, resolve_paths, upgrade_config
from tweetnook.core.passwords import hash_password, verify_password
from tweetnook.mcp.setup import MCP_PROXY_VERSION
from tweetnook.web import deps
from tweetnook.web.deps import SESSION_COOKIE, WebSessionMiddleware, server_state
from tweetnook.web.errors import install_error_handlers
from tweetnook.web.routes import access as access_routes
from tweetnook.web.routes import config as config_routes
from tweetnook.web.routes import status as status_routes


@pytest.fixture
def paths(monkeypatch, tmp_path: Path):
    env = {
        "XDG_CONFIG_HOME": str(tmp_path / "config-home"),
        "XDG_DATA_HOME": str(tmp_path / "data-home"),
        "XDG_CACHE_HOME": str(tmp_path / "cache-home"),
    }
    resolved = ensure_paths(resolve_paths(env))
    upgrade_config(resolved)
    for target in (
        "tweetnook.config.load_config",
        "tweetnook.web.runtime_config.load_config",
        "tweetnook.web.routes.access.load_config",
    ):
        monkeypatch.setattr(target, lambda: load_config(env))
    server_state["paths"] = resolved
    return resolved


@pytest.fixture
def client():
    app = FastAPI()
    app.add_middleware(WebSessionMiddleware)
    install_error_handlers(app)
    app.include_router(access_routes.router)
    app.include_router(status_routes.router)
    app.include_router(config_routes.router)
    with TestClient(app) as test_client:
        yield test_client


def _saved_web(paths) -> dict:
    return tomllib.loads(paths.config_file.read_text(encoding="utf-8")).get("web", {})


def _login(password: str = "login") -> str:
    server_state["password_hash"] = hash_password(password)
    return password


def _other_browser(client: TestClient) -> TestClient:
    """A second browser that signed in a minute before this one, still welcome."""
    issued = int(time.time()) - 60
    token = f"{issued}.{deps._session_signature(issued, server_state['password_hash'])}"
    browser = TestClient(client.app, cookies={SESSION_COOKIE: token})
    assert browser.get("/api/access").status_code == 200
    return browser


def test_access_reports_the_app_passwords_and_address(paths, client, monkeypatch) -> None:
    _login()
    server_state["app_password"] = "tn_" + "a" * 40
    monkeypatch.setattr("tweetnook.web.address._discover_device_address", lambda _: "192.0.2.7")

    data = client.get("/api/access", auth=("", "login")).json()

    assert data == {
        "password_set": True,
        "app_password": "tn_" + "a" * 40,
        "host": "0.0.0.0",
        "port": 8000,
        "address_from_env": False,
        "network_url": "http://192.0.2.7:8000",
        "read_only_app_password": None,
        "mcp": {
            "proxy_version": MCP_PROXY_VERSION,
            "archive": {
                "name": "tweetnook-archive",
                "path": "/mcp/archive",
                "guide": "/setup/mcp-archive.md",
                "read_only": True,
                "connected": None,
            },
            "tagging": {
                "name": "tweetnook-tagging",
                "path": "/mcp/tagging",
                "guide": "/setup/mcp-tagging.md",
                "read_only": False,
                "connected": None,
            },
        },
    }


def test_access_does_not_guess_the_network_address_of_a_container(
    paths, client, monkeypatch
) -> None:
    env = {
        "XDG_CONFIG_HOME": str(paths.config_dir.parent),
        "TWEETNOOK_WEB_HOST": "0.0.0.0",
        "TWEETNOOK_WEB_PORT": "8000",
    }
    monkeypatch.setattr("tweetnook.web.routes.access.load_config", lambda: load_config(env))
    # The container's own address, which only its host can open.
    monkeypatch.setattr("tweetnook.web.address._discover_device_address", lambda _: "172.17.0.2")

    data = client.get("/api/access").json()

    assert (data["host"], data["port"]) == ("0.0.0.0", 8000)
    assert data["address_from_env"] is True
    assert data["network_url"] is None


def test_opening_makes_the_app_password_once_and_regenerating_replaces_it(paths, client) -> None:
    _login()
    path = "/api/access/app-password"

    first = client.post(path, auth=("", "login"))
    assert first.status_code == 200
    password = first.json()["app_password"]
    assert password.startswith("tn_")
    assert _saved_web(paths)["app_password"] == password
    assert first.json()["read_only_app_password"] is None
    # Opening the page again keeps it, and reading access shows it.
    assert client.post(path).json()["app_password"] == password
    assert client.get("/api/access").json()["app_password"] == password

    client.cookies.clear()
    bearer = {"Authorization": f"Bearer {password}"}
    assert client.get("/api/v1/status", headers=bearer).status_code == 200
    assert client.get("/api/access", headers=bearer).status_code == 403

    # Regenerating replaces it; the login is untouched.
    second = client.post(path + "?replace=true", auth=("", "login")).json()["app_password"]
    assert second != password
    client.cookies.clear()
    assert client.get("/api/v1/status", headers=bearer).status_code == 401
    replaced = {"Authorization": f"Bearer {second}"}
    assert client.get("/api/v1/status", headers=replaced).status_code == 200
    assert "password_hash" not in _saved_web(paths)


def test_the_app_password_cannot_change_access(paths, client) -> None:
    _login()
    password = client.post("/api/access/app-password", auth=("", "login")).json()
    client.cookies.clear()
    bearer = {"Authorization": f"Bearer {password['app_password']}"}
    saved = _saved_web(paths)

    refused = [
        client.post("/api/access/app-password?replace=true", headers=bearer),
        client.post(
            "/api/access/password",
            headers=bearer,
            json={"password": "taken", "confirm_password": "taken"},
        ),
    ]

    assert [response.status_code for response in refused] == [403, 403]
    assert refused[0].json()["detail"]["code"] == "login_required"
    assert _saved_web(paths) == saved


def test_changing_the_login_keeps_this_browser_and_signs_out_others(paths, client) -> None:
    _login("old")
    assert client.get("/api/access", auth=("", "old")).status_code == 200
    other_browser = _other_browser(client)
    app_password = client.post("/api/access/app-password").json()["app_password"]

    response = client.post(
        "/api/access/password", json={"password": "new", "confirm_password": "new"}
    )

    assert response.status_code == 200
    assert verify_password("new", _saved_web(paths)["password_hash"])
    new_session = client.cookies[SESSION_COOKIE]
    assert deps.session_age(new_session, server_state["password_hash"]) is not None
    assert client.get("/api/access").status_code == 200  # This browser's new cookie.
    assert other_browser.get("/api/access").status_code == 401
    client.cookies.clear()
    # Programs keep working: the app password is separate.
    bearer = {"Authorization": f"Bearer {app_password}"}
    assert client.get("/api/v1/status", headers=bearer).status_code == 200


@pytest.mark.parametrize(
    ("password", "confirm"), [("", ""), ("one", "two")], ids=["empty", "mismatch"]
)
def test_login_change_needs_matching_nonempty_passwords(paths, client, password, confirm):
    _login()

    response = client.post(
        "/api/access/password",
        auth=("", "login"),
        json={"password": password, "confirm_password": confirm},
    )

    assert response.status_code == 422
    assert "password_hash" not in _saved_web(paths)


def test_an_open_server_can_set_its_first_password_and_signs_this_browser_in(paths, client) -> None:
    assert client.get("/api/access").json()["password_set"] is False

    response = client.post(
        "/api/access/password", json={"password": "first", "confirm_password": "first"}
    )

    assert response.json()["password_set"] is True
    assert SESSION_COOKIE in client.cookies
    assert client.get("/api/access").status_code == 200


def test_the_address_is_saved_through_configuration(paths, client) -> None:
    response = client.post(
        "/api/config", json={"changes": {"web.host": "127.0.0.1", "web.port": 8123}}
    )

    assert response.status_code == 200
    assert client.get("/api/access").json()["host"] == "127.0.0.1"
    assert _saved_web(paths) == {"host": "127.0.0.1", "port": 8123}


def test_setup_refuses_a_password_change_made_with_the_app_password(paths) -> None:
    from tweetnook.web.routes import setup as setup_routes

    _login()
    token = "tn_" + "k" * 40
    server_state["app_password"] = token
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(setup_routes.router)
    with TestClient(app) as setup_client:
        response = setup_client.post(
            "/api/setup/complete",
            headers={"Authorization": f"Bearer {token}"},
            json={"password": "taken", "confirm_password": "taken"},
        )

    assert response.status_code == 403
    assert verify_password("login", server_state["password_hash"])


def test_signing_out_other_browsers_keeps_this_one_and_programs(paths, client) -> None:
    _login()
    assert client.get("/api/access", auth=("", "login")).status_code == 200
    other_browser = _other_browser(client)
    app_password = client.post("/api/access/app-password").json()["app_password"]
    old_key = paths.web_session_key_file.read_bytes()

    response = client.post("/api/access/sign-out-others")

    assert response.status_code == 200
    new_key = paths.web_session_key_file.read_bytes()
    assert len(new_key) == 32 and new_key != old_key
    assert paths.web_session_key_file.stat().st_mode & 0o777 == 0o600
    assert client.get("/api/access").status_code == 200  # This browser got a new cookie.
    assert other_browser.get("/api/access").status_code == 401
    # A restarted server reads the new key, so the old sessions stay out.
    server_state.pop("session_key")
    assert other_browser.get("/api/access").status_code == 401
    assert client.get("/api/access").status_code == 200
    client.cookies.clear()
    bearer = {"Authorization": f"Bearer {app_password}"}
    assert client.get("/api/v1/status", headers=bearer).status_code == 200
    assert client.post("/api/access/sign-out-others", headers=bearer).status_code == 403


def test_a_failed_key_save_keeps_the_old_sessions_working(paths, client, monkeypatch) -> None:
    _login()
    assert client.get("/api/access", auth=("", "login")).status_code == 200
    session = client.cookies[SESSION_COOKIE]
    old_key = paths.web_session_key_file.read_bytes()

    def disk_full(*_args, **_kwargs):
        raise OSError("No space left on device")

    monkeypatch.setattr(deps, "atomic_write_bytes", disk_full)
    response = client.post("/api/access/sign-out-others")

    assert response.status_code == 503
    assert paths.web_session_key_file.read_bytes() == old_key
    client.cookies.clear()
    client.cookies.set(SESSION_COOKIE, session)
    assert client.get("/api/access").status_code == 200


def test_an_open_server_has_no_sessions_to_sign_out(paths, client) -> None:
    assert client.post("/api/access/sign-out-others").status_code == 409


def test_read_only_password_is_made_and_rotated_separately(paths, client):
    _login()
    path = "/api/access/app-password"
    reader = path + "?read_only=true"
    first = client.post(reader, auth=("", "login")).json()
    assert first["app_password"] is None
    reading = first["read_only_app_password"]
    edit = client.post(path).json()["app_password"]

    def status(password):
        return client.get(
            "/api/v1/status", headers={"Authorization": f"Bearer {password}"}
        ).status_code

    assert status(reading) == 200
    second = client.post(reader + "&replace=true").json()
    assert second["app_password"] == edit
    assert status(reading) == 401
    assert status(second["read_only_app_password"]) == 200
    assert status(edit) == 200
    assert _saved_web(paths) == {
        "app_password": edit,
        "read_only_app_password": second["read_only_app_password"],
    }
