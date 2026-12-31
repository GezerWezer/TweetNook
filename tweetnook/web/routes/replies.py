"""Loading more of a post's replies, and the media that comes with them, for a reader.

Both take as long as the sites they ask, so they run on the event loop, where stopping the
server cancels them, and hand the archive's part to a thread.
"""

from __future__ import annotations

import asyncio
import sqlite3
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException

from tweetnook.enrichment.media import download_post_media
from tweetnook.storage.db import is_busy
from tweetnook.web.conversation import conversation_payload
from tweetnook.web.deps import (
    require_known_tweet,
    require_store,
    server_state,
    verify_credentials,
)
from tweetnook.web.more_replies import load_more_replies
from tweetnook.web.responses import json_response
from tweetnook.web.schemas.common import PostId

router = APIRouter(
    prefix="/api", include_in_schema=False, dependencies=[Depends(verify_credentials)]
)


@router.post("/tweets/{tweet_id}/replies")
async def api_load_replies(tweet_id: PostId, store: Any = Depends(require_store)):  # noqa: B008
    """Save more of a post's replies and return the new ones as `/thread` lists them."""
    await asyncio.to_thread(require_known_tweet, store, tweet_id)
    config = server_state["config"]
    if not config.fx_enabled:
        raise HTTPException(status_code=409, detail="FxTwitter lookups are off.")
    try:
        return json_response(await load_more_replies(store, config, tweet_id))
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="FxTwitter didn't answer.") from exc
    except sqlite3.OperationalError as exc:
        if not is_busy(exc):
            raise
        raise HTTPException(
            status_code=503, detail={"code": "archive_busy", "message": "The archive is busy."}
        ) from exc


@router.post("/tweets/{tweet_id}/media")
async def api_load_media(tweet_id: PostId, store: Any = Depends(require_store)):  # noqa: B008
    """Download a post's pending media, its quoted posts' included, and return the post."""

    def saved_post() -> dict[str, Any]:
        thread = conversation_payload(store, tweet_id, only_replies=())
        if thread is None:
            raise HTTPException(status_code=404, detail="Tweet not found")
        return thread["main"]

    shown = await asyncio.to_thread(saved_post)
    tweet_ids = []
    while shown:
        tweet_ids.append(shown["tweet_id"])
        shown = shown["quoted_tweet"] or shown["retweeted_tweet"]
    await download_post_media(
        store, server_state["config"], server_state["paths"].data_dir, tweet_ids
    )
    return json_response({"tweet": await asyncio.to_thread(saved_post)})
