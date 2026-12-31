"""The part of MCP these servers need: answering one JSON-RPC message at a time.

Written out rather than taken from the MCP SDK: the servers use tools, and resources only
for MCP Apps views, a handful of methods for which TweetNook adds no dependency. The web
server carries the messages (see `web/routes/mcp.py`).
"""

from __future__ import annotations

import base64
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

PROTOCOL_VERSION = "2025-06-18"
# MCP Apps: a tool's _meta can name a ui:// resource the client shows beside its result.
UI_EXTENSION = "io.modelcontextprotocol/ui"

Content = list[dict[str, Any]]

logger = logging.getLogger(__name__)


class ToolError(Exception):
    """A tool call that can't be done; the agent reads the message and can fix its call."""


@dataclass(frozen=True)
class Result:
    """A tool's answer with _meta for the client alongside the content the model reads."""

    content: Content
    meta: dict[str, Any]


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    input_schema: dict[str, Any]
    call: Callable[[dict[str, Any]], Awaitable[Content | Result]]
    meta: dict[str, Any] | None = None
    # For a tool only worth its place in the agent's context at times: whether to list it now.
    # Unlisted, it still answers, since a client may have listed the tools a while ago.
    listed: Callable[[], Awaitable[bool]] | None = None


@dataclass(frozen=True)
class Resource:
    uri: str
    name: str
    mime_type: str
    read: Callable[[], Awaitable[str]]
    # What the URIs of its other versions start with, which it answers for too.
    older: str | None = None
    # Settings for the client that shows it.
    meta: dict[str, Any] | None = None

    def answers(self, uri: Any) -> bool:
        return uri == self.uri or bool(self.older and str(uri).startswith(self.older))


@dataclass
class Server:
    name: str
    version: str
    instructions: str
    tools: list[Tool]
    resources: list[Resource] = field(default_factory=list)
    # Rewrites the instructions and tools an agent is told about, for a server whose wording
    # depends on the archive. Calls always go to ``tools``.
    describe: Callable[[], Awaitable[tuple[str, list[Tool]]]] | None = None
    # What the client attached to the tool call being answered, which the model never sees.
    # Each HTTP request gets a server of its own and answers its messages in turn.
    call_meta: dict[str, Any] = field(default_factory=dict)

    async def _described(self) -> tuple[str, list[Tool]]:
        return await self.describe() if self.describe else (self.instructions, self.tools)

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
            capabilities: dict[str, Any] = {"tools": {}}
            if self.resources:
                capabilities["resources"] = {}
                capabilities["extensions"] = {UI_EXTENSION: {}}
            instructions, _tools = await self._described()
            return {
                "protocolVersion": params.get("protocolVersion") or PROTOCOL_VERSION,
                "capabilities": capabilities,
                "serverInfo": {"name": self.name, "version": self.version},
                "instructions": instructions,
            }
        if method == "ping":
            return {}
        if method == "tools/list":
            _instructions, tools = await self._described()
            shown = [tool for tool in tools if tool.listed is None or await tool.listed()]
            return {"tools": [_listed(tool) for tool in shown]}
        if method == "tools/call":
            meta = params.get("_meta")
            self.call_meta = meta if isinstance(meta, dict) else {}
            return await self.call(params.get("name"), params.get("arguments") or {})
        if method == "resources/list" and self.resources:
            return {
                "resources": [
                    {"uri": r.uri, "name": r.name, "mimeType": r.mime_type} for r in self.resources
                ]
            }
        if method == "resources/read" and self.resources:
            resource = next((r for r in self.resources if r.answers(params.get("uri"))), None)
            if resource is None:
                raise LookupError(f"unknown resource {params.get('uri')}")
            contents: dict[str, Any] = {
                "uri": params["uri"],
                "mimeType": resource.mime_type,
                "text": await resource.read(),
            }
            if resource.meta:
                contents["_meta"] = resource.meta
            return {"contents": [contents]}
        raise LookupError(f"unknown method {method}")

    async def call(self, name: Any, arguments: dict[str, Any]) -> dict[str, Any]:
        tool = next((tool for tool in self.tools if tool.name == name), None)
        try:
            if tool is None:
                raise ToolError(f"unknown tool {name}")
            answer = await tool.call(arguments)
        except ToolError as exc:
            return {"content": text(str(exc)), "isError": True}
        except Exception as exc:
            logger.exception("MCP tool %s failed", name)
            return {"content": text(f"server error: {exc}"), "isError": True}
        if isinstance(answer, Result):
            return {"content": answer.content, "_meta": answer.meta}
        return {"content": answer}


def _listed(tool: Tool) -> dict[str, Any]:
    listed = {"name": tool.name, "description": tool.description, "inputSchema": tool.input_schema}
    if tool.meta:
        listed["_meta"] = tool.meta
    return listed


def client_name(params: dict[str, Any]) -> str:
    """The client's name and version from initialize, such as "claude-code 2.1.0"."""
    info = params.get("clientInfo")
    if not isinstance(info, dict):
        return ""
    return " ".join(str(info[key]) for key in ("name", "version") if info.get(key))


def shows_views(params: dict[str, Any]) -> bool:
    """Whether the client said in initialize that it shows MCP Apps views."""
    capabilities = params.get("capabilities")
    extensions = capabilities.get("extensions") if isinstance(capabilities, dict) else None
    return isinstance(extensions, dict) and UI_EXTENSION in extensions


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
