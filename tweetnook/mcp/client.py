"""The MCP servers' connection to the TweetNook web server."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx

from .protocol import ToolError

URL_ENV = "TWEETNOOK_URL"
APP_PASSWORD_ENV = "TWEETNOOK_APP_PASSWORD"


def local_server_url(host: str, port: int) -> str:
    """The address of a server on this machine listening on ``host``."""
    if host in {"0.0.0.0", ""}:
        host = "127.0.0.1"
    elif host == "::":
        host = "::1"
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    return f"http://{host}:{port}"


@dataclass
class Response:
    content: bytes
    headers: httpx.Headers

    def json(self) -> Any:
        return httpx.Response(200, content=self.content).json()


class ArchiveClient:
    def __init__(self, base_url: str, app_password: str | None, *, timeout: float = 120):
        headers = {"Authorization": f"Bearer {app_password}"} if app_password else {}
        self.base_url = base_url.rstrip("/")
        self.http = httpx.Client(base_url=self.base_url, headers=headers, timeout=timeout)

    def get(self, path: str, **params: Any) -> Any:
        return self.request("GET", path, params=_params(params)).json()

    def post(self, path: str, body: dict[str, Any]) -> Any:
        return self.request("POST", path, json=body).json()

    def put(self, path: str, body: dict[str, Any]) -> Any:
        return self.request("PUT", path, json=body).json()

    def request(self, method: str, path: str, **kwargs: Any) -> Response:
        try:
            response = self.http.request(method, path, **kwargs)
        except httpx.HTTPError as exc:
            raise ToolError(
                f"can't reach TweetNook at {self.base_url} ({exc}). Is the web server running?"
            ) from exc
        if response.status_code == 401:
            raise ToolError(
                f"TweetNook refused the request: set {APP_PASSWORD_ENV} in this MCP server's "
                "environment to an app password from TweetNook's Settings > Access."
            )
        if response.status_code == 403:
            raise ToolError(f"TweetNook doesn't allow this: {_message(response)}")
        if response.status_code >= 400:
            raise ToolError(_message(response))
        return Response(response.content, response.headers)

    def close(self) -> None:
        self.http.close()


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
