"""The routes behind Load more replies: new replies, then the media that comes with them."""

from __future__ import annotations

import base64
import sqlite3

import httpx
import pytest

from tests.conftest import make_photo_media, make_tweet_result
from tests.storage.test_field_ownership import persist_like_page
from tests.test_fxtwitter import fx_status
from tweetnook.client.fxtwitter import build_fx_client
from tweetnook.config import AppConfig
from tweetnook.enrichment import media as media_module
from tweetnook.storage import open_archive_store
from tweetnook.web import more_replies
from tweetnook.web.deps import server_state
from tweetnook.web.routes import replies, tweets


@pytest.fixture
def store(paths):
    opened = open_archive_store(paths, create=True)
    raw = make_tweet_result("100", "the post", conversation_id="100")
    raw["legacy"]["reply_count"] = 40
    persist_like_page(opened, raw)
    server_state.update(paths=paths, config=AppConfig())
    yield opened
    opened.close()


@pytest.fixture
def client(store, make_web_client, monkeypatch):
    _serve_fx(monkeypatch, httpx.Response(500, json={"code": 500}))
    return make_web_client([tweets.router, replies.router], store=store)


def _serve_fx(monkeypatch, answer) -> None:
    fake = httpx.MockTransport(lambda _request: answer)
    monkeypatch.setattr(
        more_replies,
        "build_fx_client",
        lambda config, transport=None: build_fx_client(config, transport=fake),
    )


def _replies(*statuses: dict) -> httpx.Response:
    return httpx.Response(
        200,
        json={
            "code": 200,
            "status": {**fx_status("100"), "replies": 40},
            "replies": [{**status, "replying_to": {"status": "100"}} for status in statuses],
            "cursor": None,
        },
    )


def test_new_replies_are_returned_and_the_thread_says_when_to_stop_asking(
    client, monkeypatch
) -> None:
    assert client.get("/api/v1/tweets/100/thread").json()["more_replies"] is True
    _serve_fx(monkeypatch, _replies(fx_status("200", "first"), fx_status("201", "second")))

    loaded = client.post("/api/tweets/100/replies").json()

    assert loaded["more"] is False
    assert {entry["tweet"]["text"] for entry in loaded["replies"]} == {"first", "second"}
    thread = client.get("/api/v1/tweets/100/thread").json()
    assert thread["replies"] == loaded["replies"]
    assert thread["more_replies"] is False


def test_each_failure_is_told_apart(client, store, monkeypatch, paths) -> None:
    def outcome(tweet_id: str = "100") -> tuple[int, str]:
        response = client.post(f"/api/tweets/{tweet_id}/replies")
        return response.status_code, response.json()["detail"]["code"]

    assert outcome("999") == (404, "not_found")

    monkeypatch.setattr(more_replies, "MAX_RETRY_SECONDS", 0)
    assert outcome() == (502, "upstream_error")

    _serve_fx(monkeypatch, _replies(fx_status("200")))
    store.conn.execute("PRAGMA busy_timeout = 0")
    job = sqlite3.connect(paths.database_path)
    job.execute("BEGIN IMMEDIATE")
    try:
        assert outcome() == (503, "archive_busy")
    finally:
        job.rollback()
        job.close()

    server_state["config"].fxtwitter.enabled = False
    assert outcome() == (409, "conflict")


def test_a_posts_media_is_downloaded_with_its_quoted_posts(client, store, paths, monkeypatch):
    persist_like_page(
        store,
        make_tweet_result(
            "300",
            "a post",
            media=[make_photo_media("3_1", "https://pbs.twimg.com/media/own.jpg")],
            quoted_tweet=make_tweet_result(
                "301",
                "quoted",
                media=[make_photo_media("3_2", "https://pbs.twimg.com/media/quoted.jpg")],
            ),
        ),
    )
    monkeypatch.setattr(
        media_module,
        "client_transport",
        lambda _transport: httpx.MockTransport(
            lambda request: httpx.Response(
                200, content=request.url.path.encode(), headers={"content-type": "image/jpeg"}
            )
        ),
    )

    post = client.post("/api/tweets/300/media").json()["tweet"]

    assert {row["tweet_id"]: row["download_state"] for row in store.list_media_rows()} == {
        "300": "done",
        "301": "done",
    }
    for shown, name in ((post, "own"), (post["quoted_tweet"], "quoted")):
        [media] = shown["media"]
        [row] = store.list_media_rows(tweet_ids={shown["tweet_id"]})
        assert media["download"]["path"].endswith(
            f"/tweets/{shown['tweet_id']}/media/{row['media_key']}"
        )
        assert (paths.data_dir / row["local_path"]).read_text() == f"/media/{name}.jpg"
    assert client.post("/api/tweets/999/media").status_code == 404


@pytest.mark.parametrize("path", ["/api/tweets/100/replies", "/api/tweets/100/media"])
def test_loading_needs_the_login(store, make_web_client, path: str) -> None:
    client = make_web_client(replies.router, store=store, password="secret")

    assert client.post(path).status_code == 401
    wrong = base64.b64encode(b":wrong").decode()
    assert client.post(path, headers={"Authorization": f"Basic {wrong}"}).status_code == 401
