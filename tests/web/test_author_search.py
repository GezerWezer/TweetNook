import pytest

from tweetnook.storage import ArchiveStore
from tweetnook.web.routes import tweets


def _store(tmp_path, authors):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store.merge_rows(
        [
            {
                "row_key": f"tweet:bookmark::{index}",
                "record_type": "tweet",
                "collection_type": "bookmark",
                "tweet_id": str(index),
                "author_id": author_id,
                "author_username": handle,
                "author_display_name": name,
                "created_at_ts": timestamp,
                "raw_json": "{}",
                "text": "Synthetic author example",
            }
            for index, (author_id, handle, name, timestamp) in enumerate(authors, 1)
        ]
    )
    return store


def test_exact_and_prefix_handles_rank_before_substrings_and_limit(tmp_path, make_web_client):
    authors = [(f"id{i}", f"Asam{i}", f"Person {i}", i) for i in range(10)]
    authors += [("exact", "sam", "Sam", 20), ("prefix", "sammy", "Sammy", 21)]
    store = _store(tmp_path, authors)
    try:
        assert [row["username"] for row in store.search_authors("sam", limit=3)] == [
            "sam",
            "sammy",
            "Asam0",
        ]
        response = make_web_client(tweets.router, store=store).get("/api/v1/authors?q=@SAM")
        assert response.status_code == 200
        assert response.json()["authors"][0] == {
            "id": "exact",
            "username": "sam",
            "display_name": "Sam",
        }
    finally:
        store.close()


@pytest.mark.parametrize("query", ["a_b", "100%", "slash\\name"])
def test_author_queries_treat_like_wildcards_and_escape_characters_literally(tmp_path, query):
    store = _store(
        tmp_path,
        [
            ("exact", "a_b", "100% slash\\name", 1),
            ("other", "aXb", "1000 slashXname", 2),
        ],
    )
    try:
        assert store.search_authors(query) == [
            {"id": "exact", "username": "a_b", "display_name": "100% slash\\name"}
        ]
    finally:
        store.close()


def test_reused_handle_identity_and_display_name_come_from_the_latest_owner(tmp_path):
    store = _store(
        tmp_path,
        [
            ("100", "Reused", "Z Old owner", 1),
            ("200", "reused", "A New owner", 2),
        ],
    )
    try:
        assert store.search_authors(username="@REUSED") == [
            {"id": "200", "username": "reused", "display_name": "A New owner"}
        ]
        assert store.search_authors("reused") == [
            {"id": "200", "username": "reused", "display_name": "A New owner"}
        ]
        assert store.search_authors("Old owner") == []
    finally:
        store.close()


def test_username_lists_only_the_exact_handle_and_combines_with_q(tmp_path, make_web_client):
    store = _store(
        tmp_path,
        [("1", "sam", "Sam Smith", 1), ("2", "sammy", "Sammy", 2), ("3", "Asam", "Sam A", 3)],
    )
    try:
        client = make_web_client(tweets.router, store=store)

        def ids(**params):
            response = client.get("/api/v1/authors", params=params)
            assert response.status_code == 200
            return [author["id"] for author in response.json()["authors"]]

        assert ids(username="SAM") == ["1"]
        assert ids(username="@sam", q="smith") == ["1"]
        assert ids(username="sam", q="sammy") == []
        assert ids(username="sa") == []
        assert ids() == []
        assert ids(q="sam", limit=2) == ["1", "2"]
        assert client.get("/api/v1/authors", params={"q": "sam", "limit": 51}).status_code == 422
        assert client.get("/api/v1/authors", params={"q": "sam", "limit": 0}).status_code == 422
    finally:
        store.close()
