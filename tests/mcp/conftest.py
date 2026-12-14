"""The MCP servers run against the real routes, through a test client standing in for the
network, over the agent tagging tests' archive."""

from __future__ import annotations

from typing import Any

from tests.agent_tagging.conftest import (  # noqa: F401 - fixtures shared with these tests
    AGENT,
    archive,
    client,
    store,
)
from tweetnook.mcp.client import ArchiveClient
from tweetnook.mcp.protocol import Server


def connect(web, headers: dict[str, str] = AGENT) -> ArchiveClient:
    """An MCP's connection, sent through the test client ``web`` with ``headers``."""
    archive_client = ArchiveClient("http://testserver", None)
    web.headers.update(headers)
    archive_client.http = web
    return archive_client


def call(server: Server, tool: str, **arguments: Any) -> dict[str, Any]:
    return server.handle("tools/call", {"name": tool, "arguments": arguments})


def texts(result: dict[str, Any]) -> str:
    return "\n".join(part["text"] for part in result["content"] if part["type"] == "text")


def images(result: dict[str, Any]) -> int:
    return sum(part["type"] == "image" for part in result["content"])
