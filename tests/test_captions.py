"""Offline X subtitles and the independent media search indexes."""

import json
from contextlib import closing
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from tests.search.conftest import _real_store, _row
from tweetnook.core.captions import Track, repeats_speech, webvtt
from tweetnook.enrichment import captions as fetching
from tweetnook.enrichment.captions import download_captions, fetch_captions
from tweetnook.storage.backend import ArchiveStore
from tweetnook.storage.ocr import OcrLine, OcrPart, OcrReading, OcrTarget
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
    assert webvtt(tracks[0].cues) == (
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


TWO_TRACKS = (
    '#EXTM3U\n#EXT-X-MEDIA:TYPE=SUBTITLES,NAME="English",LANGUAGE="en",URI="en.vtt"\n'
    '#EXT-X-MEDIA:TYPE=SUBTITLES,NAME="Spanish",LANGUAGE="es",URI="es.vtt"'
)
GOOD_VTT = "WEBVTT\n\n00:01.000 --> 00:03.000\nPlease open the window\n"
EMPTY_VTT = "WEBVTT\n\n"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "english,spanish,status,languages",
    [
        (GOOD_VTT, None, "saved", ["en"]),
        (None, GOOD_VTT, "saved", ["es"]),
        (GOOD_VTT, EMPTY_VTT, "saved", ["en"]),
        (EMPTY_VTT, EMPTY_VTT, "no_track", []),
        (EMPTY_VTT, None, "unavailable", []),
        ("not subtitles", None, "failed", []),
    ],
)
async def test_a_broken_track_keeps_the_others(english, spanish, status, languages):
    files = {"/v/master.m3u8": TWO_TRACKS, "/v/en.vtt": english, "/v/es.vtt": spanish}

    def respond(request):
        body = files[request.url.path]
        return httpx.Response(404) if body is None else httpx.Response(200, text=body)

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
        found, tracks = await fetch_captions(client, MASTER)
    assert (found, [track.language for track in tracks]) == (status, languages)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "name,vtt,status,texts",
    [
        (
            "Auto",
            "00:01.000 --> 00:03.000\n(Captions are auto-generated)\nHi, ladies.\n\n"
            "00:04.000 --> 00:05.000\n(could not transcribe the audio)\n\n"
            "00:06.000 --> 00:07.000\n(yes) or (no)\n",
            "saved",
            [(1000, "Hi, ladies."), (6000, "(yes) or (no)")],
        ),
        (
            "Auto",
            "00:01.000 --> 00:03.000\n(Untertitel werden automatisch generiert)\n"
            "(Audiotranskription war nicht möglich)\n",
            "no_track",
            [],
        ),
        ("Auto", "00:01.000 --> 00:03.000\n(音声をテキストに変換できません)\n", "no_track", []),
        (
            "English",
            "00:01.000 --> 00:03.000\n(door creaks)\nHello?\n",
            "saved",
            [(1000, "(door creaks)\nHello?")],
        ),
    ],
)
async def test_x_notes_are_left_out_of_automatic_tracks(name, vtt, status, texts):
    files = {
        "/v/master.m3u8": f'#EXTM3U\n#EXT-X-MEDIA:TYPE=SUBTITLES,NAME="{name}",'
        'LANGUAGE="en",URI="cc.vtt"',
        "/v/cc.vtt": f"WEBVTT\n\n{vtt}",
    }
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda request: httpx.Response(200, text=files[request.url.path])
        )
    ) as client:
        found, tracks = await fetch_captions(client, MASTER)
    cues = [(cue["start_ms"], cue["text"]) for track in tracks for cue in track.cues]
    assert (found, cues) == (status, texts)


def test_subtitle_files_keep_quotes_and_apostrophes_readable():
    cue = {"start_ms": 0, "end_ms": 1500, "text": """don't say "hi" <now> & then"""}
    assert webvtt([cue]) == (
        "WEBVTT\n\n00:00:00.000 --> 00:00:01.500\n"
        """don't say "hi" &lt;now&gt; &amp; then\n"""
    )


def _video(store, tweet_id, key="7_9"):
    return store._record(
        row_key=f"media:{tweet_id}:{key}",
        record_type="media",
        tweet_id=tweet_id,
        media_key=key,
        media_type="video",
        position=0,
        variants_json=json.dumps([{"url": f"https://video.twimg.com/{key}/master.m3u8"}]),
    )


def _targets(store, **options):
    return [(row["tweet_id"], row["media_key"]) for row in store.caption_targets(**options)]


@pytest.mark.asyncio
async def test_a_rate_limit_is_waited_out_then_ends_the_run(tmp_path, monkeypatch):
    slept = []

    async def sleep(seconds):
        slept.append(seconds)

    monkeypatch.setattr(fetching.asyncio, "sleep", sleep)
    refusals = {"/7_1/master.m3u8": 2, "/7_2/master.m3u8": 99}
    requested = []

    def respond(request):
        path = request.url.path
        requested.append(path)
        if refusals.get(path, 0):
            refusals[path] -= 1
            return httpx.Response(429, headers={"Retry-After": "7"})
        return httpx.Response(200, text="#EXTM3U")

    with closing(_real_store(tmp_path, [_row(n, "clip") for n in "123"])) as store:
        store._merge_records([_video(store, n, f"7_{n}") for n in "123"])
        saved = []
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            finished = await download_captions(
                store, client, store.caption_targets(), lambda row: saved.append(row["tweet_id"])
            )
        assert finished is False
        assert requested == ["/7_1/master.m3u8"] * 3 + ["/7_2/master.m3u8"] * 3
        assert [seconds for seconds in slept if seconds == 7] == [7, 7, 7, 7]
        assert saved == ["1"]
        # The refused videos aren't marked as failures, so the next run starts with them.
        assert _targets(store) == [("2", "7_2"), ("3", "7_3")]


def _checked(store, status, ago):
    store.save_captions("1", "7_9", status, [])
    with store.transaction():
        store.conn.execute(
            "UPDATE captions SET checked_at = ?", ((datetime.now(UTC) - ago).isoformat(),)
        )


@pytest.mark.parametrize(
    "status,ago,again,with_retry",
    [
        ("unavailable", timedelta(days=400), False, True),
        ("failed", timedelta(hours=20), False, True),
        ("failed", timedelta(days=4), True, True),
        ("no_track", timedelta(days=4), False, False),
    ],
)
def test_when_a_video_without_captions_is_checked_again(tmp_path, status, ago, again, with_retry):
    with closing(_real_store(tmp_path, [_row("1", "clip")])) as store:
        store._merge_records([_video(store, "1")])
        assert _targets(store) == [("1", "7_9")]
        _checked(store, status, ago)
        assert bool(_targets(store)) is again
        assert bool(_targets(store, retry_failed=True)) is with_retry


@pytest.mark.parametrize(
    "age,ago,again",
    [
        # Checked soon after the post, and not since.
        (timedelta(days=1), timedelta(hours=13), True),
        (timedelta(days=1), timedelta(hours=1), False),
        (timedelta(days=30), timedelta(days=29), True),
        # Already checked once the post was three days old.
        (timedelta(days=30), timedelta(days=20), False),
    ],
)
def test_a_new_post_is_checked_again_for_captions(tmp_path, age, ago, again):
    posted = datetime.now(UTC) - age
    tweet_id = str((int(posted.timestamp() * 1000) - 1288834974657) << 22)
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        store._merge_records(
            [
                store._record(
                    row_key=f"tweet:bookmark::{tweet_id}",
                    record_type="tweet",
                    tweet_id=tweet_id,
                    collection_type="bookmark",
                ),
                _video(store, tweet_id),
            ]
        )
        store.save_captions(tweet_id, "7_9", "no_track", [])
        with store.transaction():
            store.conn.execute(
                "UPDATE captions SET checked_at = ?", ((datetime.now(UTC) - ago).isoformat(),)
            )
        assert bool(_targets(store)) is again


def test_a_repost_gets_the_captions_of_the_post_it_shows(tmp_path):
    with closing(_real_store(tmp_path, [_row("2", "RT @bob: clip")])) as store:
        store._merge_records(
            [
                store._record(
                    row_key="tweet_object:1", record_type="tweet_object", tweet_id="1", text="clip"
                ),
                store._record(
                    row_key="relation:2",
                    record_type="tweet_relation",
                    tweet_id="2",
                    relation_type="retweet_of",
                    target_tweet_id="1",
                ),
                _video(store, "1"),
                _video(store, "2"),
            ]
        )
        assert set(_targets(store)) == {("1", "7_9"), ("2", "7_9")}
        for tweet_id in "12":
            store.save_captions(tweet_id, "7_9", "saved", [Track("en", True, [CUE])])
        assert [row["tweet_id"] for row in search_posts(store, "window").rows] == ["2"]
        # The card shows post 1's video, so the cues to jump to are listed under it.
        matches = store.caption_matching_cues(["2"], ["window"])
        cue = {**CUE, "media_key": "7_9", "index": 0}
        assert matches == {"1": [{**cue, "matched": [CUE["text"].split().index("window")]}]}


def test_overlap_respects_time_and_content():
    assert repeats_speech("Please open the wind0w", 4500, [CUE])
    assert not repeats_speech("Please open the window", 4501, [CUE])
    assert not repeats_speech("the", 2000, [CUE])
    assert not repeats_speech("open menu", 2000, [CUE])
    assert not repeats_speech("open window", None, [CUE])


def test_overlap_uses_full_line_span():
    cue = {"start_ms": 5000, "end_ms": 6000, "text": "Open the window"}
    assert repeats_speech(cue["text"], 1000, [cue], span=[1000, 3500])
    assert not repeats_speech(cue["text"], 1000, [cue], span=[1000, 3499])
    assert repeats_speech(cue["text"], None, [cue], span=[7500, 8000])
    assert not repeats_speech(cue["text"], 5500, [cue], span=[7501, 8000])


@pytest.mark.parametrize(
    "text,spoken",
    [("devoted fanbase.", "extremely devoted fan base"), ("the wayof", "the way of")],
)
def test_joined_words_match_split_cue_words(text, spoken):
    assert repeats_speech(text, 2000, [{**CUE, "text": spoken}])


def test_joined_words_count_only_once():
    cue = {**CUE, "text": "devoted fan base"}
    assert not repeats_speech("devoted fanbase fan", 2000, [cue])


def test_ocr_uses_each_lines_span_for_caption_deduplication(tmp_path):
    cue = {**CUE, "start_ms": 5000, "end_ms": 6000}
    target = OcrTarget("1", "0", 0, OcrPart.FRAMES, "media/clip.mp4")
    box = ((0, 0), (100, 0), (100, 20), (0, 20))
    lines = (
        OcrLine(cue["text"], 0.9, box, span=(1000, 5000)),
        OcrLine("Open the window", 0.9, box, span=(1000, 2000)),
    )
    with closing(_real_store(tmp_path, [_row("1", "clip", media=[{"type": "video"}])])) as store:
        store.save_captions("1", "0", "saved", [Track("en", True, [cue])])
        store.save_ocr(target, [OcrReading(640, 360, lines, time_ms=1000)], reader="test")
        post = store.ocr_post_text("1")
        assert post is not None
        first, second = post["readings"][0]["lines"]
        assert first["repeats_caption"] is True
        assert "repeats_caption" not in second
        assert store.deduped_ocr_texts(["1"]) == {"1": "Open the window"}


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
    store.save_captions("1", "0", "saved", [Track("en", True, [CUE])])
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


def test_an_index_rebuild_fills_alt_text_from_saved_payloads(tmp_path):
    """A LanceDB migration copies media rows without the column, then rebuilds the index."""
    with closing(_real_store(tmp_path, [_row("1", "photo", media=[{"type": "photo"}])])) as store:
        with store.transaction():
            store.conn.execute(
                "UPDATE archive SET raw_json=? WHERE row_key='media:1:0'",
                ('{"ext_alt_text":"red tulips"}',),
            )
        store.rebuild_search_index()
        assert [row["tweet_id"] for row in search_posts(store, "tulips in:media").rows] == ["1"]


def test_early_v16_backfills_descriptions_without_losing_ocr(tmp_path):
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
