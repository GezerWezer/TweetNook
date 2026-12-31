"""Saving a page of replies from FxTwitter beside whatever the archive already holds."""

from __future__ import annotations

import sqlite3
from typing import Any

import pytest

from tests.conftest import (
    make_photo_media,
    make_tweet_result,
    make_url_entity,
    make_video_media,
)
from tests.storage.test_field_ownership import persist_from, persist_like_page, timeline_tweet
from tweetnook.storage import open_archive_store
from tweetnook.storage.details import FxRepliesProgress

HALFWAY = FxRepliesProgress(cursor="next-page", ended=False, reply_count=12)


@pytest.fixture
def store(paths):
    opened = open_archive_store(paths, create=True)
    persist_like_page(opened, make_tweet_result("100", "the post", conversation_id="100"))
    yield opened
    opened.close()


def _reply(tweet_id: str, text: str = "a reply", **kwargs: Any) -> dict[str, Any]:
    return make_tweet_result(
        tweet_id,
        text,
        user_id="9",
        conversation_id="100",
        in_reply_to_status_id="100",
        **kwargs,
    )


def _video(media_key: str, provider: str) -> dict[str, Any]:
    return make_video_media(
        media_key,
        f"https://pbs.twimg.com/{provider}.jpg",
        bitrate_url=f"https://video.twimg.com/{provider}.mp4",
    )


def _rows(store: Any) -> dict[str, dict[str, Any]]:
    return {row["row_key"]: dict(row) for row in store.conn.execute("SELECT * FROM archive")}


def _kinds(rows: Any) -> dict[str, int]:
    kinds: dict[str, int] = {}
    for row in rows:
        kinds[row["record_type"]] = kinds.get(row["record_type"], 0) + 1
    return kinds


def test_a_new_reply_is_saved_with_what_it_carries(store) -> None:
    before = _rows(store)
    reply = _reply(
        "200",
        media=[make_photo_media("3_1", "https://pbs.twimg.com/media/a.jpg")],
        urls=[make_url_entity("https://t.co/a", "https://example.com/a")],
        quoted_tweet=make_tweet_result("300", "quoted", user_id="8"),
    )

    assert store.persist_fx_replies("100", [reply], HALFWAY) == ["200"]

    added = {key: row for key, row in _rows(store).items() if key not in before}
    # Both posts, the reply and quote links, the photo, the link and its place, the progress.
    assert _kinds(added.values()) == {
        "tweet_object": 2,
        "tweet_relation": 2,
        "media": 1,
        "url": 1,
        "url_ref": 1,
        "raw_capture": 1,
    }
    # A media row's source says where in the post it came from, not which provider sent it.
    assert {row["source"] for row in added.values() if row["record_type"] != "media"} == {
        "fxtwitter"
    }
    assert {row["download_state"] for row in added.values() if row["record_type"] == "media"} == {
        "pending"
    }
    assert [relation["tweet_id"] for relation in store.reply_subtree("100")[0]] == ["200"]


def test_nothing_already_saved_is_touched(store) -> None:
    saved = _reply(
        "200",
        "X's copy",
        media=[_video("7_1", "x")],
        urls=[make_url_entity("https://t.co/a", "https://example.com/a")],
    )
    store.persist_thread_detail(
        focal_tweet_id="100", tweets=[timeline_tweet(saved)], raw_json={"ok": True}
    )
    before = _rows(store)
    again = _reply(
        "200",
        "FxTwitter's copy",
        # Each provider keys the same video its own way.
        media=[_video("13_1", "fx")],
        urls=[make_url_entity("https://t.co/b", "https://example.com/b")],
        quoted_tweet=make_tweet_result("300", "quoted", user_id="8"),
    )
    new = _reply("201", urls=[make_url_entity("https://t.co/c", "https://example.com/a")])

    assert store.persist_fx_replies("100", [again, new], HALFWAY) == ["201"]

    after = _rows(store)
    assert {key: after[key] for key in before} == before
    # The quoted post is new, though the post quoting it isn't; the link is already saved.
    added = [row for key, row in after.items() if key not in before]
    assert _kinds(added) == {
        "tweet_object": 2,
        "tweet_relation": 1,
        "url_ref": 1,
        "raw_capture": 1,
    }


def test_a_saved_post_not_known_to_be_a_reply_joins_the_conversation(store) -> None:
    liked = _reply("200", "a reply the person liked")
    del liked["legacy"]["in_reply_to_status_id_str"]
    persist_like_page(store, liked)
    assert store.reply_subtree("100")[0] == []
    before = _rows(store)

    assert store.persist_fx_replies("100", [_reply("200", "again")], HALFWAY) == ["200"]

    after = _rows(store)
    assert {key: after[key] for key in before} == before
    assert [relation["tweet_id"] for relation in store.reply_subtree("100")[0]] == ["200"]
    # It is in the conversation now, so another page with it brings nothing new.
    assert store.persist_fx_replies("100", [_reply("200")], HALFWAY) == []


def test_xs_copy_replaces_the_reply_later(store) -> None:
    video = _video("13_1", "fx")
    store.persist_fx_replies("100", [_reply("200", "FxTwitter's copy", media=[video])], HALFWAY)
    from_x = _reply("200", "X's copy", media=[_video("7_1", "x")])

    persist_from(store, "live_graphql", from_x)

    row = store.current_objects(["200"])["200"]
    assert (row["text"], row["source"]) == ("X's copy", "live_graphql")
    assert len([row for row in _rows(store).values() if row["record_type"] == "media"]) == 1


def test_progress_is_one_row_that_moves(store) -> None:
    assert store.fx_replies_progress("100") is None

    store.persist_fx_replies("100", [_reply("200")], HALFWAY)
    halfway = store.fx_replies_progress("100")
    store.persist_fx_replies("100", [], FxRepliesProgress(None, ended=True, reply_count=13))
    end = store.fx_replies_progress("100")

    assert (halfway.cursor, halfway.ended, halfway.reply_count) == ("next-page", False, 12)
    assert (end.cursor, end.ended, end.reply_count) == (None, True, 13)
    assert end.saved_at >= halfway.saved_at
    assert len(store.list_target_captures("100", ("FxTwitterConversation",))) == 1


def test_a_page_and_its_place_are_saved_together(store) -> None:
    store.persist_fx_replies("100", [_reply("200")], HALFWAY)
    before = _rows(store)
    # The place is written after the replies, so they're in the transaction when this fails.
    store.conn.execute(
        "CREATE TEMP TRIGGER fail_place BEFORE UPDATE ON archive "
        "WHEN NEW.record_type = 'raw_capture' "
        "AND EXISTS (SELECT 1 FROM archive WHERE tweet_id = '201') "
        "BEGIN SELECT RAISE(ABORT, 'replies were written first'); END"
    )

    with pytest.raises(sqlite3.IntegrityError, match="replies were written first"):
        store.persist_fx_replies(
            "100", [_reply("201")], FxRepliesProgress("page-3", ended=False, reply_count=12)
        )

    assert _rows(store) == before
