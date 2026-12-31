"""Following X's t.co short links.

t.co redirects anything but a browser. A browser gets a page that forwards it, which a plain
HTTP client takes for the destination, so these requests don't use the browser user agent.
"""

from __future__ import annotations

from urllib.parse import urlsplit

import httpx

_USER_AGENT = "tweetnook"
# A post can link to another post's t.co link, which X shortens again.
_MAX_HOPS = 5


def is_short_link(url: str) -> bool:
    try:
        return urlsplit(url).hostname == "t.co"
    except ValueError:
        return False


async def follow_once(client: httpx.AsyncClient, url: str) -> httpx.Response:
    """t.co's own answer for one link, without going on to where it leads."""

    return await client.get(url, headers={"User-Agent": _USER_AGENT}, follow_redirects=False)


async def resolve_short_link(client: httpx.AsyncClient, url: str) -> str:
    """The first address outside t.co that a link leads to; an ``httpx.HTTPError`` if none."""

    for _ in range(_MAX_HOPS):
        response = await follow_once(client, url)
        if response.next_request is None:
            response.raise_for_status()
            raise httpx.HTTPStatusError(
                f"t.co answered HTTP {response.status_code} without a redirect",
                request=response.request,
                response=response,
            )
        url = str(response.next_request.url)
        if not is_short_link(url):
            return url
    raise httpx.TooManyRedirects(
        "t.co kept redirecting to itself", request=client.build_request("GET", url)
    )
