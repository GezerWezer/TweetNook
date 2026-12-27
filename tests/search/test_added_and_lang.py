"""added_since:, added_until:, the added sorts and lang: against a real store."""

from __future__ import annotations

import json

import pytest

from tweetnook.storage.backend import ArchiveStore
from tweetnook.storage.search_query import SearchQueryError, count_posts, search_posts

# tweet_id: (collection, added_at as stored, lang). Post 1 is liked long ago and
# bookmarked recently; times carry the fractions utc_now() writes.
MEMBERSHIPS = [
    ("1", "like", "2026-01-10T08:00:00.250000+00:00", "en"),
    ("1", "bookmark", "2026-05-01T12:30:00.500000+00:00", "en"),
    ("2", "bookmark", "2026-03-02T00:00:00+00:00", "fr"),
    ("3", "like", "2026-05-01T12:29:59.900000+00:00", "en"),
    ("4", "like", "2026-04-15T09:00:00.100000+00:00", "ja"),
]


@pytest.fixture
def store(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store._merge_records(
        [
            store._record(
                row_key=f"tweet:{collection}::{tweet_id}",
                record_type="tweet",
                tweet_id=tweet_id,
                collection_type=collection,
                text=f"needle {tweet_id}",
                author_id="alice",
                author_username="alice",
                # Publication order is the reverse of saving order, so a sort that
                # fell back to it would fail.
                created_at_ts=100 - int(tweet_id),
                sort_index=tweet_id,
                raw_json=json.dumps({"legacy": {}}),
                added_at=added_at,
                lang=lang,
            )
            for tweet_id, collection, added_at, lang in MEMBERSHIPS
        ]
    )
    yield store
    store.close()


def ids(store, query, **options):
    return [row["tweet_id"] for row in search_posts(store, query, **options).rows]


def test_added_since_matches_any_membership_added_in_range(store):
    assert set(ids(store, "added_since:2026-04-01")) == {"1", "3", "4"}
    assert set(ids(store, "added_since:2026-04-01", collections={"like"})) == {"3", "4"}
    assert set(ids(store, "added_since:2026-04-01", collections={"bookmark"})) == {"1"}
    assert set(ids(store, "added_until:2026-03-02")) == {"1"}
    assert set(ids(store, "added_since:2026-03-01 added_until:2026-04-01")) == {"2"}
    assert count_posts(store, "added_since:2026-04-01 needle") == 3


def test_added_since_takes_the_api_time_form_inclusively(store):
    # The API reports added_at to the second, so passing back the last time seen must
    # include that post again, and leave out one added a moment earlier.
    assert set(ids(store, "added_since:2026-05-01T12:30:00Z")) == {"1"}
    assert set(ids(store, "added_since:2026-05-01T12:29:59Z")) == {"1", "3"}
    assert set(ids(store, "added_until:2026-05-01T12:30:00Z", collections={"like"})) == {
        "1",
        "3",
        "4",
    }
    assert set(ids(store, "added_since:2026-05-01T08:30:00-04:00")) == {"1"}
    # Post 2 was added at exactly midnight: from then on includes it, until then does not.
    assert ids(store, "added_since:2026-03-02T00:00:00Z added_until:2026-03-02T00:00:01Z") == ["2"]
    assert "2" not in ids(store, "added_until:2026-03-02T00:00:00Z")
    # Post 1 was bookmarked half a second after this.
    assert ids(store, "added_until:2026-05-01T12:30:00Z", collections={"bookmark"}) == ["2"]


@pytest.mark.parametrize("value", ["yesterday", "2026-13-01", "2026-05-01T25:00:00Z"])
def test_added_filters_reject_values_that_are_not_times(store, value):
    with pytest.raises(SearchQueryError):
        search_posts(store, f"added_since:{value}")


def test_added_sorts_order_by_first_save_in_the_listed_collections(store):
    assert ids(store, None, sort="added_earliest") == ["1", "2", "4", "3"]
    assert ids(store, None, sort="added_latest") == ["3", "4", "2", "1"]
    # In Bookmarks, post 1 counts from when it was bookmarked.
    assert ids(store, None, sort="added_latest", collections={"bookmark"}) == ["1", "2"]
    assert ids(store, "needle", sort="added_earliest", collections={"like"}) == ["1", "4", "3"]


def test_added_sort_pages_with_cursors(store):
    first = search_posts(store, None, sort="added_earliest", limit=2, cursor="")
    second = search_posts(store, None, sort="added_earliest", limit=2, cursor=first.next_cursor)
    assert [row["tweet_id"] for row in first.rows + second.rows] == ["1", "2", "4", "3"]
    assert second.next_cursor is None


def test_lang_filter_matches_the_saved_language(store):
    assert set(ids(store, "lang:en")) == {"1", "3"}
    assert set(ids(store, "lang:FR")) == {"2"}
    assert set(ids(store, "-lang:en")) == {"2", "4"}
    assert ids(store, "lang:de") == []
