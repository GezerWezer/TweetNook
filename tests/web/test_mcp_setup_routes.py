"""The MCP setup guides an agent fetches before it has a connection."""

from __future__ import annotations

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
    # The agent can't see a tool only the chat's card calls, so it isn't told to expect one.
    assert "`show_posts`" in archive.text and "`play_video`" not in archive.text
    assert "`next_posts`" in tagging.text and "`search_posts`" not in tagging.text
    assert '"Bearer ${TWEETNOOK_ARCHIVE_TOKEN}"' in archive.text
    for guide in (archive.text, tagging.text):
        assert re.search(r"\{\{[A-Z_]+\}\}", guide) is None


def test_only_the_guides_are_served(client) -> None:
    assert client.get("/setup/config.toml").status_code == 404
    assert client.get("/setup/..%2Fsetup.py").status_code == 404
