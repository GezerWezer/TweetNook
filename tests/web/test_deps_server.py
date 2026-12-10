from __future__ import annotations

import asyncio
import hashlib
import os
import re
import time
from http.cookies import SimpleCookie
from pathlib import Path

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from tweetnook.config import AppConfig, XDGPaths
from tweetnook.web import deps, server
from tweetnook.web.deps import (
    SESSION_COOKIE,
    SESSION_MAX_AGE,
    SESSION_RENEW_AGE,
    WebSessionMiddleware,
    get_store,
    server_state,
    verify_credentials,
)


def _auth_app() -> FastAPI:
    app = FastAPI()
    app.add_middleware(WebSessionMiddleware)

    @app.get("/protected")
    def protected(_auth: bool = Depends(verify_credentials)):
        return {"ok": True}

    return app


def _recording_warmer(events: list[str]):
    class Warmer:
        def __init__(self, _store):
            pass

        def request(self):
            events.append("warm")

        def stop(self):
            events.append("warm-stop")

    return Warmer


def _recording_refresher(events: list[str]):
    class Refresher:
        def __init__(self, _store, refresh_time):
            assert refresh_time == AppConfig().web.analytics_refresh_time

        def start(self):
            events.append("stats")

        def stop(self):
            events.append("stats-stop")

    return Refresher


def _paths(tmp_path: Path) -> XDGPaths:
    paths = XDGPaths(
        config_dir=tmp_path / "config",
        data_dir=tmp_path / "data",
        cache_dir=tmp_path / "cache",
    )
    paths.media_dir.mkdir(parents=True)
    return paths


def test_auth_is_optional_when_no_password_is_configured() -> None:
    with TestClient(_auth_app()) as client:
        response = client.get("/protected")

    assert response.status_code == 200
    assert response.json() == {"ok": True}


@pytest.mark.parametrize("password", ["wrong", ""])
def test_auth_rejects_missing_or_incorrect_password(password: str) -> None:
    server_state["password_hash"] = hashlib.sha256(b"correct").hexdigest()

    with TestClient(_auth_app()) as client:
        response = (
            client.get("/protected", auth=("user", password))
            if password
            else client.get("/protected")
        )

    assert response.status_code == 401
    assert response.json() == {"detail": "Incorrect password"}
    assert response.headers["www-authenticate"] == "Basic"


@pytest.mark.parametrize(
    "token",
    [
        "².signature",
        f"{int(time.time())}.é",
        "9" * 4400 + "." + "a" * 64,
        "1234567890." + "a" * 63,
        "1234567890." + "a" * 64 + ".extra",
    ],
    ids=[
        "unicode-digit",
        "unicode-signature",
        "oversized-timestamp",
        "short-signature",
        "extra-dot",
    ],
)
def test_invalid_session_cookie_returns_an_authentication_result(token: str) -> None:
    server_state["password_hash"] = hashlib.sha256(b"correct").hexdigest()
    assert deps.session_age(token, server_state["password_hash"]) is None

    cookie = SimpleCookie()
    cookie[SESSION_COOKIE] = token
    headers = {"Cookie": cookie.output(header="").strip()}
    with TestClient(_auth_app(), raise_server_exceptions=False) as client:
        assert client.get("/protected", headers=headers).status_code == 401
        assert (
            client.get("/protected", headers=headers, auth=("user", "correct")).status_code == 200
        )


def test_auth_accepts_correct_password_independent_of_username() -> None:
    server_state["password_hash"] = hashlib.sha256(b"correct").hexdigest()

    with TestClient(_auth_app()) as client:
        response = client.get("/protected", auth=("any-user", "correct"))

    assert response.status_code == 200


def test_password_login_is_remembered_by_a_session_cookie() -> None:
    server_state["password_hash"] = hashlib.sha256(b"correct").hexdigest()

    with TestClient(_auth_app()) as client:
        login = client.get("/protected", auth=("any-user", "correct"))
        token = client.cookies[SESSION_COOKIE]

    assert login.status_code == 200
    cookie = login.headers["set-cookie"]
    assert f"Max-Age={SESSION_MAX_AGE}" in cookie
    assert "HttpOnly" in cookie and "SameSite=Lax" in cookie and "Path=/" in cookie
    assert "Secure" not in cookie  # A plain-HTTP server can't use a Secure cookie.
    # A Home Screen web app relaunches with only the cookie, and isn't asked again.
    with TestClient(_auth_app(), cookies={SESSION_COOKIE: token}) as client:
        remembered = client.get("/protected")
    assert remembered.status_code == 200
    assert "set-cookie" not in remembered.headers  # Fresh sessions aren't reissued.

    issued, _, signature = token.partition(".")
    forged = f"{int(issued) + 1}.{signature}"
    with TestClient(_auth_app(), cookies={SESSION_COOKIE: forged}) as client:
        assert client.get("/protected").status_code == 401
    server_state["password_hash"] = hashlib.sha256(b"changed").hexdigest()
    with TestClient(_auth_app(), cookies={SESSION_COOKIE: token}) as client:
        assert client.get("/protected").status_code == 401  # Changing the password signs out.


def test_session_cookie_is_secure_over_https_and_absent_without_a_password() -> None:
    server_state["password_hash"] = hashlib.sha256(b"correct").hexdigest()
    with TestClient(_auth_app(), base_url="https://testserver") as client:
        response = client.get("/protected", auth=("user", "correct"))
    assert "; Secure" in response.headers["set-cookie"]

    server_state.pop("password_hash")
    with TestClient(_auth_app()) as client:
        assert "set-cookie" not in client.get("/protected").headers


def test_session_renews_after_a_week_and_expires_after_its_lifetime(monkeypatch) -> None:
    server_state["password_hash"] = hashlib.sha256(b"correct").hexdigest()
    now = [1_800_000_000]
    monkeypatch.setattr(deps.time, "time", lambda: now[0])
    token = deps.create_session_token(server_state["password_hash"])

    now[0] += SESSION_RENEW_AGE
    with TestClient(_auth_app(), cookies={SESSION_COOKIE: token}) as client:
        renewed = client.get("/protected")
    assert renewed.status_code == 200
    assert renewed.headers["set-cookie"].startswith(f"{SESSION_COOKIE}={now[0]}.")

    now[0] += SESSION_MAX_AGE
    with TestClient(_auth_app(), cookies={SESSION_COOKIE: token}) as client:
        assert client.get("/protected").status_code == 401


def test_session_key_is_private_and_survives_restarts(tmp_path: Path) -> None:
    server_state["paths"] = _paths(tmp_path)
    server_state["password_hash"] = hashlib.sha256(b"correct").hexdigest()
    token = deps.create_session_token(server_state["password_hash"])
    key_file = server_state["paths"].web_session_key_file

    assert key_file.stat().st_mode & 0o777 == 0o600
    server_state.pop("session_key")  # A restarted server reads the same key.
    assert deps.session_age(token, server_state["password_hash"]) is not None
    assert deps.session_age("not-a-session", server_state["password_hash"]) is None


def test_state_dependencies_return_shared_objects() -> None:
    store = object()
    server_state.update({"store": store})

    assert asyncio.run(get_store()) is store


def test_lifespan_opens_and_closes_store(monkeypatch, tmp_path: Path) -> None:
    events: list[str] = []

    class Store:
        migration_report = None

        def count_incomplete_initial_enrichment(self):
            return 0

        def close(self):
            events.append("close")

    store = Store()
    paths = _paths(tmp_path)
    config = AppConfig()
    server_state.update({"paths": paths, "config": config})

    def open_store(actual_paths, *, create, config):
        assert actual_paths is paths
        assert create is False
        assert config is server_state["config"]
        return store

    monkeypatch.setattr(
        server,
        "open_archive_store",
        open_store,
    )
    monkeypatch.setattr(server, "ArchiveWarmer", _recording_warmer(events))
    monkeypatch.setattr(server, "DailyStatsRefresher", _recording_refresher(events))
    app = FastAPI(lifespan=server.lifespan)

    with TestClient(app):
        assert server_state["store"] is store
        assert events == ["warm", "stats"]

    assert events == [
        "warm",
        "stats",
        "stats-stop",
        "warm-stop",
        "close",
    ]


def test_lifespan_without_paths_does_not_open_a_store(monkeypatch) -> None:
    monkeypatch.setattr(
        server,
        "open_archive_store",
        lambda *_args, **_kwargs: pytest.fail("store should not be opened"),
    )
    app = FastAPI(lifespan=server.lifespan)

    with TestClient(app):
        assert "store" not in server_state


def test_lifespan_starts_and_stops_avatar_cache_manager(monkeypatch, tmp_path: Path) -> None:
    events: list[str] = []
    paths = _paths(tmp_path)
    config = AppConfig()
    server_state.update({"paths": paths, "config": config})

    class Manager:
        def __init__(self, actual_paths, actual_config):
            assert actual_paths is paths
            assert actual_config is config
            events.append("init")

        def start(self):
            events.append("start")

        def stop(self):
            events.append("stop")

    monkeypatch.setattr(server, "AvatarCacheManager", Manager)
    monkeypatch.setattr(server, "open_archive_store", lambda *_args, **_kwargs: None)
    app = FastAPI(lifespan=server.lifespan)

    with TestClient(app):
        assert events == ["init", "start"]
        assert server_state["avatar_cache_manager"].__class__ is Manager

    assert events == ["init", "start", "stop"]
    assert "avatar_cache_manager" not in server_state


def test_lifespan_allows_missing_archive(monkeypatch, tmp_path: Path) -> None:
    server_state["paths"] = _paths(tmp_path)
    monkeypatch.setattr(server, "open_archive_store", lambda *_args, **_kwargs: None)
    app = FastAPI(lifespan=server.lifespan)

    with TestClient(app):
        assert server_state.get("store") is None
        assert server_state["job_supervisor"] is not None
        assert server_state.get("schedule_manager") is None
        assert not server_state["paths"].database_path.exists()

    assert "store" not in server_state


@pytest.mark.asyncio
async def test_lifespan_closes_store_when_context_exits_with_error(
    monkeypatch, tmp_path: Path
) -> None:
    events: list[str] = []

    class Store:
        migration_report = None

        def count_incomplete_initial_enrichment(self):
            return 0

        def close(self):
            events.append("close")

    store = Store()
    server_state["paths"] = _paths(tmp_path)
    monkeypatch.setattr(server, "open_archive_store", lambda *_args, **_kwargs: store)
    monkeypatch.setattr(server, "ArchiveWarmer", _recording_warmer(events))
    monkeypatch.setattr(server, "DailyStatsRefresher", _recording_refresher(events))

    with pytest.raises(RuntimeError, match="application failed"):
        async with server.lifespan(FastAPI()):
            raise RuntimeError("application failed")

    assert events == ["warm", "stats", "stats-stop", "warm-stop", "close"]


def test_packaged_root_and_static_assets_are_served() -> None:
    with TestClient(server.app) as client:
        root = client.get("/")
        post = client.get("/post/12345678901234567890")
        quotes = client.get("/post/12345678901234567890/quotes")
        static = client.get("/static/js/themes.js")

    assert root.status_code == 200
    assert "text/html" in root.headers["content-type"]
    assert "tweetnook" in root.text.lower()
    for detail in (post, quotes):
        assert detail.status_code == 200
        assert detail.headers["content-type"] == root.headers["content-type"]
        assert detail.content == root.content
    assert static.status_code == 200
    assert "javascript" in static.headers["content-type"]


@pytest.mark.parametrize("path", ["/post/not-a-number", "/post/123/other"])
def test_malformed_document_routes_are_not_swallowed(path: str) -> None:
    with TestClient(server.app) as client:
        response = client.get(path)

    assert response.status_code in {404, 422}


def test_packaged_root_is_password_protected() -> None:
    server_state["password_hash"] = hashlib.sha256(b"secret").hexdigest()

    with TestClient(server.app) as client:
        paths = ["/", "/post/123", "/post/123/quotes"]
        unauthorized = [client.get(path) for path in paths]
        authorized = [client.get(path, auth=("tweetnook", "secret")) for path in paths]

    assert [response.status_code for response in unauthorized] == [401, 401, 401]
    assert [response.status_code for response in authorized] == [200, 200, 200]


def test_media_files_are_authenticated_and_path_contained(tmp_path: Path) -> None:
    paths = _paths(tmp_path)
    media_file = paths.media_dir / "nested" / "photo.jpg"
    media_file.parent.mkdir()
    media_file.write_bytes(b"private-media")
    outside = tmp_path / "outside.txt"
    outside.write_text("secret")
    (paths.media_dir / "escape").symlink_to(outside)
    server_state.update(
        {
            "paths": paths,
            "password_hash": hashlib.sha256(b"secret").hexdigest(),
        }
    )
    client = TestClient(server.app)

    try:
        unauthorized = client.get("/media/nested/photo.jpg")
        authorized = client.get(
            "/media/nested/photo.jpg",
            auth=("tweetnook", "secret"),
        )
        escaped = client.get("/media/escape", auth=("tweetnook", "secret"))
        missing = client.get("/media/missing.jpg", auth=("tweetnook", "secret"))
    finally:
        client.close()

    assert unauthorized.status_code == 401
    assert authorized.status_code == 200
    assert authorized.content == b"private-media"
    assert authorized.headers["content-type"] == "image/jpeg"
    assert authorized.headers["cache-control"] == "private, max-age=2592000, immutable"
    assert escaped.status_code == 404
    assert missing.status_code == 404


def test_media_accepts_session_cookies_and_streams_large_files(tmp_path: Path) -> None:
    paths = _paths(tmp_path)
    body = bytes(range(256)) * 12_000  # About 3 MB: several file chunks.
    (paths.media_dir / "clip.mp4").write_bytes(body)
    password_hash = hashlib.sha256(b"secret").hexdigest()
    server_state.update({"paths": paths, "password_hash": password_hash})
    fresh = deps.create_session_token(password_hash)
    issued = int(time.time()) - SESSION_RENEW_AGE - 60
    aging = f"{issued}.{deps._session_signature(issued, password_hash)}"
    forged = f"{issued + 1}.{deps._session_signature(issued, password_hash)}"

    # Without the lifespan, as above: these requests need no Setup.
    def get(token: str, **kwargs):
        client = TestClient(server.app, cookies={SESSION_COOKIE: token})
        try:
            return client.get("/media/clip.mp4", **kwargs)
        finally:
            client.close()

    whole = get(fresh)
    ranged = get(fresh, headers={"Range": "bytes=1048570-2097160"})
    renewed = get(aging, headers={"Range": "bytes=0-9"})
    refused = get(forged)
    outside = get(fresh, headers={"Range": f"bytes={len(body)}-"})

    assert whole.status_code == 200 and whole.content == body
    assert "set-cookie" not in whole.headers
    assert ranged.status_code == 206 and ranged.content == body[1048570:2097161]
    # An aging session takes the full check, which reissues the cookie.
    assert renewed.status_code == 206 and renewed.content == body[:10]
    assert SESSION_COOKIE in renewed.headers["set-cookie"]
    assert refused.status_code == 401
    # As the reference says: plain text, with the size in Content-Range.
    assert outside.status_code == 416
    assert outside.headers["content-range"] == f"bytes */{len(body)}"
    assert outside.headers["content-type"].startswith("text/plain")


def test_run_server_sets_state_and_invokes_uvicorn(monkeypatch, tmp_path: Path) -> None:
    paths = _paths(tmp_path)
    config = AppConfig()
    run_calls: list[tuple[object, dict[str, object]]] = []

    monkeypatch.setattr(server, "serve", lambda app, **kwargs: run_calls.append((app, kwargs)))

    server.run_server(config, paths, "127.0.0.2", 9123, "hash")

    assert server_state == {
        "config": config,
        "paths": paths,
        "password_hash": "hash",
        "password_file_stamp": (),
    }
    [(app, kwargs)] = run_calls
    log_config = kwargs.pop("log_config")
    assert app is server.app
    assert kwargs == {
        "host": "127.0.0.2",
        "port": 9123,
        "log_level": "info",
        "timeout_graceful_shutdown": 5,
    }
    # The server log goes in the data directory.
    assert log_config["handlers"]["server_file"]["filename"] == str(
        paths.data_dir / "logs" / "server.log"
    )


def test_document_versions_assets_and_revalidates_with_etag() -> None:
    with TestClient(server.app) as client:
        root = client.get("/")
        version = re.search(r'src="/static/js/bundle\.min\.js\?v=([0-9a-f]{16})"', root.text)
        packs = re.findall(
            r'<meta name="nook-pack-(\w+)" '
            r'content="(/static/js/nook-\1\.min\.js\?v=[0-9a-f]{16})">',
            root.text,
        )
        assert version is not None
        assert [name for name, _ in packs] == ["core", "about", "shared", "setup", "sync"]
        current = client.get(f"/static/js/bundle.min.js?v={version.group(1)}")
        nook_current = [client.get(url) for _, url in packs]
        unversioned = client.get("/static/js/bundle.min.js")
        stale = client.get("/static/js/bundle.min.js?v=0000000000000000")
        revalidated = client.get("/", headers={"If-None-Match": root.headers["etag"]})

    assert root.headers["cache-control"] == "no-cache"
    assert 'href="/static/css/bundle.min.css?v=' in root.text
    assert current.headers["cache-control"] == "public, max-age=31536000, immutable"
    assert [response.status_code for response in nook_current] == [200] * 5
    assert {response.headers["cache-control"] for response in nook_current} == {
        "public, max-age=31536000, immutable"
    }
    assert unversioned.headers["cache-control"] == "no-cache"
    assert stale.headers["cache-control"] == "no-cache"
    assert current.content == unversioned.content
    assert revalidated.status_code == 304
    assert revalidated.content == b""


def test_versioned_document_follows_asset_changes(monkeypatch, tmp_path: Path) -> None:
    web_root = tmp_path / "web"
    (web_root / "static").mkdir(parents=True)
    (web_root / "index.html").write_text(
        '<script src="/static/app.js"></script><img src="/static/missing.png">'
    )
    asset = web_root / "static" / "app.js"
    asset.write_text("one")
    monkeypatch.setattr(server, "WEB_ROOT", web_root)
    monkeypatch.setattr(server, "static_dir", web_root / "static")
    monkeypatch.setattr(server, "_index_cache", None)

    first, first_etag, versions = server._versioned_index()
    asset.write_text("two")
    os.utime(asset, ns=(1, 1))
    second, second_etag, _ = server._versioned_index()

    assert b'src="/static/missing.png"' in first
    assert set(versions) == {"app.js"}
    assert first != second and first_etag != second_etag


def test_page_and_static_text_are_served_gzipped_with_their_plain_bytes_inside() -> None:
    with TestClient(server.app) as client:
        plain = client.get("/static/js/themes.js", headers={"Accept-Encoding": "identity"})
        packed = client.get("/static/js/themes.js", headers={"Accept-Encoding": "gzip"})
        page = client.get("/", headers={"Accept-Encoding": "gzip"})
        raw_page = client.get("/", headers={"Accept-Encoding": "identity"})

    assert "content-encoding" not in plain.headers
    assert packed.headers["content-encoding"] == "gzip"
    assert packed.headers["vary"] == "Accept-Encoding"
    assert "javascript" in packed.headers["content-type"]
    # The client decodes transparently; the bytes match the uncompressed file.
    assert packed.content == plain.content
    assert page.headers["content-encoding"] == "gzip"
    assert page.content == raw_page.content


@pytest.mark.parametrize(
    ("path", "compressed"),
    [
        ("/api/payload", True),
        # The static mount serves text assets precompressed, so the middleware skips them.
        ("/static/js/app.js", False),
        ("/media/photo.jpg", False),
        ("/api/v1/authors/1/avatar", False),
        ("/static/font.woff2", False),
    ],
)
def test_text_gzip_compresses_only_text_routes(path: str, compressed: bool) -> None:
    async def body(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"x" * 4096})

    app = FastAPI()
    app.add_middleware(server.TextGZipMiddleware)
    app.mount("/", body)

    with TestClient(app) as client:
        response = client.get(path, headers={"Accept-Encoding": "gzip"})

    assert (response.headers.get("content-encoding") == "gzip") is compressed
    assert response.content == b"x" * 4096


def test_legacy_password_login_rehashes_and_replaces_session(paths):
    from tweetnook.config import load_config_at, update_config_values
    from tweetnook.core.passwords import verify_password

    legacy = hashlib.sha256(b"correct").hexdigest()
    update_config_values(paths, {"web.password_hash": legacy})
    server_state.update(paths=paths, password_hash=legacy)
    old_token = deps.create_session_token(legacy)
    with TestClient(_auth_app()) as client:
        failed = client.get("/protected", auth=("user", "wrong"))
        assert failed.status_code == 401
        assert load_config_at(paths)[0].web.password_hash == legacy
        response = client.get("/protected", auth=("user", "correct"))
        assert response.status_code == 200
        token = client.cookies[SESSION_COOKIE]
        assert client.get("/protected").status_code == 200
    saved = load_config_at(paths)[0].web.password_hash
    assert saved.startswith("scrypt$")
    assert verify_password("correct", saved)
    assert not verify_password("wrong", saved)
    assert server_state["password_hash"] == saved
    assert deps.session_age(old_token, saved) is None
    assert deps.session_age(token, saved) is not None


def test_correct_password_still_logs_in_when_the_rehash_cannot_be_saved(paths, monkeypatch):
    from tweetnook.config import update_config_values
    from tweetnook.web import runtime_config

    legacy = hashlib.sha256(b"correct").hexdigest()
    update_config_values(paths, {"web.password_hash": legacy})
    server_state.update(paths=paths, password_hash=legacy)

    def disk_full(*args, **kwargs):
        raise OSError("No space left on device")

    monkeypatch.setattr(runtime_config, "save_server_config", disk_full)
    with TestClient(_auth_app()) as client:
        assert client.get("/protected", auth=("user", "wrong")).status_code == 401
        assert client.get("/protected", auth=("user", "correct")).status_code == 200
    assert server_state["password_hash"] == legacy


def test_password_saved_by_another_process_applies_without_a_restart(paths):
    from tweetnook.config import update_config_values
    from tweetnook.core.passwords import hash_password

    first = hash_password("first")
    update_config_values(paths, {"web.password_hash": first})
    server_state.update(paths=paths, password_hash=first)
    deps.watch_saved_password(paths)
    with TestClient(_auth_app()) as client:
        assert client.get("/protected", auth=("user", "first")).status_code == 200
        old_session = client.cookies[SESSION_COOKIE]

        update_config_values(paths, {"web.password_hash": hash_password("second")})
        client.cookies.clear()
        assert client.get("/protected", auth=("user", "first")).status_code == 401
        assert client.get("/protected", auth=("user", "second")).status_code == 200
        client.cookies.clear()
        client.cookies.set(SESSION_COOKIE, old_session)
        assert client.get("/protected").status_code == 401

        # Removing the saved password is the same choice as "no password" in Setup.
        update_config_values(paths, {"web.password_hash": None})
        client.cookies.clear()
        assert client.get("/protected").status_code == 200
    assert server_state["password_hash"] is None


def test_a_current_session_is_checked_without_the_threadpool(paths, monkeypatch):
    from tweetnook.config import update_config_values
    from tweetnook.core.passwords import hash_password

    saved = hash_password("first")
    update_config_values(paths, {"web.password_hash": saved})
    server_state.update(paths=paths, password_hash=saved)
    deps.watch_saved_password(paths)
    with TestClient(_auth_app()) as client:
        assert client.get("/protected", auth=("user", "first")).status_code == 200

        async def no_threadpool(*args, **kwargs):
            raise AssertionError("a current session went through the threadpool")

        monkeypatch.setattr(deps, "run_in_threadpool", no_threadpool)
        assert client.get("/protected").status_code == 200


def test_old_session_alone_is_refused_once_another_process_saves_a_password(paths):
    from tweetnook.config import update_config_values
    from tweetnook.core.passwords import hash_password

    first = hash_password("first")
    update_config_values(paths, {"web.password_hash": first})
    server_state.update(paths=paths, password_hash=first)
    deps.watch_saved_password(paths)
    with TestClient(_auth_app()) as client:
        assert client.get("/protected", auth=("user", "first")).status_code == 200
        assert client.get("/protected").status_code == 200

        update_config_values(paths, {"web.password_hash": hash_password("second")})
        # Only the old session cookie: the changed file is read before the cookie is trusted.
        assert client.get("/protected").status_code == 401


def test_password_saved_while_the_server_starts_is_not_missed(paths):
    from tweetnook.config import update_config_values
    from tweetnook.core.passwords import hash_password

    # The server was handed the hash it read at launch; the file changed before it watched.
    server_state.update(paths=paths, password_hash=hash_password("launch"))
    update_config_values(paths, {"web.password_hash": hash_password("saved")})
    deps.watch_saved_password(paths)
    with TestClient(_auth_app()) as client:
        assert client.get("/protected", auth=("user", "launch")).status_code == 401
        assert client.get("/protected", auth=("user", "saved")).status_code == 200


@pytest.mark.parametrize("damage", ["invalid", "wrong_shape", "missing", "vanished"])
def test_unreadable_config_keeps_the_current_password(paths, caplog, monkeypatch, damage):
    from tweetnook.config import update_config_values
    from tweetnook.core.passwords import hash_password

    saved = hash_password("first")
    update_config_values(paths, {"web.password_hash": saved})
    server_state.update(paths=paths, password_hash=saved)
    deps.watch_saved_password(paths)
    if damage == "invalid":
        paths.config_file.write_text("[web\n", encoding="utf-8")
    elif damage == "wrong_shape":
        paths.config_file.write_text('web = "not a table"\n', encoding="utf-8")
    else:
        paths.config_file.unlink()
    if damage == "vanished":
        # Removed after the change check saw a new file but before it was read.
        monkeypatch.setattr(deps, "_config_stamp", lambda _paths: (1, 2, 3))
    with TestClient(_auth_app()) as client:
        assert client.get("/protected").status_code == 401
        assert client.get("/protected", auth=("user", "first")).status_code == 200
    assert server_state["password_hash"] == saved
    warnings = [r for r in caplog.records if r.name == "tweetnook.web.deps"]
    assert len(warnings) == (0 if damage == "missing" else 1)


def test_a_failed_read_is_retried_without_another_change_to_the_file(paths, monkeypatch):
    from tweetnook.config import update_config_values
    from tweetnook.core.passwords import hash_password

    update_config_values(paths, {"web.password_hash": hash_password("first")})
    server_state.update(paths=paths, password_hash=hash_password("first"))
    deps.watch_saved_password(paths)
    update_config_values(paths, {"web.password_hash": hash_password("second")})
    real_load = deps.tomllib.load
    access = {"denied": True}

    def load(handle):
        if access["denied"]:
            raise PermissionError("denied")
        return real_load(handle)

    monkeypatch.setattr(deps.tomllib, "load", load)
    with TestClient(_auth_app()) as client:
        assert client.get("/protected", auth=("user", "first")).status_code == 200
        client.cookies.clear()
        # Access is restored without touching the file's inode, mtime or size.
        access["denied"] = False
        assert client.get("/protected", auth=("user", "first")).status_code == 401
        assert client.get("/protected", auth=("user", "second")).status_code == 200


def test_login_in_progress_fails_when_another_process_saves_a_new_password(paths, monkeypatch):
    from tweetnook.config import update_config_values
    from tweetnook.core.passwords import hash_password

    update_config_values(paths, {"web.password_hash": hash_password("first")})
    server_state.update(paths=paths, password_hash=hash_password("first"))
    deps.watch_saved_password(paths)
    real_verify = deps._password_check.verify

    def rotate_during_check(password, expected):
        update_config_values(paths, {"web.password_hash": hash_password("second")})
        return real_verify(password, expected)

    monkeypatch.setattr(deps._password_check, "verify", rotate_during_check)
    with TestClient(_auth_app()) as client:
        assert client.get("/protected", auth=("user", "first")).status_code == 401
