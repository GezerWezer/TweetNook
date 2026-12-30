"""Name the authors of missing posts from the links in their saved text.

X's official export gives a liked post's text but not who wrote it, and once the post is gone
no lookup can say. A post with a photo, video or GIF ends in a t.co link to
``/{author}/status/{id}/photo/1``, though, and t.co still redirects there afterwards.

Only the name is saved. It is the one the author had when posting: the account may have been
renamed since, and someone else may have the name now, so it neither identifies the account
nor says why the post is gone.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import urlsplit

import httpx

from tweetnook.core.dev_replay import client_transport
from tweetnook.core.extractor import extract_status_id_from_url
from tweetnook.storage.backend import ArchiveStore

# t.co answers a browser with a page that forwards it, and anything else with a redirect.
_USER_AGENT = "tweetnook"
# Older exports cut long text short, so a link followed by an ellipsis is missing its end.
_TCO_LINK = re.compile(r"https://t\.co/\w+(?![\w\u2026]|\.\.\.)")
_USERNAME = re.compile(r"\w{1,15}", re.ASCII)
# Answers that settle where a link leads. Anything else is t.co failing or refusing.
_SETTLED_STATUSES = frozenset({301, 302, 303, 307, 308, 404, 410})
# This many failures in a row end the pass; the posts left are asked about next time.
_MAX_FAILURES = 5


@dataclass(frozen=True, slots=True)
class UnnamedPost:
    """A missing post with no known author, and the links that may still name one."""

    tweet_id: str
    urls: list[str]


@dataclass(slots=True)
class AuthorLinkResult:
    named: int = 0
    stopped: str | None = None


def author_from_link(destination: str | None, tweet_id: str) -> str | None:
    """The username in a link to this very post; None for a link to anything else."""

    if extract_status_id_from_url(destination) != tweet_id:
        return None
    username = urlsplit(str(destination)).path.split("/")[1]
    # /i/status/{id} is X's address for a post without naming its author.
    return username if _USERNAME.fullmatch(username) and username != "i" else None


def find_unnamed_posts(store: ArchiveStore, *, limit: int | None = None) -> list[UnnamedPost]:
    """The missing posts worth asking t.co about, leaving out ones already asked in vain."""

    posts: list[UnnamedPost] = []
    for row in store.list_unnamed_missing_posts():
        if limit is not None and len(posts) >= limit:
            break
        tweet_id = str(row["tweet_id"])
        urls = []
        # The media link is the last one; a link before it can be to a quoted post.
        for url in reversed(_TCO_LINK.findall(row["text"])):
            followed, destination = store.saved_link_destination(url)
            if not followed or author_from_link(destination, tweet_id):
                urls.append(url)
        if urls:
            posts.append(UnnamedPost(tweet_id, urls))
    return posts


async def _follow(client: httpx.AsyncClient, url: str) -> tuple[httpx.Response | None, str | None]:
    """One link's answer, or what went wrong."""

    try:
        response = await client.get(url)
    except httpx.HTTPError as exc:
        return None, f"{exc.__class__.__name__}: {exc}"
    if response.status_code not in _SETTLED_STATUSES:
        return None, f"HTTP {response.status_code}"
    return response, None


async def name_missing_authors(
    store: ArchiveStore,
    posts: list[UnnamedPost],
    *,
    client_timeout: float,
    transport: httpx.AsyncBaseTransport | None = None,
    on_post: Callable[[AuthorLinkResult], None] | None = None,
) -> AuthorLinkResult:
    """Follow the links of ``posts`` until one names the author, saving each answer at once.

    A link's destination is kept as a URL row, so one that names nobody is asked about once.
    """

    result = AuthorLinkResult()
    failures = 0
    async with httpx.AsyncClient(
        follow_redirects=False,
        timeout=client_timeout,
        transport=client_transport(transport),
        headers={"User-Agent": _USER_AGENT},
    ) as client:
        for post in posts:
            for url in post.urls:
                followed, destination = store.saved_link_destination(url)
                if not followed:
                    response, failure = await _follow(client, url)
                    if response is None:
                        failures += 1
                        if failures >= _MAX_FAILURES:
                            result.stopped = failure
                            return result
                        continue
                    failures = 0
                    destination = response.headers.get("location")
                    store.save_link_destination(url, destination, http_status=response.status_code)
                if username := author_from_link(destination, post.tweet_id):
                    store.save_author_name(post.tweet_id, username)
                    result.named += 1
                    break
            if on_post is not None:
                on_post(result)
    return result
