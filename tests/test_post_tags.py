from __future__ import annotations

import json
import time

from tweetnook.storage import ArchiveStore, open_archive_store


def _tag_payload(store, tweet_id: str) -> dict[str, object] | None:
    return store.saved_tags([tweet_id]).get(tweet_id)


def _tagging(store, tweet_id: str) -> dict[str, object] | None:
    row = store.conn.execute(
        "SELECT * FROM post_tagging WHERE tweet_id = ?", (tweet_id,)
    ).fetchone()
    return dict(row) if row is not None else None


def _seed_tag_candidate(
    store,
    tweet_id: str,
    *,
    created_at_ts: int,
    enrichment_state: str = "done",
    with_media: bool = True,
) -> None:
    rows = [
        store._record(
            row_key=f"tweet:bookmark::{tweet_id}",
            record_type="tweet",
            tweet_id=tweet_id,
            collection_type="bookmark",
            created_at_ts=created_at_ts,
            text=f"tweet {tweet_id}",
            raw_json=f'{{"id":"{tweet_id}"}}',
        ),
        store._record(
            row_key=f"tweet_object:{tweet_id}",
            record_type="tweet_object",
            tweet_id=tweet_id,
            enrichment_state=enrichment_state,
        ),
    ]
    if with_media:
        rows.extend(
            [
                store._record(
                    row_key=f"media:{tweet_id}:first",
                    record_type="media",
                    tweet_id=tweet_id,
                    media_key="first",
                ),
                store._record(
                    row_key=f"media:{tweet_id}:second",
                    record_type="media",
                    tweet_id=tweet_id,
                    media_key="second",
                ),
            ]
        )
    store._merge_records(rows)


def test_tagging_eligibility_filters_dedupes_orders_and_limits(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    _seed_tag_candidate(store, "newest", created_at_ts=30)
    _seed_tag_candidate(store, "older", created_at_ts=20)
    _seed_tag_candidate(store, "resurrected", created_at_ts=25, enrichment_state="resurrected")
    _seed_tag_candidate(store, "pending", created_at_ts=50, enrichment_state="pending")
    _seed_tag_candidate(store, "no-media", created_at_ts=40, with_media=False)
    _seed_tag_candidate(store, "tagged", created_at_ts=60)
    store.set_post_tags("tagged", ["Existing"])
    statements: list[str] = []
    store.conn.set_trace_callback(statements.append)

    text_candidates = store.get_eligible_tagging_candidates(limit=20)
    assert [candidate["tweet_id"] for candidate in text_candidates] == ["no-media"]
    assert {candidate["content_type"] for candidate in text_candidates} == {"text"}
    assert store.get_tagging_coverage_counts() == (5, 1)

    store.set_post_tags("no-media", ["Text Topic"])
    media_candidates = store.get_eligible_tagging_candidates(limit=20)
    assert [candidate["tweet_id"] for candidate in media_candidates] == [
        "newest",
        "resurrected",
        "older",
    ]
    assert {candidate["content_type"] for candidate in media_candidates} == {"media"}
    assert store.get_tagging_coverage_counts() == (5, 2)
    candidate_queries = [
        statement
        for statement in statements
        if "SELECT t.tweet_id, t.created_at_ts AS sort_ts" in statement
        or "SELECT o.tweet_id, o.created_at_ts AS sort_ts" in statement
    ]
    assert len(candidate_queries) == 4
    assert all("WITH " not in statement for statement in candidate_queries)
    assert all("GROUP BY" not in statement for statement in candidate_queries)
    assert all("INDEXED BY idx_archive_record_page" in statement for statement in candidate_queries)
    store.conn.set_trace_callback(None)
    for statement in candidate_queries:
        plan = store.conn.execute(f"EXPLAIN QUERY PLAN {statement}").fetchall()
        assert all("TEMP B-TREE" not in row["detail"] for row in plan)
    coverage_queries = [statement for statement in statements if "eligible_tweets AS" in statement]
    assert len(coverage_queries) == 2
    assert "FROM archive t INDEXED BY idx_archive_record_page" in coverage_queries[0]
    assert "quoted AS" in coverage_queries[0]
    assert "FROM saved\n                CROSS JOIN archive relation" in coverage_queries[0]
    store.close()


def test_tagging_candidates_restore_tweet_id_order_within_a_timestamp(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    # sort_index runs against tweet ID, so only the Python tie sort can produce this order.
    for position, tweet_id in enumerate(["a", "b", "c", "d"]):
        _seed_tag_candidate(store, tweet_id, created_at_ts=100)
        store.conn.execute(
            "UPDATE archive SET sort_index = ? WHERE row_key = ?",
            (str(10 - position), f"tweet:bookmark::{tweet_id}"),
        )
        store.conn.commit()
    _seed_tag_candidate(store, "newer", created_at_ts=200)
    _seed_tag_candidate(store, "older", created_at_ts=50)

    candidates = store.get_eligible_tagging_candidates(limit=4)

    assert [candidate["tweet_id"] for candidate in candidates] == ["newer", "d", "c", "b"]
    store.close()


def test_tagging_candidates_walk_past_the_other_content_type_to_fill_a_batch(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    _seed_tag_candidate(store, "media-newest", created_at_ts=100)
    for position in range(5):
        _seed_tag_candidate(
            store, f"text-{position}", created_at_ts=90 - position, with_media=False
        )
    _seed_tag_candidate(store, "media-oldest", created_at_ts=10)

    candidates = store.get_eligible_tagging_candidates(limit=2)
    assert [candidate["tweet_id"] for candidate in candidates] == ["media-newest", "media-oldest"]
    assert {candidate["content_type"] for candidate in candidates} == {"media"}

    remaining = store.get_eligible_tagging_candidates(
        limit=2, exclude_tweet_ids={"media-newest", "media-oldest"}
    )
    assert [candidate["tweet_id"] for candidate in remaining] == ["text-0", "text-1"]
    store.close()


def test_tagging_candidate_scan_stops_when_batch_is_full(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    for position in range(10):
        _seed_tag_candidate(store, str(position), created_at_ts=position)
    statements: list[str] = []
    store.conn.set_trace_callback(statements.append)

    candidates = store.get_eligible_tagging_candidates(limit=2)

    assert [candidate["tweet_id"] for candidate in candidates] == ["9", "8"]
    classification_queries = [
        statement
        for statement in statements
        if "SELECT DISTINCT tweet_id" in statement and "record_type = 'media'" in statement
    ]
    assert len(classification_queries) == 2
    candidate_queries = [
        statement
        for statement in statements
        if "AS sort_ts" in statement
        and (
            "FROM archive t INDEXED BY idx_archive_record_page" in statement
            or "FROM archive o INDEXED BY idx_archive_record_page" in statement
        )
    ]
    assert len(candidate_queries) == 2
    assert all(
        "TEMP B-TREE" not in row["detail"]
        for statement in candidate_queries
        for row in store.conn.execute(f"EXPLAIN QUERY PLAN {statement}").fetchall()
    )
    assert all("WITH " not in statement for statement in candidate_queries)
    store.close()


def test_tagging_backoff_is_persistent_indexed_and_preserves_tags(paths):
    store = open_archive_store(paths, create=True)
    _seed_tag_candidate(store, "newest", created_at_ts=30, with_media=False)
    _seed_tag_candidate(store, "older", created_at_ts=20, with_media=False)
    # Closing saves planner statistics. When they show only a couple of posts, SQLite 3.46 sorts
    # them instead of walking the index, which it doesn't do for an archive of a few more.
    for index in range(20):
        _seed_tag_candidate(
            store, f"filler-{index}", created_at_ts=index, enrichment_state="pending"
        )
    store.set_post_tags("newest", ["Manual"])
    store.defer_tagging_failure(["newest", "older"])
    store.defer_tagging_failure(["older"])
    assert _tag_payload(store, "newest")["tags"] == ["Manual"]
    state = _tagging(store, "older")
    assert state["attempts"] == 2
    assert state["next_retry_at"] > time.time() + 7100
    store.close()
    store = open_archive_store(paths, create=False)
    statements = []
    store.conn.set_trace_callback(statements.append)
    assert store.get_eligible_tagging_candidates(limit=20) == []
    store.conn.set_trace_callback(None)
    for query in [q for q in statements if "AS sort_ts" in q]:
        plan = store.conn.execute("EXPLAIN QUERY PLAN " + query).fetchall()
        assert not any("TEMP B-TREE" in r["detail"] for r in plan)
        assert any("post_tagging" in r["detail"] for r in plan)
    store.conn.execute("UPDATE post_tagging SET next_retry_at = 0 WHERE tweet_id = 'older'")
    assert [r["tweet_id"] for r in store.get_eligible_tagging_candidates()] == ["older"]
    store.close()


def test_failed_and_described_posts_remain_eligible_but_tagged_posts_do_not(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    for tweet_id in ("none", "failed", "described", "tagged"):
        _seed_tag_candidate(store, tweet_id, created_at_ts=10, with_media=False)
    store.mark_tagging_failed(["failed"])
    store.set_post_tags("described", [], description="Written by hand")
    store.set_post_tags("tagged", ["One", "Two"])

    eligible = {row["tweet_id"] for row in store.get_eligible_tagging_candidates(limit=20)}
    assert eligible == {"none", "failed", "described"}
    assert store.get_tagging_coverage_counts() == (4, 1)
    store.close()


def test_tagging_candidates_include_and_dedupe_direct_quoted_originals(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    _seed_tag_candidate(store, "quote-a", created_at_ts=70, with_media=False)
    _seed_tag_candidate(store, "quote-b", created_at_ts=60, with_media=False)
    store._merge_records(
        [
            store._record(
                row_key="tweet_object:original",
                record_type="tweet_object",
                tweet_id="original",
                created_at_ts=50,
                enrichment_state="done",
            ),
            store._record(
                row_key="media:original:first",
                record_type="media",
                tweet_id="original",
                media_key="first",
            ),
            store._record(
                row_key="tweet_relation:quote-a:quote_of:original",
                record_type="tweet_relation",
                tweet_id="quote-a",
                relation_type="quote_of",
                target_tweet_id="original",
            ),
            store._record(
                row_key="tweet_relation:quote-b:quote_of:original",
                record_type="tweet_relation",
                tweet_id="quote-b",
                relation_type="quote_of",
                target_tweet_id="original",
            ),
        ]
    )

    candidates = store.get_eligible_tagging_candidates(limit=20)

    assert [candidate["tweet_id"] for candidate in candidates] == [
        "quote-a",
        "quote-b",
        "original",
    ]
    assert all(candidate["content_type"] == "media" for candidate in candidates)
    assert candidates[0]["quoted_tweet_id"] == "original"
    assert candidates[1]["quoted_tweet_id"] == "original"
    assert candidates[2]["quoted_tweet_id"] is None
    assert store.get_tagging_coverage_counts() == (3, 0)
    store.close()


def test_set_post_tags_creates_normalizes_and_is_idempotent(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None

    store.set_post_tags("1", [" Nature ", "nature", "", "SKY", "sky"])
    first = _tag_payload(store, "1")
    store.set_post_tags("1", ["Nature", "SKY"])
    second = _tag_payload(store, "1")

    assert first == second == {"description": None, "tags": ["Nature", "SKY"]}
    assert (
        store.conn.execute("SELECT COUNT(*) FROM post_tags WHERE tweet_id = '1'").fetchone()[0] == 2
    )
    store.close()


def test_set_post_tags_preserves_description(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    store.set_post_tags("1", ["Old"], description="A scene")

    store.set_post_tags("1", ["New"])

    assert _tag_payload(store, "1") == {"description": "A scene", "tags": ["New"]}
    store.close()


def test_set_post_tags_can_edit_clear_and_store_description_without_tags(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None

    store.set_post_tags("1", ["Nature"], description="  A quiet scene  ")
    assert _tag_payload(store, "1") == {
        "description": "A quiet scene",
        "tags": ["Nature"],
    }

    store.set_post_tags("1", ["Nature"], description="  ")
    assert _tag_payload(store, "1") == {"description": None, "tags": ["Nature"]}

    store.set_post_tags("2", [], description="Description only")
    assert _tag_payload(store, "2") == {
        "description": "Description only",
        "tags": [],
    }
    store.close()


def test_empty_update_and_clear_remove_everything_saved(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    store.set_post_tags("1", ["Nature"])
    store.set_post_tags("1", [" ", ""])
    assert _tag_payload(store, "1") is None

    store.save_tagging_result("1", tags=["Nature"], description="A field", tagger="model")
    assert _tag_payload(store, "1") == {"description": "A field", "tags": ["Nature"]}
    assert _tagging(store, "1")["state"] == "done"
    store.clear_post_tags("1")
    store.clear_post_tags("missing")
    assert _tag_payload(store, "1") is None
    for table in ("post_tags", "post_descriptions"):
        assert store.conn.execute(f"SELECT * FROM {table}").fetchall() == [], table
    # A cleared post is new to automated tagging again.
    assert _tagging(store, "1") is None
    store.close()


def test_delete_global_tag_is_case_insensitive_and_keeps_tagging_records(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    for tweet_id in ("1", "2", "3"):
        _seed_tag_candidate(store, tweet_id, created_at_ts=int(tweet_id))
    assert store.agent_needs_tags(["1", "2", "3"]) == {"1", "2", "3"}
    store.set_post_tags("1", ["Nature", "Sky"])
    store.save_tagging_result("2", tags=["NATURE"], description="", tagger="model")
    store.set_post_tags("3", ["nature"], description="A field")

    store.delete_global_tag("nature")

    assert _tag_payload(store, "1") == {"description": None, "tags": ["Sky"]}
    assert _tag_payload(store, "2") is None
    assert _tag_payload(store, "3") == {"description": "A field", "tags": []}
    # A tagger that looked at a post doesn't get it back because its tag was dropped.
    assert _tagging(store, "2")["state"] == "done"
    assert "2" not in store.agent_needs_tags(["1", "2", "3"])
    assert store.tag_count("Nature") == {"tag": "Nature", "count": 0}
    store.close()


def test_merge_global_tags_is_case_insensitive_and_deduplicates(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    store.set_post_tags("1", ["Landscape", "Nature", "SKY", "sky"])
    store.set_post_tags("2", ["nature", "Portrait"])
    store.set_post_tags("3", ["Unrelated"])

    store.merge_global_tags("Scenery", [" nature ", "SKY", "scenery", "NATURE"])

    assert _tag_payload(store, "1")["tags"] == ["Landscape", "Scenery"]
    assert _tag_payload(store, "2")["tags"] == ["Portrait", "Scenery"]
    assert _tag_payload(store, "3")["tags"] == ["Unrelated"]
    store.close()


def test_merge_global_tags_noops_for_blank_primary_or_empty_sources(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    store.set_post_tags("1", ["Nature"])

    store.merge_global_tags("", ["Nature"])
    store.merge_global_tags("Scenery", [])
    store.merge_global_tags("Nature", ["nature", " NATURE "])

    assert _tag_payload(store, "1")["tags"] == ["Nature"]
    store.close()


def test_tag_counts_support_query_and_unlimited_results(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    store.set_post_tags("1", ["Nature", "Sky"])
    store.set_post_tags("2", ["nature", "City"])
    store.set_post_tags("3", ["Portrait"])

    all_counts = store.get_tag_counts(limit=-1)
    nature_counts = store.get_tag_counts(query="NAT", limit=50)
    limited = store.get_tag_counts(limit=1)

    assert len(all_counts) == 4
    assert nature_counts == [{"tag": "Nature", "count": 2}]
    assert len(limited) == 1
    assert limited[0]["count"] == 2
    store.close()


def test_tag_counts_match_all_partial_fragments_literally(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    store.set_post_tags("1", ["REM (Deadlock)", "REM (Sleep)", "Deadlock"])
    store.set_post_tags("2", ["REM (Deadlock)", "100%_literal [tag]"])

    for query in ("rem D", " REM   d ", "D\tREM", "em dead"):
        assert store.get_tag_counts(query=query) == [{"tag": "REM (Deadlock)", "count": 2}]
    assert store.get_tag_counts(query="rem absent") == []
    assert store.get_tag_counts(query="%_ [") == [{"tag": "100%_literal [tag]", "count": 1}]
    assert store.get_tag_counts(query="REM (Deadlock)") == [{"tag": "REM (Deadlock)", "count": 2}]
    assert store.get_tag_counts(query=" \t ") == store.get_tag_counts()
    assert len(store.get_tag_counts(query="d", limit=1)) == 1
    store.close()


def test_export_includes_tags_only_for_tagged_tweets(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    store._merge_records(
        [
            store._record(
                row_key="tweet:bookmark::1",
                record_type="tweet",
                tweet_id="1",
                collection_type="bookmark",
                text="one",
                raw_json='{"id":"1"}',
            ),
            store._record(
                row_key="tweet:bookmark::2",
                record_type="tweet",
                tweet_id="2",
                collection_type="bookmark",
                text="two",
                raw_json='{"id":"2"}',
            ),
        ]
    )
    store.set_post_tags("1", ["Nature"])

    exported = {row["tweet_id"]: row for row in store.export_rows("bookmark")}

    assert exported["1"]["tags"]["tags"] == ["Nature"]
    assert exported["2"]["tags"] is None
    store.close()


def test_streaming_and_explicit_tagging_use_the_same_direct_quote(paths):
    store = open_archive_store(paths, create=True)
    try:
        store.merge_rows(
            [
                {
                    "row_key": "tweet:like::1",
                    "record_type": "tweet",
                    "tweet_id": "1",
                    "collection_type": "like",
                },
                {
                    "row_key": "tweet_object:1",
                    "record_type": "tweet_object",
                    "tweet_id": "1",
                    "enrichment_state": "done",
                },
                *(
                    {
                        "row_key": f"relation:1:quote_of:{target}",
                        "record_type": "tweet_relation",
                        "tweet_id": "1",
                        "target_tweet_id": target,
                        "relation_type": "quote_of",
                    }
                    for target in ("2", "3")
                ),
                {"row_key": "media:3:photo", "record_type": "media", "tweet_id": "3"},
                {
                    "row_key": "media:2:card",
                    "record_type": "media",
                    "tweet_id": "2",
                    "source": "link_card",
                },
            ]
        )
        assert store.tagging_quote_targets(["1"]) == {"1": "2"}
        assert store.tagging_content_types(["1"], {"1": "2"}) == {"1": "text"}
        assert [
            (row["quoted_tweet_id"], row["content_type"])
            for row in store.get_eligible_tagging_candidates()
        ] == [("2", "text")]
    finally:
        store.close()


def test_automated_tagging_keeps_a_description_that_outlived_its_tags(tmp_path) -> None:
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    try:
        store.set_post_tags("1", ["only"], description="written by hand")
        store.set_post_tags("1", [])

        store.mark_tagging_failed(["1"])
        assert _tag_payload(store, "1") == {"description": "written by hand", "tags": []}
        assert _tagging(store, "1")["state"] == "failed"

        store.save_tagging_result("1", tags=["one", "two"], description="generated", tagger="model")
        assert _tag_payload(store, "1") == {
            "description": "written by hand",
            "tags": ["one", "two"],
        }
    finally:
        store.close()


def test_tagging_failure_never_replaces_saved_tags_and_marks_untagged_posts(tmp_path) -> None:
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    try:
        store.set_post_tags("1", ["one", "two"], description="saved")
        store.mark_tagging_failed(["1", "2"])
        assert _tag_payload(store, "1")["tags"] == ["one", "two"]
        assert _tagging(store, "1") is None
        assert _tag_payload(store, "2") is None
        assert _tagging(store, "2")["state"] == "failed"

        # Regenerating tags replaces them, but never the owner's description.
        store.save_tagging_result("1", tags=["three", "four"], description="", tagger="model")
        assert _tag_payload(store, "1") == {"tags": ["three", "four"], "description": "saved"}
    finally:
        store.close()


def test_a_tagger_replaces_its_own_description_and_records_its_notes(tmp_path) -> None:
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    try:
        store.defer_tagging_failure(["1"])
        store.save_tagging_result(
            "1",
            tags=["one"],
            description="first pass",
            tagger="model-a",
            unsure=["Maybe X"],
            sources=["https://example.com/x"],
        )
        record = _tagging(store, "1")
        assert json.loads(record["unsure"]) == ["Maybe X"]
        assert json.loads(record["sources"]) == ["https://example.com/x"]

        store.save_tagging_result("1", tags=["two"], description="second pass", tagger="model-b")

        assert _tag_payload(store, "1") == {"tags": ["two"], "description": "second pass"}
        record = _tagging(store, "1")
        assert (record["tagger"], record["state"], record["attempts"]) == ("model-b", "done", 0)
        assert [record[note] for note in ("next_retry_at", "unsure", "sources")] == [None] * 3
        written_by = store.conn.execute(
            "SELECT written_by FROM post_descriptions WHERE tweet_id = '1'"
        ).fetchone()[0]
        assert written_by == "model-b"
    finally:
        store.close()
