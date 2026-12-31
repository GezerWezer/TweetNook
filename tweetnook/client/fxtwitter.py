"""FxTwitter API v2 lookups: cookie-free checks of single posts and accounts.

FxTwitter (https://docs.fxembed.com) fetches posts from X through its own accounts, so
lookups here never touch the user's session or its rate limits. Responses are not X's
GraphQL; ``core.fxtwitter_payloads`` rebuilds the subset of a GraphQL tweet result that the
extractor and the Web UI read, so the existing persistence path can store them.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncGenerator, Awaitable, Callable, Iterable
from contextlib import aclosing
from dataclasses import dataclass
from typing import Any, Literal
from urllib.parse import quote

import httpx

from tweetnook.client.base import parse_retry_after
from tweetnook.config import AppConfig
from tweetnook.core.dev_replay import client_transport

FxLookupKind = Literal["available", "tombstone", "not_found", "protected", "error"]
# ``gone`` covers accounts closed by their owner and ones X removed.
FxAccountState = Literal["public", "private", "suspended", "gone", "error"]

FX_USER_AGENT = "tweetnook (+https://github.com/gezerwezer/tweetnook)"
FX_RETRY_ATTEMPTS = 4
# This many failed lookups in a row (each already retried) means FxTwitter is down.
FX_OUTAGE_ERRORS = 8
# A Retry-After longer than this means FxTwitter is down for a while, not throttling.
FX_MAX_RETRY_AFTER_SECONDS = 60.0
# A tombstone is evidence only in a final answer. A rate limit or server error that happens
# to carry one says the provider failed, however the body is shaped.
FX_TOMBSTONE_HTTP_STATUSES = frozenset({200, 401, 403, 404, 410})
# The tombstone reason that names no cause.
FX_VAGUE_REASON = "unavailable"


@dataclass(slots=True)
class FxLookup:
    """What FxTwitter says about one post.

    ``tombstone`` carries FxTwitter's reason (deleted, suspended, private, blocked,
    unavailable); ``not_found`` is a 404 without one; ``protected`` is a 401, which
    FxTwitter returns for every protected account, including ones the user follows.
    """

    tweet_id: str
    kind: FxLookupKind
    http_status: int | None
    status: dict[str, Any] | None = None
    reason: str | None = None
    detail: str | None = None
    payload: Any = None


def build_fx_client(
    config: AppConfig,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        base_url=config.fxtwitter.base_url.rstrip("/"),
        headers={"user-agent": FX_USER_AGENT, "accept": "application/json"},
        timeout=config.fxtwitter.timeout,
        follow_redirects=True,
        transport=client_transport(transport),
    )


def _retry_after(response: httpx.Response, attempt: int) -> float:
    delay = parse_retry_after(response.headers.get("retry-after"))
    if delay is None:
        delay = float(2**attempt)
    return min(max(delay, 1.0), FX_MAX_RETRY_AFTER_SECONDS)


def classify_fx_response(tweet_id: str, http_status: int, payload: Any) -> FxLookup:
    status = payload.get("status") if isinstance(payload, dict) else None
    status = status if isinstance(status, dict) else {}
    status_type = status.get("type")
    if http_status == 200 and status_type == "status" and status.get("id") == tweet_id:
        return FxLookup(tweet_id, "available", http_status, status=status, payload=payload)
    if status_type == "tombstone" and http_status in FX_TOMBSTONE_HTTP_STATUSES:
        # Not every tombstone carries an ID, but one naming another post is about that post.
        answered_id = status.get("id")
        if answered_id is not None and str(answered_id) != tweet_id:
            return FxLookup(
                tweet_id,
                "error",
                http_status,
                detail=f"FxTwitter answered with a tombstone for post {answered_id}",
                payload=payload,
            )
        reason = str(status.get("reason") or FX_VAGUE_REASON)
        return FxLookup(
            tweet_id,
            "tombstone",
            http_status,
            status=status,
            reason=reason,
            detail=status.get("message") or f"FxTwitter tombstone: {reason}",
            payload=payload,
        )
    message = payload.get("message") if isinstance(payload, dict) else None
    if http_status == 404:
        return FxLookup(tweet_id, "not_found", http_status, detail=message, payload=payload)
    if http_status == 401:
        return FxLookup(tweet_id, "protected", http_status, detail=message, payload=payload)
    return FxLookup(
        tweet_id,
        "error",
        http_status,
        detail=message or f"FxTwitter returned HTTP {http_status}",
        payload=payload,
    )


async def _get(
    client: httpx.AsyncClient,
    path: str,
    *,
    attempts: int,
    sleep: Callable[[float], Awaitable[None]],
) -> tuple[int | None, Any, str | None]:
    """Ask FxTwitter, retrying rate limits, server errors and lost connections.

    Returns the HTTP status and body of the last answer, or no status and what went wrong
    when the last attempt got none.
    """

    http_status: int | None = None
    payload: Any = None
    failure: str | None = None
    for attempt in range(attempts):
        try:
            response = await client.get(path)
        except httpx.TransportError as exc:
            http_status, payload = None, None
            failure = f"{exc.__class__.__name__}: {exc}"
            if attempt + 1 < attempts:
                await sleep(float(2**attempt))
            continue
        http_status, failure = response.status_code, None
        try:
            payload = response.json()
        except ValueError:
            payload = None
        if http_status != 429 and http_status < 500:
            break
        if attempt + 1 < attempts:
            await sleep(_retry_after(response, attempt))
    return http_status, payload, failure


async def _fetch_lookup(
    client: httpx.AsyncClient,
    endpoint: Literal["status", "thread"],
    tweet_id: str,
    *,
    attempts: int,
    sleep: Callable[[float], Awaitable[None]],
) -> FxLookup:
    http_status, payload, failure = await _get(
        client, f"/2/{endpoint}/{tweet_id}", attempts=attempts, sleep=sleep
    )
    if http_status is None:
        return FxLookup(tweet_id, "error", None, detail=failure)
    if endpoint == "thread" and isinstance(payload, dict):
        # Leaves the shape /2/status answers with, so a saved capture holds one post.
        payload = {**payload, "thread": None}
    return classify_fx_response(tweet_id, http_status, payload)


async def fetch_fx_status(
    client: httpx.AsyncClient,
    tweet_id: str,
    *,
    attempts: int = FX_RETRY_ATTEMPTS,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> FxLookup:
    """Look up one post.

    ``/2/status`` calls many posts "unavailable" that are still up, often sensitive ones, and
    can answer differently minutes later. ``/2/thread`` reads those, so it has the last word.
    """

    lookup = await _fetch_lookup(client, "status", tweet_id, attempts=attempts, sleep=sleep)
    if lookup.kind != "tombstone" or lookup.reason != FX_VAGUE_REASON:
        return lookup
    second = await _fetch_lookup(client, "thread", tweet_id, attempts=attempts, sleep=sleep)
    # A 404 says less than the tombstone. A failure is passed on: the tombstone alone isn't
    # evidence, so the post stays due.
    return lookup if second.kind == "not_found" else second


async def _iter_finished[Answer](
    fetch: Callable[[str], Awaitable[Answer]], ids: Iterable[str], *, concurrency: int
) -> AsyncGenerator[Answer]:
    semaphore = asyncio.Semaphore(max(concurrency, 1))

    async def one(item: str) -> Answer:
        async with semaphore:
            return await fetch(item)

    tasks = [asyncio.ensure_future(one(item)) for item in dict.fromkeys(ids)]
    try:
        for finished in asyncio.as_completed(tasks):
            yield await finished
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


def iter_fx_statuses(
    client: httpx.AsyncClient,
    tweet_ids: Iterable[str],
    *,
    concurrency: int,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> AsyncGenerator[FxLookup]:
    """Yield lookups as each finishes, with at most ``concurrency`` requests in flight."""

    return _iter_finished(
        lambda tweet_id: fetch_fx_status(client, tweet_id, sleep=sleep),
        tweet_ids,
        concurrency=concurrency,
    )


async def fetch_fx_statuses(
    client: httpx.AsyncClient,
    tweet_ids: Iterable[str],
    *,
    concurrency: int,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    on_lookup: Callable[[FxLookup], None] | None = None,
) -> tuple[dict[str, FxLookup], bool]:
    """Look up several posts with at most ``concurrency`` requests in flight.

    Returns the lookups and whether FxTwitter looked down: after ``FX_OUTAGE_ERRORS``
    failures in a row the rest are dropped rather than waited out. ``on_lookup`` sees
    each lookup as it finishes, so callers can show progress during the batch.
    """

    results: dict[str, FxLookup] = {}
    errors = 0
    lookups = iter_fx_statuses(client, tweet_ids, concurrency=concurrency, sleep=sleep)
    async with aclosing(lookups):
        async for lookup in lookups:
            results[lookup.tweet_id] = lookup
            if on_lookup is not None:
                on_lookup(lookup)
            errors = errors + 1 if lookup.kind == "error" else 0
            if errors >= FX_OUTAGE_ERRORS:
                return results, True
    return results, False


@dataclass(slots=True)
class FxRepliesPage:
    """One page of a post's replies, most liked first."""

    replies: list[dict[str, Any]]
    # None at the end.
    next_cursor: str | None
    reply_count: int | None = None


async def fetch_fx_replies(
    client: httpx.AsyncClient,
    tweet_id: str,
    cursor: str | None,
    *,
    attempts: int,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> FxRepliesPage | None:
    """Fetch one page of replies, or None when FxTwitter can't show the post itself, which it
    then has no replies for either. Raises ``httpx.HTTPError`` when it doesn't answer."""

    path = f"/2/conversation/{tweet_id}"
    if cursor:
        path += f"?cursor={quote(cursor, safe='')}"
    http_status, payload, failure = await _get(client, path, attempts=attempts, sleep=sleep)
    if http_status in {401, 404, 410}:
        return None
    replies = payload.get("replies") if isinstance(payload, dict) else None
    if http_status != 200 or not isinstance(replies, list):
        raise httpx.HTTPError(failure or f"FxTwitter returned HTTP {http_status}")
    # FxTwitter goes on sending a cursor after the last reply, so a page without any is the end.
    status, following = payload.get("status"), payload.get("cursor") if replies else None
    count = status.get("replies") if isinstance(status, dict) else None
    return FxRepliesPage(
        replies=[
            reply
            for reply in replies
            if isinstance(reply, dict) and reply.get("type") == "status" and reply.get("id")
        ],
        next_cursor=following.get("bottom") if isinstance(following, dict) else None,
        reply_count=count if isinstance(count, int) else None,
    )


def classify_fx_account(user_id: str, http_status: int | None, payload: Any) -> FxAccountState:
    body = payload if isinstance(payload, dict) else {}
    user = body.get("user")
    user = user if isinstance(user, dict) else {}
    if http_status == 200 and str(user.get("id")) == user_id:
        return "private" if user.get("protected") else "public"
    if http_status == 404:
        reason = body.get("reason") or user.get("reason")
        if reason == "suspended":
            return "suspended"
        if not reason:
            return "gone"
    return "error"


async def fetch_fx_accounts(
    client: httpx.AsyncClient,
    user_ids: Iterable[str],
    *,
    concurrency: int,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> dict[str, FxAccountState]:
    """Look up accounts by numeric ID, stopping once FxTwitter looks down.

    Usernames won't do: FxTwitter can answer 404 for the name of an account it finds by ID.
    """

    async def fetch(user_id: str) -> tuple[str, FxAccountState]:
        http_status, payload, _failure = await _get(
            client, f"/2/profile/id:{user_id}", attempts=FX_RETRY_ATTEMPTS, sleep=sleep
        )
        return user_id, classify_fx_account(user_id, http_status, payload)

    states: dict[str, FxAccountState] = {}
    errors = 0
    answers = _iter_finished(fetch, user_ids, concurrency=concurrency)
    async with aclosing(answers):
        async for user_id, state in answers:
            states[user_id] = state
            errors = errors + 1 if state == "error" else 0
            if errors >= FX_OUTAGE_ERRORS:
                break
    return states
