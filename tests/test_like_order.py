from __future__ import annotations

import hashlib
import json

import pytest

from tests.conftest import make_tweet_result
from tests.storage.conftest import _tweet
from tests.tweets_api.conftest import _list_tweets
from tweetnook.core.timeline_parsing import _iter_entries, parse_timeline_response
from tweetnook.importer.archive_rows import import_likes
from tweetnook.storage import like_order
from tweetnook.storage.backend import ArchiveStore
from tweetnook.storage.common import ARCHIVE_SOURCE, LIVE_SOURCE
from tweetnook.storage.like_order import (
    _integer,
    merge_missing,
    page_observations,
    read_archive_like_export,
    repair_archive_blocks,
)
from tweetnook.storage.records import PageBuffer
from tweetnook.storage.search_query import SearchQueryError, search_posts


@pytest.fixture
def store(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    yield store
    store.close()


def membership(store, tweet_id, *, sort_index=None, source=ARCHIVE_SOURCE, text="needle"):
    tweet = _tweet(tweet_id)
    tweet.text = text
    buffer = PageBuffer()
    store.upsert_membership(tweet, "like", source=source, sort_index=sort_index, cursor=buffer)
    store.merge_rows(list(buffer.records.values()))


def capture(store, ids, *, indices=None, cursor_in=None, cursor_out=None):
    entries = []
    for index, tweet_id in enumerate(ids):
        entry = {
            "entryId": f"tweet-{tweet_id}",
            "content": {
                "itemContent": {"tweet_results": {"result": make_tweet_result(tweet_id, "needle")}}
            },
        }
        if indices is not None:
            entry["sortIndex"] = indices[index]
        entries.append(entry)
    store.append_raw_capture(
        "Likes",
        cursor_in,
        cursor_out,
        200,
        {"data": {"timeline": {"instructions": [{"entries": entries}]}}},
    )


def archive_capture(store, parts, *, digest="archive", generation="2026-01-01", missing=()):
    filenames = [f"data/like-part{index}.js" for index in range(len(parts))]
    store.set_import_manifest(digest, archive_generation_date=generation, status="completed")
    payloads = [
        (
            "XArchiveManifest",
            "data/manifest.js",
            {
                "archiveInfo": {"isPartialArchive": False},
                "dataTypes": {"like": {"files": [{"fileName": name} for name in filenames]}},
            },
        ),
        *[("XArchiveLikes", name, part) for name, part in zip(filenames, parts, strict=True)],
    ]
    for operation, filename, payload in payloads:
        if filename in missing:
            continue
        key = hashlib.sha256(f"{digest}\0{operation}\0{filename}".encode()).hexdigest()
        store.append_raw_capture(
            operation, filename, None, 200, payload, source=ARCHIVE_SOURCE, capture_key=key
        )


def likes(ids):
    return [{"like": {"tweetId": tweet_id, "fullText": "needle"}} for tweet_id in ids]


def scrambled_301():
    # The short final block is encountered in the middle of the depth-first file.
    blocks = [list(range(start, min(start + 25, 301))) for start in range(0, 301, 25)]
    return [item for block in [0, 1, 10, 11, 12, 2, 3, 4, 5, 6, 7, 8, 9] for item in blocks[block]]


@pytest.mark.parametrize("size", [0, 1, 24, 25, 26, 100, 249, 250])
def test_small_archives_keep_order(size):
    original = list(range(size))
    assert repair_archive_blocks(original) == original


def test_repairs_known_block_layout_without_mutating_or_sorting_within_blocks():
    expected = list(range(301))
    scrambled = scrambled_301()
    # Within-block disorder must survive the block repair.
    scrambled[0], scrambled[1] = scrambled[1], scrambled[0]
    expected[0], expected[1] = expected[1], expected[0]
    original = list(scrambled)
    assert repair_archive_blocks(scrambled) == expected
    assert scrambled == original


@pytest.mark.parametrize(
    ("preferred", "fallback", "expected"),
    [
        ("AC", "ABCDE", "ABCDE"),
        ("DCA", "ABCDE", "DCABE"),
        ("AB", "XY", "ABXY"),
        ("", "ABA", "AB"),
        ("ABAC", "BBDD", "ABDC"),
    ],
)
def test_anchor_merge_preserves_authoritative_order(preferred, fallback, expected):
    assert merge_missing(list(preferred), list(fallback)) == list(expected)


def test_archive_import_and_missing_live_index_do_not_erase_live_sort_index(store):
    membership(store, "100", sort_index="999", source=LIVE_SOURCE)
    import_likes(store, likes(["100"]), counts={"likes": 0})
    row = store._get_row(store._row_key_for_tweet("100", "like"))
    assert row["sort_index"] == "999"
    membership(store, "100", source=LIVE_SOURCE)
    assert store._get_row(store._row_key_for_tweet("100", "like"))["sort_index"] == "999"


def test_graphql_anchors_archive_gaps_and_restores_previously_overwritten_indices(store):
    for index, tweet_id in enumerate("ABCDE", 1):
        membership(store, tweet_id, sort_index=str(-index), source=LIVE_SOURCE)
    archive_capture(store, [likes(list("ABCDE"))])
    capture(store, ["A", "C", "E"], indices=["900", "800", "700"])
    assert store.get_like_order().ordered_ids("liked_latest") == list("ABCDE")
    assert store.get_like_order().ordered_ids("liked_earliest") == list("EDCBA")
    # Recovery is derived and does not rewrite the old content/raw records.
    assert store._get_row(store._row_key_for_tweet("A", "like"))["sort_index"] == "-1"


def test_multipart_repair_happens_before_filtering_missing_memberships(store):
    for tweet_id in ("49", "50", "249", "250", "300"):
        membership(store, tweet_id)
    raw = likes([str(value) for value in scrambled_301()])
    archive_capture(store, [raw[:73], raw[73:]])
    assert store.get_like_order().ordered_ids("liked_latest") == ["49", "50", "249", "250", "300"]


def test_incomplete_archive_is_not_unscrambled(store):
    raw = likes([str(value) for value in scrambled_301()])
    for tweet_id in ("50", "250", "300"):
        membership(store, tweet_id)
    archive_capture(store, [raw, []], missing=["data/like-part1.js"])
    assert store.get_like_order().ordered_ids("liked_latest") == ["250", "300", "50"]


def test_already_ordered_archive_keeps_file_order_when_live_anchors_support_it(store):
    for tweet_id in ("49", "50", "51", "249", "250", "300"):
        membership(store, tweet_id)
    archive_capture(store, [likes([str(value) for value in range(301)])])
    capture(store, ["49", "50", "249", "250", "300"])
    assert store.get_like_order().ordered_ids("liked_latest") == [
        "49",
        "50",
        "51",
        "249",
        "250",
        "300",
    ]


def test_disconnected_tail_is_after_head_and_unknowns_stay_last(store):
    for tweet_id in "ABCDE":
        membership(store, tweet_id)
    capture(store, ["A", "B"])
    capture(store, ["C", "D"], cursor_in="missing-page")
    assert store.get_like_order().ordered_ids("liked_latest") == list("ABCDE")
    assert store.get_like_order().ordered_ids("liked_earliest") == list("DCBAE")


def test_archive_generation_date_wins_over_import_date(store):
    for tweet_id in "ABC":
        membership(store, tweet_id)
    archive_capture(store, [likes(list("CAB"))], digest="new", generation="2026-02-01")
    archive_capture(store, [likes(list("ABC"))], digest="old", generation="2026-01-01")
    assert store.get_like_order().ordered_ids("liked_latest") == list("CAB")


def test_cursor_pages_use_local_indices_and_new_heads_win_even_after_resume(store):
    for tweet_id in "ABCDE":
        membership(store, tweet_id)
    capture(store, ["A", "B"], indices=["900", "800"], cursor_out="next")
    # A later observation re-likes B, moving it above A. Values are request-relative.
    capture(store, ["B", "A"], indices=["20", "10"])
    # Resume the old crawl after the new head; its stale head must not win.
    capture(store, ["C", "D"], indices=["999", "998"], cursor_in="next", cursor_out="last")
    capture(store, ["E"], cursor_in="last")
    assert store.get_like_order().ordered_ids("liked_latest") == list("BACDE")


@pytest.mark.parametrize("indices", [None, [None, None], ["5", "5"], ["bad", "10"], [False, "9"]])
def test_missing_or_invalid_indices_fall_back_to_observed_page_sequence(store, indices):
    for tweet_id in "AB":
        membership(store, tweet_id)
    capture(store, ["B", "A"], indices=indices)
    assert store.get_like_order().ordered_ids("liked_latest") == list("BA")


def test_valid_indices_order_a_page_numerically_and_detail_capture_is_ignored(store):
    for tweet_id in "ABC":
        membership(store, tweet_id)
    capture(store, ["A", "B"], indices=["9", "100"])
    store.append_raw_capture("TweetDetail", "C", None, 200, {"sortIndex": "99999"})
    assert store.get_like_order().ordered_ids("liked_latest") == list("BAC")
    assert store.get_like_order().ordered_ids("liked_earliest") == list("ABC")


def test_unavailable_timeline_entry_preserves_existing_like_order(store):
    for tweet_id in "AB":
        membership(store, tweet_id)
    store.append_raw_capture(
        "Likes",
        None,
        None,
        200,
        {
            "entries": [
                {
                    "entryId": f"tweet-{tweet_id}",
                    "sortIndex": str(index),
                    "content": {
                        "itemContent": {
                            "tweet_results": {"result": {"__typename": "TweetUnavailable"}}
                        }
                    },
                }
                for tweet_id, index in [("A", 10), ("B", 100), ("not-imported", 999)]
            ]
        },
    )
    assert store.get_like_order().ordered_ids("liked_latest") == ["B", "A"]


def test_cache_reused_and_invalidated_by_same_and_external_connection(store):
    membership(store, "A")
    first = store.get_like_order()
    assert store.get_like_order() is first
    capture(store, ["A"])
    second = store.get_like_order()
    assert second is not first
    other = ArchiveStore(store.db_path, create=False)
    try:
        membership(other, "B")
        capture(other, ["B", "A"])
        assert store.get_like_order().ordered_ids("liked_latest") == ["B", "A"]
    finally:
        other.close()


@pytest.mark.parametrize(
    "query",
    [
        None,
        "from:user1",
        "needle",
        "needle from:user1",
        "needle OR missing",
        "-missing",
        "from:user1 OR from:nobody",
        "needle min_faves:0",
        "-from:nobody",
    ],
)
@pytest.mark.parametrize(
    "sort, expected", [("liked_latest", ["C", "B", "A"]), ("liked_earliest", ["A", "B", "C"])]
)
def test_api_search_paths_sort_likes_before_pagination(store, query, sort, expected):
    for tweet_id in "ABC":
        membership(store, tweet_id, text="needle")
    capture(store, list("CBA"))
    params = {"collection": "likes", "q": query, "sort": sort, "limit": 1}
    first = _list_tweets(store, **params)
    second = _list_tweets(store, cursor=first["next_cursor"], **params)
    if query and any(term in query for term in ("needle", "missing")):
        assert first["total"] is None
    else:
        assert first["total"] == 3
    # A continuation page leaves the count to the first.
    assert second["total"] is None
    assert second["next_cursor"]
    assert [row["tweet_id"] for row in second["tweets"]] == [expected[1]]
    all_results = _list_tweets(store, collection="likes", q=query, sort=sort)
    assert [row["tweet_id"] for row in all_results["tweets"]] == expected


def test_like_sort_requires_likes_and_does_not_change_date_sort(store):
    with pytest.raises(SearchQueryError, match="Likes collection"):
        search_posts(store, None, sort="liked_latest")
    for tweet_id in "ABC":
        membership(store, tweet_id, source=LIVE_SOURCE, sort_index=tweet_id)
    capture(store, list("ABC"))
    assert [
        r["tweet_id"] for r in _list_tweets(store, collection="likes", sort="newest")["tweets"]
    ] == list("CBA")


def test_filtered_sql_pagination_excludes_nonmatching_rows(store):
    for tweet_id in "ABCD":
        membership(store, tweet_id, text="needle")
    row = store._get_row(store._row_key_for_tweet("B", "like"))
    row["author_username"] = "somebody_else"
    store.merge_rows([row])
    capture(store, list("ABCD"))
    params = {"collection": "likes", "q": "from:user1", "sort": "liked_latest", "limit": 1}
    first = _list_tweets(store, **params)
    second = _list_tweets(store, cursor=first["next_cursor"], **params)
    assert first["total"] == 3
    assert [row["tweet_id"] for row in second["tweets"]] == ["C"]


def test_like_pagination_uses_indexed_membership_probes(store):
    membership(store, "A")
    capture(store, ["A"])
    statements = []
    store.conn.set_trace_callback(statements.append)
    try:
        store.query_like_order_ids(
            "record_type = 'tweet' AND collection_type = 'like'",
            sort="liked_latest",
            limit=20,
            offset=0,
        )
    finally:
        store.conn.set_trace_callback(None)
    query = next(statement for statement in statements if "SELECT ordering.tweet_id" in statement)
    plan = store.conn.execute("EXPLAIN QUERY PLAN " + query).fetchall()
    assert any(
        "USING INDEX idx_archive_tweet_record (tweet_id=? AND record_type=?)" in row[3]
        for row in plan
    )
    assert any("latest_position>?" in row[3] for row in plan)
    assert not any("TEMP B-TREE" in row[3] for row in plan)


def test_like_cache_ignores_unrelated_writes_but_rebuilds_for_order_changes(store):
    membership(store, "A", sort_index="1", source=LIVE_SOURCE)
    membership(store, "B", sort_index="2", source=LIVE_SOURCE)
    original = store.get_like_order()
    assert original.ids == ("B", "A")
    for writer in (store, ArchiveStore(store.db_path, create=False)):
        try:
            writer.merge_rows([writer._record(row_key="media:m", record_type="media")])
            with writer.conn:
                writer.conn.execute(
                    "UPDATE archive SET text = 'changed', raw_json = '{}' "
                    "WHERE record_type = 'tweet'"
                )
            assert store.get_like_order() is original
        finally:
            if writer is not store:
                writer.close()
    with store.conn:
        store.conn.execute("UPDATE archive SET sort_index = '3' WHERE tweet_id = 'A'")
    assert store.get_like_order().ids == ("A", "B")
    assert store.get_like_order() is not original


def test_like_cache_and_sequence_do_not_survive_rolled_back_inputs(store):
    membership(store, "A", sort_index="1", source=LIVE_SOURCE)
    membership(store, "B", sort_index="2", source=LIVE_SOURCE)
    expr = "record_type = 'tweet' AND collection_type = 'like'"

    def ids():
        return [
            row["tweet_id"]
            for row in store.query_like_order_ids(expr, sort="liked_latest", limit=10, offset=0)
        ]

    assert ids() == ["B", "A"]
    store.conn.execute("UPDATE archive SET sort_index = '3' WHERE tweet_id = 'A'")
    assert ids() == ["A", "B"]
    store.conn.rollback()
    assert ids() == ["B", "A"]


def test_corrupt_capture_payload_does_not_break_unknown_order(store):
    membership(store, "A")
    store.merge_rows(
        [
            store._record(
                row_key="raw_capture:bad",
                record_type="raw_capture",
                operation="Likes",
                source=LIVE_SOURCE,
                http_status=200,
                raw_json="not json",
            )
        ]
    )
    assert store.get_like_order().unknown == frozenset({"A"})
    assert json.loads(json.dumps(store.get_like_order().ordered_ids("liked_latest"))) == ["A"]


def _reference_page_ids(payload, members):
    """The full per-entry timeline parse that page_observations must reproduce."""
    observations = {}
    for entry in _iter_entries(payload):
        tweets, _ = parse_timeline_response(entry)
        for tweet in tweets:
            observations.setdefault(tweet.tweet_id, _integer(tweet.sort_index))
        entry_id = str(entry.get("entryId") or "")
        if not tweets and entry_id.startswith("tweet-"):
            tweet_id = entry_id.removeprefix("tweet-")
            if tweet_id in members:
                observations.setdefault(tweet_id, _integer(entry.get("sortIndex")))
    indices = list(observations.values())
    if all(index is not None and index >= 0 for index in indices) and len(set(indices)) == len(
        indices
    ):
        return sorted(observations, key=observations.__getitem__, reverse=True)
    return list(observations)


def _item(tweet_id, sort_index=None, result=None):
    entry = {
        "entryId": f"tweet-{tweet_id}",
        "content": {
            "itemContent": {
                "tweet_results": {"result": result or make_tweet_result(tweet_id, "needle")}
            }
        },
    }
    if sort_index is not None:
        entry["sortIndex"] = sort_index
    return entry


@pytest.mark.parametrize("members", [set(), {"D"}, {"D", "E", "H"}])
@pytest.mark.parametrize("indexed", [True, False])
def test_page_observations_reproduce_the_full_timeline_parse(members, indexed):
    def index(value):
        return value if indexed else None

    module = {
        "entryId": "profile-conversation-1",
        "sortIndex": index("20"),
        "content": {
            "items": [
                {"entryId": "profile-conversation-1-tweet-B", "item": _item("B")["content"]},
                {
                    "entryId": "profile-conversation-1-tweet-C",
                    "item": {
                        "itemContent": {
                            "tweet_results": {
                                "result": {
                                    "__typename": "TweetWithVisibilityResults",
                                    "tweet": make_tweet_result("C", "needle"),
                                }
                            }
                        }
                    },
                },
            ]
        },
    }
    wrapper = {
        "entryId": "tweet-H",
        "sortIndex": index("15"),
        "content": {"wrapper": _item("G", index("40"))},
    }
    entries = [
        _item("A", index("30")),
        module,
        wrapper,
        _item("D", index("10"), {"__typename": "TweetTombstone"}),
        _item("E", index("5"), {"__typename": "TweetUnavailable"}),
        _item("A", index("1")),
        _item("F", index("bad"), {"legacy": {}}),
        _item("H", index("3"), {"__typename": "TweetUnavailable"}),
        {"entryId": "cursor-bottom-1", "sortIndex": index("0"), "content": {"value": "c"}},
    ]
    payload = {"data": {"timeline": {"instructions": [{"entries": entries}]}}}

    assert like_order._page_ids(page_observations(payload), members) == _reference_page_ids(
        payload, members
    )


def test_rebuilds_parse_only_captures_added_since_the_last_rebuild(store, monkeypatch):
    parsed = []
    original = like_order.page_observations

    def counting(payload):
        parsed.append(payload)
        return original(payload)

    monkeypatch.setattr(like_order, "page_observations", counting)
    for tweet_id in "ABC":
        membership(store, tweet_id)
    capture(store, ["B", "A"], cursor_out="older")
    assert store.get_like_order().ordered_ids("liked_latest") == ["B", "A", "C"]
    assert len(parsed) == 1

    capture(store, ["C", "B"])
    assert store.get_like_order().ordered_ids("liked_latest") == ["C", "B", "A"]
    assert len(parsed) == 2

    store.conn.execute("DELETE FROM archive WHERE record_type = 'raw_capture'")
    store.conn.commit()
    assert store.get_like_order().unknown == frozenset("ABC")
    assert store._like_capture_pages == {}


def test_warm_like_order_builds_the_sequence_and_paging_table(store):
    for tweet_id in "AB":
        membership(store, tweet_id)
    capture(store, ["B", "A"])

    store.warm_like_order()

    order = store._like_order_cache[1]
    assert order.ordered_ids("liked_latest") == ["B", "A"]
    rows = store.conn.execute(
        "SELECT tweet_id, latest_position, earliest_position FROM main.tweetnook_like_order "
        "ORDER BY latest_position"
    ).fetchall()
    assert [tuple(row) for row in rows] == [("B", 0, 1), ("A", 1, 0)]


def test_read_only_store_indexes_a_temp_copy_until_the_persisted_order_is_current(tmp_path):
    from tweetnook.storage.backend import ArchiveStore

    path = tmp_path / "archive.db"
    writer = ArchiveStore(path, create=True)
    for tweet_id in "AB":
        membership(writer, tweet_id)
    capture(writer, ["B", "A"])
    writer.close()  # nothing has warmed the order, so the persisted table is empty

    reader = ArchiveStore(path, create=False, read_only=True)
    try:
        reader.warm_like_order()
        rows = reader.conn.execute(
            "SELECT tweet_id FROM temp.tweetnook_like_order ORDER BY latest_position"
        ).fetchall()
        assert [row[0] for row in rows] == ["B", "A"]
        assert (
            reader.conn.execute("SELECT COUNT(*) FROM main.tweetnook_like_order").fetchone()[0] == 0
        )
    finally:
        reader.close()

    writer = ArchiveStore(path, create=False)
    writer.warm_like_order()
    writer.close()
    reader = ArchiveStore(path, create=False, read_only=True)
    try:
        reader.warm_like_order()
        # The persisted copy is current, so the reader writes nothing and uses it.
        assert reader.conn.total_changes == 0
        assert (
            reader.conn.execute(
                "SELECT name FROM sqlite_temp_master WHERE name = 'tweetnook_like_order'"
            ).fetchone()
            is None
        )
    finally:
        reader.close()


@pytest.mark.parametrize(
    ("info", "count", "complete"),
    [
        ({"isPartialArchive": False}, 2, True),
        ({"isPartialArchive": True}, 2, False),
        ({}, 2, False),  # an export that doesn't say it's whole is not assumed whole
        ({"isPartialArchive": False}, 3, False),  # a part saved short of its count
    ],
)
def test_like_export_is_complete_only_when_whole_and_every_part_matches(info, count, complete):
    def key(operation, filename):
        digest = hashlib.sha256(f"d\0{operation}\0{filename}".encode()).hexdigest()
        return f"raw_capture:{digest}"

    saved = {
        key("XArchiveManifest", "data/manifest.js"): {
            "archiveInfo": info,
            "dataTypes": {"like": {"files": [{"fileName": "data/like.js", "count": count}]}},
        },
        key("XArchiveLikes", "data/like.js"): likes(["1", "2"]),
    }

    export = read_archive_like_export("d", saved.get)

    assert export is not None
    assert export.complete is complete
    assert [len(items) for _key, items in export.parts] == [2]
