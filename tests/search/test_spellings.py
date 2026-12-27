"""Contractions and hyphenated words match the other ways people write them."""

from __future__ import annotations

import pytest

from tests.search.conftest import _real_store, _row
from tweetnook.storage.ocr import OcrLine, OcrPart, OcrReading, OcrTarget
from tweetnook.storage.search_query import count_posts, parse_search_query, search_posts


def _texts_found(store, query: str) -> set[str]:
    return {row["text"] for row in search_posts(store, query).rows}


@pytest.mark.parametrize(
    ("contraction", "without_apostrophe"),
    [
        ("i'm", "im"),
        ("don't", "dont"),
        ("can't", "cant"),
        ("it's", "its"),
        ("they're", "theyre"),
        ("should've", "shouldve"),
        ("y'all", "yall"),
    ],
)
def test_a_contraction_matches_with_and_without_its_apostrophe(
    tmp_path, contraction, without_apostrophe
):
    curly = contraction.replace("'", "\u2019")
    written = [f"{word} here" for word in (contraction, curly, without_apostrophe)]
    store = _real_store(
        tmp_path, [_row(str(i), text) for i, text in enumerate([*written, "time here"], 1)]
    )
    try:
        for word in (contraction, curly, without_apostrophe, without_apostrophe.upper()):
            assert _texts_found(store, word) == set(written), word
            assert count_posts(store, f"{word}, here") == 3
            assert _texts_found(store, f"here -{word}") == {"time here"}, word
    finally:
        store.close()


@pytest.mark.parametrize(
    ("contraction", "other_word"),
    [
        ("he'll", "hell"),
        ("I'd", "id"),
        ("I'll", "ill"),
        ("she'd", "shed"),
        ("she'll", "shell"),
        ("we'd", "wed"),
        ("we'll", "well"),
        ("we're", "were"),
    ],
)
def test_a_contraction_that_reads_as_another_word_stays_apart(tmp_path, contraction, other_word):
    store = _real_store(tmp_path, [_row("1", contraction), _row("2", other_word)])
    try:
        assert _texts_found(store, contraction) == {contraction}
        assert _texts_found(store, other_word) == {other_word}
    finally:
        store.close()


def test_quoted_words_and_prefixes_are_matched_as_written(tmp_path):
    store = _real_store(tmp_path, [_row("1", "i'm in"), _row("2", "im in"), _row("3", "image")])
    try:
        assert _texts_found(store, '"im"') == {"im in"}
        assert _texts_found(store, '"i\'m in"') == {"i'm in"}
        assert _texts_found(store, "im*") == {"im in", "image"}
    finally:
        store.close()


def test_a_hyphenated_word_also_matches_as_one_word(tmp_path):
    rows = [_row("1", "free wi-fi"), _row("2", "free wifi"), _row("3", "wi and fi, fi and wi")]
    store = _real_store(tmp_path, rows)
    try:
        assert _texts_found(store, "wi-fi") == {"free wi-fi", "free wifi"}
        assert _texts_found(store, "wifi") == {"free wifi"}
    finally:
        store.close()


def test_a_possessive_still_matches_its_noun(tmp_path):
    store = _real_store(tmp_path, [_row("1", "Alice's cat", username="bob")])
    try:
        assert _texts_found(store, "alice") == {"Alice's cat"}
    finally:
        store.close()


def test_text_in_images_and_descriptions_match_either_spelling(tmp_path):
    store = _real_store(tmp_path, [_row("1", "a meme"), _row("2", "a photo")])
    try:
        box = ((0, 0), (10, 0), (10, 5), (0, 5))
        store.save_ocr(
            OcrTarget("1", "3_1", 0, OcrPart.IMAGE, "media/1/1.jpg"),
            [OcrReading(100, 50, (OcrLine("when IM tired", 0.9, box),))],
            reader="test",
        )
        store.set_post_tags("2", [], description="A sign that says don't panic")
        assert _texts_found(store, "i'm") == {"a meme"}
        terms = parse_search_query("i'm").media_terms()
        [reading] = store.ocr_matching_lines(["1"], terms)["1"]
        assert [line["matched"] for line in reading["lines"]] == [[1]]
        assert _texts_found(store, "panic dont in:description") == {"a photo"}
        assert _texts_found(store, "dont shout in:description") == set()
    finally:
        store.close()


def test_highlight_terms_list_each_spelling():
    assert parse_search_query('im don\u2019t wi-fi "im" well -its').highlight_terms() == [
        "im",
        "i'm",
        "don\u2019t",
        "dont",
        "wi-fi",
        "wifi",
        '"im"',
        "well",
    ]


def test_articles_match_either_spelling(tmp_path):
    store = _real_store(tmp_path, [_row("1", "read this"), _row("2", "and this")])
    try:
        store._merge_records(
            [
                store._record(
                    row_key=f"article:{tweet_id}",
                    record_type="article",
                    tweet_id=tweet_id,
                    title="Why im leaving",
                    content_text=text,
                )
                for tweet_id, text in (("1", "Time to go."), ("2", "Time to go. I\u2019m sure."))
            ]
        )
        found = store.search_fts("i'm", types={"article"})
        # A word scores 3 for being in an Article's own text, plus n / (1 + n) for n matches as
        # a share of the most in any Article. Both have one in the title, since the "im" inside
        # "Time" isn't a match, and the second has another: 1/2 and 2/3.
        assert {row["tweet_id"]: row["match_score"] for row in found} == {"1": 3.75, "2": 4.0}
    finally:
        store.close()
