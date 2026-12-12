from __future__ import annotations

import asyncio
import json
from collections.abc import Callable

import httpx
import pytest

from tests.conftest import make_tweet_result
from tweetnook.core.timeline_parsing import TimelineTweet
from tweetnook.web.routes import tags as tag_routes


def _save_post(store, tweet_id: str) -> None:
    store.persist_page(
        operation="Bookmarks",
        collection_type="bookmark",
        cursor_in=None,
        cursor_out=None,
        http_status=200,
        raw_json={},
        tweets=[
            TimelineTweet(
                tweet_id=tweet_id,
                text="saved",
                author_id="100",
                author_username="user100",
                author_display_name="User 100",
                created_at="Sat Mar 14 00:00:00 +0000 2026",
                sort_index=tweet_id,
                raw_json=make_tweet_result(tweet_id, "saved"),
            )
        ],
        last_head_tweet_id=tweet_id,
        backfill_cursor=None,
        backfill_incomplete=False,
    )


class TagStore:
    def __init__(self):
        self.calls: list[tuple] = []
        self.counts = [{"tag": "bird", "count": 3}]
        self.failure: Exception | None = None

    def knows_tweet(self, tweet_id):
        return tweet_id == "t1"

    def _call(self, *args):
        if self.failure:
            raise self.failure
        self.calls.append(args)

    def delete_media_tag(self, tweet_id):
        self._call("delete_media_tag", tweet_id)

    def update_media_tags(self, tweet_id, tags, *, description=None):
        self._call("update_media_tags", tweet_id, tags, description)
        return {"tags": ["Bird", "Night sky"], "description": "Evening birds"}

    def delete_global_tag(self, tag):
        self._call("delete_global_tag", tag)

    def merge_global_tags(self, primary_tag, merge_tags):
        self._call("merge_global_tags", primary_tag, merge_tags)

    def tag_count(self, tag):
        self._call("tag_count", tag)
        return {"tag": "bird", "count": 4}

    def get_tag_counts(self, **kwargs):
        self._call("get_tag_counts", kwargs)
        return self.counts


@pytest.mark.parametrize(
    ("method", "path", "json_body", "expected_calls", "expected"),
    [
        ("delete", "/api/v1/tweets/t1/tags", None, [("delete_media_tag", "t1")], None),
        (
            "put",
            "/api/v1/tweets/t1/tags",
            {"tags": ["Bird", "Night sky"], "description": "Evening birds"},
            [("update_media_tags", "t1", ["Bird", "Night sky"], "Evening birds")],
            {"tags": {"tags": ["Bird", "Night sky"], "description": "Evening birds"}},
        ),
        (
            "delete",
            "/api/tags/Night%20Sky",
            None,
            [("delete_global_tag", "Night Sky")],
            None,
        ),
        (
            "post",
            "/api/tags/merge",
            {"primary_tag": "Bird", "merge_tags": ["birds", "birdie"]},
            [("merge_global_tags", "Bird", ["birds", "birdie"]), ("tag_count", "Bird")],
            {"tag": "bird", "count": 4},
        ),
    ],
)
def test_tag_mutations_call_store_and_return_the_new_state(
    make_web_client,
    method: str,
    path: str,
    json_body: dict | None,
    expected_calls: list[tuple],
    expected: dict | None,
) -> None:
    store = TagStore()
    client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)

    request: Callable = getattr(client, method)
    response = request(path, json=json_body) if json_body is not None else request(path)

    # Deletes leave nothing to describe; the others answer with what was saved.
    if expected is None:
        assert response.status_code == 204
        assert response.content == b""
    else:
        assert response.status_code == 200
        assert response.json() == expected
    assert store.calls == expected_calls


@pytest.mark.parametrize("method", ["put", "delete"])
def test_tag_writes_to_a_post_the_archive_lacks_are_404s(make_web_client, method) -> None:
    store = TagStore()
    client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)

    request: Callable = getattr(client, method)
    response = request(
        "/api/v1/tweets/t2/tags", **({"json": {"tags": []}} if method == "put" else {})
    )

    assert response.status_code == 404
    assert store.calls == []


def test_merge_rejects_a_blank_primary_tag(make_web_client) -> None:
    store = TagStore()
    client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)

    response = client.post("/api/tags/merge", json={"primary_tag": "  ", "merge_tags": ["a"]})

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "invalid_request"
    assert response.json()["detail"]["errors"][0]["loc"] == ["body", "primary_tag"]
    assert store.calls == []


def test_tag_list_forwards_query_and_returns_counts(make_web_client) -> None:
    store = TagStore()
    client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)

    response = client.get("/api/v1/tags", params={"q": "bi"})

    assert response.status_code == 200
    assert response.json() == {"tags": [{"tag": "bird", "count": 3}], "next_cursor": None}
    # One more than a page, to tell whether another follows.
    assert store.calls == [("get_tag_counts", {"query": "bi", "limit": 51, "after": None})]


def test_tag_list_defaults_to_empty_query(make_web_client) -> None:
    store = TagStore()
    client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)

    response = client.get("/api/v1/tags")

    assert response.status_code == 200
    assert store.calls == [("get_tag_counts", {"query": "", "limit": 51, "after": None})]


@pytest.mark.parametrize("url", ["/api/v1/tags?limit=0", "/api/v1/tags?limit=1001"])
def test_tag_list_limit_is_bounded(make_web_client, url) -> None:
    store = TagStore()
    response = make_web_client([tag_routes.router, tag_routes.internal_router], store=store).get(
        url
    )

    assert response.status_code == 422
    assert store.calls == []


# Not base64; a one-value list; a (tag, count) pair in the wrong order.
@pytest.mark.parametrize("cursor", ["not-base64!", "WzFd", "WyJ4IiwgMV0"])
def test_tag_list_rejects_cursors_it_did_not_issue(make_web_client, cursor) -> None:
    store = TagStore()
    client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)

    response = client.get("/api/v1/tags", params={"cursor": cursor})

    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "invalid_cursor"
    assert store.calls == []


def test_tag_list_walks_every_tag_by_cursor_on_a_real_archive(tmp_path, make_web_client):
    from tweetnook.storage import ArchiveStore

    store = ArchiveStore(tmp_path / "archive.db", create=True)
    try:
        # Counts: sky 3, then four tags with 2 (ties in descending key order), then zed 1.
        tagged = {
            "1": ["Sky", "Bird", "apple", "Cat"],
            "2": ["sky", "bird", "Apple", "dog"],
            "3": ["SKY", "Cat", "Dog", "Zed"],
        }
        for tweet_id, tags in tagged.items():
            store.update_media_tags(tweet_id, tags)
        client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)

        pages, cursor = [], None
        while True:
            params = {"limit": 2, **({"cursor": cursor} if cursor else {})}
            body = client.get("/api/v1/tags", params=params).json()
            pages.append([(item["tag"].casefold(), item["count"]) for item in body["tags"]])
            cursor = body["next_cursor"]
            if cursor is None:
                break

        assert pages == [
            [("sky", 3), ("dog", 2)],
            [("cat", 2), ("bird", 2)],
            [("apple", 2), ("zed", 1)],
        ]
        # A walk with a query keeps to its matches.
        first = client.get("/api/v1/tags", params={"q": "a", "limit": 1}).json()
        rest = client.get(
            "/api/v1/tags", params={"q": "a", "limit": 5, "cursor": first["next_cursor"]}
        ).json()
        assert [item["tag"].casefold() for item in first["tags"] + rest["tags"]] == [
            "cat",
            "apple",
        ]
        assert rest["next_cursor"] is None
        changed = client.get("/api/v1/tags", params={"q": "b", "cursor": first["next_cursor"]})
        assert changed.status_code == 400
        assert changed.json()["detail"]["code"] == "invalid_cursor"
    finally:
        store.close()


def test_merge_answers_with_the_primary_tags_new_count(tmp_path, make_web_client):
    from tweetnook.storage import ArchiveStore

    store = ArchiveStore(tmp_path / "archive.db", create=True)
    try:
        store.update_media_tags("1", ["bird"])
        store.update_media_tags("2", ["Birds"])
        store.update_media_tags("3", ["BIRD", "birdie"])
        client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)

        response = client.post(
            "/api/tags/merge", json={"primary_tag": "Bird", "merge_tags": ["birds", "birdie"]}
        )

        # Each post keeps its own spelling of the primary tag; the list shows one of them.
        assert response.status_code == 200
        assert response.json() == {"tag": "BIRD", "count": 3}
        assert store.get_tag_counts(limit=-1) == [{"tag": "BIRD", "count": 3}]
        unused = client.post("/api/tags/merge", json={"primary_tag": " Unused ", "merge_tags": []})
        assert unused.status_code == 422
        assert store.get_tag_counts(limit=-1) == [{"tag": "BIRD", "count": 3}]
    finally:
        store.close()


@pytest.mark.parametrize(
    ("method", "path", "json_body"),
    [
        ("delete", "/api/v1/tweets/t1/tags", None),
        ("put", "/api/v1/tweets/t1/tags", {"tags": ["bird"]}),
        ("delete", "/api/tags/bird", None),
        (
            "post",
            "/api/tags/merge",
            {"primary_tag": "bird", "merge_tags": ["birds"]},
        ),
        ("get", "/api/v1/tags", None),
    ],
)
def test_tag_store_failures_return_500_without_internals(
    make_web_client, method: str, path: str, json_body: dict | None
) -> None:
    store = TagStore()
    store.failure = RuntimeError("tag database unavailable")
    client = make_web_client(
        [tag_routes.router, tag_routes.internal_router], store=store, raise_server_exceptions=False
    )
    request: Callable = getattr(client, method)

    response = request(path, json=json_body) if json_body is not None else request(path)

    assert response.status_code == 500
    assert response.json() == {
        "detail": {"code": "internal_error", "message": "The server failed to handle the request."}
    }
    assert "tag database unavailable" not in response.text


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/api/v1/tweets/t1/tags", {"tags": [], "descripton": "oops"}),
        ("/api/tags/merge", {"primary_tag": "bird", "merge_tags": [" Bird "]}),
        ("/api/tags/merge", {"primary_tag": "bird", "merge_tags": ["birds", "BIRDS"]}),
        ("/api/tags/merge", {"primary_tag": "bird", "merge_tags": [" "]}),
        ("/api/tags/merge", {"primary_tag": "bird", "merge_tags": ["birds"], "x": 1}),
        ("/api/v1/tweets/t1/tags", {}),
        ("/api/v1/tweets/t1/tags", {"tags": "bird"}),
        ("/api/tags/merge", {"primary_tag": "bird"}),
        ("/api/tags/merge", {"primary_tag": "bird", "merge_tags": "birds"}),
    ],
)
def test_tag_mutations_validate_request_shapes(make_web_client, path: str, body: dict) -> None:
    store = TagStore()
    client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)
    method = client.put if path.endswith("/t1/tags") else client.post

    response = method(path, json=body)

    assert response.status_code == 422
    assert store.calls == []


def test_tag_routes_require_authentication(make_web_client) -> None:
    store = TagStore()
    client = make_web_client(
        [tag_routes.router, tag_routes.internal_router], store=store, password="secret"
    )

    response = client.get("/api/v1/tags")

    assert response.status_code == 401
    assert store.calls == []


@pytest.mark.parametrize(
    ("encoded", "label"),
    [
        ("UI%2FUX", "UI/UX"),
        ("%2Fleading", "/leading"),
        ("trailing%2F", "trailing/"),
        ("one%2F%2Ftwo", "one//two"),
        ("100%25%2Ftag", "100%/tag"),
        ("%3F%23%2F", "?#/"),
        ("literal%252F%2Fslash", "literal%2F/slash"),
    ],
)
def test_global_delete_accepts_encoded_slashes_exactly_once(make_web_client, encoded, label):
    store = TagStore()
    client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)

    # ASGITransport decodes the path once, as a real server does. TestClient's
    # extra unquote would turn a literal "%2F" in a label into another slash.
    async def delete():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=client.app), base_url="http://test"
        ) as http:
            return await http.delete(f"/api/tags/{encoded}")

    response = asyncio.run(delete())

    assert response.status_code == 204
    assert store.calls == [("delete_global_tag", label)]


def test_slash_tag_deletion_reaches_real_archive(tmp_path, make_web_client):
    from tweetnook.storage import ArchiveStore

    store = ArchiveStore(tmp_path / "archive.db", create=True)
    try:
        store.update_media_tags("101", ["UI/UX", "Keep"], description="Saved note")
        store.update_media_tags("202", ["UI/UX"])
        client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)

        response = client.delete("/api/tags/UI%2FUX")

        assert response.status_code == 204
        assert store.get_tag_counts(limit=-1) == [{"tag": "Keep", "count": 1}]
        saved = store.conn.execute(
            "SELECT raw_json FROM archive WHERE row_key='media_tag:101'"
        ).fetchone()[0]
        assert json.loads(saved) == {"tags": ["Keep"], "description": "Saved note"}
        assert (
            store.conn.execute("SELECT 1 FROM archive WHERE row_key='media_tag:202'").fetchone()
            is None
        )
    finally:
        store.close()


def test_tag_update_returns_saved_unicode_identity_and_description(tmp_path, make_web_client):
    from tweetnook.storage import ArchiveStore

    store = ArchiveStore(tmp_path / "archive.db", create=True)
    try:
        _save_post(store, "42")
        store.update_media_tags("42", ["Old"], description="Saved description")
        client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)
        response = client.put(
            "/api/v1/tweets/42/tags",
            json={"tags": [" Straße ", "STRASSE", "Σ", "ς", "École", "école"]},
        )
        expected = {"tags": ["Straße", "Σ", "École"], "description": "Saved description"}
        assert response.status_code == 200
        assert response.json() == {"tags": expected}
        assert (
            json.loads(
                store.conn.execute(
                    "SELECT raw_json FROM archive WHERE row_key = 'media_tag:42'"
                ).fetchone()[0]
            )
            == expected
        )

        # An explicit null clears the description as an empty string does; omitting keeps it.
        nulled = client.put("/api/v1/tweets/42/tags", json={"tags": ["Kept"], "description": None})
        assert nulled.json() == {"tags": {"tags": ["Kept"], "description": ""}}
        store.update_media_tags("42", ["Kept"], description="Again")
        kept = client.put("/api/v1/tweets/42/tags", json={"tags": ["Kept"]})
        assert kept.json() == {"tags": {"tags": ["Kept"], "description": "Again"}}

        cleared = client.put("/api/v1/tweets/42/tags", json={"tags": [], "description": ""})
        assert cleared.status_code == 200
        assert cleared.json() == {"tags": None}
    finally:
        store.close()


@pytest.mark.parametrize("global_delete", [False, True])
def test_removing_last_label_keeps_saved_description(tmp_path, make_web_client, global_delete):
    from tweetnook.storage import ArchiveStore

    store = ArchiveStore(tmp_path / "archive.db", create=True)
    try:
        _save_post(store, "42")
        store.update_media_tags("42", ["Only"], description="valuable description")
        client = make_web_client([tag_routes.router, tag_routes.internal_router], store=store)
        response = (
            client.delete("/api/tags/Only")
            if global_delete
            else client.put("/api/v1/tweets/42/tags", json={"tags": []})
        )
        assert response.status_code == (204 if global_delete else 200)
        assert (
            store.conn.execute(
                "SELECT raw_json FROM archive WHERE row_key='media_tag:42'"
            ).fetchone()[0]
            == '{"description": "valuable description", "tags": []}'
        )
        assert (
            client.put("/api/v1/tweets/42/tags", json={"tags": [], "description": ""}).status_code
            == 200
        )
        assert (
            store.conn.execute("SELECT 1 FROM archive WHERE row_key='media_tag:42'").fetchone()
            is None
        )
    finally:
        store.close()
