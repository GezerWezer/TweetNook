"""`tweetnook mcp`: its help, and how it finds the server and the app password."""

from __future__ import annotations

import json

import pytest

import tweetnook.cli as cli
from tests.cli.conftest import runner
from tests.mcp.conftest import call, connect, texts
from tweetnook.mcp.archive import ArchiveTools
from tweetnook.mcp.client import local_server_url


def _help(*command: str) -> str:
    result = runner.invoke(cli.app, [*command, "--help"])
    assert result.exit_code == 0
    return " ".join(result.stdout.replace("│", " ").split())


def test_help_names_the_app_password_and_each_option() -> None:
    assert "Set TWEETNOOK_APP_PASSWORD to an app password from Settings > Access" in _help("mcp")
    tagging = _help("mcp", "tagging")
    assert "--url TEXT Address of the TweetNook web server. Defaults to $TWEETNOOK_URL" in tagging
    assert "--image-size INTEGER RANGE Longest side, in pixels, of [128<=x<=1536]" in tagging
    assert "read-only app password is enough unless the agent should set tags" in _help(
        "mcp", "archive"
    )


def test_without_an_app_password_the_agent_is_told_to_set_one(client) -> None:
    result = call(ArchiveTools(connect(client, {})).server, "list_tags")

    assert result["isError"] is True
    assert texts(result).startswith("TweetNook refused the request: set TWEETNOOK_APP_PASSWORD")


def test_it_serves_over_stdio(monkeypatch) -> None:
    monkeypatch.setenv("TWEETNOOK_APP_PASSWORD", "tn_x")
    request = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}

    result = runner.invoke(
        cli.app, ["mcp", "tagging", "--url", "http://127.0.0.1:9"], input=json.dumps(request)
    )

    assert result.exit_code == 0
    [reply] = [json.loads(line) for line in result.stdout.splitlines()]
    assert "next_posts" in [tool["name"] for tool in reply["result"]["tools"]]


@pytest.mark.parametrize(
    ("host", "url"),
    [
        ("0.0.0.0", "http://127.0.0.1:8000"),
        ("::", "http://[::1]:8000"),
        ("192.168.1.5", "http://192.168.1.5:8000"),
        ("fe80::1", "http://[fe80::1]:8000"),
    ],
)
def test_a_server_listening_everywhere_is_reached_locally(host, url) -> None:
    assert local_server_url(host, 8000) == url
