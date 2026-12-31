"""A job's batch and a post saved beside it, after the batch looked and before it was written."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import pytest

from tests.conftest import make_tweet_result, make_url_entity, make_video_media
from tests.storage.test_field_ownership import persist_from, persist_like_page, timeline_tweet
from tweetnook.enrichment.availability import record_unavailable
from tweetnook.storage import open_archive_store
from tweetnook.storage.ingestion import ImportObservation
from tweetnook.storage.records import PageBuffer
from tweetnook.storage.search_query import search_posts

# Each provider keys the same video its own way.
VIDEO_KEY = {"live_graphql": "7_555", "fxtwitter": "13_555"}


def _reply(source: str) -> dict[str, Any]:
    return make_tweet_result(
        "200",
        f"copy from {source}",
        user_id="9",
        in_reply_to_status_id="100",
        conversation_id="100",
        media=[
            make_video_media(
                VIDEO_KEY[source],
                "https://pbs.twimg.com/poster.jpg",
                bitrate_url=f"https://video.twimg.com/{source}.mp4",
            )
        ],
        urls=[make_url_entity("https://t.co/a", "https://example.com/a")],
    )


def _rows(store: Any, record_type: str) -> list[dict[str, Any]]:
    rows = store.conn.execute(
        "SELECT * FROM archive WHERE record_type = ? ORDER BY row_key", (record_type,)
    )
    return [dict(row) for row in rows]


@pytest.fixture
def stores(paths):
    job = open_archive_store(paths, create=True)
    beside = open_archive_store(paths, create=False)
    yield job, beside
    beside.close()
    job.close()


def _buffer_thread(store: Any, buffer: PageBuffer) -> None:
    store.persist_thread_detail(
        focal_tweet_id="100",
        tweets=[timeline_tweet(_reply("live_graphql"))],
        raw_json={},
        cursor=buffer,
    )


def test_a_video_saved_while_a_job_worked_is_listed_once(stores) -> None:
    job, beside = stores
    buffer = PageBuffer()
    _buffer_thread(job, buffer)
    persist_from(beside, "fxtwitter", _reply("fxtwitter"))
    [saved] = beside.list_media_rows(states={"pending"})
    beside.merge_rows(
        [
            beside.build_media_download_update(
                saved,
                download_state="done",
                local_path="media/200/13_555.mp4",
                sha256="abc",
                byte_size=3,
                content_type="video/mp4",
                thumbnail_local_path=None,
                thumbnail_sha256=None,
                thumbnail_byte_size=None,
                thumbnail_content_type=None,
                downloaded_at="2026-01-01T00:00:00+00:00",
                download_error=None,
            )
        ]
    )

    job.flush(buffer)

    [media] = _rows(job, "media")
    assert (media["row_key"], media["media_key"]) == ("media:200:13_555", "13_555")
    assert media["provenance_source"] == "live_graphql"
    assert media["media_url"] == "https://video.twimg.com/live_graphql-hd.mp4"
    assert (media["download_state"], media["local_path"]) == ("done", "media/200/13_555.mp4")
    [post] = _rows(job, "tweet_object")
    assert (post["source"], post["text"]) == ("live_graphql", "copy from live_graphql")


def test_the_result_matches_a_job_that_looked_after_the_save(paths, tmp_path) -> None:
    from tweetnook.config import XDGPaths, ensure_paths

    def outcome(root: str, save_first: bool) -> list[dict[str, Any]]:
        base = tmp_path / root
        store = open_archive_store(
            ensure_paths(
                XDGPaths(config_dir=base / "c", data_dir=base / "d", cache_dir=base / "k")
            ),
            create=True,
        )
        buffer = PageBuffer()
        if save_first:
            persist_from(store, "fxtwitter", _reply("fxtwitter"))
        _buffer_thread(store, buffer)
        if not save_first:
            persist_from(store, "fxtwitter", _reply("fxtwitter"))
        store.flush(buffer)
        rows = [
            {name: value for name, value in row.items() if not name.endswith("_at")}
            for kind in ("tweet_object", "tweet_relation", "media", "url", "url_ref")
            for row in _rows(store, kind)
        ]
        store.close()
        return rows

    looked_after = outcome("after", save_first=True)
    assert {row["record_type"] for row in looked_after} == {
        "tweet_object",
        "tweet_relation",
        "media",
        "url",
        "url_ref",
    }
    assert outcome("before", save_first=False) == looked_after


def test_an_unavailable_answer_keeps_the_copy_saved_meanwhile(stores) -> None:
    job, beside = stores
    buffer = PageBuffer()
    record_unavailable(
        job,
        tweet_id="200",
        operation="FxTwitterStatus",
        payload={"status": {"type": "tombstone"}},
        http_status=404,
        reason="deleted",
        detail=None,
        cursor=buffer,
    )
    persist_from(beside, "fxtwitter", _reply("fxtwitter"))

    job.flush(buffer)

    [post] = _rows(job, "tweet_object")
    assert (post["text"], post["source"]) == ("copy from fxtwitter", "fxtwitter")
    assert '"full_text": "copy from fxtwitter"' in post["raw_json"]
    assert (post["enrichment_state"], post["enrichment_reason"]) == (
        "terminal_unavailable",
        "deleted",
    )


def test_an_imported_like_does_not_replace_the_copy_saved_meanwhile(stores) -> None:
    job, beside = stores
    like = timeline_tweet(make_tweet_result("200", "text from the export"))

    def save_beside(_observation: ImportObservation) -> None:
        persist_from(beside, "fxtwitter", _reply("fxtwitter"))

    job.ingest_import_batch([ImportObservation(like)], membership="like", after_item=save_beside)

    [post] = _rows(job, "tweet_object")
    assert (post["text"], post["source"]) == ("copy from fxtwitter", "fxtwitter")
    assert (post["enrichment_state"], post["author_id"]) == ("done", "9")
    assert [row["collection_type"] for row in _rows(job, "tweet")] == ["like"]


def test_a_link_fetched_meanwhile_keeps_its_title(stores) -> None:
    job, beside = stores
    buffer = PageBuffer()
    _buffer_thread(job, buffer)
    persist_from(beside, "fxtwitter", _reply("fxtwitter"))
    [link] = beside.list_url_rows(states={"pending"})
    beside.merge_rows(
        [
            beside.build_url_unfurl_update(
                link,
                http_status=200,
                final_url="https://example.com/a",
                canonical_url="https://example.com/a",
                title="Fetched title",
                description=None,
                site_name=None,
                content_type="text/html",
                unfurl_state="done",
                last_fetched_at="2026-01-01T00:00:00+00:00",
                download_error=None,
            )
        ]
    )

    job.flush(buffer)

    [url] = _rows(job, "url")
    assert (url["title"], url["unfurl_state"], url["source"]) == (
        "Fetched title",
        "done",
        "live_graphql",
    )


def test_a_page_is_searchable_after_merging_with_a_post_saved_meanwhile(stores) -> None:
    job, beside = stores
    saved_beside: list[Callable[[], None]] = [
        lambda: persist_from(beside, "fxtwitter", _reply("fxtwitter"))
    ]
    write = job._write_buffer

    def write_after_the_other_save(buffer: PageBuffer) -> None:
        # persist_page builds and writes in one call, so the other save goes in between here.
        saved_beside.pop()()
        write(buffer)

    job._write_buffer = write_after_the_other_save
    persist_like_page(job, _reply("live_graphql"))

    assert not saved_beside
    assert len(_rows(job, "media")) == 1
    assert [row["tweet_id"] for row in search_posts(job, "copy").rows] == ["200"]
