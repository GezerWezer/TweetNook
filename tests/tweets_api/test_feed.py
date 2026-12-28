from __future__ import annotations

import json
from datetime import datetime
from typing import Any

import pytest

fastapi = pytest.importorskip("fastapi")

from tests.tweets_api.conftest import ListingStore, _list_tweets, _walk_tweets  # noqa: E402
from tweetnook.storage.backend import ArchiveStore  # noqa: E402


def _row(**overrides: Any) -> dict[str, Any]:
    row = {
        "tweet_id": "200",
        "text": "A post",
        "author": {"id": "u1", "username": "alice", "display_name": "Alice"},
        "created_at": "2026-01-02T00:00:00Z",
        "created_at_ts": 1_767_312_000,
        "sort_index": "20",
        "media": [
            {"type": "photo", "download": {"local_path": "media/photo.jpg"}},
            {"type": "video", "download": {"local_path": "media/video.mp4"}},
        ],
        "urls": [
            {
                "expanded_url": "https://example.com/Story",
                "display_url": "example.com/Story",
            }
        ],
        "tags": {"tags": ["Landscape", "Night"]},
        "enrichment_state": "resurrected",
        "raw_json": {
            "source": '<a href="https://example.test">Twitter Web App</a>',
            "card": {"name": "summary"},
            "core": {
                "user_results": {
                    "result": {"is_blue_verified": True, "legacy": {"verified": False}}
                }
            },
            "legacy": {
                "conversation_id_str": "conversation-1",
                "quoted_status_id_str": "quoted-1",
                "in_reply_to_screen_name": "alice",
                "in_reply_to_status_id_str": "100",
                "is_quote_status": True,
                "retweeted_status_id_str": "50",
                "retweet_count": 4,
                "favorite_count": 8,
                "reply_count": 2,
                "entities": {
                    "hashtags": [{"text": "Python"}],
                    "user_mentions": [{"screen_name": "Bob"}],
                },
            },
        },
    }
    row.update(overrides)
    return row


@pytest.mark.parametrize(
    ("sort", "effective_sort", "opening_id"),
    [
        ("default", "newest", "3"),
        ("newest", "newest", "3"),
        ("oldest", "oldest", "1"),
        ("random", "random", "1"),  # the fake store doesn't shuffle
        ("unexpected", "newest", "3"),
    ],
)
def test_api_tweets_fast_path_uses_bounded_pagination_and_sort(
    sort: str, effective_sort: str, opening_id: str
):
    store = ListingStore([_row(tweet_id="1"), _row(tweet_id="2"), _row(tweet_id="3")])

    first = _list_tweets(store, collection="likes", sort=sort, limit=1)
    second = _list_tweets(
        store, collection="likes", sort=sort, limit=1, cursor=first["next_cursor"]
    )

    assert set(first) == {
        "tweets",
        "next_cursor",
        "total",
        "highlight_terms",
        "ocr_matches",
        "caption_matches",
        "description_terms",
    }
    assert first["total"] == 3
    # Equal timestamps tie on the id, so the middle post is second in every order.
    assert [tweet["tweet_id"] for tweet in first["tweets"]] == [opening_id]
    assert [tweet["tweet_id"] for tweet in second["tweets"]] == ["2"]
    assert second["next_cursor"] and second["total"] is None
    opening, continuation = [data for name, data in store.calls if name == "search_tweet_ids"]
    assert (opening["offset"], opening["after"], opening["include_total"]) == (0, None, True)
    assert opening["limit"] == continuation["limit"] == 1
    assert opening["sort"] == continuation["sort"] == effective_sort
    assert opening["collections"] == {"like"}
    assert continuation["include_total"] is False
    # Newest and oldest continue from the last post's keys; other orders by offset.
    if effective_sort == "random":
        assert (continuation["offset"], continuation["after"]) == (1, None)
        assert opening["random_seed"] is not None
        assert continuation["random_seed"] == opening["random_seed"]
    else:
        assert continuation["offset"] == 0
        assert continuation["after"]["tweet_id"] == first["tweets"][0]["tweet_id"]


def test_api_tweets_rejects_unknown_search_filters():
    store = ListingStore([_row()])

    with pytest.raises(fastapi.HTTPException) as exc:
        _list_tweets(store, q="unknown:value")

    assert exc.value.status_code == 400
    assert exc.value.detail == {
        "code": "invalid_query",
        "message": "Unsupported search filter: unknown:",
    }


def test_api_tweets_pushdown_binds_untrusted_author_and_conversation():
    store = ListingStore([])
    payload = "alice' or 1=1 --"

    _list_tweets(store, q=f'from:"{payload}" conversation_id:"{payload}"')

    query = next(data for name, data in store.calls if name == "search_tweet_ids")
    clauses = [clause for group in query["query_groups"] for clause in group]
    assert all("or 1=1" not in clause["expression"] for clause in clauses)
    assert [clause["params"] for clause in clauses] == [["alice' or 1=1 --"], [payload]]


def test_api_tweets_fts_path_sorts_and_paginates_hydrated_results():
    rows = [
        _row(
            tweet_id="old",
            created_at="Sat Jan 01 00:00:00 +0000 2022",
            created_at_ts=None,
        ),
        _row(
            tweet_id="new",
            created_at="Sat Jan 01 00:00:00 +0000 2026",
            created_at_ts=None,
        ),
    ]
    store = ListingStore(rows, search_rows=list(reversed(rows)))

    result = _list_tweets(store, q="needle", sort="oldest", limit=1)

    assert [tweet["tweet_id"] for tweet in result["tweets"]] == ["old"]
    assert result["total"] is None
    assert result["next_cursor"]
    search = next(data for name, data in store.calls if name == "search_tweet_ids")
    assert search["limit"] == 1
    assert search["offset"] == 0
    assert search["sort"] == "oldest"
    assert search["include_total"] is False


def test_api_tweets_text_search_browses_past_one_thousand(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store._merge_records(
        [
            store._record(
                row_key=f"tweet:bookmark::{tweet_id}",
                record_type="tweet",
                tweet_id=str(tweet_id),
                collection_type="bookmark",
                text="broad searchable token",
                created_at_ts=tweet_id,
                sort_index=str(tweet_id),
                raw_json=json.dumps({"legacy": {}}),
            )
            for tweet_id in range(10_001, 11_206)
        ]
    )

    pages = _walk_tweets(store, 51, q="searchable", limit=20)

    assert [len(page["tweets"]) for page in pages] == [20] * 51
    ids = [tweet["tweet_id"] for page in pages for tweet in page["tweets"]]
    # Every post matches equally well, so they come newest first.
    assert ids == [str(tweet_id) for tweet_id in range(11_205, 10_185, -1)]
    assert all(page["total"] is None for page in pages)
    assert pages[-1]["next_cursor"]
    store.close()


def test_api_tweets_post_filter_path_preserves_relevance_order_without_export():
    rows = [_row(tweet_id="1"), _row(tweet_id="2", author={"username": "bob"})]
    search_rows = [{"tweet_id": "2"}, {"tweet_id": "1"}]
    store = ListingStore(rows, search_rows=search_rows)

    result = _list_tweets(store, q="needle -from:nobody", sort="relevance")

    assert [tweet["tweet_id"] for tweet in result["tweets"]] == ["2", "1"]
    assert not any(name == "export" for name, _ in store.calls)
    fetch = next(data for name, data in store.calls if name == "fetch")
    assert fetch["ids"] == ["2", "1"]


def test_api_tweets_has_media_uses_sql_pagination_without_export():
    store = ListingStore([_row(tweet_id="1"), _row(tweet_id="2")])

    result = _list_tweets(store, q="has:media", limit=1)

    assert len(result["tweets"]) == 1
    assert not any(name == "export" for name, _ in store.calls)
    query = next(data for name, data in store.calls if name == "search_tweet_ids")
    expression = query["query_groups"][0][0]["expression"]
    assert "EXISTS (SELECT 1 FROM archive AS related" in expression
    assert "related.record_type = 'media'" in expression


def test_api_tweets_includes_unavailable_tombstones_as_placeholders():
    unavailable = _row(text="This Post is from a suspended account. {learnmore}", media=[])
    store = ListingStore([unavailable, _row(tweet_id="201")])
    result = _list_tweets(store, sort="oldest", limit=1)
    assert [tweet["tweet_id"] for tweet in result["tweets"]] == ["200"]
    assert result["tweets"][0]["availability"] == {
        "state": "unavailable",
        "reason": "suspended_account",
    }
    assert result["tweets"][0]["placeholder"] is True
    assert result["total"] == 2
    assert result["next_cursor"]


def test_api_tweets_uses_canonical_state_instead_of_membership_text():
    terminal = _row(
        tweet_id="terminal",
        media=[],
        text="You\u2019re unable to view this Post because this account owner limits who "
        "can view their Posts. {learnmore}",
    )
    available = _row(
        tweet_id="available",
        text="This Post is from a suspended account. {learnmore}",
    )
    store = ListingStore(
        [terminal, available],
        object_rows=[
            {
                "tweet_id": "terminal",
                "enrichment_state": "terminal_unavailable",
                "enrichment_reason": "protected_account",
                "enrichment_retry_eligible": 1,
                "enrichment_checked_at": "2026-08-10T00:00:00+00:00",
            },
            {
                "tweet_id": "available",
                "text": "canonical recovered text",
                "author_id": "u2",
                "author_username": "recovered",
                "author_display_name": "Recovered",
                "raw_json": {"rest_id": "available", "legacy": {}},
                "enrichment_state": "resurrected",
                "enrichment_reason": None,
                "enrichment_retry_eligible": 0,
                "enrichment_checked_at": "2026-08-10T01:00:00+00:00",
            },
        ],
    )

    result = _list_tweets(store)
    by_id = {tweet["tweet_id"]: tweet for tweet in result["tweets"]}

    assert by_id["terminal"]["availability"] == {
        "state": "unavailable",
        "reason": "protected_account",
    }
    assert by_id["terminal"]["placeholder"] is True
    # A placeholder shows nothing from the saved payload.
    assert by_id["terminal"]["card"] is None
    assert by_id["terminal"]["note"] is None
    assert set(by_id["terminal"]["metrics"].values()) == {None}
    assert by_id["terminal"]["media"] == []
    assert by_id["available"]["availability"] == {"state": "available", "reason": None}
    assert by_id["available"]["placeholder"] is False
    assert by_id["available"]["text"] == "canonical recovered text"


def test_api_tweets_real_store_deduplicates_memberships_and_filters_before_paging(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)

    def membership(tweet_id: str, collection: str, created_at: str, text: str) -> dict[str, Any]:
        return store._record(
            row_key=f"tweet:{collection}::{tweet_id}",
            record_type="tweet",
            tweet_id=tweet_id,
            collection_type=collection,
            text=text,
            author_id="a1",
            author_username="alice",
            author_display_name="Alice",
            created_at=created_at,
            created_at_ts=int(datetime.strptime(created_at, "%a %b %d %H:%M:%S %z %Y").timestamp()),
            sort_index=tweet_id,
            raw_json=json.dumps({"legacy": {}}),
        )

    store._merge_records(
        [
            membership("1", "bookmark", "Thu Jan 01 00:00:00 +0000 2026", "needle one"),
            membership("1", "like", "Thu Jan 01 00:00:00 +0000 2026", "needle one"),
            membership("2", "bookmark", "Fri Jan 02 00:00:00 +0000 2026", "needle two"),
            membership(
                "3",
                "bookmark",
                "Sat Jan 03 00:00:00 +0000 2026",
                "This Post is from a suspended account. {learnmore}",
            ),
        ]
    )

    first = _list_tweets(store, limit=1)
    second = _list_tweets(store, cursor=first["next_cursor"], limit=1)
    filtered = _list_tweets(store, q="needle -from:nobody since:2026-01-01")

    assert first["total"] == 2
    assert [tweet["tweet_id"] for tweet in first["tweets"]] == ["2"]
    assert [tweet["tweet_id"] for tweet in second["tweets"]] == ["1"]
    assert second["next_cursor"] is None
    # The post saved twice is one card listing both memberships.
    assert [entry["name"] for entry in second["tweets"][0]["collections"]] == ["bookmarks", "likes"]
    uncaptured = _list_tweets(store, q="is:uncaptured")
    assert uncaptured["total"] == 1
    assert [tweet["tweet_id"] for tweet in uncaptured["tweets"]] == ["3"]
    assert uncaptured["tweets"][0]["availability"]["reason"] == "suspended_account"
    assert {tweet["tweet_id"] for tweet in filtered["tweets"]} == {"1", "2"}
    store.close()


def test_api_tweets_hydrates_wrapped_quote_media_and_limits_to_ten():
    quote = {
        "__typename": "TweetWithVisibilityResults",
        "tweet": {"rest_id": "quoted"},
    }
    store = ListingStore([_row(raw_json={"quoted_status_result": {"result": quote}})])
    store.media_rows = [
        {
            "tweet_id": "quoted",
            "media_key": f"3_{index}",
            "media_type": "photo",
            "width": 100,
            "height": 50,
            "local_path": f"media/{index}.jpg",
        }
        for index in range(12)
    ]

    result = _list_tweets(store)

    quoted = result["tweets"][0]["quoted_tweet"]
    assert len(quoted["media"]) == 10
    assert quoted["media"][0]["download"]["path"] == "/api/v1/tweets/quoted/media/3_0"
