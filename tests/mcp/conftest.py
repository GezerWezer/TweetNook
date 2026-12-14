"""The MCP servers, reached over HTTP as an agent reaches them, over the agent tagging tests'
archive and routes."""

from __future__ import annotations

from typing import Any

from tests.agent_tagging.conftest import (  # noqa: F401 - fixtures shared with these tests
    AGENT,
    archive,
    client,
    store,
)

ARCHIVE = "/mcp/archive"
TAGGING = "/mcp/tagging"


def rpc(web, path: str, method: str, params: dict | None = None, *, headers=AGENT, session=None):
    """One JSON-RPC request to an MCP endpoint, as the HTTP response."""
    sent = dict(headers)
    if session:
        sent["Mcp-Session-Id"] = session
    message = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}
    return web.post(path, json=message, headers=sent)


def call(web, path: str, tool: str, *, headers=AGENT, session=None, **arguments: Any) -> dict:
    """A tool call's result."""
    response = rpc(
        web,
        path,
        "tools/call",
        {"name": tool, "arguments": arguments},
        headers=headers,
        session=session,
    )
    assert response.status_code == 200, response.text
    return response.json()["result"]


def texts(result: dict[str, Any]) -> str:
    return "\n".join(part["text"] for part in result["content"] if part["type"] == "text")


def images(result: dict[str, Any]) -> int:
    return sum(part["type"] == "image" for part in result["content"])
