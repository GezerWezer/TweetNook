"""Attach archived X Articles to every Web tweet, including quote context."""

from __future__ import annotations

import json
from typing import Any

from tweetnook.core import fastjson
from tweetnook.storage.common import position_order
from tweetnook.web.availability import media_payload


def _dict(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = fastjson.loads(value)
        except (ValueError, json.JSONDecodeError):
            return {}
        return parsed if isinstance(parsed, dict) else {}
    return {}


def _media(row: dict[str, Any]) -> dict[str, Any]:
    raw = _dict(row.get("raw_json"))
    return {
        **media_payload(row),
        "media_key": row.get("media_key"),
        "media_id": raw.get("media_id"),
        "alt_text": raw.get("alt_text") or "",
    }


# Module level, not a closure: a nested function that calls itself is a reference cycle,
# and its cell would keep every visited post alive until the cyclic GC runs.
def _visit(tweet: Any, nodes: list[dict[str, Any]], depth: int = 0) -> None:
    if not isinstance(tweet, dict) or depth > 3:
        return
    if (tweet.get("availability") or {}).get("placeholder"):
        tweet.pop("article", None)
        return
    nodes.append(tweet)
    for key in ("quoted_tweet", "retweeted_tweet"):
        _visit(tweet.get(key), nodes, depth + 1)


def annotate_web_articles(store: Any, tweets: list[dict[str, Any]]) -> None:
    """Batch-load articles; keep their cover/body images out of tweet galleries."""
    nodes: list[dict[str, Any]] = []
    for tweet in tweets:
        _visit(tweet, nodes)
    ids = list(dict.fromkeys(str(node["tweet_id"]) for node in nodes if node.get("tweet_id")))
    if not ids:
        return
    observations = store.article_observations(ids)
    articles = {str(row["tweet_id"]): row for row in observations.articles if row.get("tweet_id")}
    if not articles:
        return
    media_rows = observations.media
    media_by_id: dict[str, list[dict[str, Any]]] = {}
    for row in sorted(media_rows, key=position_order):
        if str(row.get("source") or "").startswith("article_"):
            media_by_id.setdefault(str(row["tweet_id"]), []).append(_media(row))
    for node in nodes:
        tweet_id = str(node.get("tweet_id") or "")
        row = articles.get(tweet_id)
        if row is None:
            continue
        raw = _dict(row.get("raw_json"))
        article = {key: value for key, value in row.items() if key not in {"raw_json", "tweet_id"}}
        state = raw.get("content_state")
        article["content_state"] = state if isinstance(state, dict) else None
        article["media"] = media_by_id.get(tweet_id, [])
        node["article"] = article
        urls = {item.get("url") for item in article["media"] if item.get("url")}
        node["media"] = [
            item
            for item in node.get("media", [])
            if not str(item.get("source") or "").startswith("article_")
            and item.get("url") not in urls
        ]
    for node in nodes:
        quote = node.get("quoted_tweet")
        if isinstance(quote, dict):
            node["qt_media"] = quote.get("media", [])
