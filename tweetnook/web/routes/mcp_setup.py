"""The MCP setup guides, at /setup/mcp-archive.md and /setup/mcp-tagging.md.

They need no login: an agent fetches one before it has a connection, and they hold no
secrets or archive data. Each names this server by the address the request came to.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import PlainTextResponse

from tweetnook.mcp.setup import setup_guide

router = APIRouter(prefix="/setup", include_in_schema=False)


@router.get("/{guide}")
def get_setup_guide(guide: str, request: Request) -> PlainTextResponse:
    text = setup_guide(guide, str(request.base_url).rstrip("/"))
    if text is None:
        raise HTTPException(status_code=404, detail="No such setup guide")
    return PlainTextResponse(text, media_type="text/markdown; charset=utf-8")
