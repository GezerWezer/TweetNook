"""The part of MCP a tools-only server needs: answering one JSON-RPC message at a time.

Written out rather than taken from the MCP SDK: a tools-only server uses a handful of
methods, and TweetNook adds no dependency for them. The web server carries the messages
(see `web/routes/mcp.py`).
"""

from __future__ import annotations

import base64
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

PROTOCOL_VERSION = "2025-06-18"

Content = list[dict[str, Any]]

logger = logging.getLogger(__name__)


class ToolError(Exception):
    """A tool call that can't be done; the agent reads the message and can fix its call."""


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    input_schema: dict[str, Any]
    call: Callable[[dict[str, Any]], Awaitable[Content]]


@dataclass
class Server:
    name: str
    version: str
    instructions: str
    tools: list[Tool]

    async def respond(self, message: Any) -> dict[str, Any] | None:
        """The response to one message, or None for a notification, which gets none."""
        if not isinstance(message, dict) or "method" not in message:
            return _error(None, -32600, "invalid request")
        if "id" not in message:
            return None
        params = message.get("params")
        try:
            result = await self.handle(
                message["method"], params if isinstance(params, dict) else {}
            )
        except LookupError as exc:
            return _error(message["id"], -32601, str(exc))
        return {"jsonrpc": "2.0", "id": message["id"], "result": result}

    async def handle(self, method: Any, params: dict[str, Any]) -> dict[str, Any]:
        if method == "initialize":
            return {
                "protocolVersion": params.get("protocolVersion") or PROTOCOL_VERSION,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": self.name, "version": self.version},
                "instructions": self.instructions,
            }
        if method == "ping":
            return {}
        if method == "tools/list":
            return {
                "tools": [
                    {"name": t.name, "description": t.description, "inputSchema": t.input_schema}
                    for t in self.tools
                ]
            }
        if method == "tools/call":
            return await self.call(params.get("name"), params.get("arguments") or {})
        raise LookupError(f"unknown method {method}")

    async def call(self, name: Any, arguments: dict[str, Any]) -> dict[str, Any]:
        tool = next((tool for tool in self.tools if tool.name == name), None)
        try:
            if tool is None:
                raise ToolError(f"unknown tool {name}")
            content = await tool.call(arguments)
        except ToolError as exc:
            return {"content": text(str(exc)), "isError": True}
        except Exception as exc:
            logger.exception("MCP tool %s failed", name)
            return {"content": text(f"server error: {exc}"), "isError": True}
        return {"content": content}


def client_name(params: dict[str, Any]) -> str:
    """The client's name and version from initialize, such as "claude-code 2.1.0"."""
    info = params.get("clientInfo")
    if not isinstance(info, dict):
        return ""
    return " ".join(str(info[key]) for key in ("name", "version") if info.get(key))


def text(value: str) -> Content:
    return [{"type": "text", "text": value}]


def image(jpeg: bytes) -> dict[str, Any]:
    return {
        "type": "image",
        "data": base64.b64encode(jpeg).decode("ascii"),
        "mimeType": "image/jpeg",
    }


def _error(message_id: Any, code: int, message: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": message_id, "error": {"code": code, "message": message}}
