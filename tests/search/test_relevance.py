"""Relevance orders one word by where it was found, and several by how well they match together."""

from __future__ import annotations

import pytest

from tests.search.conftest import _real_store, _row
from tweetnook.core.captions import Cue, Track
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


def test_captions_image_text_and_alt_text_rank_level(tmp_path):
    store = _real_store(
        tmp_path, [_row("1", "a video"), _row("2", "a photo"), _row("3", "a sign"), _row("4", "hi")]
    )
    try:
        # Each is the best match of its own index, so none leads for where it is and the newer
        # post does, though the video only says the word in passing.
        cue = Cue(start_ms=0, end_ms=1, text="they walked past a coffee stand on their way home")
        store.save_captions("1", "7_1", "saved", [Track("en", True, [cue])])
        store._merge_records(
            [
                store._record(
                    row_key="media:2:3_2",
                    record_type="media",
                    tweet_id="2",
                    media_key="3_2",
                    alt_text="coffee",
                )
            ]
        )
        _read_image(store, "3", "coffee")
        assert _ranked(store, "coffee") == ["3", "2", "1"]
    finally:
        store.close()


def test_words_together_lead_words_scattered_wherever_they_are(tmp_path):
    store = _real_store(
        tmp_path,
        [
            _row("1", "the shop by the station closed before anyone there could buy coffee"),
            _row("2", "coffee"),
            _row("3", "a sign"),
            _row("4", "a long post about the coffee shop that everyone here keeps talking about"),
        ],
    )
    try:
        _read_image(store, "2", "shop")
        _read_image(store, "3", "coffee shop")
        ranked = _ranked(store, "coffee shop")
        assert set(ranked[:2]) == {"3", "4"}
        # Each word is in a different place in post 2, so they aren't together.
        assert set(ranked[2:]) == {"1", "2"}
        # Only the places being searched count.
        assert _ranked(store, "coffee shop in:text") == ["4", "1"]
        assert _ranked(store, "coffee shop in:media") == ["3"]
    finally:
        store.close()


@pytest.mark.parametrize(
    "query", ["coffee shop", "coffee OR tea shop", 'coffee "shop"', "coffee -absent shop"]
)
def test_side_by_side_leads_nearby_and_nearby_leads_apart(tmp_path, query):
    # The same words in every post, so only how far apart the two are can order them.
    store = _real_store(
        tmp_path,
        [
            _row("1", "coffee one two three four five shop"),
            _row("2", "coffee one two three four shop five"),
            _row("3", "one two coffee shop three four five"),
            _row("4", "one two three shop four coffee five"),
        ],
    )
    try:
        # Nearby allows either order and up to four words between; ties go to the newer post.
        assert _ranked(store, query) == ["3", "4", "2", "1"]
    finally:
        store.close()


def test_a_word_is_together_with_the_next_in_any_of_its_spellings(tmp_path):
    store = _real_store(
        tmp_path,
        [
            _row("1", "I\u2019m good and the rest of this goes on"),
            _row("2", "good and the rest of this goes on im"),
        ],
    )
    try:
        assert _ranked(store, "im good") == ["1", "2"]
        assert _ranked(store, "i'm good") == ["1", "2"]
    finally:
        store.close()


def test_place_settles_a_tie_between_several_words(tmp_path):
    store = _real_store(
        tmp_path, [_row("1", "coffee shop"), _row("2", "a sign"), _row("3", "other")]
    )
    try:
        _read_image(store, "2", "coffee shop")
        assert _ranked(store, "coffee shop") == ["1", "2"]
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


def test_words_together_in_an_article_count_as_they_do_in_a_post(tmp_path):
    store = _real_store(
        tmp_path,
        [
            _row("1", "read this"),
            _row("2", "read that"),
            _row("3", "shop one two three four coffee"),
        ],
    )
    try:
        store._merge_records(
            [
                store._record(
                    row_key=f"article:{tweet_id}",
                    record_type="article",
                    tweet_id=tweet_id,
                    title="Notes",
                    content_text=text,
                )
                for tweet_id, text in (
                    ("1", "The shop opened. One two three four five then coffee arrived."),
                    ("2", "One two three four five then the coffee shop opened. It arrived."),
                )
            ]
        )
        found = store.search_fts("coffee shop", types={"post", "article"})
        assert [row["tweet_id"] for row in found] == ["2", "3", "1"]
    finally:
        store.close()
