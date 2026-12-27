from __future__ import annotations

import errno
import hashlib
import json
import time
from collections.abc import Iterator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tweetnook.config import AppConfig, ensure_paths, resolve_paths
from tweetnook.jobs.activity_history import mark_run_process_result, new_run_id, reserve_run
from tweetnook.jobs.outcome import recorded_outcome
from tweetnook.jobs.supervisor import JobCompletion
from tweetnook.web import server
from tweetnook.web.deps import get_store, server_state
from tweetnook.web.errors import install_error_handlers


@pytest.fixture(autouse=True)
def isolated_server_state() -> Iterator[None]:
    original = dict(server_state)
    server_state.clear()
    yield
    server_state.clear()
    server_state.update(original)


@pytest.fixture
def make_web_client():
    clients: list[TestClient] = []

    def factory(
        router, *, store=None, password: str | None = None, raise_server_exceptions=True
    ) -> TestClient:
        app = FastAPI()
        install_error_handlers(app)
        for item in router if isinstance(router, list | tuple) else [router]:
            app.include_router(item)
        if store is not None:
            app.dependency_overrides[get_store] = lambda: store
        if password is not None:
            server_state["password_hash"] = hashlib.sha256(password.encode()).hexdigest()
        client = TestClient(app, raise_server_exceptions=raise_server_exceptions)
        clients.append(client)
        return client

    yield factory

    for client in clients:
        client.close()


class Supervisor:
    """Stands in for JobSupervisor: records what Setup starts, and finishes it on request."""

    active = False
    active_run_id = None
    active_kind = None
    active_pid = None
    active_origin = "web"
    queue = ()

    def __init__(self, paths, config, **callbacks):
        self.paths, self.config, self.callbacks = paths, config, callbacks
        self.calls = []

    def start(self, **kwargs):
        assert not self.active
        self.calls.append(kwargs)
        self.active = True
        self.active_run_id = kwargs.get("run_id") or new_run_id()
        self.active_kind = kwargs["kind"]
        reserve_run(
            self.paths.data_dir,
            run_id=self.active_run_id,
            title=kwargs["title"],
            command=kwargs["cli_args"],
            origin=kwargs["origin"],
        )
        return {"started": True, "run_id": self.active_run_id, "kind": self.active_kind}

    def external_activity_is_running(self):
        return self.active

    def finish(self, code=0, *, stopped=False, steps=None):
        run_id = self.active_run_id
        self.active = False
        self.active_run_id = None
        self.active_kind = None
        if code == 0:
            run_dir = self.paths.activity_runs_dir / run_id
            metadata = json.loads((run_dir / "metadata.json").read_text())
            (run_dir / "final.json").write_text(
                json.dumps(
                    {
                        "run_id": run_id,
                        "title": metadata["title"],
                        "started_at": metadata["started_at"],
                        "running": False,
                        "success": True,
                        "completed_at": time.time(),
                        "steps": steps or [],
                    }
                )
            )
        result = mark_run_process_result(
            self.paths.data_dir, run_id, exit_code=code, stopped=stopped
        )
        if callback := self.callbacks.get("on_complete"):
            callback(JobCompletion(run_id, code, recorded_outcome(result["snapshot"])))
        return run_id

    def shutdown(self):
        if self.active:
            self.finish(130, stopped=True)


@pytest.fixture
def first_run(tmp_path, monkeypatch):
    for key, folder in [
        ("XDG_DATA_HOME", "data"),
        ("XDG_CONFIG_HOME", "config"),
        ("XDG_CACHE_HOME", "cache"),
    ]:
        monkeypatch.setenv(key, str(tmp_path / folder))
    for key in ("TWEETNOOK_AUTH_TOKEN", "TWEETNOOK_CT0", "TWEETNOOK_USER_ID"):
        monkeypatch.delenv(key, raising=False)
    paths = ensure_paths(resolve_paths())
    server_state.update(paths=paths, config=AppConfig())
    monkeypatch.setattr(server, "JobSupervisor", Supervisor)
    return paths


def full_disk(*_args, **_kwargs):
    raise OSError(errno.ENOSPC, "No space left on device")
