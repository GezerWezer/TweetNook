from __future__ import annotations

import json
import re
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tweetnook.core.unavailability import UNAVAILABLE_REASONS
from tweetnook.storage.backend import ArchiveStore
from tweetnook.web.availability import (
    annotate_web_tweets,
    availability_for_tweet,
    missing_web_tweet,
)
from tweetnook.web.deps import get_store
from tweetnook.web.post_model import post_model
from tweetnook.web.routes.tweets import internal_router as internal_tweets_router
from tweetnook.web.routes.tweets import router as tweets_router

PROTECTED_PLACEHOLDER = (
    "You\u2019re unable to view this Post because this account owner limits who can view "
    "their Posts. {learnmore}"
)


def _web_tweet(tweet_id: str, raw_json: dict | None = None) -> dict:
    return {
        "tweet_id": tweet_id,
        "text": "wrapper",
        "author": {"id": "u1", "username": "alice", "display_name": "Alice"},
        "created_at": "2026-08-10T00:00:00+00:00",
        "raw_json": raw_json or {"rest_id": tweet_id, "legacy": {}},
        "media": [{"type": "photo"}],
    }


def test_availability_reason_catalog_and_incomplete_states() -> None:
    for reason, message in {
        "protected_account": "This tweet is from a protected account.",
        "suspended_account": "This tweet is from a suspended account.",
        "account_missing": "This tweet is from an account that no longer exists.",
        "deleted_by_author": "This tweet was deleted by its author.",
        "archive_deleted": "This tweet was deleted from Twitter/X.",
        "withheld": "This tweet is unavailable in your location.",
        "not_found": "This tweet could not be found.",
        "unavailable_unknown": "This tweet is unavailable.",
    }.items():
        placeholder = _web_tweet("1")
        placeholder["text"] = PROTECTED_PLACEHOLDER
        placeholder["media"] = []
        availability = availability_for_tweet(
            placeholder,
            {
                "enrichment_state": "terminal_unavailable",
                "enrichment_reason": reason,
            },
        )
        assert availability["message"] == message
        assert availability["placeholder"] is True

    # Text saved without post JSON is still an archived copy, as the capture flags count it.
    text_only = {
        "tweet_id": "6",
        "text": "WHY IS MY TEAMMATE INSPECTING FUCKING ARCHITECTURE https://t.co/pD5PS2ibMs",
        "raw_json": None,
    }
    for reason in ("suspended_account", "deleted_by_author", "archive_deleted"):
        availability = availability_for_tweet(
            text_only, {"enrichment_state": "terminal_unavailable", "enrichment_reason": reason}
        )
        assert availability["state"] == "unavailable"
        assert availability["placeholder"] is False
    system_message = {
        "tweet_id": "7",
        "text": "This account is suspended. {learnmore}",
        "raw_json": {"legacy": {"full_text": "This account is suspended. {learnmore}"}},
    }
    availability = availability_for_tweet(
        system_message,
        {"enrichment_state": "terminal_unavailable", "enrichment_reason": "suspended_account"},
    )
    assert availability["placeholder"] is True

    partial = availability_for_tweet(_web_tweet("2"), {"enrichment_state": "transient_failure"})
    empty = availability_for_tweet(
        {"tweet_id": "3", "text": "", "raw_json": None},
        {"enrichment_state": "pending"},
    )
    assert partial["state"] == "incomplete"
    assert partial["placeholder"] is False
    assert empty["state"] == "incomplete"
    assert empty["placeholder"] is True

    ordinary_text = _web_tweet("4")
    ordinary_text["text"] = "I heard the account is protected, but this post is still here."
    available = availability_for_tweet(ordinary_text, None)
    assert available["state"] == "incomplete"
    assert available["placeholder"] is False

    legacy_private = _web_tweet("5")
    legacy_private["text"] = "This Post is from a private account. {learnmore}"
    legacy_private["media"] = []
    protected = availability_for_tweet(legacy_private, None)
    assert protected["reason"] == "protected_account"
    assert protected["placeholder"] is True


def test_the_browser_words_every_reason_the_server_can_send() -> None:
    # Posts carry only a reason; the card renderer looks up the notice text itself.
    cards = Path(__file__).resolve().parents[2] / "tweetnook/web/static/js/feed/render/cards.js"
    table = re.search(r"const UNAVAILABLE_MESSAGES = \{(.*?)\n\};", cards.read_text(), re.S)
    assert table is not None
    browser = dict(re.findall(r"^\s+(\w+): '([^']*)',$", table.group(1), re.M))
    server = {reason.key: reason.message for reason in UNAVAILABLE_REASONS}
    for availability in (
        availability_for_tweet(
            {"tweet_id": "1", "text": "", "raw_json": None}, {"enrichment_state": "pending"}
        ),
        missing_web_tweet("2")["availability"],
    ):
        server[availability["reason"]] = availability["message"]

    assert server.keys() - {reason.key for reason in UNAVAILABLE_REASONS} == {
        "details_not_archived",
        "not_archived",
    }
    # Text missing from a saved post is the browser's own notice.
    assert browser.pop("text_not_archived") == "Tweet text was not captured in the local archive."
    assert browser == server


def test_canonical_attached_state_overrides_stale_embedded_payloads(tmp_path) -> None:
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    live_quote = {
        "__typename": "Tweet",
        "rest_id": "terminal-target",
        "legacy": {"full_text": "stale live quote"},
    }
    stale_tombstone = {
        "__typename": "TweetTombstone",
        "tombstone": {"text": {"text": "This account is suspended."}},
    }
    store._merge_records(
        [
            store._record(
                row_key="tweet_object:terminal-target",
                record_type="tweet_object",
                tweet_id="terminal-target",
                text="previous text",
                raw_json=json.dumps(live_quote),
                enrichment_state="terminal_unavailable",
                enrichment_reason="deleted_by_author",
                enrichment_retry_eligible=0,
            ),
            store._record(
                row_key="tweet_object:resurrected-target",
                record_type="tweet_object",
                tweet_id="resurrected-target",
                text="available again",
                author_id="u2",
                author_username="bob",
                author_display_name="Bob",
                raw_json=json.dumps(
                    {
                        "__typename": "Tweet",
                        "rest_id": "resurrected-target",
                        "legacy": {"full_text": "available again"},
                    }
                ),
                enrichment_state="resurrected",
            ),
        ]
    )
    terminal_wrapper = _web_tweet(
        "wrapper-1",
        {
            "rest_id": "wrapper-1",
            "legacy": {"quoted_status_id_str": "terminal-target"},
            "quoted_status_result": {"result": live_quote},
        },
    )
    resurrected_wrapper = _web_tweet(
        "wrapper-2",
        {
            "rest_id": "wrapper-2",
            "legacy": {"quoted_status_id_str": "resurrected-target"},
            "quoted_status_result": {"result": stale_tombstone},
        },
    )

    annotate_web_tweets(store, [terminal_wrapper, resurrected_wrapper])

    terminal_quote = terminal_wrapper["quoted_tweet"]
    assert terminal_quote["availability"]["reason"] == "deleted_by_author"
    assert terminal_quote["availability"]["confirmed"] is True
    assert terminal_quote["availability"]["placeholder"] is False
    assert terminal_quote["text"] == "previous text"
    assert terminal_quote["raw_json"] == live_quote
    resurrected_quote = resurrected_wrapper["quoted_tweet"]
    assert resurrected_quote["availability"]["state"] == "available"
    assert resurrected_quote["text"] == "available again"
    assert resurrected_quote["author"]["username"] == "bob"
    store.close()


def test_canonical_state_refreshes_content_but_pending_keeps_embedded(tmp_path) -> None:
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store._merge_records(
        [
            store._record(
                row_key="tweet_object:resurrected",
                record_type="tweet_object",
                tweet_id="resurrected",
                text="current text",
                author_id="u2",
                author_username="bob",
                author_display_name="Bob",
                raw_json=json.dumps({"rest_id": "resurrected", "legacy": {}}),
                enrichment_state="resurrected",
            ),
            store._record(
                row_key="tweet_object:pending-target",
                record_type="tweet_object",
                tweet_id="pending-target",
                text="",
                raw_json=None,
                enrichment_state="pending",
            ),
        ]
    )
    direct = _web_tweet("resurrected")
    direct["text"] = "This Post is from a suspended account. {learnmore}"
    wrapper = _web_tweet(
        "wrapper",
        {
            "rest_id": "wrapper",
            "legacy": {"quoted_status_id_str": "pending-target"},
            "quoted_status_result": {
                "result": {
                    "__typename": "Tweet",
                    "rest_id": "pending-target",
                    "legacy": {"full_text": "captured quote"},
                }
            },
        },
    )

    annotate_web_tweets(store, [direct, wrapper])

    assert direct["availability"]["state"] == "available"
    assert direct["text"] == "current text"
    assert direct["author"]["username"] == "bob"
    pending_quote = wrapper["quoted_tweet"]
    assert pending_quote["availability"]["state"] == "incomplete"
    assert pending_quote["availability"]["placeholder"] is False
    assert pending_quote["text"] == "captured quote"
    store.close()


def test_raw_media_and_unfetched_quote_get_presentation_placeholders(tmp_path) -> None:
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    tweet = _web_tweet(
        "source",
        {
            "__typename": "Tweet",
            "rest_id": "source",
            "legacy": {
                "full_text": "media post",
                "is_quote_status": True,
                "quoted_status_id_str": "missing-quote",
                "extended_entities": {
                    "media": [
                        {
                            "type": "animated_gif",
                            "original_info": {"width": 640, "height": 360},
                            "video_info": {
                                "duration_millis": 2400,
                                "aspect_ratio": [3, 4],
                            },
                        }
                    ]
                },
            },
        },
    )
    tweet["media"] = []
    marker_only_quote = _web_tweet(
        "marker-only",
        {
            "rest_id": "marker-only",
            "legacy": {"full_text": "quote marker", "is_quote_status": True},
        },
    )

    annotate_web_tweets(store, [tweet, marker_only_quote])

    assert tweet["media"] == [
        {
            "type": "animated_gif",
            "width": 640,
            "height": 360,
            "duration_millis": 2400,
            "download": {"local_path": None, "thumbnail_local_path": None},
            "aspect_ratio": [3, 4],
        }
    ]
    quote = tweet["quoted_tweet"]
    assert quote["tweet_id"] == "missing-quote"
    assert quote["availability"]["state"] == "not_archived"
    assert quote["availability"]["placeholder"] is True
    assert marker_only_quote["quoted_tweet"]["availability"]["state"] == "not_archived"
    store.close()


def test_quotes_attach_their_own_quote_one_level_deeper(tmp_path) -> None:
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store._merge_records(
        [
            store._record(
                row_key="tweet_object:stored-nested",
                record_type="tweet_object",
                tweet_id="stored-nested",
                text="stored nested text",
                author_username="carol",
                raw_json=json.dumps(
                    {
                        "rest_id": "stored-nested",
                        "legacy": {
                            "extended_entities": {
                                "media": [
                                    {
                                        "type": "video",
                                        "original_info": {"width": 1600, "height": 900},
                                        "video_info": {"aspect_ratio": [3, 4]},
                                    }
                                ]
                            }
                        },
                    }
                ),
                enrichment_state="done",
            ),
            store._record(
                row_key="media:stored-nested:m1",
                record_type="media",
                tweet_id="stored-nested",
                media_key="m1",
                media_type="video",
                width=1600,
                height=900,
                duration_millis=1200,
                local_path="media/nested.jpg",
                position=0,
            ),
        ]
    )

    def tweet(tweet_id: str, nested: dict | None = None, **legacy) -> dict:
        raw = {
            "__typename": "Tweet",
            "rest_id": tweet_id,
            "edit_control": {"edit_tweet_ids": [tweet_id]},
            "legacy": {"full_text": tweet_id, **legacy},
        }
        if nested is not None:
            raw["nested_quoted_tweet_results"] = {"result": nested}
        return raw

    # X embeds the quote's own quote under nested_quoted_tweet_results.
    deepest = tweet("deepest", tweet("too-deep"))
    embedded = _web_tweet(
        "embedded",
        {"rest_id": "embedded", "quoted_status_result": {"result": tweet("middle", deepest)}},
    )
    # Older payloads only name it; the stored tweet and its media fill it in.
    by_id = _web_tweet(
        "by-id",
        {
            "rest_id": "by-id",
            "quoted_status_result": {
                "result": tweet("middle-2", quoted_status_id_str="stored-nested")
            },
        },
    )
    # A retweet shows its original, whose quote nests one more quote.
    original = tweet("original")
    original["quoted_status_result"] = {"result": tweet("middle-3", tweet("deepest-3"))}
    retweet_legacy = {"retweeted_status_result": {"result": original}}
    retweet = _web_tweet("retweet", {"rest_id": "retweet", "legacy": retweet_legacy})

    annotate_web_tweets(store, [embedded, by_id, retweet])

    middle = embedded["quoted_tweet"]
    assert middle["quoted_tweet"]["tweet_id"] == "deepest"
    assert "quoted_tweet" not in middle["quoted_tweet"]
    stored = by_id["quoted_tweet"]["quoted_tweet"]
    assert (stored["text"], stored["author"]["username"]) == ("stored nested text", "carol")
    assert stored["media"][0]["download"]["local_path"] == "media/nested.jpg"
    assert stored["media"][0]["aspect_ratio"] == [3, 4]
    retweet_quote = retweet["retweeted_tweet"]["quoted_tweet"]
    assert retweet_quote["quoted_tweet"]["tweet_id"] == "deepest-3"

    # The model carries the quote's own quote, without its X payload.
    nested_model = post_model(embedded)["quoted_tweet"]["quoted_tweet"]
    assert nested_model["tweet_id"] == "deepest"
    assert "raw_json" not in nested_model
    store.close()


def test_lists_send_models_and_raw_endpoint_returns_stored_documents(tmp_path) -> None:
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    member_raw = {"rest_id": "1", "edit_control": {"x": 1}, "legacy": {"full_text": "member"}}
    object_raw = {"rest_id": "2", "edit_control": {"x": 2}, "legacy": {"full_text": "context"}}
    store._merge_records(
        [
            store._record(
                row_key="tweet:like::1",
                record_type="tweet",
                tweet_id="1",
                collection_type="like",
                text="member",
                created_at_ts=1,
                raw_json=json.dumps(member_raw),
            ),
            store._record(
                row_key="tweet_object:2",
                record_type="tweet_object",
                tweet_id="2",
                raw_json=json.dumps(object_raw),
            ),
        ]
    )
    app = FastAPI()
    app.include_router(tweets_router)
    app.include_router(internal_tweets_router)
    app.dependency_overrides[get_store] = lambda: store
    try:
        with TestClient(app) as client:
            listed = client.get("/api/v1/tweets?collection=all&sort=newest").json()["tweets"]
            member = client.get("/api/tweets/1/raw")
            context = client.get("/api/tweets/2/raw")
            missing = client.get("/api/tweets/3/raw")
    finally:
        store.close()

    assert listed[0]["text"] == "member"
    assert "raw_json" not in listed[0]
    assert member.json() == {"tweet_id": "1", "raw_json": member_raw}
    assert context.json() == {"tweet_id": "2", "raw_json": object_raw}
    assert missing.status_code == 404


def test_post_endpoints_answer_404_for_ids_the_archive_holds_nothing_about(tmp_path) -> None:
    from tweetnook.web.errors import install_error_handlers
    from tweetnook.web.routes.tags import router as tags_router

    store = ArchiveStore(tmp_path / "archive.db", create=True)
    relation = {"record_type": "tweet_relation", "relation_type": "quote_of"}
    store._merge_records(
        [
            store._record(
                row_key="tweet:like::1",
                record_type="tweet",
                tweet_id="1",
                collection_type="like",
                text="saved",
                created_at_ts=1,
                raw_json="{}",
            ),
            # 1 quotes 8, which was never captured; 5 quotes 1 and is known only by that.
            store._record(
                row_key="tweet_relation:1:quote_of:8", tweet_id="1", target_tweet_id="8", **relation
            ),
            store._record(
                row_key="tweet_relation:5:quote_of:1", tweet_id="5", target_tweet_id="1", **relation
            ),
        ]
    )
    app = FastAPI()
    app.include_router(tweets_router)
    app.include_router(internal_tweets_router)
    app.include_router(tags_router)
    install_error_handlers(app)
    app.dependency_overrides[get_store] = lambda: store
    try:
        with TestClient(app) as client:
            # Saved, a quoted placeholder and a quoting placeholder are posts the app shows.
            for tweet_id in ("1", "8", "5"):
                for path in ("history", "notes"):
                    assert client.get(f"/api/v1/tweets/{tweet_id}/{path}").status_code == 200
                history = client.get(f"/api/v1/tweets/{tweet_id}/history").json()
                assert history["status"]["state"] == "unknown"
                assert history["status"]["last_checked_at"] is None
                assert client.put(f"/api/v1/tweets/{tweet_id}/hidden").status_code == 200
                assert client.delete(f"/api/v1/tweets/{tweet_id}/hidden").status_code == 200
            assert client.put("/api/v1/tweets/8/tags", json={"tags": ["x"]}).status_code == 200
            tags = {"tags": ["x"], "description": "y"}
            for tweet_id in ("7", "abc"):
                for method, path, body in (
                    ("GET", "history", None),
                    ("GET", "notes", None),
                    ("PUT", "hidden", None),
                    ("DELETE", "hidden", None),
                    ("PUT", "tags", tags),
                    ("DELETE", "tags", None),
                ):
                    url = f"/api/v1/tweets/{tweet_id}/{path}"
                    answer = client.request(method, url, json=body)
                    assert answer.status_code == 404
                    assert answer.json()["detail"]["code"] == "not_found"
                    # A mistyped ID saves nothing. Each request is checked by itself, since the
                    # DELETE after a PUT would remove what it left.
                    for table in ("archive", "post_tags", "post_descriptions", "post_tagging"):
                        saved = store.conn.execute(
                            f"SELECT COUNT(*) FROM {table} WHERE tweet_id = ?", (tweet_id,)
                        ).fetchone()[0]
                        assert saved == 0, f"{method} {url} left a row in {table}"
    finally:
        store.close()


def test_quotes_page_includes_quoting_tweets_outside_collections(tmp_path) -> None:
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    records = [
        store._record(
            row_key="tweet:like::100",
            record_type="tweet",
            tweet_id="100",
            collection_type="like",
            text="quoted",
            created_at_ts=1,
            raw_json=json.dumps({"rest_id": "100", "legacy": {"full_text": "quoted"}}),
        ),
        store._record(
            row_key="tweet:like::301",
            record_type="tweet",
            tweet_id="301",
            collection_type="like",
            text="liked quote",
            created_at_ts=2,
            raw_json=json.dumps({"rest_id": "301", "legacy": {"full_text": "liked quote"}}),
        ),
        store._record(
            row_key="tweet_object:302",
            record_type="tweet_object",
            tweet_id="302",
            text="stranger quote",
            author_id="u9",
            author_username="stranger",
            author_display_name="Stranger",
            synced_at="2026-10-01T00:00:00+00:00",
            raw_json=json.dumps({"rest_id": "302", "legacy": {"full_text": "stranger quote"}}),
            enrichment_state="done",
        ),
        store._record(
            row_key="media:302:m1",
            record_type="media",
            tweet_id="302",
            media_key="m1",
            media_type="photo",
            media_url="https://pbs.twimg.com/media/m1.jpg",
            position=0,
        ),
    ]
    for source_id in ("301", "302", "303"):
        records.append(
            store._record(
                row_key=f"tweet_relation:{source_id}:quote_of:100",
                record_type="tweet_relation",
                tweet_id=source_id,
                relation_type="quote_of",
                target_tweet_id="100",
            )
        )
    store._merge_records(records)
    app = FastAPI()
    app.include_router(tweets_router)
    app.include_router(internal_tweets_router)
    app.dependency_overrides[get_store] = lambda: store
    try:
        with TestClient(app) as client:
            first = client.get("/api/v1/tweets/100/quotes?limit=2").json()
            second = client.get(
                "/api/v1/tweets/100/quotes", params={"limit": 2, "cursor": first["next_cursor"]}
            ).json()
            thread = client.get("/api/v1/tweets/100/thread").json()
    finally:
        store.close()

    assert first["total"] == thread["saved_quote_count"] == 3
    # The count comes with the first page only, as on the post list.
    assert second["total"] is None
    assert second["next_cursor"] is None
    # Newest first: the relation-only source, the stranger's quote, then the liked one.
    relation_only, stranger = first["tweets"]
    (member,) = second["tweets"]
    assert member["tweet_id"] == "301"
    assert [entry["name"] for entry in member["collections"]] == ["likes"]
    assert stranger["tweet_id"] == "302"
    assert stranger["collections"] == []
    assert stranger["synced_at"] == "2026-10-01T00:00:00Z"
    assert stranger["author"]["username"] == "stranger"
    assert stranger["text"] == "stranger quote"
    assert [item["url"] for item in stranger["media"]] == ["https://pbs.twimg.com/media/m1.jpg"]
    assert stranger["availability"]["state"] == "available"
    assert relation_only["tweet_id"] == "303"
    assert relation_only["availability"]["state"] == "not_archived"


@pytest.mark.parametrize("current_note", [None, {"text": "New note"}])
def test_note_observations_reach_nested_quotes_and_retweet_originals(tmp_path, current_note):
    from tweetnook.core.fxtwitter_payloads import community_note_pivot

    store = ArchiveStore(tmp_path / "archive.db", create=True)
    rows = []
    for tweet_id in ("1", "2", "3", "4"):
        raw = {"rest_id": tweet_id, "legacy": {"full_text": tweet_id}}
        if tweet_id == "3":
            raw["birdwatch_pivot"] = community_note_pivot({"text": "Old note"})
        rows.append(
            dict(
                row_key=f"tweet_object:{tweet_id}",
                record_type="tweet_object",
                tweet_id=tweet_id,
                text=tweet_id,
                raw_json=json.dumps(raw),
                enrichment_state="done",
            )
        )
    for source, target, kind in [
        ("1", "2", "quote_of"),
        ("2", "3", "quote_of"),
        ("4", "1", "retweet_of"),
    ]:
        rows.append(
            dict(
                row_key=f"relation:{source}:{kind}:{target}",
                record_type="tweet_relation",
                tweet_id=source,
                target_tweet_id=target,
                relation_type=kind,
            )
        )
    store.merge_rows(rows)
    store.record_community_note("3", {"text": "Old note"}, seen_at="2026-01-01T00:00:00+00:00")
    store.record_community_note("3", current_note, seen_at="2026-01-02T00:00:00+00:00")
    try:
        tweets = store.fetch_tweets_by_ids(["1", "4"], include_objects=True)
        annotate_web_tweets(store, tweets)
        nested = [
            tweets[0]["quoted_tweet"]["quoted_tweet"],
            tweets[1]["retweeted_tweet"]["quoted_tweet"]["quoted_tweet"],
        ]
        for tweet in nested:
            assert tweet["note_history"] is True
            pivot = tweet["raw_json"].get("birdwatch_pivot")
            assert (pivot["subtitle"]["text"] if pivot else None) == (
                current_note["text"] if current_note else None
            )
        saved = json.loads(store.stored_tweet_json("3"))
        assert saved["birdwatch_pivot"]["subtitle"]["text"] == "Old note"
    finally:
        store.close()


def test_checked_note_with_the_saved_text_keeps_the_saved_links(tmp_path):
    entity = {
        "fromIndex": 5,
        "toIndex": 21,
        "ref": {"url": "https://t.co/abc", "urlType": "ExternalUrl"},
    }
    saved_pivot = {
        "shorttitle": "Readers added context",
        "subtitle": {"text": "See: example.com/page…", "entities": [entity]},
    }
    raw = {"rest_id": "1", "legacy": {"full_text": "one"}, "birdwatch_pivot": saved_pivot}
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store.merge_rows(
        [
            dict(
                row_key="tweet_object:1",
                record_type="tweet_object",
                tweet_id="1",
                text="one",
                raw_json=json.dumps(raw),
                enrichment_state="done",
            )
        ]
    )
    # The check seeds its first version from the saved text alone.
    store.record_community_note(
        "1", {"text": "See: example.com/page…"}, seen_at="2026-01-01T00:00:00+00:00"
    )
    try:
        (tweet,) = store.fetch_tweets_by_ids(["1"], include_objects=True)
        annotate_web_tweets(store, [tweet])
        assert tweet["raw_json"]["birdwatch_pivot"]["subtitle"]["entities"] == [entity]
    finally:
        store.close()


@pytest.mark.parametrize(
    ("saved_note", "recorded", "shown", "history"),
    [
        # Seen unchanged since it was saved: no history to show.
        ("Note", [{"text": "Note"}], "Note", False),
        # The check saw a different note than the one saved with the tweet.
        ("Old", [{"text": "New"}], "New", True),
        # The only recorded version was taken down.
        (None, [{"text": "Note"}, None], None, True),
        # Two recorded versions.
        (None, [{"text": "v1"}, {"text": "v2"}], "v2", True),
    ],
)
def test_note_history_needs_a_change(tmp_path, saved_note, recorded, shown, history):
    raw = {"rest_id": "1", "legacy": {"full_text": "one"}}
    if saved_note:
        raw["birdwatch_pivot"] = {"subtitle": {"text": saved_note, "entities": []}}
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store.merge_rows(
        [
            dict(
                row_key="tweet_object:1",
                record_type="tweet_object",
                tweet_id="1",
                text="one",
                raw_json=json.dumps(raw),
                enrichment_state="done",
            )
        ]
    )
    for day, note in enumerate(recorded, start=1):
        store.record_community_note("1", note, seen_at=f"2026-01-0{day}T00:00:00+00:00")
    try:
        (tweet,) = store.fetch_tweets_by_ids(["1"], include_objects=True)
        annotate_web_tweets(store, [tweet])
        model = post_model(tweet)
        assert (model["note"] and model["note"]["text"]) == shown
        assert model["display"]["note_history"] is history
    finally:
        store.close()


@pytest.mark.parametrize("checked_note", [None, {"text": "Published note"}])
def test_proposed_note_is_not_a_note_version(tmp_path, checked_note):
    proposed = {
        "visualStyle": "Tentative",
        "title": "Rate proposed Community Notes",
        "subtitle": {"text": "Proposed text", "entities": []},
    }
    raw = {"rest_id": "1", "legacy": {"full_text": "one"}, "birdwatch_pivot": proposed}
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store.merge_rows(
        [
            dict(
                row_key="tweet_object:1",
                record_type="tweet_object",
                tweet_id="1",
                text="one",
                raw_json=json.dumps(raw),
                enrichment_state="done",
            )
        ]
    )
    try:
        # Never seeds history: other readers never saw it on X.
        assert store.stored_community_note("1") == (None, None)
        store.record_community_note("1", checked_note, seen_at="2026-01-01T00:00:00+00:00")
        (tweet,) = store.fetch_tweets_by_ids(["1"], include_objects=True)
        annotate_web_tweets(store, [tweet])
        pivot = tweet["raw_json"]["birdwatch_pivot"]
        # Checks never see proposed notes, so it stays until a published one appears.
        assert pivot["subtitle"]["text"] == (checked_note or {"text": "Proposed text"})["text"]
        assert "note_history" not in tweet
    finally:
        store.close()


def _counted_parses(monkeypatch) -> list:
    """Every payload any read parses, in order, through the one JSON parser they share."""
    from tweetnook.core import fastjson

    parsed: list = []
    real_loads = fastjson.loads

    def counting_loads(value):
        parsed.append(value)
        return real_loads(value)

    monkeypatch.setattr(fastjson, "loads", counting_loads)
    return parsed


def test_a_post_shown_from_its_object_never_parses_its_membership_copy(
    tmp_path, monkeypatch
) -> None:
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    # Not JSON: reading the copy saved with the like at all would fail the page.
    member_json = "{saved with the like"
    object_raw = {"rest_id": "1", "legacy": {"full_text": "enriched"}}
    object_json = json.dumps(object_raw)
    store._merge_records(
        [
            store._record(
                row_key="tweet:like::1",
                record_type="tweet",
                tweet_id="1",
                collection_type="like",
                text="captured",
                created_at_ts=1,
                raw_json=member_json,
            ),
            store._record(
                row_key="tweet_object:1",
                record_type="tweet_object",
                tweet_id="1",
                text="enriched",
                raw_json=object_json,
                enrichment_state="done",
            ),
        ]
    )
    app = FastAPI()
    app.include_router(tweets_router)
    app.include_router(internal_tweets_router)
    app.dependency_overrides[get_store] = lambda: store
    parsed = _counted_parses(monkeypatch)
    try:
        with TestClient(app) as client:
            listed = client.get("/api/v1/tweets?collection=all&sort=newest").json()["tweets"]
            assert (parsed.count(member_json), parsed.count(object_json)) == (0, 1)
            parsed.clear()
            raw = client.get("/api/tweets/1/raw").json()
            assert (parsed.count(member_json), parsed.count(object_json)) == (0, 1)
    finally:
        store.close()

    assert listed[0]["text"] == "enriched"
    assert raw == {"tweet_id": "1", "raw_json": object_raw}


def test_a_conversation_parses_each_post_once_and_keeps_video_geometry(
    tmp_path, monkeypatch
) -> None:
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    video = {"type": "video", "video_info": {"aspect_ratio": [3, 4]}}
    object_json = json.dumps(
        {"rest_id": "1", "legacy": {"full_text": "clip", "extended_entities": {"media": [video]}}}
    )
    store._merge_records(
        [
            store._record(
                row_key="tweet_object:1",
                record_type="tweet_object",
                tweet_id="1",
                text="clip",
                raw_json=object_json,
                enrichment_state="done",
            ),
            store._record(
                row_key="media:1:m1",
                record_type="media",
                tweet_id="1",
                media_key="m1",
                media_type="video",
                width=1600,
                height=900,
                position=0,
            ),
        ]
    )
    app = FastAPI()
    app.include_router(tweets_router)
    app.include_router(internal_tweets_router)
    app.dependency_overrides[get_store] = lambda: store
    parsed = _counted_parses(monkeypatch)
    try:
        with TestClient(app) as client:
            main = client.get("/api/v1/tweets/1/thread").json()["main"]
    finally:
        store.close()

    assert parsed.count(object_json) == 1
    assert main["media"][0]["aspect_ratio"] == [3, 4]
