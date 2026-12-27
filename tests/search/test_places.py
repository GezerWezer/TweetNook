"""in: chooses where a search's words are looked for."""

from __future__ import annotations

import pytest

from tests.search.conftest import _real_store, _row
from tweetnook.storage.ocr import OcrLine, OcrPart, OcrReading, OcrTarget
from tweetnook.storage.search_query import (
    SearchQueryError,
    count_posts,
    facet_posts,
    parse_search_query,
    search_posts,
)


@pytest.fixture
def store(tmp_path):
    """One post per place "coffee" can be found in, named by its place."""
    store = _real_store(
        tmp_path,
        [
            _row("1", "coffee at home"),
            _row("2", "good morning", username="coffee"),
            _row("3", "a sign"),
            _row("4", "a photo"),
            _row("5", "look at this"),
        ],
    )
    line = OcrLine("coffee beans", 0.9, ((0, 0), (10, 0), (10, 5), (0, 5)))
    target = OcrTarget("3", "3_1", 0, OcrPart.IMAGE, "media/3/1.jpg")
    store.save_ocr(target, [OcrReading(100, 50, (line,))], reader="test")
    store.set_post_tags("4", [], description="A cup of coffee by a window")
    # Post 5 quotes post 4.
    store._merge_records(
        [
            store._record(
                row_key="tweet_relation:5:quote_of:4",
                record_type="tweet_relation",
                tweet_id="5",
                relation_type="quote_of",
                target_tweet_id="4",
            )
        ]
    )
    yield store
    store.close()


@pytest.mark.parametrize("sort", ["newest", "relevance"])
@pytest.mark.parametrize(
    ("query", "found"),
    [
        ("coffee", {"1", "2", "3"}),
        ("coffee in:text", {"1"}),
        ("coffee in:media", {"3"}),
        ("coffee in:description", {"4", "5"}),
        ("in:description coffee", {"4", "5"}),
        ("coffee in:text in:description", {"1", "4", "5"}),
        ("coffee in:text,description", {"1", "4", "5"}),
        ("coffee in:media,text", {"1", "3"}),
        ("coffee -in:media,text", {"2"}),
        ("coffee -in:media", {"1", "2"}),
        ("coffee NOT in:media", {"1", "2"}),
        ("coffee -in:text", {"2", "3"}),
        ("coffee -in:description", {"1", "2", "3"}),
        ("-coffee in:text", {"2", "3", "4", "5"}),
        ("coffee OR photo in:text", {"1", "4"}),
        ("from:alice coffee in:media", {"3"}),
        ("from:alice coffee in:description", {"4", "5"}),
        ("from:coffee coffee in:text", set()),
        # Without words there is nothing to look for, so every post is listed.
        ("in:media", {"1", "2", "3", "4", "5"}),
        # Each word can be in a different place.
        ("coffee sign", {"3"}),
        ("coffee sign in:media", set()),
        ("photo window in:text in:description", {"4"}),
    ],
)
def test_words_are_looked_for_where_in_says(store, query, found, sort):
    assert {row["tweet_id"] for row in search_posts(store, query, sort=sort).rows} == found
    assert count_posts(store, query) == len(found)
    assert facet_posts(store, query, by="year").total == len(found)


def test_each_word_can_be_in_a_different_description(store):
    store.set_post_tags("5", [], description="Rain on a street")
    found = search_posts(store, "rain window in:description").rows
    assert [row["tweet_id"] for row in found] == ["5"]
    assert search_posts(store, '"rain window" in:description').rows == []


def test_description_matches_rank_below_the_rest(store):
    found = search_posts(store, "coffee in:description in:media in:text", sort="relevance").rows
    assert [row["tweet_id"] for row in found] == ["1", "3", "5", "4"]


@pytest.mark.parametrize(
    ("query", "message"),
    [
        ("in:tags coffee", "Unsupported in:"),
        ("coffee OR in:text", "every word"),
        ("in:text OR coffee", "every word"),
        ("tea in:text OR coffee", "every word"),
        ("in:media -in:media coffee", "nowhere to look"),
        ("in:media,tags coffee", "Unsupported in: value 'tags'"),
        ("coffee OR in:media,text", "every word"),
    ],
)
def test_a_place_that_makes_no_sense_is_refused(query, message):
    with pytest.raises(SearchQueryError, match=message):
        parse_search_query(query)


def test_words_are_marked_only_where_they_were_looked_for():
    def marked(query: str) -> tuple[list[str], list[str], list[str]]:
        parsed = parse_search_query(query)
        return parsed.highlight_terms(), parsed.media_terms(), parsed.description_terms()

    assert marked("tea #cup") == (["tea", "#cup"], ["tea"], [])
    assert marked("tea in:text") == (["tea"], [], [])
    assert marked("tea #cup in:media") == (["#cup"], ["tea"], [])
    assert marked("tea in:description") == ([], [], ["tea"])
    assert marked('-milk "red cup*" in:description') == ([], [], ['"red cup*"'])


def test_articles_have_no_places(store):
    with pytest.raises(SearchQueryError, match="Structured filters apply to tweets"):
        store.search_fts("coffee in:text", types={"article"})
