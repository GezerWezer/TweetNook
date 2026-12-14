"""The stdio JSON-RPC both MCP servers speak."""

from __future__ import annotations

import io
import json

from tweetnook.mcp.protocol import Server, Tool, ToolError, text


def _server() -> Server:
    def fail(_args):
        raise ToolError("post_id must be a post's numeric ID")

    def crash(_args):
        raise RuntimeError("boom")

    return Server(
        name="test",
        version="1",
        instructions="Read me.",
        tools=[
            Tool("echo", "Echo.", {"type": "object"}, lambda args: text(args["say"])),
            Tool("fail", "Fail.", {"type": "object"}, fail),
            Tool("crash", "Crash.", {"type": "object"}, crash),
        ],
    )


def _exchange(server: Server, *messages: object) -> list[dict]:
    lines = [m if isinstance(m, str) else json.dumps(m) for m in messages]
    stdout = io.StringIO()
    server.serve(io.StringIO("\n".join(lines) + "\n"), stdout)
    return [json.loads(line) for line in stdout.getvalue().splitlines()]


def test_a_session_initializes_lists_and_calls_tools() -> None:
    server = _server()
    replies = _exchange(
        server,
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "clientInfo": {"name": "agent", "version": "2"},
            },
        },
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
        {
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "echo", "arguments": {"say": "hi"}},
        },
    )

    assert [reply["id"] for reply in replies] == [1, 2, 3]
    assert replies[0]["result"]["protocolVersion"] == "2025-03-26"
    assert replies[0]["result"]["instructions"] == "Read me."
    assert server.client == "agent 2"
    assert [tool["name"] for tool in replies[1]["result"]["tools"]] == ["echo", "fail", "crash"]
    assert replies[2]["result"] == {"content": [{"type": "text", "text": "hi"}]}


def test_failures_reach_the_agent_as_tool_errors(capsys) -> None:
    replies = _exchange(
        _server(),
        "not json",
        {"jsonrpc": "2.0", "id": 1, "method": "resources/list"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "fail"}},
        {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "crash"}},
        {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "nope"}},
    )

    assert replies[0]["error"]["code"] == -32700
    assert replies[1]["error"] == {"code": -32601, "message": "unknown method resources/list"}
    assert replies[2]["result"]["isError"] is True
    assert replies[2]["result"]["content"][0]["text"] == "post_id must be a post's numeric ID"
    assert replies[3]["result"]["content"][0]["text"] == "server error: boom"
    assert replies[4]["result"]["content"][0]["text"] == "unknown tool nope"
    # The traceback goes to stderr; stdout carries only protocol messages.
    assert "RuntimeError: boom" in capsys.readouterr().err
