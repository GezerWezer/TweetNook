"""How the MCP tools reach the archive: requests to the web server's own routes.

The tools make their requests in-process, straight to the app, carrying the credentials the
agent signed in to the MCP endpoint with. Every request is checked as the same request from
the agent would be, so a tool can do exactly what the agent's app password allows.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx

from .protocol import ToolError


@dataclass
class Response:
    content: bytes
    headers: httpx.Headers

    def json(self) -> Any:
        return httpx.Response(200, content=self.content).json()


class ArchiveClient:
    def __init__(self, http: httpx.AsyncClient):
        self.http = http

    async def get(self, path: str, **params: Any) -> Any:
        return (await self.request("GET", path, params=_params(params))).json()

    async def post(self, path: str, body: dict[str, Any]) -> Any:
        return (await self.request("POST", path, json=body)).json()

    async def put(self, path: str, body: dict[str, Any]) -> Any:
        return (await self.request("PUT", path, json=body)).json()

    async def request(self, method: str, path: str, **kwargs: Any) -> Response:
        response = await self.http.request(method, path, **kwargs)
        if response.status_code == 403:
            raise ToolError(f"TweetNook doesn't allow this: {_message(response)}")
        if response.status_code >= 400:
            raise ToolError(_message(response))
        return Response(response.content, response.headers)


def _params(params: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in params.items() if value is not None and value != ""}


def _message(response: httpx.Response) -> str:
    try:
        detail = response.json().get("detail")
    except ValueError:
        return f"TweetNook answered {response.status_code}"
    if isinstance(detail, dict):
        detail = detail.get("message") or detail
    if isinstance(detail, list):
        detail = "; ".join(str(item.get("msg", item)) for item in detail if isinstance(item, dict))
    return str(detail or f"TweetNook answered {response.status_code}")
