from __future__ import annotations

import asyncio
import hashlib
import json
import os
import socket
import threading
import time
from types import SimpleNamespace

import httpx
import pytest
import uvicorn
from fastapi import FastAPI

from tweetnook.web import status as web_status
from tweetnook.web.deps import SESSION_COOKIE, create_session_token, server_state
from tweetnook.web.event_stream import EventStream
from tweetnook.web.routes import status as status_routes
from tweetnook.web.server import StreamClosingServer, app


def _reader(read, busy=False):
    """An EventStream reader that sends `read()` as the status event."""
    return lambda: ({"status": read()}, busy)


async def _next_frame(events):
    """The next frame's events, by name."""
    while True:
        frame = await asyncio.wait_for(anext(events), 2)
        if frame.startswith("event:") and "heartbeat" not in frame:
            sent = {}
            for block in frame.strip().split("\n\n"):
                name, data = block.split("\n", 1)
                sent[name.removeprefix("event: ")] = json.loads(data.removeprefix("data: "))
            return sent


async def _next_status(events):
    while True:
        sent = await _next_frame(events)
        if "status" in sent:
            return sent["status"]


async def test_shared_watcher_coalesces_updates_and_cleans_up():
    value = {"count": 1}
    reads = 0

    def snapshot():
        nonlocal reads
        reads += 1
        return dict(value)

    stream = EventStream(_reader(snapshot, busy=True), interval=0.01)
    first, second = stream.events(), stream.events()
    assert await anext(first) == "retry: 2000\n\n"
    assert await anext(second) == "retry: 2000\n\n"
    task = stream._task
    assert await _next_status(first) == {"count": 1}
    assert await _next_status(second) == {"count": 1}
    assert reads == 1
    value["count"] = 2
    assert await _next_status(first) == {"count": 2}
    value["count"] = 3
    assert await _next_status(first) == {"count": 3}
    assert await _next_status(second) == {"count": 3}
    assert stream._task is task
    await first.aclose()
    assert stream._task is task
    await second.aclose()
    assert task.done()
    assert stream._task is None
    assert not stream._subscribers


async def test_only_changed_events_are_sent():
    values = {"status": {"run": None}, "notices": {"version": 1}}
    stream = EventStream(lambda: (dict(values), True), interval=0.01)
    events = stream.events()
    await anext(events)
    assert await _next_frame(events) == values
    values["notices"] = {"version": 2}
    assert await _next_frame(events) == {"notices": {"version": 2}}
    values["status"] = {"run": {"run_id": "example"}}
    assert await _next_frame(events) == {"status": {"run": {"run_id": "example"}}}
    await events.aclose()


async def test_idle_stream_reads_at_its_idle_pace_unless_woken():
    reads = 0
    key = ["a"]

    def read():
        nonlocal reads
        reads += 1
        return {"status": {"reads": reads}}, False

    stream = EventStream(read, wake_key=lambda: key[0], interval=0.01, idle_interval=60)
    events = stream.events()
    await anext(events)
    assert await _next_status(events) == {"reads": 1}
    await asyncio.sleep(0.1)
    assert reads == 1
    key[0] = "b"
    assert await _next_status(events) == {"reads": 2}
    await events.aclose()


async def test_a_running_job_is_read_every_interval():
    reads = 0
    kept_reading = threading.Event()

    def read():
        nonlocal reads
        reads += 1
        if reads > 3:
            kept_reading.set()
        return {"status": {"run": {"run_id": "example"}}}, True

    stream = EventStream(read, wake_key=lambda: None, interval=0.01, idle_interval=60)
    events = stream.events()
    await anext(events)
    await _next_status(events)
    assert await asyncio.to_thread(kept_reading.wait, 5)
    await events.aclose()


async def test_reconnect_starts_with_latest_state_without_replay():
    value = {"count": 1}
    stream = EventStream(_reader(lambda: dict(value)), interval=0.01)
    events = stream.events()
    assert await _next_status(events) == {"count": 1}
    await events.aclose()
    value["count"] = 9
    events = stream.events()
    assert await _next_status(events) == {"count": 9}
    await events.aclose()


async def test_keepalive_and_shutdown_release_waiting_connections():
    stream = EventStream(_reader(lambda: {"run": None}), interval=0.01, heartbeat=0.02)
    events = stream.events()
    await _next_status(events)
    assert await anext(events) == ": keepalive\nevent: heartbeat\ndata: {}\n\n"
    waiting = asyncio.create_task(anext(events))
    await stream.close()
    with pytest.raises(StopAsyncIteration):
        await waiting
    assert not stream._subscribers
    assert stream._task is None


async def test_cancelled_connection_releases_watcher():
    stream = EventStream(_reader(lambda: {}), interval=0.01)
    events = stream.events()
    await _next_status(events)
    waiting = asyncio.create_task(anext(events))
    await asyncio.sleep(0)
    waiting.cancel()
    with pytest.raises(asyncio.CancelledError):
        await waiting
    assert not stream._subscribers
    assert stream._task is None


async def test_transient_reader_failure_recovers(caplog):
    calls = 0

    def read():
        nonlocal calls
        calls += 1
        if calls == 1:
            raise OSError("temporary read failure")
        return {"run": None}

    stream = EventStream(_reader(read), interval=0.01, idle_interval=0.01)
    events = stream.events()
    assert await _next_status(events) == {"run": None}
    assert "temporary read failure" in caplog.text
    await events.aclose()


async def test_disconnect_during_read_cannot_publish_stale_state_after_reconnect():
    started, release = threading.Event(), threading.Event()
    calls = 0

    def snapshot():
        nonlocal calls
        calls += 1
        if calls == 1:
            started.set()
            assert release.wait(2)
            return {"count": 1}
        return {"count": 2}

    stream = EventStream(_reader(snapshot), interval=0.01)
    first = stream.events()
    await anext(first)
    try:
        assert await asyncio.to_thread(started.wait, 2)
        old_task = stream._task
        await first.aclose()
        assert old_task.done()
        second = stream.events()
        assert await _next_status(second) == {"count": 2}
        release.set()
        await asyncio.sleep(0.03)
        assert stream._latest == {"status": '{"count":2}'}
        await second.aclose()
        assert not stream._subscribers
    finally:
        release.set()
        await stream.close()


async def test_stream_matches_polling_for_completion_stop_and_crash(tmp_path):
    status_file = tmp_path / "activity-status.json"
    server_state["paths"] = SimpleNamespace(activity_status_file=status_file, data_dir=tmp_path)
    read = web_status.stream_events_reader()
    busy = None

    def reader():
        nonlocal busy
        payload, busy = read()
        return payload, busy

    stream = EventStream(reader, interval=0.01, idle_interval=0.01)
    events = stream.events()

    def save(**changes):
        snapshot = {
            "pid": os.getpid(),
            "running": True,
            "title": "tweetnook sync",
            "run_id": "example",
            "steps": [],
            **changes,
        }
        status_file.write_text(json.dumps(snapshot))

    def polled():
        return json.loads(status_routes.get_status(True).body)

    save()
    running = await _next_status(events)
    assert running == polled()
    assert running["run"]["run_id"] == "example"
    assert busy is True  # Read at the running pace, and the idle one once it stops.
    save(running=False, stopped=True, success=False)
    stopped = await _next_status(events)
    assert stopped == polled()
    assert stopped["run"] is None
    assert stopped["last_run"]["state"] == "stopped"
    assert busy is False
    save(running=False, success=True)
    complete = await _next_status(events)
    assert complete == polled()
    assert complete["last_run"]["state"] == "succeeded"
    save(pid=2**31 - 1)
    crashed = await _next_status(events)
    assert crashed == polled()
    assert crashed["run"] is None
    assert crashed["last_run"]["state"] == "interrupted"
    assert "worker ended" in crashed["last_run"]["summary"]
    await events.aclose()


def test_idle_stream_caches_history_but_reads_schedule_and_snapshot_changes(tmp_path, monkeypatch):
    status_file = tmp_path / "activity-status.json"
    server_state["paths"] = SimpleNamespace(activity_status_file=status_file, data_dir=tmp_path)
    reads = []
    monkeypatch.setattr(web_status.time, "monotonic", lambda: 1)
    monkeypatch.setattr(web_status, "latest_finished_snapshot", lambda *_a, **_k: reads.append(1))
    reader = web_status.stream_events_reader()
    for _ in range(20):
        events, busy = reader()
        assert events["status"]["run"] is None
        assert not busy
    assert len(reads) == 1
    server_state["schedule_manager"] = SimpleNamespace(
        status=lambda: {"enabled": True, "next_run_at": 1765260000.0, "relative": "in 1 hour"}
    )
    assert reader()[0]["status"]["schedule"] == {
        "enabled": True,
        "next_run_at": "2025-12-09T06:00:00Z",
    }
    status_file.write_text(json.dumps({"running": False, "title": "tweetnook sync"}))
    assert reader()[0]["status"]["last_run"] is not None
    assert len(reads) == 2
    monkeypatch.setattr(web_status.time, "monotonic", lambda: 6)
    reader()
    assert len(reads) == 3


def test_notices_event_carries_the_notice_list_version(tmp_path):
    from tweetnook.web.notices import NoticeStore

    server_state["paths"] = SimpleNamespace(
        activity_status_file=tmp_path / "activity-status.json", data_dir=tmp_path
    )
    notices = server_state["notices"] = NoticeStore(tmp_path / "notices.json")
    reader = web_status.stream_events_reader()
    assert reader()[0]["notices"] == {"version": 0}
    before = web_status.wake_key()
    notices.add("example", "Title", "Message")
    assert reader()[0]["notices"] == {"version": 1}
    assert web_status.wake_key() != before


def test_stream_requires_auth_before_subscribing(make_web_client):
    response = make_web_client(status_routes.router, password="secret").get("/api/v1/events")
    assert response.status_code == 401
    assert "event_stream" not in server_state


@pytest.mark.parametrize("auth", ["app_password", "cookie", "revoked"])
async def test_authenticated_stream_setup_gate_proxy_headers_and_disconnect(auth):
    password_hash = hashlib.sha256(b"secret").hexdigest()
    server_state["password_hash"] = password_hash
    app_password = b"tn_" + b"k" * 40
    server_state["app_password"] = app_password.decode()
    server_state["setup_coordinator"] = SimpleNamespace(
        state=SimpleNamespace(completed=False, archive_init_run_id=None),
        archive_upgrade_error=None,
    )
    headers = [(b"accept-encoding", b"gzip")]
    if auth != "cookie":
        headers.append((b"authorization", b"Bearer " + app_password))
    else:
        token = create_session_token(password_hash)
        headers.append((b"cookie", f"{SESSION_COOKIE}={token}".encode()))
    received = asyncio.Queue()
    sent = asyncio.Queue()
    await received.put({"type": "http.request", "body": b"", "more_body": False})
    scope = {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": "/api/v1/events",
        "raw_path": b"/api/v1/events",
        "query_string": b"",
        "root_path": "",
        "headers": headers,
        "client": ("127.0.0.1", 1234),
        "server": ("127.0.0.1", 8000),
    }
    connection = asyncio.create_task(app(scope, received.get, sent.put))
    try:
        start = await asyncio.wait_for(sent.get(), 2)
        assert start["status"] == 200
        response_headers = dict(start["headers"])
        assert response_headers[b"content-type"].startswith(b"text/event-stream")
        assert response_headers[b"x-accel-buffering"] == b"no"
        assert response_headers[b"cache-control"] == b"no-cache, no-transform"
        assert b"content-encoding" not in response_headers
        while True:
            message = await asyncio.wait_for(sent.get(), 2)
            if b"event: status" in message.get("body", b""):
                assert b'"run":null' in message["body"]
                break
        if auth == "revoked":
            server_state["app_password"] = None
            server_state["event_stream"]._publish("status", '{"private":true}')
            end = await asyncio.wait_for(sent.get(), 2)
            assert not end.get("body") and not end.get("more_body")
        else:
            await received.put({"type": "http.disconnect"})
        await asyncio.wait_for(connection, 2)
        assert not server_state["event_stream"]._subscribers
        assert server_state["event_stream"]._task is None
    finally:
        connection.cancel()
        await server_state["event_stream"].close()


def test_stopping_the_server_ends_an_open_event_stream(caplog):
    # A browser keeps the stream open; stopping must not wait out the graceful timeout and
    # then cancel the response with a traceback.
    server_state["event_stream"] = EventStream(_reader(lambda: {"run": None}), interval=0.01)
    web = FastAPI()
    web.include_router(status_routes.router)
    listener = socket.socket()
    listener.bind(("127.0.0.1", 0))
    port = listener.getsockname()[1]
    config = uvicorn.Config(web, lifespan="off", log_config=None, timeout_graceful_shutdown=3)
    server = StreamClosingServer(config)
    thread = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
    thread.start()
    deadline = time.monotonic() + 5
    while not server.started and time.monotonic() < deadline:
        time.sleep(0.01)

    url = f"http://127.0.0.1:{port}/api/v1/events"
    with httpx.stream("GET", url, timeout=5) as response:
        frames = response.iter_text()
        assert next(frames).startswith("retry: 2000")
        started = time.monotonic()
        server.should_exit = True
        for _frame in frames:
            pass
    thread.join(5)

    assert not thread.is_alive()
    assert time.monotonic() - started < 2
    assert "timeout graceful shutdown exceeded" not in caplog.text
