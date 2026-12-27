"""Which agent reached each MCP server, as Settings reports it."""

from __future__ import annotations

import json
import stat

import pytest

from tests.agent_tagging.conftest import APP_PASSWORD, READ_ONLY, READER
from tests.mcp.conftest import AGENT, ARCHIVE, TAGGING, call, rpc
from tweetnook.web import agent_connections as connections_module
from tweetnook.web.agent_connections import AgentConnections, agent_connections
from tweetnook.web.deps import server_state
from tweetnook.web.routes.access import _connected


@pytest.fixture
def clock(monkeypatch):
    """The record's clock, which a test sets."""

    class Clock:
        now = 1000.0

        def time(self) -> float:
            return self.now

    clock = Clock()
    monkeypatch.setattr(connections_module, "time", clock)
    return clock


def _initialize(client, path: str, name: str, headers) -> None:
    info = {"clientInfo": {"name": name, "version": "2.1"}}
    assert rpc(client, path, "initialize", info, headers=headers).status_code == 200


def test_a_call_with_the_app_password_connects_its_own_server(client, clock) -> None:
    assert _connected("tagging") is None

    _initialize(client, TAGGING, "claude-code", AGENT)

    assert _connected("tagging") == {
        "client": "claude-code 2.1",
        "connected_at": 1000.0,
        "last_used_at": 1000.0,
    }
    assert _connected("archive") is None


def test_a_setup_check_without_a_session_connects_unnamed_until_the_app_does(client) -> None:
    # An agent whose session began before the server was added checks it with curl.
    call(client, TAGGING, "status")
    assert _connected("tagging")["client"] == ""

    _initialize(client, TAGGING, "codex", AGENT)
    assert _connected("tagging")["client"] == "codex 2.1"
    # A later unnamed call doesn't take the name away.
    call(client, TAGGING, "status")
    assert _connected("tagging")["client"] == "codex 2.1"


def test_a_proxied_app_goes_by_the_name_the_proxy_passes_on(client) -> None:
    _initialize(client, TAGGING, "mcp", {**AGENT, "X-TweetNook-Client": "Claude Desktop"})

    assert _connected("tagging")["client"] == "Claude Desktop"


def test_a_refused_or_broken_request_connects_nothing(client) -> None:
    assert client.post(TAGGING).status_code == 401
    assert rpc(client, TAGGING, "ping", headers=READER).status_code == 403
    assert client.post(TAGGING, content=b"{", headers=AGENT).status_code == 400
    assert "error" in rpc(client, TAGGING, "no/such", headers=AGENT).json()

    assert _connected("tagging") is None


def test_replacing_the_password_disconnects_the_agent_that_used_it(client) -> None:
    _initialize(client, TAGGING, "claude-code", AGENT)
    _initialize(client, ARCHIVE, "claude-code", READER)

    server_state["app_password"] = "tn_" + "c" * 40
    assert _connected("tagging") is None
    assert _connected("archive") is not None

    # The archive takes either password, so one agent connected with each counts.
    replaced = {"Authorization": f"Bearer {server_state['app_password']}"}
    _initialize(client, ARCHIVE, "codex", replaced)
    assert _connected("archive")["client"] == "codex 2.1"
    server_state["read_only_app_password"] = None
    assert _connected("archive")["client"] == "codex 2.1"


def test_a_connection_outlives_a_restart_without_saving_the_password(client, paths) -> None:
    _initialize(client, TAGGING, "claude-code", AGENT)

    server_state.pop("agent_connections")
    assert _connected("tagging")["client"] == "claude-code 2.1"

    saved = paths.agent_connections_file
    assert APP_PASSWORD not in saved.read_text() and READ_ONLY not in saved.read_text()
    assert stat.S_IMODE(saved.stat().st_mode) == 0o600


def test_a_busy_run_saves_at_most_once_a_minute(tmp_path, clock) -> None:
    path = tmp_path / "agent-connections.json"
    connections = AgentConnections(path)

    def saved() -> float:
        return json.loads(path.read_text())["tagging"]["last_used_at"]

    connections.record("tagging", "tn_a", "claude-code")
    clock.now = 1059.0
    connections.record("tagging", "tn_a", "claude-code")
    assert connections.get("tagging", ["tn_a"])["last_used_at"] == 1059.0
    assert saved() == 1000.0

    clock.now = 1060.0
    connections.record("tagging", "tn_a", "claude-code")
    assert saved() == 1060.0
    assert connections.get("tagging", ["tn_a"])["connected_at"] == 1000.0
    # A new password is a new connection, saved at once.
    clock.now = 1061.0
    connections.record("tagging", "tn_b", "codex")
    assert saved() == 1061.0
    assert connections.get("tagging", ["tn_b"])["connected_at"] == 1061.0


@pytest.mark.parametrize("content", ["", "[]", "{", '{"tagging": {"client": "x"}}'])
def test_an_unreadable_record_reads_as_no_connection(tmp_path, content) -> None:
    path = tmp_path / "agent-connections.json"
    path.write_text(content)

    assert AgentConnections(path).get("tagging", ["tn_a"]) is None


def test_a_folder_that_cannot_be_written_still_knows_the_agent(paths, client) -> None:
    paths.agent_connections_file.mkdir(parents=True)

    _initialize(client, TAGGING, "claude-code", AGENT)

    assert _connected("tagging")["client"] == "claude-code 2.1"
    assert agent_connections().path.is_dir()
