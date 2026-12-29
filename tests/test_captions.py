"""Offline X subtitles and the independent media search indexes."""

import httpx
import pytest

from tests.search.conftest import _real_store, _row
from tweetnook.core.captions import Track, repeats_speech
from tweetnook.enrichment.captions import fetch_captions
from tweetnook.storage.search_query import search_posts

MASTER = "https://video.twimg.com/v/master.m3u8"
CUE = {"start_ms": 1000, "end_ms": 3000, "text": "Please open the window"}


@pytest.mark.asyncio
async def test_stitch_segments_and_strip_word_timings():
    files = {
        "/v/master.m3u8": '#EXTM3U\n#EXT-X-MEDIA:TYPE=SUBTITLES,NAME="Auto",'
        'LANGUAGE="en",URI="cc/list.m3u8"',
        "/v/cc/list.m3u8": "#EXTM3U\n#EXTINF:5,\na.vtt\n#EXTINF:5,\nb.vtt",
        "/v/cc/a.vtt": "WEBVTT\n\n00:01.000 --> 00:03.000\nPlease <X-word-ms>open the window\n",
        "/v/cc/b.vtt": "WEBVTT\n\n00:05.000 --> 00:06.000\nNext line\n",
    }
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda request: httpx.Response(200, text=files[request.url.path])
        )
    ) as client:
        status, tracks = await fetch_captions(client, MASTER)
    assert status == "saved"
    assert tracks[0].auto and tracks[0].language == "en"
    assert tracks[0].cues == [CUE, {"start_ms": 5000, "end_ms": 6000, "text": "Next line"}]
    assert tracks[0].vtt == (
        "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nPlease open the window\n\n"
        "00:00:05.000 --> 00:00:06.000\nNext line\n"
    )


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "code,expected",
    [(403, "unavailable"), (404, "unavailable"), (410, "unavailable"), (503, "failed")],
)
async def test_fetch_status(code, expected):
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(code))
    ) as client:
        assert await fetch_captions(client, MASTER) == (expected, [])


@pytest.mark.asyncio
async def test_reject_foreign_subtitle_uri():
    def respond(request):
        assert str(request.url) == MASTER
        return httpx.Response(
            200, text='#EXTM3U\n#EXT-X-MEDIA:TYPE=SUBTITLES,URI="//other.test/a.vtt"'
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
        assert await fetch_captions(client, MASTER) == ("failed", [])


def test_overlap_respects_time_and_content():
    assert repeats_speech("Please open the wind0w", 4500, [CUE])
    assert not repeats_speech("Please open the window", 4501, [CUE])
    assert not repeats_speech("the", 2000, [CUE])
    assert not repeats_speech("open menu", 2000, [CUE])
    assert not repeats_speech("open window", None, [CUE])


def test_search_rebuild_and_prune(tmp_path):
    store = _real_store(
        tmp_path,
        [
            _row("1", "clip", media=[{"type": "video"}]),
            _row("2", "photo", media=[{"type": "photo"}]),
        ],
    )
    with store.transaction():
        store.conn.execute("UPDATE archive SET alt_text='red balloon' WHERE row_key='media:2:0'")
    store.save_captions("1", "0", "saved", [Track("en", True, [CUE], "WEBVTT")])
    store.rebuild_search_index()
    for word, post in [("window", "1"), ("balloon", "2")]:
        for query in [word, word + " in:media"]:
            assert [r["tweet_id"] for r in search_posts(store, query).rows] == [post]
        assert not search_posts(store, word + " in:text").rows
    store.apply_prune(["1", "2"])
    assert not store.caption_tracks(["1"])
    assert not store.caption_texts(["1"])
    assert not store.conn.execute("SELECT 1 FROM alt_text_fts").fetchall()
    store.close()


def test_early_v16_backfills_descriptions_without_losing_ocr(tmp_path):
    from tweetnook.storage.backend import ArchiveStore
    from tweetnook.storage.schema import pending_upgrade_version

    store = _real_store(tmp_path, [_row("1", "photo", media=[{"type": "photo"}])])
    with store.transaction():
        store.conn.execute("INSERT INTO ocr_text(tweet_id,text) VALUES ('1','sign')")
        store.conn.execute(
            "UPDATE archive SET raw_json=? WHERE row_key='media:1:0'",
            ('{"ext_alt_text":"red tulips"}',),
        )
        for trigger in ("alt_text_INSERT", "alt_text_UPDATE", "alt_text_DELETE"):
            store.conn.execute(f"DROP TRIGGER {trigger}")
        store.conn.execute("DROP VIEW alt_text")
        store.conn.execute("DROP INDEX idx_archive_alt_text")
        store.conn.execute("DROP TABLE alt_text_fts")
        store.conn.execute("DROP TABLE caption_text_fts")
        store.conn.execute("DROP TABLE caption_text")
        store.conn.execute("DROP TABLE captions")
        store.conn.execute("ALTER TABLE archive DROP COLUMN alt_text")
    path = store.db_path
    store.close()
    assert pending_upgrade_version(path) == 16
    store = ArchiveStore(path, create=False)
    assert store.ocr_post_texts(["1"]) == {"1": "sign"}
    assert [row["tweet_id"] for row in search_posts(store, "tulips in:media").rows] == ["1"]
    assert pending_upgrade_version(path) is None
    store.close()
