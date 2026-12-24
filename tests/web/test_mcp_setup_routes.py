"""The MCP setup guides an agent fetches before it has a connection."""

from __future__ import annotations

import json
import re

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tweetnook.mcp.setup import MCP_PROXY_VERSION
from tweetnook.web.errors import install_error_handlers
from tweetnook.web.routes import mcp_setup


@pytest.fixture
def client():
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(mcp_setup.router)
    with TestClient(app, base_url="http://nook.lan:8123") as test_client:
        yield test_client


def test_each_guide_names_this_server_and_its_own_connection(client) -> None:
    archive = client.get("/setup/mcp-archive.md")
    tagging = client.get("/setup/mcp-tagging.md")

    assert archive.status_code == tagging.status_code == 200
    assert archive.headers["content-type"].startswith("text/markdown")
    assert "`http://nook.lan:8123/mcp/archive`" in archive.text
    assert "`http://nook.lan:8123/mcp/tagging`" in tagging.text
    assert "tweetnook-tagging" not in archive.text
    assert "/mcp/archive" not in tagging.text
    assert f'"mcp-proxy=={MCP_PROXY_VERSION}"' in archive.text
    assert "`search_posts`" in archive.text and "`next_posts`" not in archive.text
    # Card tools are gated on MCP Apps support or app-only, so the baseline list omits them.
    assert "`show_posts`" not in archive.text and "`play_video`" not in archive.text
    assert "expect at least:" in archive.text and "expect at least:" in tagging.text
    assert "`next_posts`" in tagging.text and "`search_posts`" not in tagging.text
    assert "the read-only app password" in archive.text
    assert "the read-and-edit app password" in tagging.text
    assert "Settings > Add-ons > Agent search via MCP" in archive.text
    assert "Settings > Add-ons > Agent tagging" in tagging.text
    for guide in (archive.text, tagging.text):
        assert re.search(r"\{\{[A-Z_]+\}\}", guide) is None


def test_each_guide_ends_with_only_its_own_servers_instructions(client) -> None:
    archive = client.get("/setup/mcp-archive.md").text
    tagging = client.get("/setup/mcp-tagging.md").text

    # Both share the client setup, and each ends with its own section after Troubleshooting.
    for guide, own, other in (
        (archive, "## The archive server", "## The tagging server"),
        (tagging, "## The tagging server", "## The archive server"),
    ):
        assert "### Claude Desktop and other STDIO-only clients" in guide
        assert guide.index("## Troubleshooting") < guide.index(own)
        assert other not in guide
    assert "call `archive_status`" in archive
    assert "call `status` and nothing else" in tagging
    assert "Don't start tagging during setup" not in archive
    # Only the archive may be reached from outside, so only its guide says how.
    assert "### If they want remote access" in archive
    assert "remote access" not in tagging
    assert "Never expose `/mcp/tagging` to the internet" in tagging


@pytest.mark.parametrize("kind", ["archive", "tagging"])
def test_antigravity_connects_directly(client, kind) -> None:
    guide = client.get(f"/setup/mcp-{kind}.md").text
    section = guide.split("### Antigravity\n")[1].split("\n### ")[0]
    entry = re.search(r"```json\n(.*?)```", section, re.S)

    # Its own field name: an agent left to adapt the generic example fell back to mcp-proxy.
    assert json.loads(f"{{{entry[1]}}}") == {
        f"tweetnook-{kind}": {
            "serverUrl": f"http://nook.lan:8123/mcp/{kind}",
            "headers": {"Authorization": "Bearer tn_..."},
        }
    }
    assert "`~/.gemini/config/mcp_config.json`" in section


def test_only_the_guides_are_served(client) -> None:
    assert client.get("/setup/config.toml").status_code == 404
    # The parts a guide is built from aren't guides themselves.
    assert client.get("/setup/setup.md").status_code == 404
    assert client.get("/setup/archive.md").status_code == 404
    assert client.get("/setup/..%2Fsetup.py").status_code == 404
