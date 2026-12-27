"""GET /api/v1/tweets/facets: the response shape and its errors."""

from __future__ import annotations

import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tweetnook.storage.backend import ArchiveStore
from tweetnook.web.deps import get_store
from tweetnook.web.errors import install_error_handlers
from tweetnook.web.routes.tweets import router as tweets_router


@pytest.fixture
def client(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store._merge_records(
        [
            store._record(
                row_key=f"tweet:{collection}::{tweet_id}",
                record_type="tweet",
                tweet_id=tweet_id,
                collection_type=collection,
                text=f"needle {tweet_id}",
                author_id=author_id,
                author_username=f"user{author_id}",
                author_display_name=f"User {author_id}",
                # The first of June 2024, 2025 and 2026, UTC.
                created_at_ts=ts,
                raw_json=json.dumps({"legacy": {}}),
            )
            for tweet_id, author_id, ts, collection in (
                ("1", "7", 1748736000, "like"),
                ("2", "7", 1780272000, "like"),
                ("3", "8", 1780272000, "like"),
                ("4", "7", 1717200000, "bookmark"),
            )
        ]
    )
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(tweets_router)
    app.dependency_overrides[get_store] = lambda: store
    with TestClient(app) as client:
        yield client
    store.close()


def test_facets_answer_with_buckets_and_their_authors(client) -> None:
    response = client.get("/api/v1/tweets/facets?by=author&limit=1")

    assert response.status_code == 200
    assert response.json() == {
        "by": "author",
        "total": 4,
        "buckets": [
            {
                "key": "7",
                "count": 3,
                "author": {"id": "7", "username": "user7", "display_name": "User 7"},
            }
        ],
        "truncated": True,
    }
    years = client.get("/api/v1/tweets/facets?by=year&q=from:user7&collection=likes").json()
    assert years["buckets"] == [
        {"key": "2025", "count": 1, "author": None},
        {"key": "2026", "count": 1, "author": None},
    ]


def test_facets_reject_unknown_groupings_and_bad_searches(client) -> None:
    unknown = client.get("/api/v1/tweets/facets?by=weekday")
    assert unknown.status_code == 422
    assert unknown.json()["detail"]["code"] == "invalid_request"
    assert client.get("/api/v1/tweets/facets").status_code == 422
    bad = client.get("/api/v1/tweets/facets?by=year&q=nope:1")
    assert (bad.status_code, bad.json()["detail"]["code"]) == (400, "invalid_query")
