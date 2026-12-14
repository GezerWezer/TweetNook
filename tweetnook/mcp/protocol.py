"""The part of MCP a tools-only server needs: newline-delimited JSON-RPC over stdio.

Written out rather than taken from the MCP SDK: a tools-only server uses a handful of
methods, and TweetNook adds no dependency for them. stdout carries protocol messages only;
anything else goes to stderr.
"""

from __future__ import annotations

import base64
import json
import sys
import traceback
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, TextIO

PROTOCOL_VERSION = "2025-06-18"

Content = list[dict[str, Any]]


class ToolError(Exception):
    """A tool call that can't be done; the agent reads the message and can fix its call."""


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    input_schema: dict[str, Any]
    call: Callable[[dict[str, Any]], Content]


@dataclass
class Server:
    name: str
    version: str
    instructions: str
    tools: list[Tool]
    # The client's name and version from initialize, such as "claude-code 2.1.0".
    client: str = ""

    def serve(self, stdin: TextIO = sys.stdin, stdout: TextIO = sys.stdout) -> None:
        for line in stdin:
            if not line.strip():
                continue
            try:
                message = json.loads(line)
            except json.JSONDecodeError:
                _send(
                    stdout, {"jsonrpc": "2.0", "id": None, "error": _error(-32700, "parse error")}
                )
                continue
            if not isinstance(message, dict) or "id" not in message:
                continue  # a notification, such as notifications/initialized
            params = message.get("params")
            try:
                result = self.handle(
                    message.get("method"), params if isinstance(params, dict) else {}
                )
            except LookupError as exc:
                _send(
                    stdout,
                    {"jsonrpc": "2.0", "id": message["id"], "error": _error(-32601, str(exc))},
                )
                continue
            _send(stdout, {"jsonrpc": "2.0", "id": message["id"], "result": result})

    def handle(self, method: Any, params: dict[str, Any]) -> dict[str, Any]:
        if method == "initialize":
            info = params.get("clientInfo") or {}
            self.client = " ".join(
                str(info.get(key) or "") for key in ("name", "version") if info.get(key)
            )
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
            return self.call(params.get("name"), params.get("arguments") or {})
        raise LookupError(f"unknown method {method}")

    def call(self, name: Any, arguments: dict[str, Any]) -> dict[str, Any]:
        tool = next((tool for tool in self.tools if tool.name == name), None)
        try:
            if tool is None:
                raise ToolError(f"unknown tool {name}")
            content = tool.call(arguments)
        except ToolError as exc:
            return {"content": text(str(exc)), "isError": True}
        except Exception as exc:
            traceback.print_exc(file=sys.stderr)
            return {"content": text(f"server error: {exc}"), "isError": True}
        return {"content": content}


def text(value: str) -> Content:
    return [{"type": "text", "text": value}]


def image(jpeg: bytes) -> dict[str, Any]:
    return {
        "type": "image",
        "data": base64.b64encode(jpeg).decode("ascii"),
        "mimeType": "image/jpeg",
    }


def _error(code: int, message: str) -> dict[str, Any]:
    return {"code": code, "message": message}


def _send(stdout: TextIO, message: dict[str, Any]) -> None:
    stdout.write(json.dumps(message, ensure_ascii=False) + "\n")
    stdout.flush()
