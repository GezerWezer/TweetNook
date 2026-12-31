"""The MCP servers an agent connects to: the archive's at /mcp/archive and tagging's at
/mcp/tagging.

They speak MCP's Streamable HTTP transport in its simplest form: each POST carries one
JSON-RPC message and gets its answer as JSON, with no event stream, so a GET is refused.

The two are siblings rather than one inside the other, so a reverse proxy can expose
/mcp/archive by prefix without exposing tagging. Each takes its own app password: the
archive either one, tagging only the read-and-edit one. A tool works through the server's
own routes, calling the app in-process with the app password the agent sent here, so it can
do no more than the same request sent directly.
"""

from __future__ import annotations

import base64
import binascii
import json
import secrets
from collections.abc import Callable, Sequence
from typing import Any

import httpx
from fastapi import APIRouter, Depends, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response

from tweetnook.mcp.archive import ArchiveTools
from tweetnook.mcp.client import ArchiveClient
from tweetnook.mcp.protocol import Server, client_name, shows_views
from tweetnook.mcp.tagging import TaggingTools
from tweetnook.web.agent_connections import agent_connections
from tweetnook.web.deps import verify_archive_mcp_credentials, verify_tagging_mcp_credentials

router = APIRouter(prefix="/mcp", include_in_schema=False)

ARCHIVE_PATH = "/mcp/archive"
TAGGING_PATH = "/mcp/tagging"
SESSION_HEADER = "Mcp-Session-Id"
# Names the client behind a proxy such as mcp-proxy, which initializes with its MCP SDK's
# default client name rather than the name of the app that started it.
CLIENT_HEADER = "X-TweetNook-Client"
# Ends the session ID of a client that shows MCP Apps views; a name's base64 has no dot.
_VIEWS_MARK = ".views"
_TOOL_TIMEOUT = 120
_MAX_CLIENT_CHARS = 200
_MAX_SESSION_CHARS = 64

Build = Callable[[ArchiveClient, str, bool], Server]


_ARCHIVE_AUTH = [Depends(verify_archive_mcp_credentials)]
_TAGGING_AUTH = [Depends(verify_tagging_mcp_credentials)]


@router.post("/archive", dependencies=_ARCHIVE_AUTH)
async def archive_mcp(request: Request) -> Response:
    return await _serve(
        request,
        "archive",
        lambda archive, _client, views: ArchiveTools(archive, views=views).server,
    )


@router.post("/tagging", dependencies=_TAGGING_AUTH)
async def tagging_mcp(request: Request) -> Response:
    return await _serve(
        request,
        "tagging",
        lambda archive, client, views: (
            TaggingTools(archive, client=client, session=_session(request), views=views).server
        ),
    )


@router.get("/archive", dependencies=_ARCHIVE_AUTH)
@router.get("/tagging", dependencies=_TAGGING_AUTH)
async def mcp_stream() -> Response:
    # The transport's server-to-client stream; these servers never send unprompted.
    return Response(status_code=405, headers={"Allow": "POST"})


async def _serve(request: Request, kind: str, build: Build) -> Response:
    try:
        message = json.loads(await request.body())
    except ValueError:
        return JSONResponse(_parse_error(), status_code=400)
    # Only the app password goes on: the endpoints accept nothing else, so a browser's session
    # cookie sent alongside it must not widen what a tool may do.
    headers = {"authorization": request.headers["authorization"]}
    # A batch is from an older revision of the transport; answering it costs nothing.
    messages = message if isinstance(message, list) else [message]
    views = _may_show_views(request, messages)
    transport = httpx.ASGITransport(app=request.app)
    async with httpx.AsyncClient(
        transport=transport, base_url=str(request.base_url), headers=headers, timeout=_TOOL_TIMEOUT
    ) as http:
        server = build(ArchiveClient(http), _client(request), views)
        answers = [answer for item in messages if (answer := await server.respond(item))]
    if not answers:
        return Response(status_code=202)  # notifications get no answer
    response = JSONResponse(answers if isinstance(message, list) else answers[0])
    client = _client(request)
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
        params = params if isinstance(params, dict) else {}
        named = client_name(params)
        response.headers[SESSION_HEADER] = _session_id(named, views=shows_views(params))
        client = client or named
    if any("result" in answer for answer in answers) and (connections := agent_connections()):
        _scheme, _, password = headers["authorization"].partition(" ")
        await run_in_threadpool(connections.record, kind, password.strip(), client)
    return response


def _session_id(client: str, *, views: bool) -> str:
    """A session ID carrying the client's name, which results are saved under, and whether it
    shows MCP Apps views. It holds no state on the server, so a session survives a restart; a
    client can say anything about itself in initialize anyway, so nothing is lost by letting
    it choose these here too."""
    name = base64.urlsafe_b64encode(client[:_MAX_CLIENT_CHARS].encode()).decode().rstrip("=")
    return f"{secrets.token_hex(8)}.{name}" + (_VIEWS_MARK if views else "")


def _session(request: Request) -> str:
    """The random part of the session ID, which tells one client's sessions apart."""
    return (request.headers.get(SESSION_HEADER) or "").partition(".")[0][:_MAX_SESSION_CHARS]


def _client(request: Request) -> str:
    """The name tagging results are saved under: the client header's, else the session's."""
    named = (request.headers.get(CLIENT_HEADER) or "").strip()
    return named[:_MAX_CLIENT_CHARS] or _session_client(request.headers.get(SESSION_HEADER))


def _may_show_views(request: Request, messages: Sequence[Any] = ()) -> bool:
    """Whether the client can show MCP Apps views, as far as it can tell us. One behind a
    proxy can't: the proxy initializes for itself, so what the app can show never arrives."""
    if (request.headers.get(CLIENT_HEADER) or "").strip():
        return True
    for item in messages:
        if isinstance(item, dict) and item.get("method") == "initialize":
            params = item.get("params")
            if isinstance(params, dict) and shows_views(params):
                return True
    return (request.headers.get(SESSION_HEADER) or "").endswith(_VIEWS_MARK)


def _session_client(session: str | None) -> str:
    _random, _, name = (session or "").removesuffix(_VIEWS_MARK).partition(".")
    try:
        decoded = base64.urlsafe_b64decode(name + "=" * (-len(name) % 4)).decode()
    except (binascii.Error, UnicodeDecodeError):
        return ""
    return decoded[:_MAX_CLIENT_CHARS]


def _parse_error() -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "parse error"}}
