"""Loading more of a post's replies from FxTwitter when a reader asks for them.

This runs in the web server rather than as a job, so it works during a sync. It saves each page
in one short transaction that only adds rows, and takes no process lock.
"""

from __future__ import annotations

import asyncio
import sqlite3
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from tweetnook.client.fxtwitter import build_fx_client, fetch_fx_replies
from tweetnook.config import AppConfig
from tweetnook.core.fxtwitter_payloads import fx_status_to_graphql
from tweetnook.storage.db import is_busy
from tweetnook.storage.details import FxRepliesProgress
from tweetnook.web.conversation import conversation_payload

# One request answers with about 30 replies, but the first pages mostly repeat saved ones.
ENOUGH_REPLIES = 20
MAX_REQUESTS = 5
# With nothing to show yet, stopping early would answer a click with nothing.
MAX_REQUESTS_WITHOUT_REPLIES = 10
# Someone is waiting, so a failing FxTwitter is reported soon rather than retried for minutes.
REQUEST_ATTEMPTS = 2
MAX_RETRY_SECONDS = 2.0
# How long a saved place in the list is trusted to say that nothing follows it.
CURSOR_LIFETIME = timedelta(days=1)
# X's reply count is only as new as the saved copy of the post, and most replies come early.
SETTLED_AFTER = timedelta(days=7)
# Reasons a post has no replies left to fetch, because X no longer has the post.
_GONE_REASONS = {"deleted_by_author", "account_missing", "suspended_account", "protected_account"}


def offers_more_replies(store: Any, config: AppConfig, thread: dict[str, Any]) -> bool:
    """Whether a conversation may have replies on X that aren't saved."""
    main = thread["main"]
    if not config.fx_enabled or (main["availability"] or {}).get("reason") in _GONE_REASONS:
        return False
    count = main["metrics"]["replies"]
    progress = store.fx_replies_progress(main["tweet_id"])
    if progress is not None:
        if not progress.ended:
            return True
        then = progress.reply_count
        return count is not None and then is not None and count > then
    if count is None or count > len(thread["replies"]):
        return True
    posted, saved = _time(main["created_at"]), _time(main["synced_at"])
    return posted is None or saved is None or saved - posted < SETTLED_AFTER


async def load_more_replies(
    store: Any,
    config: AppConfig,
    tweet_id: str,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
    sleep: Callable[[float], Awaitable[None]] | None = None,
) -> dict[str, Any]:
    """Save more replies and return them as ``/thread`` lists them, and whether to offer more.

    Pages are fetched until about twenty new replies would show, so replies folded behind "Show
    other replies" don't count. When FxTwitter fails or the archive is busy before any arrive,
    that error is raised; after that, what was saved is worth returning and the next request
    goes on from it.
    """

    progress = await asyncio.to_thread(store.fx_replies_progress, tweet_id)
    conversation_id, saved_count = await asyncio.to_thread(_focal_facts, store, tweet_id)
    cursor = None if progress is None or progress.ended else progress.cursor
    expired = (
        progress is not None and cursor is not None and _age(progress.saved_at) > CURSOR_LIFETIME
    )
    added: set[str] = set()
    entries: list[dict[str, Any]] = []
    more = True
    requests = 0
    async with build_fx_client(config, transport=transport) as client:
        while requests < (MAX_REQUESTS if entries else MAX_REQUESTS_WITHOUT_REPLIES):
            requests += 1
            try:
                page = await fetch_fx_replies(
                    client, tweet_id, cursor, attempts=REQUEST_ATTEMPTS, sleep=sleep or _short_sleep
                )
            except httpx.HTTPError:
                if not entries:
                    raise
                break
            if page is None:
                more = False
                break
            if expired and page.next_cursor is None and not page.replies:
                # An old place may be forgotten rather than the end, so look from the top again.
                cursor, expired = None, False
                continue
            expired = False
            replies = [fx_status_to_graphql(reply) for reply in page.replies]
            for reply in replies:
                # FxTwitter doesn't say which conversation a post is in, and pruning goes by it.
                reply["legacy"]["conversation_id_str"] = conversation_id
            cursor, more = page.next_cursor, page.next_cursor is not None
            # X's count and FxTwitter's can differ, and the lower must not make the end look old.
            counts = [count for count in (page.reply_count, saved_count) if count is not None]
            reached = FxRepliesProgress(cursor, not more, max(counts, default=None))
            try:
                saved = await asyncio.to_thread(
                    store.persist_fx_replies, tweet_id, replies, reached
                )
            except sqlite3.OperationalError as exc:
                if not (entries and is_busy(exc)):
                    raise
                more = True
                break
            if saved:
                added.update(saved)
                entries = await asyncio.to_thread(_entries, store, tweet_id, added)
            if not more or sum(not entry["collapsed"] for entry in entries) >= ENOUGH_REPLIES:
                break
    return {"replies": entries, "more": more}


async def _short_sleep(seconds: float) -> None:
    await asyncio.sleep(min(seconds, MAX_RETRY_SECONDS))


def _focal_facts(store: Any, tweet_id: str) -> tuple[str, int | None]:
    """The conversation a post is in, and the reply count saved with it."""
    thread = conversation_payload(store, tweet_id, only_replies=())
    row = store.current_objects([tweet_id]).get(tweet_id) or {}
    count = thread["main"]["metrics"]["replies"] if thread is not None else None
    return row.get("conversation_id") or tweet_id, count


def _entries(store: Any, tweet_id: str, reply_ids: set[str]) -> list[dict[str, Any]]:
    thread = conversation_payload(store, tweet_id, only_replies=reply_ids)
    return thread["replies"] if thread is not None else []


def _time(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value) if value else None


def _age(saved_at: str | None) -> timedelta:
    saved = _time(saved_at)
    return datetime.now(UTC) - saved if saved is not None else timedelta.max
