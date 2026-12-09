"""Feed cards from the stored card table, building and storing the ones it lacks."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from typing import Any

from tweetnook.core import fastjson
from tweetnook.storage.web_cards import drop_other_card_formats, url_source, write_web_cards
from tweetnook.web.availability import annotate_web_tweets
from tweetnook.web.post_model import post_model

# One writer, off the request: storing cards must never make a page wait for the
# write lock, and two writers would only contend with each other.
_WRITER = ThreadPoolExecutor(max_workers=1, thread_name_prefix="tweetnook-web-cards")


# Names the shape of a stored card. Changing the post model changes this, so cards
# stored in an older shape are never served, and the first store in a process
# deletes them.
CARD_FORMAT = "post-2"
_formats_swept = False


def card_scope(collections: set[str] | None) -> str:
    """A post's card depends on which membership the collection filter selected."""
    return f"{CARD_FORMAT}:{','.join(sorted(collections)) if collections else 'all'}"


def card_sources(model: dict[str, Any]) -> set[str]:
    """What a card shows besides its own post: the posts nested in it, and the URLs its
    Community Note links show the unfurled destination of."""
    sources: set[str] = set()
    pending = [model]
    while pending:
        post = pending.pop()
        if post is not model and post.get("tweet_id"):
            sources.add(str(post["tweet_id"]))
        for link in (post.get("note") or {}).get("links") or []:
            if source := url_source(link.get("url")):
                sources.add(source)
        pending.extend(
            nested
            for nested in (post.get("quoted_tweet"), post.get("retweeted_tweet"))
            if isinstance(nested, dict)
        )
    sources.discard(str(model.get("tweet_id")))
    return sources


def build_feed_cards(
    store: Any, tweet_ids: list[str], collections: set[str] | None
) -> tuple[dict[str, bytes], dict[str, set[str]]]:
    """Build the JSON card of each listed post the archive has, and what each shows."""
    # The Web UI shows links from the post's own entities, not resolved URL rows.
    rows = store.fetch_tweets_by_ids(
        tweet_ids, collections=collections, include_urls=False, parse_raw_json=False
    )
    for row in rows:
        row["type"] = "post"
    annotate_web_tweets(store, rows)
    cards: dict[str, bytes] = {}
    sources: dict[str, set[str]] = {}
    for row in rows:
        if not row.get("tweet_id"):
            continue
        model = post_model(row, list_card=True)
        cards[str(row["tweet_id"])] = fastjson.dumps(model)
        sources[str(row["tweet_id"])] = card_sources(model)
    return cards, sources


def feed_cards(
    store: Any, tweet_ids: list[str], collections: set[str] | None
) -> list[tuple[str, bytes]]:
    """Return each listed post's id and finished JSON card, in order, skipping unknown ids."""
    scope = card_scope(collections)
    stored = getattr(store, "web_cards", None)  # Stores without the card table build every card.
    generation, cards = stored(tweet_ids, scope) if stored else (None, {})
    missing = [tweet_id for tweet_id in tweet_ids if tweet_id not in cards]
    if missing:
        built, sources = build_feed_cards(store, missing, collections)
        if built and generation is not None:
            global _formats_swept
            if not _formats_swept:
                _formats_swept = True
                _WRITER.submit(drop_other_card_formats, store.db_path, CARD_FORMAT)
            _WRITER.submit(write_web_cards, store.db_path, scope, generation, built, sources)
        cards.update(built)
    return [(tweet_id, cards[tweet_id]) for tweet_id in tweet_ids if tweet_id in cards]
