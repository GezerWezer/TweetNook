from __future__ import annotations

import base64
import hashlib
import json
import threading
from typing import Any

import pytest

fastapi = pytest.importorskip("fastapi")
from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from tests.tweets_api.conftest import ListingStore, _api_client, _decoded  # noqa: E402
from tweetnook.storage.backend import ArchiveStore  # noqa: E402
from tweetnook.storage.conversations import ConversationsMixin  # noqa: E402
from tweetnook.storage.presentation import PresentationMixin  # noqa: E402
from tweetnook.web.deps import get_store, server_state  # noqa: E402
from tweetnook.web.routes.tweets import (  # noqa: E402
    api_tweet_quotes,
    router,
)


class QuotesConnection:
    def __init__(self) -> None:
        self.call: tuple[str, tuple[str, ...]] | None = None

    def execute(self, sql: str, params: tuple[str, ...]):
        self.call = (sql, params)
        return self

    def fetchone(self) -> tuple[int]:
        return (3,)


class QuotesStore(ConversationsMixin, PresentationMixin):
    def attach_caption_metadata(self, media):
        for row in media:
            if row.get("media_type") == "video":
                row["captions"] = [{"language": "en", "auto": True}]

    def note_observations(self, tweet_ids):
        return {}

    def saved_tags(self, tweet_ids):
        return {}

    def __init__(self) -> None:
        self.conn = QuotesConnection()
        self.query: dict[str, Any] | None = None

    def _query(self, expr: str, params=(), **kwargs: Any) -> list[dict[str, Any]]:
        self.query = {"expr": expr, "params": tuple(params), **kwargs}
        return [{"tweet_id": "q3"}, {"tweet_id": "q2"}]

    def fetch_tweets_by_ids(
        self,
        ids: list[str],
        *,
        include_objects: bool = False,
        include_urls: bool = True,
        parse_raw_json: bool = True,
        include_memberships: bool = False,
    ) -> list[dict[str, Any]]:
        assert include_objects
        assert not include_urls
        assert not parse_raw_json
        assert include_memberships
        return [{"tweet_id": value, "memberships": []} for value in ids]

    def _rows_for_values(
        self,
        _record_type: str,
        _field: str,
        _values: list[str],
        *,
        columns: list[str] | None = None,
        where: dict[str, tuple[str, ...]] | None = None,
    ) -> list[dict[str, Any]]:
        return []


def test_api_tweet_quotes_parameterizes_count_and_pages_distinct_ids_by_cursor():
    store = QuotesStore()
    payload = "target' OR 1=1 --"

    result = _decoded(api_tweet_quotes(payload, limit=1, store=store, _auth=True))

    # One row more than the page was asked for, so a cursor continues after the last kept.
    assert [tweet["tweet_id"] for tweet in result["tweets"]] == ["q3"]
    assert all(tweet["availability"]["state"] == "incomplete" for tweet in result["tweets"])
    assert result["total"] == 3
    assert result["next_cursor"]
    changed = _api_client(store).get(
        "/api/v1/tweets/99/quotes", params={"cursor": result["next_cursor"]}
    )
    assert changed.status_code == 400
    assert changed.json()["detail"]["code"] == "invalid_cursor"
    assert store.conn.call is not None
    sql, params = store.conn.call
    assert payload not in sql
    assert params == (payload,)
    assert "INDEXED BY idx_archive_target_tweet_id" in sql
    assert store.query is not None
    assert payload not in store.query["expr"]
    assert store.query["params"] == (payload,)
    assert store.query["cols"] == ["DISTINCT tweet_id"]
    assert store.query["limit"] == 2
    assert store.query["indexed_by"] == "idx_archive_target_tweet_id"

    store.conn.call = None
    later = _decoded(
        api_tweet_quotes(payload, limit=5, cursor=result["next_cursor"], store=store, _auth=True)
    )
    assert "tweet_id < ?" in store.query["expr"]
    assert store.query["params"] == (payload, "q3")
    assert later["next_cursor"] is None
    # Continuation pages skip the count.
    assert later["total"] is None
    assert store.conn.call is None


def test_search_count_endpoint_uses_pooled_private_reader_closed_with_the_store(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store._merge_records(
        [
            store._record(
                row_key=f"tweet:bookmark::{i}",
                record_type="tweet",
                tweet_id=str(i),
                collection_type="bookmark",
                text="gif",
                raw_json=json.dumps({"legacy": {"in_reply_to_status_id_str": "100"}}),
            )
            for i in range(1, 25)
        ]
    )
    readers = []
    closed = []
    open_reader = store.open_reader

    def reader():
        result = open_reader()
        readers.append(result)
        close = result.close

        def record_close():
            closed.append(result)
            close()

        result.close = record_close
        return result

    store.open_reader = reader
    client = _api_client(store)
    listing = client.get("/api/v1/tweets", params={"q": "gif is:reply"}).json()
    assert listing["total"] is None
    assert listing["next_cursor"]
    assert listing["highlight_terms"] == ["gif"]
    response = client.get(
        "/api/v1/tweets/count", params={"q": "gif is:reply", "collection": "bookmarks"}
    )
    assert response.status_code == 200
    assert response.json() == {"total": 24}
    assert readers
    assert all(reader is not store and reader._read_only for reader in readers)
    assert client.get("/api/v1/tweets/count?q=is:invalid").status_code == 400
    # Readers stay open between requests and close with the store.
    assert closed == []
    store.close()
    assert closed == readers


def test_pooled_reader_is_reused_per_thread_and_closed_with_the_store(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    first = store.pooled_reader()
    assert first is not store and first._read_only
    assert store.pooled_reader() is first
    other: list[ArchiveStore] = []
    thread = threading.Thread(target=lambda: other.append(store.pooled_reader()))
    thread.start()
    thread.join()
    assert other[0] is not first
    store.close()
    assert first._closed and other[0]._closed


@pytest.mark.parametrize(
    "url",
    [
        "/api/v1/tweets?limit=0",
        "/api/v1/tweets?limit=101",
        "/api/v1/tweets?random_seed=-1",
        "/api/v1/tweets?random_seed=2147483648",
        "/api/v1/tweets/1/quotes?limit=0",
        "/api/v1/tweets/1/quotes?limit=101",
    ],
)
def test_api_query_validation_rejects_out_of_bounds_pagination(url: str):
    response = _api_client(ListingStore([])).get(url)
    assert response.status_code == 422


def _token(value: Any) -> str:
    return base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip("=")


# A quotes cursor names the post whose quotes it lists and the last quoting post's ID.
@pytest.mark.parametrize(
    ("cursor", "status"),
    [
        ("bad!", 400),
        (_token(["a", "b"]), 400),
        (_token(["quotes", "2", "5"]), 400),
        (_token(["quotes", "1", 1]), 400),
        (_token(["quotes", "1", "5"]), 200),
    ],
    ids=["not base64", "not a cursor", "another post", "a number for an ID", "its own"],
)
def test_quotes_reject_cursors_they_did_not_issue(tmp_path, cursor: str, status: int):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    try:
        response = _api_client(store).get(f"/api/v1/tweets/1/quotes?cursor={cursor}")
        assert response.status_code == status
    finally:
        store.close()


def test_authors_search_endpoint_forwards_query_and_limit():
    calls = []

    class AuthorStore:
        def search_authors(self, query: str, *, limit: int, username: str):
            calls.append((query, limit, username))
            return [{"id": "1", "username": "alice", "display_name": "Alice"}]

    client = _api_client(AuthorStore())
    response = client.get("/api/v1/authors?q=ali")
    assert response.status_code == 200
    assert response.json()["authors"][0]["username"] == "alice"
    client.get("/api/v1/authors?username=alice&limit=50")
    assert calls == [("ali", 10, ""), ("", 50, "alice")]


def _profile_raw(user: object) -> str:
    return json.dumps({"core": {"user_results": {"result": user}}})


def test_author_profile_returns_distinct_captures_by_fetch_time(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    old_profile = {
        "rest_id": "42",
        "legacy": {
            "name": "Alice",
            "screen_name": "alice",
            "description": "Old bio",
            "followers_count": 10,
            "friends_count": 5,
        },
    }
    # Newer GraphQL responses move name and handle into `core`.
    new_profile = {
        "rest_id": "42",
        "is_blue_verified": True,
        "core": {"name": "Alice Renamed", "screen_name": "alice"},
        "legacy": {"description": "New bio", "followers_count": 20, "friends_count": 6},
    }

    # The same profile state fetched later, once X had marked the account a business.
    business_profile = {**new_profile, "verification": {"verified_type": "Business"}}

    def record(row_key, month, user, *, record_type="tweet", author_id="42", created=0):
        return store._record(
            row_key=row_key,
            record_type=record_type,
            tweet_id=row_key.rsplit(":", 1)[-1],
            author_id=author_id,
            author_username="Alice" if author_id == "42" else "bob",
            created_at_ts=created,
            last_seen_at=f"2026-{month:02d}-01T00:00:00Z",
            raw_json=user if isinstance(user, str) else _profile_raw(user),
        )

    store._merge_records(
        [
            # The newest tweet was fetched first, so it carries the older profile.
            record("tweet:like::new", 1, old_profile, created=2),
            record("tweet_object:old", 6, business_profile, record_type="tweet_object", created=1),
            record("tweet:bookmark::old", 3, new_profile, created=1),
            # Captures without profile details or with unusable JSON are skipped.
            record("tweet:like::import", 7, {"rest_id": "42"}),
            record("tweet:like::scalar", 8, ["unavailable"]),
            record("tweet:like::broken", 9, "{not json"),
            record("tweet:like::other", 10, new_profile, author_id="99"),
        ]
    )
    client = _api_client(store)
    try:
        expected = [
            {
                "display_name": "Alice Renamed",
                "username": "alice",
                "description": "New bio",
                "followers_count": 20,
                "following_count": 6,
                "verified_type": "business",
                "fetched_at": "2026-06-01T00:00:00Z",
            },
            {
                "display_name": "Alice",
                "username": "alice",
                "description": "Old bio",
                "followers_count": 10,
                "following_count": 5,
                "verified_type": None,
                "fetched_at": "2026-01-01T00:00:00Z",
            },
        ]
        response = client.get("/api/v1/authors/42")
        assert response.status_code == 200
        # The handle and name come from the newest capture, the one without profile details.
        assert response.json() == {
            "id": "42",
            "username": "Alice",
            "display_name": None,
            "snapshots": expected,
            "snapshots_truncated": False,
        }

        by_handle = client.get("/api/v1/authors?username=@ALICE").json()["authors"]
        assert [author["id"] for author in by_handle] == ["42"]

        limited = client.get("/api/v1/authors/42?limit=1")
        assert limited.json()["snapshots"] == expected[:1]
        assert limited.json()["snapshots_truncated"] is True
        unknown = client.get("/api/v1/authors/7")
        assert unknown.status_code == 404
        assert client.get("/api/v1/authors?username=nobody").json() == {"authors": []}
        assert client.get("/api/v1/authors/42?limit=0").status_code == 422
        assert store.author_profile_snapshots("42' OR 1=1 --") == []
        assert client.get("/api/v1/authors/42' OR 1=1 --").status_code == 404
    finally:
        store.close()


@pytest.mark.parametrize(
    "url",
    [
        "/api/v1/tweets",
        "/api/v1/tweets/1",
        "/api/v1/tweets/1/thread",
        "/api/v1/tweets/1/quotes",
        "/api/v1/authors",
        "/api/v1/authors/42",
    ],
)
def test_tweet_routes_require_authentication(url: str):
    previous_state = dict(server_state)
    server_state.clear()
    server_state["password_hash"] = hashlib.sha256(b"secret").hexdigest()
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_store] = lambda: ListingStore([])
    try:
        with TestClient(app) as client:
            response = client.get(url)
            # The web password is the browser's login, not the API's.
            with_password = client.get(url, auth=("", "secret"))
    finally:
        server_state.clear()
        server_state.update(previous_state)

    for refused in (response, with_password):
        assert refused.status_code == 401
        assert refused.headers["www-authenticate"] == "Bearer"


def test_api_hide_and_unhide_tweet_controls_list_membership_and_flag(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store._merge_records(
        [
            store._record(
                row_key=f"tweet:bookmark::{tweet_id}",
                record_type="tweet",
                tweet_id=tweet_id,
                collection_type="bookmark",
                text=f"tweet {tweet_id}",
                created_at_ts=int(tweet_id),
                sort_index=tweet_id,
                raw_json=json.dumps({"legacy": {}}),
            )
            for tweet_id in ("1", "2")
        ]
    )
    client = _api_client(store)

    assert client.put("/api/v1/tweets/2/hidden").json() == {"hidden": True}
    listed = client.get("/api/v1/tweets").json()
    hidden = client.get("/api/v1/tweets", params={"q": "is:hidden"}).json()
    assert [(tweet["tweet_id"], tweet["hidden"]) for tweet in listed["tweets"]] == [("1", False)]
    assert listed["total"] == 1
    assert [(tweet["tweet_id"], tweet["hidden"]) for tweet in hidden["tweets"]] == [("2", True)]
    assert client.get("/api/v1/tweets/2/thread").json()["main"]["hidden"] is True

    assert client.delete("/api/v1/tweets/2/hidden").json() == {"hidden": False}
    assert [tweet["tweet_id"] for tweet in client.get("/api/v1/tweets").json()["tweets"]] == [
        "2",
        "1",
    ]
    assert client.get("/api/v1/tweets/2/thread").json()["main"]["hidden"] is False
    store.close()
