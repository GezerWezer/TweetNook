"""Facet counts over a search's matches, against a real store."""

from __future__ import annotations

import json
from datetime import UTC, datetime

import pytest

from tweetnook.storage.backend import ArchiveStore
from tweetnook.storage.search_query import SearchQueryError, facet_posts


def _ts(text: str) -> int:
    return int(datetime.fromisoformat(text).replace(tzinfo=UTC).timestamp())


# tweet_id: collection(s), author, published (UTC), lang, hashtags, mentions
POSTS = {
    "1": (("like",), "alice", "2025-03-14T09:15:00", "en", ["Coffee", "tea"], ["bob"]),
    "2": (("like", "bookmark"), "alice", "2025-03-20T23:59:59", "en", ["coffee"], []),
    "3": (("bookmark",), "bob", "2026-01-01T00:00:00", "fr", [], ["alice", "carol"]),
    "4": (("like",), "carol", "2026-02-10T09:00:00", "ja", [], []),
    "5": (("like",), "alice", "2026-02-11T10:00:00", "en", ["hidden"], []),
}


@pytest.fixture
def store(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    records = []
    for tweet_id, (collections, author, published, lang, hashtags, mentions) in POSTS.items():
        raw = {
            "legacy": {
                "entities": {
                    "hashtags": [{"text": tag} for tag in hashtags],
                    "user_mentions": [{"screen_name": name} for name in mentions],
                }
            }
        }
        for collection in collections:
            records.append(
                store._record(
                    row_key=f"tweet:{collection}::{tweet_id}",
                    record_type="tweet",
                    tweet_id=tweet_id,
                    collection_type=collection,
                    text=f"needle {tweet_id}",
                    author_id=f"id-{author}",
                    author_username=author,
                    author_display_name=author.title(),
                    created_at_ts=_ts(published),
                    sort_index=tweet_id,
                    lang=lang,
                    raw_json=json.dumps(raw),
                )
            )
    tags = {"1": ["Travel", "Food"], "2": ["food"], "3": ["Travel"]}
    links = [("1", "example.com"), ("1", "news.org"), ("3", "example.com")]
    for index, (tweet_id, host) in enumerate(links):
        records.append(
            store._record(
                row_key=f"url_ref:{tweet_id}:{index}",
                record_type="url_ref",
                tweet_id=tweet_id,
                url_host=host,
            )
        )
    media = [("1", "photo", None), ("1", "photo", None), ("2", "video", None)]
    media.append(("4", "photo", "link_card"))  # A link's image, not the post's media.
    for index, (tweet_id, media_type, source) in enumerate(media):
        records.append(
            store._record(
                row_key=f"media:{tweet_id}:{index}",
                record_type="media",
                tweet_id=tweet_id,
                media_key=str(index),
                media_type=media_type,
                source=source,
            )
        )
    store._merge_records(records)
    for tweet_id, values in tags.items():
        store.set_post_tags(tweet_id, values)
    store.set_tweet_hidden("5", True)
    yield store
    store.close()


def buckets(store, by, query=None, **options):
    counts = facet_posts(store, query, by=by, **options)
    return counts.total, [(bucket.key, bucket.count) for bucket in counts.buckets]


def test_time_facets_are_complete_and_in_order(store):
    assert buckets(store, "year") == (4, [("2025", 2), ("2026", 2)])
    assert buckets(store, "month") == (4, [("2025-03", 2), ("2026-01", 1), ("2026-02", 1)])
    assert buckets(store, "day", limit=1) == (
        4,
        [("2025-03-14", 1), ("2025-03-20", 1), ("2026-01-01", 1), ("2026-02-10", 1)],
    )
    assert buckets(store, "hour") == (4, [("00", 1), ("09", 2), ("23", 1)])


def test_value_facets_count_posts_most_first(store):
    counts = facet_posts(store, None, by="author")
    assert counts.total == 4
    assert [(b.key, b.count, b.author) for b in counts.buckets] == [
        ("id-alice", 2, {"id": "id-alice", "username": "alice", "display_name": "Alice"}),
        ("id-bob", 1, {"id": "id-bob", "username": "bob", "display_name": "Bob"}),
        ("id-carol", 1, {"id": "id-carol", "username": "carol", "display_name": "Carol"}),
    ]
    assert buckets(store, "lang") == (4, [("en", 2), ("fr", 1), ("ja", 1)])
    # Tag keys fold case; the tag list's spelling for a key is its least one.
    assert buckets(store, "tag") == (4, [("Food", 2), ("Travel", 2)])
    assert buckets(store, "hashtag") == (4, [("coffee", 2), ("tea", 1)])
    assert buckets(store, "mention") == (4, [("alice", 1), ("bob", 1), ("carol", 1)])
    assert buckets(store, "domain") == (4, [("example.com", 2), ("news.org", 1)])
    assert buckets(store, "media_type") == (4, [("photo", 1), ("video", 1)])


def test_the_total_counts_posts_that_fall_in_no_bucket(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    # The most common author sorts last by name, and post 4 has no author or date.
    posts = [("1", "adam", 1), ("2", "zoe", 2), ("3", "zoe", 3), ("4", None, None)]
    store._merge_records(
        [
            store._record(
                row_key=f"tweet:like::{tweet_id}",
                record_type="tweet",
                tweet_id=tweet_id,
                collection_type="like",
                text="needle",
                author_id=author,
                author_username=author,
                created_at_ts=created and _ts(f"2025-03-0{created}T00:00:00"),
                sort_index=tweet_id,
                raw_json="{}",
            )
            for tweet_id, author, created in posts
        ]
    )
    try:
        assert buckets(store, "author") == (4, [("zoe", 2), ("adam", 1)])
        assert buckets(store, "year") == (4, [("2025", 3)])
        assert buckets(store, "tag") == (4, [])
    finally:
        store.close()


def test_facets_count_what_the_search_lists(store):
    assert buckets(store, "author", collections={"bookmark"}) == (
        2,
        [("id-alice", 1), ("id-bob", 1)],
    )
    assert buckets(store, "year", "lang:en") == (2, [("2025", 2)])
    assert buckets(store, "tag", "since:2026-01-01") == (2, [("Travel", 1)])
    assert buckets(store, "hashtag", "is:hidden") == (1, [("hidden", 1)])
    assert buckets(store, "author", "needle from:nobody") == (0, [])


def test_limit_cuts_value_facets_and_says_so(store):
    counts = facet_posts(store, None, by="author", limit=1)
    assert [(bucket.key, bucket.count) for bucket in counts.buckets] == [("id-alice", 2)]
    assert counts.truncated
    assert not facet_posts(store, None, by="author", limit=3).truncated


def test_facets_reject_a_malformed_search(store):
    with pytest.raises(SearchQueryError):
        facet_posts(store, "nope:1", by="year")
