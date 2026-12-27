"""The filters the search box leaves out because nothing in the archive can match them."""

from __future__ import annotations

import pytest

from tests.search.conftest import _real_store, _row
from tweetnook.storage.empty_filters import _SQL, empty_filters
from tweetnook.storage.ocr import OcrLine, OcrPart, OcrReading, OcrTarget
from tweetnook.storage.search_query import search_posts

EVERY = {
    "tag:",
    "description:",
    "in:media",
    "in:description",
    "has:article",
    "has:note",
    "is:resurrected",
    "is:missing",
    "is:uncaptured",
    "is:hidden",
}


@pytest.fixture
def store(tmp_path):
    store = _real_store(tmp_path, [_row("1", "coffee at home"), _row("2", "tea at work")])
    yield store
    store.close()


def _tag(store):
    store.set_post_tags("1", ["drinks"])


def _describe(store):
    store.set_post_tags("1", [], description="A cup by a window")


def _read_image(store):
    line = OcrLine("beans", 0.9, ((0, 0), (10, 0), (10, 5), (0, 5)))
    target = OcrTarget("1", "3_1", 0, OcrPart.IMAGE, "media/1/1.jpg")
    store.save_ocr(target, [OcrReading(100, 50, (line,))], reader="test")


def _hide(store):
    store.set_tweet_hidden("1", True)


def _state(state):
    def change(store):
        record = store._record(
            row_key="tweet_object:1",
            record_type="tweet_object",
            tweet_id="1",
            text="coffee at home",
        )
        store._merge_records([{**record, "enrichment_state": state}])

    return change


def _article(store):
    store._merge_records(
        [store._record(row_key="article:1", record_type="article", tweet_id="1", title="Beans")]
    )


def _note(store):
    store.conn.execute(
        "INSERT INTO community_notes (tweet_id, text_hash, text, first_seen_at, last_seen_at) "
        "VALUES ('1', 'h', 'Context', '2026-01-01', '2026-01-01')"
    )
    store.conn.commit()


def _uncaptured(store):
    store._merge_records(
        [
            store._record(
                row_key="tweet:like::9", record_type="tweet", tweet_id="9", collection_type="like"
            )
        ]
    )


@pytest.mark.parametrize(
    ("change", "usable", "search"),
    [
        (_tag, {"tag:"}, "tag:drinks"),
        (_describe, {"description:", "in:description"}, "cup in:description"),
        (_read_image, {"in:media"}, "beans in:media"),
        (_article, {"has:article"}, "has:article"),
        (_note, {"has:note"}, "has:note"),
        (_state("resurrected"), {"is:resurrected"}, "is:resurrected"),
        (_state("terminal_unavailable"), {"is:missing"}, "is:missing"),
        (_uncaptured, {"is:uncaptured"}, "is:uncaptured"),
        (_hide, {"is:hidden"}, "is:hidden"),
    ],
)
def test_a_filter_is_empty_until_a_search_with_it_finds_something(store, change, usable, search):
    assert set(empty_filters(store)) == EVERY
    assert search_posts(store, search).rows == []

    change(store)

    assert set(empty_filters(store)) == EVERY - usable
    assert len(search_posts(store, search).rows) == 1


def test_no_check_reads_more_than_an_index_entry(store):
    # The status asks every second. A scan of the archive would cost more the larger it is.
    steps = [row["detail"] for row in store.conn.execute(f"EXPLAIN QUERY PLAN {_SQL}")]
    reads = [
        step
        for step in steps
        if step.startswith(("SCAN", "SEARCH")) and step != "SCAN CONSTANT ROW"  # the outer SELECT
    ]
    assert reads and all("USING COVERING INDEX" in step for step in reads), steps
    assert not [step for step in reads if step.startswith("SCAN archive")], steps
