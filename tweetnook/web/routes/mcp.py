"""The MCP servers an agent connects to: the archive's at /mcp and tagging's at /mcp/tagging.

They speak MCP's Streamable HTTP transport in its simplest form: each POST carries one
JSON-RPC message and gets its answer as JSON, with no event stream, so a GET is refused.

A tool works through the server's own routes, calling the app in-process with the
credentials the agent sent here. The agent's app password therefore decides what each tool
can do, exactly as it would for the same request sent directly: a read-only password can
connect to either server but can't tag or edit.
"""

from __future__ import annotations

import base64
import binascii
import json
import secrets
from collections.abc import Callable
from typing import Any

import httpx
from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse, Response

from tweetnook.mcp.archive import ArchiveTools
from tweetnook.mcp.client import ArchiveClient
from tweetnook.mcp.protocol import Server, client_name
from tweetnook.mcp.tagging import TaggingTools
from tweetnook.web.deps import verify_mcp_credentials

router = APIRouter(
    prefix="/mcp", include_in_schema=False, dependencies=[Depends(verify_mcp_credentials)]
)

SESSION_HEADER = "Mcp-Session-Id"
# Headers a tool's own requests carry on, so they are checked as the agent's would be.
_FORWARDED = ("authorization", "cookie")
_TOOL_TIMEOUT = 120
_MAX_CLIENT_CHARS = 200

Build = Callable[[ArchiveClient, str], Server]


@router.post("")
async def archive_mcp(request: Request) -> Response:
    return await _serve(request, lambda archive, _client: ArchiveTools(archive).server)


@router.post("/tagging")
async def tagging_mcp(request: Request) -> Response:
    return await _serve(
        request, lambda archive, client: TaggingTools(archive, client=client).server
    )


@router.get("")
@router.get("/tagging")
async def mcp_stream() -> Response:
    # The transport's server-to-client stream; these servers never send unprompted.
    return Response(status_code=405, headers={"Allow": "POST"})


async def _serve(request: Request, build: Build) -> Response:
    try:
        message = json.loads(await request.body())
    except ValueError:
        return JSONResponse(_parse_error(), status_code=400)
    headers = {name: value for name in _FORWARDED if (value := request.headers.get(name))}
    transport = httpx.ASGITransport(app=request.app)
    async with httpx.AsyncClient(
        transport=transport, base_url=str(request.base_url), headers=headers, timeout=_TOOL_TIMEOUT
    ) as http:
        server = build(ArchiveClient(http), _session_client(request.headers.get(SESSION_HEADER)))
        # A batch is from an older revision of the transport; answering it costs nothing.
        messages = message if isinstance(message, list) else [message]
        answers = [answer for item in messages if (answer := await server.respond(item))]
    if not answers:
        return Response(status_code=202)  # notifications get no answer
    response = JSONResponse(answers if isinstance(message, list) else answers[0])
    initialize = next(
        (
            item
            for item in messages
            if isinstance(item, dict) and item.get("method") == "initialize"
        ),
        None,
    )
    if initialize is not None:
        params = initialize.get("params")
        response.headers[SESSION_HEADER] = _session_id(
            client_name(params if isinstance(params, dict) else {})
        )
    return response


def _session_id(client: str) -> str:
    """A session ID carrying the client's name, which results are saved under. It holds no
    state on the server, so a session survives a restart; a client can name itself anything
    in initialize anyway, so nothing is lost by letting it choose the name here too."""
    name = base64.urlsafe_b64encode(client[:_MAX_CLIENT_CHARS].encode()).decode().rstrip("=")
    return f"{secrets.token_hex(8)}.{name}"


def _session_client(session: str | None) -> str:
    _random, _, name = (session or "").partition(".")
    try:
        decoded = base64.urlsafe_b64decode(name + "=" * (-len(name) % 4)).decode()
    except (binascii.Error, UnicodeDecodeError):
        return ""
    return decoded[:_MAX_CLIENT_CHARS]


def _parse_error() -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "parse error"}}
