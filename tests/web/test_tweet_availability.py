from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tweetnook.storage.backend import ArchiveStore
from tweetnook.web.availability import (
    annotate_web_tweets,
    availability_for_tweet,
    slim_raw_tweet,
    slim_web_tweets,
)
from tweetnook.web.deps import get_store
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
    assert middle["qt_media"] == middle["quoted_tweet"]["media"]
    assert "quoted_tweet" not in middle["quoted_tweet"]
    stored = by_id["quoted_tweet"]["quoted_tweet"]
    assert (stored["text"], stored["author"]["username"]) == ("stored nested text", "carol")
    assert by_id["quoted_tweet"]["qt_media"][0]["download"]["local_path"] == "media/nested.jpg"
    assert by_id["quoted_tweet"]["qt_media"][0]["aspect_ratio"] == [3, 4]
    retweet_quote = retweet["retweeted_tweet"]["quoted_tweet"]
    assert retweet_quote["quoted_tweet"]["tweet_id"] == "deepest-3"

    slim_web_tweets([embedded])
    assert "edit_control" not in middle["quoted_tweet"]["raw_json"]
    store.close()


FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "web_raw_tweets.json"


def test_abbreviated_fixture_matches_the_current_raw_json_pruning() -> None:
    fixture = json.loads(FIXTURE.read_text())
    tweets = copy.deepcopy(fixture["full"])

    slim_web_tweets(tweets)

    # The JS asset suite renders both sides of this fixture and requires identical output.
    assert tweets == fixture["slim"]


def test_slim_raw_tweet_drops_unrendered_fields_and_keeps_shape() -> None:
    raw = {
        "__typename": "Tweet",
        "rest_id": "1",
        "edit_control": {"edit_tweet_ids": ["1"]},
        "views": {"count": "5", "state": "EnabledWithCount"},
        "core": {
            "user_results": {"result": {"rest_id": "9", "avatar": {}, "legacy": {"name": "A"}}}
        },
        "legacy": {
            "full_text": "@alice",
            "display_text_range": [0, 6],
            "lang": "en",
            "entities": {
                "hashtags": [{"text": "x"}],
                "urls": [{"url": "u", "indices": [0, 1]}],
                "user_mentions": [{"screen_name": "alice", "indices": [0, 6], "id": 9}],
            },
            "retweeted_status_result": {"result": {"rest_id": "2", "source": "web"}},
        },
        "quoted_status_result": {"result": {"rest_id": "3", "is_translatable": False}},
    }

    assert slim_raw_tweet(raw) == {
        "__typename": "Tweet",
        "rest_id": "1",
        "views": {"count": "5"},
        "core": {"user_results": {"result": {"rest_id": "9", "legacy": {"name": "A"}}}},
        "legacy": {
            "full_text": "@alice",
            "display_text_range": [0, 6],
            "entities": {
                "urls": [{"url": "u"}],
                "user_mentions": [{"screen_name": "alice", "indices": [0, 6]}],
            },
            "retweeted_status_result": {"result": {"rest_id": "2"}},
        },
        "quoted_status_result": {"result": {"rest_id": "3"}},
    }
    assert slim_raw_tweet(None) is None and slim_raw_tweet("text") == "text"


def test_slim_raw_tweet_keeps_note_tweet_links_for_the_full_text() -> None:
    legacy_url = {"url": "https://t.co/a", "expanded_url": "https://a.example", "indices": [0, 1]}
    note_url = {"url": "https://t.co/b", "expanded_url": "https://b.example", "display_url": "b"}
    raw = {
        "rest_id": "1",
        "legacy": {"full_text": "short", "entities": {"urls": [legacy_url]}},
        "note_tweet": {
            "is_expandable": True,
            "note_tweet_results": {
                "result": {"text": "long", "entity_set": {"urls": [dict(legacy_url), note_url]}}
            },
        },
    }

    assert slim_raw_tweet(raw)["legacy"]["entities"]["urls"] == [
        {"url": "https://t.co/a", "expanded_url": "https://a.example"},
        note_url,
    ]
    assert slim_raw_tweet(raw)["note_tweet"] == {"is_expandable": True}


def test_lists_abbreviate_raw_json_and_raw_endpoint_returns_stored_documents(tmp_path) -> None:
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
    app.dependency_overrides[get_store] = lambda: store
    try:
        with TestClient(app) as client:
            listed = client.get("/api/tweets?collection=all&sort=newest").json()["tweets"]
            member = client.get("/api/tweets/1/raw")
            context = client.get("/api/tweets/2/raw")
            missing = client.get("/api/tweets/3/raw")
    finally:
        store.close()

    assert listed[0]["raw_json"] == {"rest_id": "1", "legacy": {"full_text": "member"}}
    assert member.json() == {"tweet_id": "1", "raw_json": member_raw}
    assert context.json() == {"tweet_id": "2", "raw_json": object_raw}
    assert missing.status_code == 404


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
    app.dependency_overrides[get_store] = lambda: store
    try:
        with TestClient(app) as client:
            first = client.get("/api/tweets/100/quotes?limit=2").json()
            second = client.get("/api/tweets/100/quotes?page=2&limit=2").json()
            thread = client.get("/api/tweets/100").json()
    finally:
        store.close()

    assert first["total"] == second["total"] == thread["main"]["local_quote_count"] == 3
    # Newest first: the relation-only source, the stranger's quote, then the liked one.
    relation_only, stranger = first["tweets"]
    (member,) = second["tweets"]
    assert member["tweet_id"] == "301"
    assert member["collection"]["type"] == "like"
    assert stranger["tweet_id"] == "302"
    assert stranger["collection"] is None
    assert stranger["synced_at"] == "2026-10-01T00:00:00+00:00"
    assert stranger["author"]["username"] == "stranger"
    assert stranger["raw_json"]["legacy"]["full_text"] == "stranger quote"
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


def test_list_cards_drop_unread_media_card_and_article_fields() -> None:
    download = {"state": "done", "local_path": "media/a.mp4", "sha256": "x", "byte_size": 9}
    media = {"type": "video", "url": "u", "variants": [{"url": "v"}], "download": download}
    bindings = [
        {"key": "title", "value": {"string_value": "Title"}},
        {"key": "player_url", "value": {"string_value": "https://player"}},
    ]
    article = {"title": "A", "content_text": "word " * 200, "content_state": {"blocks": []}}
    tweet = {
        "tweet_id": "1",
        "raw_json": {
            "card": {
                "rest_id": "card://1",
                "legacy": {"name": "summary", "binding_values": bindings},
            }
        },
        "media": [media],
        "urls": [{"short_url": "https://t.co/x"}],
        "article": copy.deepcopy(article),
    }
    thread_tweet = copy.deepcopy(tweet)

    slim_web_tweets([tweet], list_cards=True)
    slim_web_tweets([thread_tweet])

    assert tweet["media"] == [
        {"type": "video", "url": "u", "download": {"local_path": "media/a.mp4"}}
    ]
    assert "urls" not in tweet
    assert tweet["raw_json"]["card"] == {
        "legacy": {"name": "summary", "binding_values": [bindings[0]]}
    }
    assert tweet["article"]["content_text"] == ("word " * 200)[:600]
    assert tweet["article"]["content_preview"] is True
    assert "content_state" not in tweet["article"]
    # The post view keeps the full article body.
    assert thread_tweet["article"] == article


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
    ("saved_note", "recorded", "history"),
    [
        # Seen unchanged since it was saved: nothing to show.
        ("Note", [{"text": "Note"}], False),
        # The check saw a different note than the one saved with the tweet.
        ("Old", [{"text": "New"}], True),
        # The only recorded version was taken down.
        (None, [{"text": "Note"}, None], True),
        # Two recorded versions.
        (None, [{"text": "v1"}, {"text": "v2"}], True),
    ],
)
def test_note_history_needs_a_change(tmp_path, saved_note, recorded, history):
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
        assert tweet.get("note_history", False) is history
        pivot = tweet["raw_json"].get("birdwatch_pivot")
        if pivot:
            assert pivot.get("note_history", False) is history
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
