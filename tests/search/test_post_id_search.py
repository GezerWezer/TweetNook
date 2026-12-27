import pytest

from tests.search.conftest import _real_store, _row
from tweetnook.storage.search_query import count_posts, parse_search_query, search_posts


@pytest.mark.parametrize(
    "token",
    [
        "https://x.com/alice/status/1234567890123456789",
        "https://twitter.com/alice/status/1234567890123456789?s=20&t=abc",
        "http://mobile.twitter.com/alice/statuses/1234567890123456789",
        "x.com/i/web/status/1234567890123456789",
        "https://www.x.com/alice/status/1234567890123456789/photo/1",
        "https://fxtwitter.com/alice/status/1234567890123456789",
        "1234567890123456789",
    ],
)
def test_post_links_and_ids_parse_to_a_text_clause_with_the_post_id(token):
    (group,) = parse_search_query(token).groups
    (clause,) = group
    assert clause.kind == "text"
    assert clause.tweet_id == "1234567890123456789"


@pytest.mark.parametrize("token", ["example.com/alice/status/1", "x.com/alice", '"1234"', "12a"])
def test_other_links_and_words_carry_no_post_id(token):
    (group,) = parse_search_query(token).groups
    assert all(clause.tweet_id is None for clause in group)


def _store(tmp_path):
    return _real_store(
        tmp_path,
        [
            _row("1", "first post"),
            _row("2", "second post"),
            _row("3", "I have 2 cats", username="bob"),
        ],
    )


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("https://x.com/alice/status/2?s=20", ["2", "3"]),
        ("2", ["2", "3"]),
        ("https://x.com/alice/status/1", ["1"]),
        ("-https://x.com/alice/status/1", ["3", "2"]),
        ("1 OR 2", ["2", "1", "3"]),
        ("from:alice 2", ["2"]),
        ("from:bob https://x.com/alice/status/1", []),
        ("https://x.com/alice/status/9", []),
    ],
)
def test_post_id_matches_that_post_ahead_of_text_matches(tmp_path, query, expected):
    store = _store(tmp_path)
    try:
        result = search_posts(store, query)
        assert [row["tweet_id"] for row in result.rows][: len(expected)] == expected
        assert sorted(row["tweet_id"] for row in result.rows) == sorted(expected)
        assert count_posts(store, query) == len(expected)
    finally:
        store.close()


def test_post_id_match_honors_collections_and_chronological_sorts(tmp_path):
    store = _store(tmp_path)
    try:
        store._merge_records(
            [
                store._record(
                    row_key="tweet:like::1",
                    record_type="tweet",
                    tweet_id="1",
                    collection_type="like",
                    text="first post",
                    author_username="alice",
                    created_at_ts=1,
                    sort_index="1",
                    raw_json="{}",
                )
            ]
        )
        liked = {"collections": {"like"}}
        assert [row["tweet_id"] for row in search_posts(store, "1", **liked).rows] == ["1"]
        assert search_posts(store, "2", **liked).rows == []
        result = search_posts(store, "2", sort="oldest")
        assert [row["tweet_id"] for row in result.rows] == ["2", "3"]
    finally:
        store.close()
