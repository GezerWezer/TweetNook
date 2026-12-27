"""The public API's contract: the committed OpenAPI document, and responses that match it."""

from __future__ import annotations

import copy
import json
import os
import re
from pathlib import Path
from typing import Any

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from pydantic import BaseModel, ValidationError

from tests.conftest import make_tweet_result
from tweetnook.config import AppConfig, ensure_paths, resolve_paths
from tweetnook.core.timeline_parsing import TimelineTweet
from tweetnook.jobs.activity_history import mark_run_process_result, new_run_id, reserve_run
from tweetnook.storage.backend import ArchiveStore
from tweetnook.web import card_cache, server
from tweetnook.web.deps import get_store, server_state
from tweetnook.web.notices import NoticeStore
from tweetnook.web.schemas import archive as archive_models
from tweetnook.web.schemas import posts as post_models
from tweetnook.web.schemas.common import ApiModel, ErrorResponse
from tweetnook.web.stats_cache import web_stats_cache

ROOT = Path(__file__).resolve().parents[2]
SNAPSHOT = ROOT / "docs" / "openapi-v1.json"
API_INDEX = ROOT / "docs" / "development" / "search-and-web-api.md"
_DOCS_ONLY = {"description", "title", "summary", "examples"}


def _shape(schema: Any) -> Any:
    """A schema without the wording, which can change without affecting clients."""
    if isinstance(schema, dict):
        return {
            key: {name: _shape(item) for name, item in value.items()}
            if key in {"properties", "headers", "content"}
            else _shape(value)
            for key, value in schema.items()
            if key not in _DOCS_ONLY
        }
    if isinstance(schema, list):
        return [_shape(item) for item in schema]
    return schema


def _widens(old: Any, new: Any) -> bool:
    """Whether ``new`` accepts every value ``old`` did: the same schema, except that a list of
    allowed values may grow. Widening an input is additive; for an output it isn't."""
    if isinstance(old, dict) and isinstance(new, dict):
        if old.keys() != new.keys():
            return False
        for key, value in old.items():
            if key == "enum":
                if not set(value) <= set(new[key]):
                    return False
            elif not _widens(value, new[key]):
                return False
        return True
    if isinstance(old, list) and isinstance(new, list):
        return len(old) == len(new) and all(_widens(a, b) for a, b in zip(old, new, strict=True))
    return old == new


def _request_schemas(document: dict[str, Any]) -> set[str]:
    names = set()
    for operations in document["paths"].values():
        for operation in operations.values():
            for media in operation.get("requestBody", {}).get("content", {}).values():
                if ref := media.get("schema", {}).get("$ref"):
                    names.add(ref.rsplit("/", 1)[-1])
    return names


def _schema_constraints(schema: dict[str, Any]) -> Any:
    return _shape(
        {key: value for key, value in schema.items() if key not in {"properties", "required"}}
    )


def breaking_changes(old: dict[str, Any], new: dict[str, Any]) -> list[str]:
    """What in ``new`` would break a client written against ``old``."""
    problems = []
    for scheme, definition in old["components"].get("securitySchemes", {}).items():
        if _shape(new["components"].get("securitySchemes", {}).get(scheme)) != _shape(definition):
            problems.append(f"security scheme {scheme} changed")
    for path, operations in old["paths"].items():
        for method, operation in operations.items():
            where = f"{method.upper()} {path}"
            current = new["paths"].get(path, {}).get(method)
            if current is None:
                problems.append(f"{where} was removed")
                continue
            if operation.get("operationId") != current.get("operationId"):
                problems.append(f"{where}: operationId changed")
            if operation.get("security", old.get("security")) != current.get(
                "security", new.get("security")
            ):
                problems.append(f"{where}: authentication changed")
            body = current.get("requestBody", {})
            if "requestBody" in operation:
                if not _widens(_shape(operation["requestBody"]), _shape(body)):
                    problems.append(f"{where}: request body changed")
            elif body.get("required"):
                problems.append(f"{where}: new required request body")
            before = {(p["in"], p["name"]): p for p in operation.get("parameters", [])}
            after = {(p["in"], p["name"]): p for p in current.get("parameters", [])}
            for key in before.keys() - after.keys():
                problems.append(f"{where}: parameter {key[1]} was removed")
            for key, parameter in after.items():
                if key not in before and parameter.get("required"):
                    problems.append(f"{where}: new required parameter {key[1]}")
                elif key in before and not _widens(_shape(before[key]), _shape(parameter)):
                    problems.append(f"{where}: parameter {key[1]} changed")
            for status in operation["responses"].keys() | current["responses"].keys():
                if _shape(operation["responses"].get(status)) != _shape(
                    current["responses"].get(status)
                ):
                    problems.append(f"{where}: its {status} response changed")
    requests = _request_schemas(old)
    new_schemas = new["components"]["schemas"]
    for name, schema in old["components"]["schemas"].items():
        current = new_schemas.get(name)
        if current is None:
            problems.append(f"schema {name} was removed")
            continue
        # Named enum and union components have no properties to iterate over.
        if _schema_constraints(schema) != _schema_constraints(current):
            problems.append(f"schema {name} changed constraints")
        for field, definition in schema.get("properties", {}).items():
            if field not in current.get("properties", {}):
                problems.append(f"{name}.{field} was removed")
            elif _shape(definition) != _shape(current["properties"][field]):
                problems.append(f"{name}.{field} changed type")
        if name in requests:
            for field in set(current.get("required", [])) - set(schema.get("required", [])):
                problems.append(f"{name}.{field} is newly required in a request")
        else:
            for field in set(schema.get("required", [])) - set(current.get("required", [])):
                if field in current.get("properties", {}):
                    problems.append(f"{name}.{field} may now be left out of a response")
    return problems


def test_openapi_document_matches_the_committed_contract() -> None:
    committed = json.loads(SNAPSHOT.read_text())
    current = server.app.openapi()
    if baseline := os.environ.get("TWEETNOOK_V1_BASELINE"):
        broken = breaking_changes(json.loads(Path(baseline).read_text()), current)
        assert not broken, "Incompatible with the released v1 contract:\n" + "\n".join(broken)
    if current == committed:
        return
    broken = breaking_changes(committed, current)
    assert not broken, "These changes break existing /api/v1 clients:\n" + "\n".join(broken)
    pytest.fail(
        "/api/v1 changed without breaking clients; record it with "
        "`uv run python scripts/export_openapi.py` and commit docs/openapi-v1.json."
    )


def test_contract_check_tells_additions_from_breaking_changes() -> None:
    old = json.loads(SNAPSHOT.read_text())

    added = copy.deepcopy(old)
    added["paths"]["/api/v1/new"] = {"get": {"responses": {}}}
    added["components"]["schemas"]["Post"]["properties"]["extra"] = {"type": "string"}
    added["paths"]["/api/v1/tags"]["get"]["parameters"].append(
        {"in": "query", "name": "extra", "required": False, "schema": {"type": "string"}}
    )
    added["components"]["schemas"]["Post"]["properties"]["text"]["description"] = "Reworded."
    # A parameter that accepts more values, such as a new sort order, is an addition.
    sort = next(
        p for p in added["paths"]["/api/v1/tweets"]["get"]["parameters"] if p["name"] == "sort"
    )
    sort["schema"]["enum"].append("newest_saved")
    assert breaking_changes(old, added) == []

    broken = copy.deepcopy(old)
    del broken["paths"]["/api/v1/tweets/count"]
    del broken["components"]["schemas"]["Post"]["properties"]["text"]
    broken["components"]["schemas"]["Metrics"]["properties"]["likes"] = {"type": "string"}
    broken["paths"]["/api/v1/tags"]["get"]["parameters"].append(
        {"in": "query", "name": "extra", "required": True, "schema": {"type": "string"}}
    )
    broken["components"]["schemas"]["TagUpdateRequest"]["required"].append("description")
    collection = next(
        p
        for p in broken["paths"]["/api/v1/tweets"]["get"]["parameters"]
        if p["name"] == "collection"
    )
    collection["schema"]["enum"].remove("tweets")
    broken["components"]["schemas"]["Post"]["required"].remove("hidden")
    assert sorted(breaking_changes(old, broken)) == sorted(
        [
            "GET /api/v1/tweets: parameter collection changed",
            "Post.hidden may now be left out of a response",
            "GET /api/v1/tweets/count was removed",
            "Post.text was removed",
            "Metrics.likes changed type",
            "GET /api/v1/tags: new required parameter extra",
            "TagUpdateRequest.description is newly required in a request",
        ]
    )


def test_contract_check_preserves_wire_behavior_and_client_names():
    old = json.loads(SNAPSHOT.read_text())
    changed = copy.deepcopy(old)
    tags = changed["paths"]["/api/v1/tags"]["get"]
    tags["operationId"] = "renamed"
    tags["security"] = []
    next(p for p in tags["parameters"] if p["name"] == "limit")["schema"]["default"] = 3
    del tags["responses"]["400"]
    edit = changed["paths"]["/api/v1/tweets/{tweet_id}/tags"]["put"]
    edit["requestBody"]["content"] = {}
    changed["components"]["schemas"]["Outcome"]["enum"].append("different")
    changed["components"]["schemas"]["Post"]["properties"]["text"] = {
        "anyOf": [{"type": "string"}, {"type": "null"}]
    }
    changed["components"]["securitySchemes"]["AppPassword"]["scheme"] = "basic"
    assert set(breaking_changes(old, changed)) == {
        "GET /api/v1/tags: operationId changed",
        "GET /api/v1/tags: authentication changed",
        "GET /api/v1/tags: parameter limit changed",
        "GET /api/v1/tags: its 400 response changed",
        "PUT /api/v1/tweets/{tweet_id}/tags: request body changed",
        "schema Outcome changed constraints",
        "Post.text changed type",
        "security scheme AppPassword changed",
    }


def test_binary_requests_and_fallbacks_are_visible_to_clients():
    paths = server.app.openapi()["paths"]
    for path in (
        "/api/v1/tweets/{tweet_id}/media/{media_key}",
        "/api/v1/tweets/{tweet_id}/media/{media_key}/poster",
    ):
        media = paths[path]["get"]
        assert any(
            p["name"] == "Range" and p["in"] == "header" and not p["required"]
            for p in media["parameters"]
        )
        for status in ("400", "416"):
            assert set(media["responses"][status]["content"]) == {"text/plain"}
    avatar = paths["/api/v1/authors/{user_id}/avatar"]["get"]
    assert [p["name"] for p in avatar["parameters"]] == ["user_id"]
    assert "X-Avatar-Placeholder" in avatar["responses"]["200"]["headers"]


def test_the_document_lists_the_public_api_and_nothing_else() -> None:
    documented = {
        (method.upper(), path)
        for path, operations in server.app.openapi()["paths"].items()
        for method in operations
    }
    public = {
        (method, re.sub(r":path}", "}", route.path))
        for route in server.app.routes
        if isinstance(route, APIRoute)
        and route.path.startswith("/api/v1/")
        and route.path != "/api/v1/openapi.json"
        for method in route.methods
    }
    assert documented == public
    operation_ids = [
        operation["operationId"]
        for operations in server.app.openapi()["paths"].values()
        for operation in operations.values()
    ]
    assert len(operation_ids) == len(set(operation_ids))


def test_public_contract_excludes_controls_and_keeps_closed_lifecycle_states():
    document = server.app.openapi()
    assert {path for path, methods in document["paths"].items() if methods.keys() - {"get"}} == {
        "/api/v1/tweets/{tweet_id}/hidden",
        "/api/v1/tweets/{tweet_id}/tags",
    }
    assert "/api/v1/jobs" not in document["paths"]
    assert "/api/v1/tweets/{tweet_id}/raw" not in document["paths"]
    schemas = document["components"]["schemas"]
    states = {"queued", "running", "succeeded", "failed", "stopped", "interrupted"}
    for name in ("Run", "RunSummary"):
        assert set(schemas[name]["properties"]["state"]["enum"]) == states
    assert "Job" not in schemas and "RawTweet" not in schemas
    assert set(schemas["RunStep"]["properties"]["state"]["enum"]) == {
        "pending",
        "active",
        "complete",
        "skipped",
        "failed",
    }


def test_schema_names_are_the_models_class_names() -> None:
    # Two models sharing a class name make FastAPI name both after their modules
    # (`tweetnook__web__schemas__posts__Author`), and client generators use those as type
    # names.
    names = server.app.openapi()["components"]["schemas"]
    assert [name for name in names if "__" in name] == []


def test_developer_api_index_lists_every_route() -> None:
    row = re.compile(r"^\| ([A-Z]+) \| `([^`]+)` \| `([a-z_]+\.py)` \|$", re.M)
    rows = row.findall(API_INDEX.read_text())
    registered = {
        (method, route.path, route.endpoint.__module__.rsplit(".", 1)[-1] + ".py")
        for route in server.app.routes
        if isinstance(route, APIRoute) and route.endpoint.__module__ != server.__name__
        for method in route.methods
    }
    assert sorted(rows) == sorted(registered)


def test_fastapis_own_unauthenticated_pages_are_gone() -> None:
    client = TestClient(server.app)
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 404


# --- Responses conform to the documented models ----------------------------------------


def _undocumented(value: Any, where: str):
    if isinstance(value, ApiModel):
        if not value.open and value.model_extra:
            yield f"{where}: {sorted(value.model_extra)}"
        for name in type(value).model_fields:
            yield from _undocumented(getattr(value, name), f"{where}.{name}")
    elif isinstance(value, list):
        for index, item in enumerate(value):
            yield from _undocumented(item, f"{where}[{index}]")


def conforms(model: type[BaseModel], payload: Any) -> Any:
    # Strict, so a value of another JSON type fails instead of being converted.
    instance = model.model_validate_json(json.dumps(payload), strict=True)
    undocumented = list(_undocumented(instance, model.__name__))
    assert not undocumented, "Fields the models don't list:\n" + "\n".join(undocumented)
    return instance


def test_every_recorded_post_model_matches_the_documented_post() -> None:
    fixture = json.loads((ROOT / "tests" / "fixtures" / "web_raw_tweets.json").read_text())
    assert fixture["model"]
    for model in fixture["model"]:
        conforms(post_models.Post, model)


def test_a_value_of_another_json_type_does_not_conform() -> None:
    fixture = json.loads((ROOT / "tests" / "fixtures" / "web_raw_tweets.json").read_text())
    post = next(model for model in fixture["model"] if model["metrics"]["likes"] is not None)
    conforms(post_models.Post, post)
    post["metrics"]["likes"] = str(post["metrics"]["likes"])

    with pytest.raises(ValidationError, match=r"metrics\.likes"):
        conforms(post_models.Post, post)


def _save(store: ArchiveStore, collection: str, raw: dict[str, Any]) -> None:
    tweet_id = str(raw["rest_id"])
    tweet = TimelineTweet(
        tweet_id=tweet_id,
        text=raw["legacy"]["full_text"],
        author_id="100",
        author_username="user100",
        author_display_name="User 100",
        created_at="Sat Mar 14 00:00:00 +0000 2026",
        sort_index=tweet_id,
        raw_json=raw,
    )
    store.persist_page(
        operation="Likes" if collection == "like" else "Bookmarks",
        collection_type=collection,
        cursor_in=None,
        cursor_out=None,
        http_status=200,
        raw_json={},
        tweets=[tweet],
        last_head_tweet_id=tweet_id,
        backfill_cursor=None,
        backfill_incomplete=False,
    )


@pytest.fixture
def api(tmp_path, monkeypatch):
    for key, folder in [
        ("XDG_DATA_HOME", "data"),
        ("XDG_CONFIG_HOME", "config"),
        ("XDG_CACHE_HOME", "cache"),
    ]:
        monkeypatch.setenv(key, str(tmp_path / folder))
    paths = ensure_paths(resolve_paths())
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    photo = {
        "id_str": "501",
        "media_key": "3_501",
        "type": "photo",
        "media_url_https": "https://pbs.twimg.com/media/a.jpg",
        "original_info": {"width": 1200, "height": 800},
    }
    _save(
        store,
        "like",
        make_tweet_result(
            "10",
            "quoting with a photo https://t.co/a",
            media=[photo],
            urls=[
                {
                    "url": "https://t.co/a",
                    "expanded_url": "https://example.org/a",
                    "display_url": "example.org/a",
                }
            ],
            quoted_tweet=make_tweet_result("11", "the quoted post", user_id="200"),
        ),
    )
    for tweet_id, user_id, parent_id in (("12", "300", "10"), ("14", "100", "12")):
        text = f"@user{300 if user_id == '100' else 100} a reply"
        reply = make_tweet_result(
            tweet_id, text, user_id=user_id, conversation_id="10", in_reply_to_status_id=parent_id
        )
        _save(store, "like", reply)
        # A like's capture doesn't carry the conversation; a post's own page records it.
        store._merge_records(
            [
                store._record(
                    row_key=f"tweet_relation:{tweet_id}:reply_to:{parent_id}",
                    record_type="tweet_relation",
                    tweet_id=tweet_id,
                    relation_type="reply_to",
                    target_tweet_id=parent_id,
                )
            ]
        )
    _save(store, "bookmark", make_tweet_result("13", "short", note_text="long " * 100))
    store.set_post_tags("10", ["Photos", "Quotes"], description="A quote with a photo")

    run_id = new_run_id()
    run_dir = reserve_run(
        paths.data_dir, run_id=run_id, title="tweetnook sync", command=["sync"], origin="cli"
    )
    # A run saved with fewer step fields than the worker writes now still has every one.
    (run_dir / "final.json").write_text(
        json.dumps(
            {
                "run_id": run_id,
                "running": False,
                "success": True,
                "steps": [{"key": "sync:likes:head", "title": "Likes", "state": "complete"}],
                "issues": [{"level": "warning", "message": "Rate limited"}],
            }
        )
    )
    mark_run_process_result(paths.data_dir, run_id, exit_code=0, stopped=False)
    notices = NoticeStore(paths.notices_file)
    notices.add("job-x", "Sync failed", "It did not finish.", run_id=run_id)

    previous = dict(server_state)
    server_state.clear()
    server_state.update(paths=paths, config=AppConfig(), notices=notices)
    server.app.dependency_overrides[get_store] = lambda: store
    try:
        yield TestClient(server.app), run_id
    finally:
        server.app.dependency_overrides.pop(get_store, None)
        card_cache._WRITER.submit(lambda: None).result()
        web_stats_cache.clear()
        web_stats_cache.wait_for_refreshes()
        server_state.clear()
        server_state.update(previous)
        store.close()


def _json(client: TestClient, method: str, path: str, status: int = 200, **kwargs) -> Any:
    response = client.request(method, path, **kwargs)
    assert response.status_code == status, (path, response.text)
    assert response.headers["content-type"] == "application/json"
    return response.json()


def test_post_responses_match_their_models(api) -> None:
    client, _run_id = api
    page = conforms(post_models.TweetPage, _json(client, "GET", "/api/v1/tweets?limit=100"))
    assert {post.tweet_id for post in page.tweets} == {"10", "12", "13", "14"}
    quoting = next(post for post in page.tweets if post.tweet_id == "10")
    assert quoting.quoted_tweet.tweet_id == "11"
    assert quoting.media[0].download is not None
    assert quoting.tags.tags == ["Photos", "Quotes"]
    assert quoting.links[0].expanded_url == "https://example.org/a"
    assert quoting.collections and quoting.quoted_tweet.collections is None
    search = conforms(post_models.TweetPage, _json(client, "GET", "/api/v1/tweets?q=quoting"))
    assert search.total is None and search.next_cursor is None
    assert conforms(post_models.TweetCount, _json(client, "GET", "/api/v1/tweets/count")).total == 4

    for tweet_id in ("10", "11"):
        assert conforms(post_models.Post, _json(client, "GET", f"/api/v1/tweets/{tweet_id}"))
    thread = conforms(post_models.Thread, _json(client, "GET", "/api/v1/tweets/10/thread"))
    assert [reply.tweet.tweet_id for reply in thread.replies] == ["12"]
    assert [nested.tweet.tweet_id for nested in thread.replies[0].descendants] == ["14"]
    assert thread.saved_quote_count == 0
    quotes = conforms(post_models.QuotePage, _json(client, "GET", "/api/v1/tweets/11/quotes"))
    assert [post.tweet_id for post in quotes.tweets] == ["10"]
    assert quotes.total == 1 and quotes.next_cursor is None
    assert _json(client, "GET", "/api/tweets/10/raw")["raw_json"]["rest_id"] == "10"
    conforms(post_models.TweetHistory, _json(client, "GET", "/api/v1/tweets/10/history"))
    conforms(post_models.NoteHistory, _json(client, "GET", "/api/v1/tweets/10/notes"))
    conforms(post_models.HiddenState, _json(client, "PUT", "/api/v1/tweets/13/hidden"))
    conforms(post_models.HiddenState, _json(client, "DELETE", "/api/v1/tweets/13/hidden"))
    saved = _json(client, "PUT", "/api/v1/tweets/12/tags", json={"tags": ["Replies"]})
    assert conforms(post_models.SavedTags, saved).tags.tags == ["Replies"]
    assert client.delete("/api/v1/tweets/12/tags").status_code == 204

    missing = _json(client, "GET", "/api/v1/tweets/99/thread", status=404)
    conforms(ErrorResponse, missing)
    invalid = _json(client, "GET", "/api/v1/tweets?q=%22%22", status=400)
    conforms(ErrorResponse, invalid)


@pytest.mark.parametrize("first", ["likes", "bookmarks", "all", "detail"])
def test_same_post_across_collection_filters_and_card_cache(api, first):
    client, _ = api
    store = server.app.dependency_overrides[get_store]()
    for day, collection in enumerate(("like", "bookmark"), 1):
        _save(store, collection, make_tweet_result("27", f"copy from {collection}"))
        weekday = "Sun" if day == 1 else "Mon"
        with store.transaction():
            store.conn.execute(
                "UPDATE archive SET synced_at=?, created_at=? "
                "WHERE tweet_id='27' AND collection_type=?",
                (
                    f"2026-03-0{day}T12:00:00Z",
                    f"{weekday} Feb 0{day} 12:00:00 +0000 2026",
                    collection,
                ),
            )
    # The canonical object has a different capture time from either membership.
    with store.transaction():
        store.conn.execute(
            "UPDATE archive SET synced_at='2026-03-03T12:00:00Z', "
            "created_at='Tue Feb 03 12:00:00 +0000 2026' "
            "WHERE row_key='tweet_object:27'"
        )

    def read(view):
        if view == "detail":
            return _json(client, "GET", "/api/v1/tweets/27")
        page = _json(client, "GET", "/api/v1/tweets", params={"collection": view})
        return next(post for post in page["tweets"] if post["tweet_id"] == "27")

    cold = read(first)
    card_cache._WRITER.submit(lambda: None).result()
    assert "27" in store.web_cards(["27"], card_cache.CARD_FORMAT)[1]
    assert {m["name"]: m["synced_at"] for m in cold["collections"]} == {
        "likes": "2026-03-01T12:00:00Z",
        "bookmarks": "2026-03-02T12:00:00Z",
    }
    raw = _json(client, "GET", "/api/tweets/27/raw")["raw_json"]
    assert cold["text"] == raw["legacy"]["full_text"] == "copy from bookmark"
    assert cold["synced_at"] == "2026-03-03T12:00:00Z"
    assert cold["created_at"] == "2026-02-03T12:00:00Z"
    for view in ("likes", "bookmarks", "all", "detail"):
        assert read(view) == cold


def test_saved_quote_keeps_unknown_nested_membership_separate_from_empty(api):
    client, _ = api
    store = server.app.dependency_overrides[get_store]()
    assert _json(client, "GET", "/api/v1/tweets/11")["collections"] == []
    _save(store, "bookmark", make_tweet_result("11", "the quoted post", user_id="200"))
    direct = _json(client, "GET", "/api/v1/tweets/11")
    nested = _json(client, "GET", "/api/v1/tweets/10")["quoted_tweet"]
    assert direct["tweet_id"] == nested["tweet_id"] == "11"
    assert [m["name"] for m in direct["collections"]] == ["bookmarks"]
    assert direct["hidden"] is False
    assert nested["collections"] is None and nested["hidden"] is None


@pytest.mark.parametrize("sort", ["default", "random"])
def test_unseeded_pages_cover_static_archive_with_changing_limits(api, sort):
    client, _ = api
    pages = []
    cursor = ""
    for size in (1, 2, 4):
        assert cursor is not None
        body = _json(
            client, "GET", "/api/v1/tweets", params={"sort": sort, "limit": size, "cursor": cursor}
        )
        pages.append([row["tweet_id"] for row in body["tweets"]])
        cursor = body["next_cursor"]
    assert [len(page) for page in pages] == [1, 2, 1]
    assert cursor is None
    assert sorted(tweet_id for page in pages for tweet_id in page) == ["10", "12", "13", "14"]


@pytest.mark.parametrize(
    ("check", "expected"),
    [
        ("available", "available"),
        ("restored", "available"),
        ("enriched", "available"),
        ("protected", "unknown"),
        ("suspect", "unknown"),
    ],
)
def test_history_distinguishes_confirmed_and_inconclusive_checks(api, check, expected):
    client, _ = api
    store = server.app.dependency_overrides[get_store]()
    store.record_tweet_checks([("10", check, 200, "save", None)], checked_at="2026-03-01T00:00:00Z")
    status = _json(client, "GET", "/api/v1/tweets/10/history")["status"]
    assert status["state"] == expected
    assert status["last_checked_at"] == "2026-03-01T00:00:00Z"


def test_tag_replacement_order_with_an_in_flight_automated_result(api):
    client, _ = api
    store = server.app.dependency_overrides[get_store]()
    generated = {"tags": ["generated"], "description": "auto"}
    edit = {"tags": ["manual"], "description": "mine"}
    url = "/api/v1/tweets/13/tags"
    # Another writer finishes after the client has submitted the replacement.
    assert _json(client, "PUT", url, json=edit)["tags"] == edit
    store.save_tagging_result("13", **generated, tagger="model")
    # The generated tags replace the edit's, but never the description the owner wrote.
    assert _json(client, "GET", "/api/v1/tweets/13")["tags"] == {
        "tags": ["generated"],
        "description": "mine",
    }
    # An edit that omits the description keeps it.
    assert _json(client, "PUT", url, json={"tags": ["second"]})["tags"] == {
        "tags": ["second"],
        "description": "mine",
    }


def test_archive_responses_match_their_models(api) -> None:
    client, run_id = api
    tags = conforms(archive_models.TagList, _json(client, "GET", "/api/v1/tags?limit=1"))
    assert tags.next_cursor is not None
    rest = conforms(
        archive_models.TagList, _json(client, "GET", f"/api/v1/tags?cursor={tags.next_cursor}")
    )
    assert {tag.tag for tag in tags.tags + rest.tags} == {"Photos", "Quotes"}
    assert rest.next_cursor is None
    conforms(archive_models.TagList, _json(client, "GET", "/api/v1/tags?q=pho"))
    merged = conforms(
        archive_models.TagCount,
        _json(
            client,
            "POST",
            "/api/tags/merge",
            json={"primary_tag": "Photos", "merge_tags": ["Quotes"]},
        ),
    )
    assert merged.tag == "Photos"
    assert client.delete("/api/tags/Photos").status_code == 204
    conforms(ErrorResponse, _json(client, "GET", "/api/v1/tags?cursor=bad!", status=400))
    authors = conforms(archive_models.AuthorList, _json(client, "GET", "/api/v1/authors?q=user"))
    assert authors.authors
    (author,) = conforms(
        archive_models.AuthorList, _json(client, "GET", "/api/v1/authors?username=user100")
    ).authors
    conforms(archive_models.AuthorProfile, _json(client, "GET", f"/api/v1/authors/{author.id}"))
    conforms(ErrorResponse, _json(client, "GET", "/api/v1/authors/0", status=404))
    assert set(_json(client, "GET", "/api/about")) == {"version", "python", "archiving_since"}
    assert client.get("/api/v1/about").status_code == 404
    assert client.get(f"/api/v1/runs/{run_id}/log").status_code == 404

    panel = _json(client, "GET", "/api/jobs")
    sync_job = next(job for job in panel["jobs"] if job["key"] == "sync")
    assert sync_job["last_run"]["run_id"] == run_id
    assert "progress" in sync_job["last_run"]
    status = conforms(archive_models.Status, _json(client, "GET", "/api/v1/status"))
    assert status.run is None
    assert status.last_run is not None and status.last_run.run_id == run_id
    runs = conforms(archive_models.RunList, _json(client, "GET", "/api/v1/runs"))
    assert [run.run_id for run in runs.runs] == [run_id]
    detail = conforms(archive_models.Run, _json(client, "GET", f"/api/v1/runs/{run_id}"))
    assert detail.state == "succeeded" and detail.progress.steps
    log = client.get(f"/api/activity/runs/{run_id}/log?offset=0")
    assert log.status_code == 200 and log.headers["x-log-offset"].isdigit()
    conforms(ErrorResponse, _json(client, "GET", "/api/v1/runs/missing", status=404))


@pytest.mark.parametrize(
    ("path", "params", "field"),
    [
        ("/api/v1/tweets", {"collection": "like"}, "collection"),
        ("/api/v1/tweets", {"sort": "newst"}, "sort"),
        ("/api/v1/tweets/count", {"collection": "Likes"}, "collection"),
    ],
)
def test_a_value_outside_a_parameters_list_is_an_invalid_request(api, path, params, field):
    client, _run_id = api
    error = conforms(ErrorResponse, _json(client, "GET", path, status=422, params=params))
    assert error.detail.code == "invalid_request"
    assert [item.loc for item in error.detail.errors] == [["query", field]]


def test_like_order_outside_likes_is_an_invalid_sort(api) -> None:
    client, _run_id = api
    params = {"collection": "bookmarks", "sort": "liked_latest"}
    error = conforms(
        ErrorResponse, _json(client, "GET", "/api/v1/tweets", status=400, params=params)
    )
    assert error.detail.code == "invalid_sort"


def test_the_reference_page_and_document_need_the_password(api) -> None:
    client, _run_id = api
    page = client.get("/api/docs")
    assert page.status_code == 200
    assert '<rapi-doc\n        spec-url="/api/v1/openapi.json"' in page.text
    assets = re.findall(r'(?:src|href)="(/static/[^"]+)"', page.text)
    assert "/static/vendor/rapidoc/rapidoc-min.js" in assets
    for asset in assets:
        assert client.get(asset).status_code == 200, asset
    assert client.get("/api/v1/openapi.json").json() == server.app.openapi()

    server_state["password_hash"] = "unused"  # Any configured password asks for a login.
    # The page is the browser's login; the document is the API's, like every /api/v1 path.
    for path, challenge in (("/api/docs", "Basic"), ("/api/v1/openapi.json", "Bearer")):
        refused = client.get(path)
        assert refused.status_code == 401
        assert refused.headers["www-authenticate"] == challenge


def test_the_document_declares_the_app_password_on_every_operation() -> None:
    document = server.app.openapi()
    scheme = document["components"]["securitySchemes"]["AppPassword"]
    assert scheme.pop("description")
    assert scheme == {"type": "http", "scheme": "bearer", "bearerFormat": "tn_..."}
    for path, operations in document["paths"].items():
        for method, operation in operations.items():
            assert {"AppPassword": []} in operation["security"], (method, path)


def test_program_permissions_apply_even_beside_a_browser_session(api, monkeypatch):
    from tweetnook.web.deps import SESSION_COOKIE, create_session_token
    from tweetnook.web.routes import dev_replay

    client, _ = api
    store = server.app.dependency_overrides[get_store]()
    monkeypatch.setattr(dev_replay, "_replay_source_enabled", lambda: True)
    server_state["password_hash"] = "login"
    client.cookies.set(SESSION_COOKIE, create_session_token("login"))
    program = TestClient(server.app)  # Has the app password and no session.

    def saved() -> tuple[bool, list[str]]:
        post = _json(client, "GET", "/api/v1/tweets/10")
        return post["hidden"], post["tags"]["tags"]

    for read_only in (True, False):
        password = "tn_" + ("a" if read_only else "b") * 40
        field = "read_only_app_password" if read_only else "app_password"
        server_state[field] = password
        headers = {"Authorization": f"Bearer {password}"}
        for path in ["/api/v1/status", "/api/v1/openapi.json", "/api/v1/tweets", "/api/v1/tags"]:
            assert program.get(path).status_code == 401
            assert program.get(path, headers=headers).status_code == 200
            assert client.get(path, headers=headers).status_code == 200
        for method, path, body in [
            ("GET", "/api/access", None),
            ("GET", "/api/config", None),
            ("GET", "/api/setup", None),
            ("PUT", "/api/setup/archive", None),
            ("GET", "/api/dev/replay/status", None),
            ("GET", "/api/activity/server-log", None),
            ("GET", "/api/activity/schedule", None),
            ("GET", "/api/automated-tagging", None),
            ("GET", "/api/jobs", None),
            ("GET", "/api/tweets/10/raw", None),
            ("POST", "/api/jobs/sync/run", {}),
            ("DELETE", "/api/jobs/sync/queue", None),
            ("DELETE", "/api/tags/Photos", None),
            ("POST", "/api/activity/runs/x/stop", None),
            ("POST", "/api/tags/merge", {"primary_tag": "Photos", "merge_tags": ["Quotes"]}),
        ]:
            result = client.request(method, path, headers=headers, json=body)
            assert (
                result.status_code == 403 and result.json()["detail"]["code"] == "login_required"
            ), path
        for method, resource, body, success in [
            ("PUT", "hidden", None, 200),
            ("DELETE", "hidden", None, 200),
            ("PUT", "tags", {"tags": ["changed"]}, 200),
            ("DELETE", "tags", None, 204),
        ]:
            path = f"/api/v1/tweets/10/{resource}"
            if not read_only:
                response = program.request(method, path, headers=headers, json=body)
                assert response.status_code == success
                continue
            # Start from what the request would change, so an effect before the refusal shows.
            store.set_tweet_hidden("10", method == "DELETE")
            before = saved()
            for caller in (client, program):
                response = caller.request(method, path, headers=headers, json=body)
                assert response.status_code == 403
                assert response.json()["detail"]["code"] == "read_only"
                assert saved() == before == (method == "DELETE", ["Photos", "Quotes"])
                assert client.get("/api/v1/tweets/10").json()["tags"]["tags"] == [
                    "Photos",
                    "Quotes",
                ]


@pytest.mark.parametrize(
    "headers",
    [
        {"Origin": "null"},
        {"Origin": "https://other.invalid"},
        {"Sec-Fetch-Site": "cross-site"},
        {"Sec-Fetch-Site": "same-site"},
    ],
)
def test_cross_origin_browser_writes_are_refused_even_without_login(api, headers):
    client, _ = api
    for path in ["/api/v1/tweets/10/hidden", "/api/jobs/sync/run"]:
        response = client.request(
            "PUT" if path.endswith("hidden") else "POST", path, headers=headers
        )
        assert response.status_code == 403 and response.json()["detail"]["code"] == "cross_origin"
    assert not client.get("/api/v1/tweets/10").json()["hidden"]
    assert (
        client.put("/api/v1/tweets/10/hidden", headers={"Origin": "http://testserver"}).status_code
        == 200
    )
