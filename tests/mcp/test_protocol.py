"""MCP over HTTP: the JSON-RPC both servers answer, and the transport around it."""

from __future__ import annotations

from tests.agent_tagging.conftest import READER
from tests.mcp.conftest import ARCHIVE, TAGGING, rpc
from tweetnook.mcp.protocol import Server, Tool, ToolError, text


def _server() -> Server:
    async def echo(args):
        return text(args["say"])

    async def fail(_args):
        raise ToolError("post_id must be a post's numeric ID")

    async def crash(_args):
        raise RuntimeError("boom")

    return Server(
        name="test",
        version="1",
        instructions="Read me.",
        tools=[
            Tool("echo", "Echo.", {"type": "object"}, echo),
            Tool("fail", "Fail.", {"type": "object"}, fail),
            Tool("crash", "Crash.", {"type": "object"}, crash),
        ],
    )


def _call(name: str, **arguments) -> dict:
    return {
        "jsonrpc": "2.0",
        "id": 7,
        "method": "tools/call",
        "params": {"name": name, "arguments": arguments},
    }


async def test_tools_answer_and_fail_as_tool_errors(caplog) -> None:
    server = _server()

    assert await server.respond(_call("echo", say="hi")) == {
        "jsonrpc": "2.0",
        "id": 7,
        "result": {"content": [{"type": "text", "text": "hi"}]},
    }
    failed = (await server.respond(_call("fail")))["result"]
    assert failed == {"content": text("post_id must be a post's numeric ID"), "isError": True}
    crashed = (await server.respond(_call("crash")))["result"]
    assert crashed["content"] == text("server error: boom") and crashed["isError"] is True
    assert "MCP tool crash failed" in caplog.text
    assert (await server.respond(_call("nope")))["result"]["content"] == text("unknown tool nope")
    unknown = await server.respond({"jsonrpc": "2.0", "id": 8, "method": "resources/list"})
    assert unknown["error"] == {"code": -32601, "message": "unknown method resources/list"}
    assert await server.respond({"jsonrpc": "2.0", "method": "notifications/initialized"}) is None
    assert (await server.respond([]))["error"]["code"] == -32600


def test_initialize_starts_a_session_named_for_the_client(client) -> None:
    response = rpc(
        client,
        TAGGING,
        "initialize",
        {"protocolVersion": "2025-03-26", "clientInfo": {"name": "claude-code", "version": "2.1"}},
    )

    result = response.json()["result"]
    assert result["protocolVersion"] == "2025-03-26"
    assert result["serverInfo"]["name"] == "tweetnook-tagging"
    assert result["instructions"].startswith("You tag posts from someone's archive")
    session = response.headers["mcp-session-id"]
    assert session.isascii() and "claude" not in session
    tools = rpc(client, TAGGING, "tools/list", session=session).json()["result"]["tools"]
    assert "next_posts" in [tool["name"] for tool in tools]


def test_the_transport_answers_only_what_it_should(client) -> None:
    notification = client.post(
        ARCHIVE, json={"jsonrpc": "2.0", "method": "notifications/initialized"}, headers=READER
    )
    assert notification.status_code == 202 and notification.content == b""

    broken = client.post(ARCHIVE, content=b"{not json", headers=READER)
    assert broken.status_code == 400 and broken.json()["error"]["code"] == -32700

    batch = client.post(
        ARCHIVE,
        json=[
            {"jsonrpc": "2.0", "id": 1, "method": "ping"},
            {"jsonrpc": "2.0", "id": 2, "method": "ping"},
        ],
        headers=READER,
    )
    assert [answer["id"] for answer in batch.json()] == [1, 2]

    assert client.get(ARCHIVE, headers=READER).status_code == 405


def test_both_servers_need_an_app_password(client) -> None:
    for path in (ARCHIVE, TAGGING):
        assert rpc(client, path, "ping", headers={}).status_code == 401
        refused = rpc(client, path, "ping", headers={"Authorization": "Bearer tn_wrong"})
        assert refused.status_code == 401
        # Every MCP message is a POST, and the read-only password may still send them.
        assert rpc(client, path, "ping", headers=READER).json()["result"] == {}
