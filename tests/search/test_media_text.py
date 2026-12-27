"""Search matches text read from a post's images as if it were the post's own."""

from __future__ import annotations

import json

from tests.search.conftest import _real_store, _row
from tweetnook.storage.ocr import OcrLine, OcrPart, OcrReading, OcrTarget
from tweetnook.storage.search_query import count_posts, search_posts


def _store_with_media_text(tmp_path):
    store = _real_store(
        tmp_path,
        [
            _row("1", "morning coffee"),
            _row("2", "evening walk"),
            _row("3", "unrelated words", username="bob"),
            _row("4", "nothing here", username="bob"),
        ],
    )
    box = ((0, 0), (10, 0), (10, 5), (0, 5))
    for tweet_id, text in (("2", "Coffee shop sign"), ("3", "fresh coffee beans")):
        target = OcrTarget(tweet_id, "3_1", 0, OcrPart.IMAGE, f"media/{tweet_id}/1.jpg")
        reading = OcrReading(100, 50, (OcrLine(text, 0.9, box),))
        store.save_ocr(target, [reading], reader="test")
    return store


def _ids(store, query, **options) -> list[str]:
    return sorted(row["tweet_id"] for row in search_posts(store, query, **options).rows)


def test_each_term_matches_post_text_or_media_text(tmp_path):
    store = _store_with_media_text(tmp_path)
    try:
        assert _ids(store, "coffee") == ["1", "2", "3"]
        assert _ids(store, "coffee", sort="newest") == ["1", "2", "3"]
        assert count_posts(store, "coffee") == 3
        # One word from the post's text, the other from its image.
        assert _ids(store, "coffee walk") == ["2"]
        assert _ids(store, '"coffee shop"') == ["2"]
        assert _ids(store, "coffee -beans") == ["1", "2"]
        assert _ids(store, "beans OR walk") == ["2", "3"]
    finally:
        store.close()


def test_an_author_narrowed_search_matches_media_text(tmp_path):
    store = _store_with_media_text(tmp_path)
    try:
        assert _ids(store, "from:bob coffee") == ["3"]
        assert _ids(store, "from:bob coffee", sort="newest") == ["3"]
        assert _ids(store, "from:alice coffee") == ["1", "2"]
    finally:
        store.close()


def test_media_text_of_a_post_nobody_saved_is_not_a_result(tmp_path):
    store = _store_with_media_text(tmp_path)
    try:
        # Post 4 quotes 99, whose image is read too, but search lists saved posts, by what they
        # show themselves.
        store._merge_records(
            [
                store._record(
                    row_key="tweet_object:99",
                    record_type="tweet_object",
                    tweet_id="99",
                    text="the quoted post",
                    raw_json=json.dumps({"legacy": {}}),
                ),
                store._record(
                    row_key="tweet_relation:4:quote_of:99",
                    record_type="tweet_relation",
                    tweet_id="4",
                    relation_type="quote_of",
                    target_tweet_id="99",
                ),
            ]
        )
        target = OcrTarget("99", "3_1", 0, OcrPart.IMAGE, "media/99/1.jpg")
        line = OcrLine("coffee to go", 0.9, ((0, 0), (10, 0), (10, 5), (0, 5)))
        store.save_ocr(target, [OcrReading(100, 50, (line,))], reader="test")
        assert _ids(store, "coffee") == ["1", "2", "3"]
        assert count_posts(store, "coffee") == 3
    finally:
        store.close()


def test_a_search_finds_text_read_since_its_last_count(tmp_path):
    store = _store_with_media_text(tmp_path)
    try:
        assert count_posts(store, "coffee") == 3  # counts are cached until the archive changes
        target = OcrTarget("4", "3_1", 0, OcrPart.IMAGE, "media/4/1.jpg")
        line = OcrLine("iced coffee", 0.9, ((0, 0), (10, 0), (10, 5), (0, 5)))
        store.save_ocr(target, [OcrReading(100, 50, (line,))], reader="test")
        assert count_posts(store, "coffee") == 4
    finally:
        store.close()


def test_search_without_media_text_matches_post_text_only(tmp_path):
    store = _real_store(tmp_path, [_row("1", "morning coffee"), _row("2", "evening walk")])
    try:
        assert _ids(store, "coffee") == ["1"]
    finally:
        store.close()
