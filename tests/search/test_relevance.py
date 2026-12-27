"""Relevance orders posts by where a word was found, then by how well it matches there."""

from __future__ import annotations

from tests.search.conftest import _real_store, _row
from tweetnook.storage.ocr import OcrLine, OcrPart, OcrReading, OcrTarget
from tweetnook.storage.search_query import search_posts


def _read_image(store, tweet_id: str, text: str) -> None:
    line = OcrLine(text, 0.9, ((0, 0), (10, 0), (10, 5), (0, 5)))
    target = OcrTarget(tweet_id, "3_1", 0, OcrPart.IMAGE, f"media/{tweet_id}/1.jpg")
    store.save_ocr(target, [OcrReading(100, 50, (line,))], reader="test")


def _ranked(store, query: str) -> list[str]:
    return [row["tweet_id"] for row in search_posts(store, query, sort="relevance").rows]


def test_post_text_leads_author_names_then_image_text(tmp_path):
    long_text = "we finally tried the coffee everyone keeps talking about near the old station"
    store = _real_store(
        tmp_path,
        [
            _row("1", long_text),
            _row("2", "good morning", username="coffee"),
            _row("3", "a sign"),
            _row("4", "nothing about it"),
        ],
    )
    try:
        # One short line in the only image read: BM25 alone would put it, and the short post by
        # @coffee, above the long post that is about coffee.
        _read_image(store, "3", "coffee")
        assert _ranked(store, "coffee") == ["1", "2", "3"]
        assert _ranked(store, "coffee OR nothing") == ["4", "1", "2", "3"]
    finally:
        store.close()


def test_every_word_counts_where_it_was_found(tmp_path):
    store = _real_store(
        tmp_path,
        [
            _row("1", "coffee shop with a very long description of everything we ate there"),
            _row("2", "coffee"),
            _row("3", "a sign"),
        ],
    )
    try:
        _read_image(store, "2", "shop")
        _read_image(store, "3", "coffee shop")
        assert _ranked(store, "coffee shop") == ["1", "2", "3"]
    finally:
        store.close()


def test_a_post_found_in_two_places_ranks_by_the_better_one(tmp_path):
    store = _real_store(tmp_path, [_row("1", "tea"), _row("2", "coffee"), _row("3", "coffee")])
    try:
        _read_image(store, "1", "coffee")
        _read_image(store, "2", "coffee")
        assert _ranked(store, "coffee") == ["3", "2", "1"]
    finally:
        store.close()


def test_within_post_text_the_closer_match_leads(tmp_path):
    store = _real_store(
        tmp_path,
        [_row("1", "coffee coffee"), _row("2", "coffee and many other words that dilute it")],
    )
    try:
        assert _ranked(store, "coffee") == ["1", "2"]
        # The same order when the search is narrowed to an author first.
        assert _ranked(store, "from:alice coffee") == ["1", "2"]
    finally:
        store.close()


def test_a_pasted_post_id_leads_posts_that_mention_it(tmp_path):
    store = _real_store(tmp_path, [_row("1", "about post 2 2 2"), _row("2", "something else")])
    try:
        assert _ranked(store, "2") == ["2", "1"]
    finally:
        store.close()


def test_posts_and_articles_share_one_scale(tmp_path):
    store = _real_store(
        tmp_path,
        [_row("1", "read this"), _row("2", "coffee coffee"), _row("3", "hi", username="coffee")],
    )
    try:
        store._merge_records(
            [
                store._record(
                    row_key="article:1",
                    record_type="article",
                    tweet_id="1",
                    title="Coffee",
                    content_text="All about coffee.",
                )
            ]
        )
        found = store.search_fts("coffee", types={"post", "article"})
        # The Article's own text ranks with the post's, above a post by someone named coffee.
        assert {row["tweet_id"] for row in found[:2]} == {"1", "2"}
        assert found[2]["tweet_id"] == "3"
    finally:
        store.close()
