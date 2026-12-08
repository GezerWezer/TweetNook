"""Attach locally archived link images without adding them to tweet galleries."""

from __future__ import annotations

from typing import Any


# Module level, not a closure: a nested function that calls itself is a reference cycle,
# and its cell would keep every visited post alive until the cyclic GC runs.
def _visit(tweet: Any, nodes: list[dict[str, Any]], depth: int = 0) -> None:
    if not isinstance(tweet, dict) or depth > 3:
        return
    if (tweet.get("availability") or {}).get("placeholder"):
        tweet.pop("card_media", None)
        return
    nodes.append(tweet)
    for key in ("quoted_tweet", "retweeted_tweet"):
        _visit(tweet.get(key), nodes, depth + 1)


def annotate_web_link_cards(store: Any, tweets: list[dict[str, Any]]) -> None:
    nodes: list[dict[str, Any]] = []
    for tweet in tweets:
        _visit(tweet, nodes)
    ids = list(dict.fromkeys(str(node["tweet_id"]) for node in nodes if node.get("tweet_id")))
    if not ids:
        return
    media_by_id: dict[str, list[dict[str, Any]]] = {}
    for row in store.link_card_observations(ids):
        if row.get("source") == "link_card":
            media_by_id.setdefault(str(row["tweet_id"]), []).append(
                {
                    "url": row.get("media_url"),
                    "thumbnail_url": row.get("thumbnail_url"),
                    "download": {"local_path": row.get("local_path")},
                }
            )
    for node in nodes:
        node["card_media"] = media_by_id.get(str(node.get("tweet_id") or ""), [])
        node["media"] = [
            item for item in node.get("media", []) if item.get("source") != "link_card"
        ]
    for node in nodes:
        quote = node.get("quoted_tweet")
        if isinstance(quote, dict):
            node["qt_media"] = quote.get("media", [])
