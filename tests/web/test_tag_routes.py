from __future__ import annotations

import asyncio
import json
from collections.abc import Callable

import httpx
import pytest

from tweetnook.web.routes import tags as tag_routes


class TagStore:
    def __init__(self):
        self.calls: list[tuple] = []
        self.counts = [{"tag": "bird", "count": 3}]
        self.failure: Exception | None = None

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

    def get_tag_counts(self, **kwargs):
        self._call("get_tag_counts", kwargs)
        return self.counts


@pytest.mark.parametrize(
    ("method", "path", "json_body", "expected_call"),
    [
        ("delete", "/api/v1/tweets/t1/tags", None, ("delete_media_tag", "t1")),
        (
            "put",
            "/api/v1/tweets/t1/tags",
            {"tags": ["Bird", "Night sky"], "description": "Evening birds"},
            ("update_media_tags", "t1", ["Bird", "Night sky"], "Evening birds"),
        ),
        (
            "delete",
            "/api/v1/tags/Night%20Sky",
            None,
            ("delete_global_tag", "Night Sky"),
        ),
        (
            "post",
            "/api/v1/tags/merge",
            {"primary_tag": "Bird", "merge_tags": ["birds", "BIRDS"]},
            ("merge_global_tags", "Bird", ["birds", "BIRDS"]),
        ),
    ],
)
def test_tag_mutations_call_store_and_return_success(
    make_web_client,
    method: str,
    path: str,
    json_body: dict | None,
    expected_call: tuple,
) -> None:
    store = TagStore()
    client = make_web_client(tag_routes.router, store=store)

    request: Callable = getattr(client, method)
    response = request(path, json=json_body) if json_body is not None else request(path)

    assert response.status_code == 200
    expected: dict[str, object] = {"success": True}
    if method == "put":
        expected["media_tags"] = {"tags": ["Bird", "Night sky"], "description": "Evening birds"}
    assert response.json() == expected
    assert store.calls == [expected_call]


def test_autocomplete_forwards_query_and_returns_counts(make_web_client) -> None:
    store = TagStore()
    client = make_web_client(tag_routes.router, store=store)

    response = client.get("/api/v1/tags", params={"q": "bi"})

    assert response.status_code == 200
    assert response.json() == {"tags": [{"tag": "bird", "count": 3}]}
    assert store.calls == [("get_tag_counts", {"query": "bi", "limit": 50})]


def test_autocomplete_defaults_to_empty_query(make_web_client) -> None:
    store = TagStore()
    client = make_web_client(tag_routes.router, store=store)

    response = client.get("/api/v1/tags")

    assert response.status_code == 200
    assert store.calls == [("get_tag_counts", {"query": "", "limit": 50})]


def test_tag_stats_requests_all_counts(make_web_client) -> None:
    store = TagStore()
    client = make_web_client(tag_routes.router, store=store)

    response = client.get("/api/v1/tags?limit=0")

    assert response.status_code == 200
    assert response.json() == {"tags": [{"tag": "bird", "count": 3}]}
    assert store.calls == [("get_tag_counts", {"query": "", "limit": -1})]


@pytest.mark.parametrize(
    ("method", "path", "json_body"),
    [
        ("delete", "/api/v1/tweets/t1/tags", None),
        ("put", "/api/v1/tweets/t1/tags", {"tags": ["bird"]}),
        ("delete", "/api/v1/tags/bird", None),
        (
            "post",
            "/api/v1/tags/merge",
            {"primary_tag": "bird", "merge_tags": ["birds"]},
        ),
        ("get", "/api/v1/tags", None),
        ("get", "/api/v1/tags?limit=0", None),
    ],
)
def test_tag_store_failures_return_500_without_internals(
    make_web_client, method: str, path: str, json_body: dict | None
) -> None:
    store = TagStore()
    store.failure = RuntimeError("tag database unavailable")
    client = make_web_client(tag_routes.router, store=store, raise_server_exceptions=False)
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
        ("/api/v1/tweets/t1/tags", {}),
        ("/api/v1/tweets/t1/tags", {"tags": "bird"}),
        ("/api/v1/tags/merge", {"primary_tag": "bird"}),
        ("/api/v1/tags/merge", {"primary_tag": "bird", "merge_tags": "birds"}),
    ],
)
def test_tag_mutations_validate_request_shapes(make_web_client, path: str, body: dict) -> None:
    store = TagStore()
    client = make_web_client(tag_routes.router, store=store)
    method = client.put if path.endswith("/t1/tags") else client.post

    response = method(path, json=body)

    assert response.status_code == 422
    assert store.calls == []


def test_tag_routes_require_authentication(make_web_client) -> None:
    store = TagStore()
    client = make_web_client(tag_routes.router, store=store, password="secret")

    response = client.get("/api/v1/tags?limit=0")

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
    client = make_web_client(tag_routes.router, store=store)

    # ASGITransport decodes the path once, as a real server does. TestClient's
    # extra unquote would turn a literal "%2F" in a label into another slash.
    async def delete():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=client.app), base_url="http://test"
        ) as http:
            return await http.delete(f"/api/v1/tags/{encoded}")

    response = asyncio.run(delete())

    assert response.status_code == 200
    assert response.json() == {"success": True}
    assert store.calls == [("delete_global_tag", label)]


def test_slash_tag_deletion_reaches_real_archive(tmp_path, make_web_client):
    from tweetnook.storage import ArchiveStore

    store = ArchiveStore(tmp_path / "archive.db", create=True)
    try:
        store.update_media_tags("101", ["UI/UX", "Keep"], description="Saved note")
        store.update_media_tags("202", ["UI/UX"])
        client = make_web_client(tag_routes.router, store=store)

        response = client.delete("/api/v1/tags/UI%2FUX")

        assert response.status_code == 200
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
        store.update_media_tags("42", ["Old"], description="Saved description")
        client = make_web_client(tag_routes.router, store=store)
        response = client.put(
            "/api/v1/tweets/42/tags",
            json={"tags": [" Straße ", "STRASSE", "Σ", "ς", "École", "école"]},
        )
        expected = {"tags": ["Straße", "Σ", "École"], "description": "Saved description"}
        assert response.status_code == 200
        assert response.json() == {"success": True, "media_tags": expected}
        assert (
            json.loads(
                store.conn.execute(
                    "SELECT raw_json FROM archive WHERE row_key = 'media_tag:42'"
                ).fetchone()[0]
            )
            == expected
        )

        cleared = client.put("/api/v1/tweets/42/tags", json={"tags": [], "description": ""})
        assert cleared.status_code == 200
        assert cleared.json() == {"success": True, "media_tags": None}
    finally:
        store.close()


@pytest.mark.parametrize("global_delete", [False, True])
def test_removing_last_label_keeps_saved_description(tmp_path, make_web_client, global_delete):
    from tweetnook.storage import ArchiveStore

    store = ArchiveStore(tmp_path / "archive.db", create=True)
    try:
        store.update_media_tags("42", ["Only"], description="valuable description")
        client = make_web_client(tag_routes.router, store=store)
        response = (
            client.delete("/api/v1/tags/Only")
            if global_delete
            else client.put("/api/v1/tweets/42/tags", json={"tags": []})
        )
        assert response.status_code == 200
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
