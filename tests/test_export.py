from __future__ import annotations

import gzip
import json
import os
import sqlite3
from dataclasses import replace
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile

import pytest

from tests.conftest import (
    make_article_result,
    make_link_card,
    make_photo_media,
    make_tweet_detail_response,
    make_tweet_result,
    make_url_entity,
    make_video_media,
)
from tweetnook.core.captions import Track
from tweetnook.core.timeline_parsing import TimelineTweet
from tweetnook.export import posts as export_module
from tweetnook.export.json_export import ExportSummary, export_json_archive
from tweetnook.storage import open_archive_store
from tweetnook.storage.ocr import OcrLine, OcrPart, OcrReading, OcrTarget


def _complex_tweet(tweet_id: str = "100") -> TimelineTweet:
    quoted = make_tweet_result(
        "200",
        "quoted short",
        user_id="2000",
        urls=[
            make_url_entity(
                "https://t.co/quoted",
                "https://quoted.example.com/post",
                display_url="quoted.example.com/post",
            )
        ],
        media=[
            make_video_media(
                "7_quoted",
                "https://pbs.twimg.com/ext_tw_video_thumb/quoted.jpg",
                bitrate_url="https://video.twimg.com/ext_tw_video/quoted.mp4",
            )
        ],
    )
    raw = make_tweet_result(
        tweet_id,
        "root short",
        user_id="1000",
        note_text="root longform text",
        urls=[
            make_url_entity(
                "https://t.co/root",
                "https://example.com/story?utm_source=x&keep=1",
                display_url="example.com/story",
            )
        ],
        media=[make_photo_media("3_root", "https://pbs.twimg.com/media/root.jpg")],
        quoted_tweet=quoted,
        article=make_article_result(
            "article-1",
            title="Article title",
            preview_text="Article preview",
            plain_text="Article body",
            url="https://x.com/i/article/123",
        ),
    )
    return TimelineTweet(
        tweet_id=tweet_id,
        text="root longform text",
        author_id="1000",
        author_username="user1000",
        author_display_name="User 1000",
        created_at="Sat Mar 14 00:00:00 +0000 2026",
        sort_index="10",
        raw_json=raw,
    )


def _tweet(tweet_id: str, text: str, *, sort_index: str = "1", **result) -> TimelineTweet:
    raw = make_tweet_result(tweet_id, text, **result)
    return TimelineTweet(
        tweet_id=tweet_id,
        text=text,
        author_id="100",
        author_username="user100",
        author_display_name="User 100",
        created_at="Sat Mar 14 00:00:00 +0000 2026",
        sort_index=sort_index,
        raw_json=raw,
    )


def _save(store, collection: str, *tweets: TimelineTweet) -> None:
    store.persist_page(
        operation="Bookmarks" if collection == "bookmark" else "Likes",
        collection_type=collection,
        cursor_in=None,
        cursor_out=None,
        http_status=200,
        raw_json={"ok": True},
        tweets=list(tweets),
        last_head_tweet_id=tweets[0].tweet_id,
        backfill_cursor=None,
        backfill_incomplete=False,
    )


@pytest.fixture
def store(paths):
    store = open_archive_store(paths, create=True)
    assert store is not None
    yield store
    store.close()


def _mark_downloaded(
    store,
    media_key: str,
    path: str,
    thumbnail: str | None = None,
    *,
    checksum: str | None = "ab" * 32,
    thumbnail_checksum: str | None = None,
) -> None:
    [row] = [
        row for row in store._query(expr="record_type = 'media'") if row["media_key"] == media_key
    ]
    store.merge_rows(
        [
            store.build_media_download_update(
                row,
                download_state="done",
                local_path=path,
                sha256=checksum,
                byte_size=1234,
                content_type="image/jpeg",
                thumbnail_local_path=thumbnail,
                thumbnail_sha256=thumbnail_checksum,
                thumbnail_byte_size=None,
                thumbnail_content_type=None,
                downloaded_at="2026-03-15T00:00:00+00:00",
                download_error=None,
            )
        ]
    )


def _export(store, tmp_path: Path, **options) -> dict:
    out_path = tmp_path / "archive.json"
    summary = export_json_archive(
        store, collection=options.pop("collection", "all"), out_path=out_path, **options
    )
    payload = json.loads(out_path.read_text(encoding="utf-8"))
    assert summary.posts == len(payload["posts"])
    return payload


def _by_id(payload: dict) -> dict[str, dict]:
    return {post["tweet_id"]: post for post in payload["posts"]}


def test_export_describes_itself_and_each_post(store, tmp_path) -> None:
    _save(store, "bookmark", _complex_tweet())

    payload = _export(store, tmp_path, collection="bookmarks")

    assert payload["format"] == "tweetnook"
    assert payload["schema_version"] == 1
    assert payload["collection"] == "bookmarks"
    assert payload["query"] is None
    [post] = payload["posts"]
    assert post["url"] == "https://x.com/user1000/status/100"
    assert post["created_at"] == "2026-03-14T00:00:00Z"
    assert post["source"] == "x"
    assert post["lang"] == "en"
    assert post["conversation_id"] == "100"
    assert post["text"] == "root longform text"
    assert post["related"] is False
    assert post["article"]["title"] == "Article title"
    assert post["article"]["content_text"] == "Article body"
    assert post["article"]["media"][0]["source"] == "article_cover"
    [link] = post["links"]
    assert link["expanded_url"] == "https://example.com/story?utm_source=x&keep=1"
    assert link["page"]["canonical_url"] == "https://example.com/story?keep=1"
    # The quoted post is filled in the same way.
    assert post["quoted_tweet"]["links"][0]["page"]["url"] == "https://quoted.example.com/post"
    assert [variant["url"] for variant in post["quoted_tweet"]["media"][0]["variants"]] == [
        "https://video.twimg.com/ext_tw_video/quoted.m3u8",
        "https://video.twimg.com/ext_tw_video/quoted.mp4",
        "https://video.twimg.com/ext_tw_video/quoted-hd.mp4",
    ]
    # Neither the web app's layout hints nor the payload X sent are part of the format.
    assert "display" not in post
    assert "raw_json" not in post
    assert "history" not in post


def test_export_lists_every_collection_and_marks_hidden_posts(store, tmp_path) -> None:
    _save(store, "like", _tweet("1", "both", sort_index="70"), _tweet("2", "liked"))
    _save(store, "bookmark", _tweet("1", "both", sort_index="80"))
    store.set_tweet_hidden("2", True)

    posts = _by_id(_export(store, tmp_path, collection="likes"))

    assert set(posts) == {"1", "2"}
    assert {item["name"]: item["sort_index"] for item in posts["1"]["collections"]} == {
        "likes": "70",
        "bookmarks": "80",
    }
    assert posts["1"]["hidden"] is False
    assert posts["2"]["hidden"] is True


def test_export_names_saved_files_by_their_place_in_the_data_folder(store, tmp_path) -> None:
    _save(store, "bookmark", _complex_tweet())
    _mark_downloaded(store, "3_root", "media/100/root.jpg")

    [post] = _export(store, tmp_path)["posts"]

    [photo] = post["media"]
    assert photo["file"] == {
        "path": "media/100/root.jpg",
        "sha256": "ab" * 32,
        "byte_size": 1234,
        "content_type": "image/jpeg",
    }
    assert photo["thumbnail_file"] is None
    assert "download" not in photo
    assert post["quoted_tweet"]["media"][0]["file"] is None


def test_export_includes_media_text(store, tmp_path) -> None:
    video = make_video_media(
        "7_1", "https://pbs.twimg.com/poster.jpg", bitrate_url="https://video.twimg.com/1.mp4"
    )
    _save(store, "like", _tweet("1", "a clip", media=[video]), _tweet("2", "no media"))
    cues = [{"start_ms": 0, "end_ms": 900, "text": "Hello there"}]
    store.save_captions("1", "7_1", "saved", [Track("en", True, cues)])
    box = ((0, 0), (9, 0), (9, 9), (0, 9))
    store.save_ocr(
        OcrTarget("1", "7_1", 0, OcrPart.FRAMES, "media/1/1.mp4"),
        [OcrReading(640, 480, (OcrLine("Café menu", 0.9, box, None, (500, 1500)),), time_ms=700)],
        reader="test-reader",
    )

    payload = _export(store, tmp_path)

    posts = _by_id(payload)
    assert posts["1"]["media"][0]["captions"] == [{"language": "en", "auto": True, "cues": cues}]
    assert posts["1"]["ocr"] == {
        "text": "Café menu",
        "readings": [
            {
                "media_key": "7_1",
                "part": "frames",
                "time_ms": 700,
                "lines": [{"text": "Café menu", "span": [500, 1500]}],
            }
        ],
    }
    assert posts["2"]["ocr"] is None
    assert "Café menu" in (tmp_path / "archive.json").read_text(encoding="utf-8")


def test_export_says_who_wrote_the_tags(store, tmp_path) -> None:
    _save(store, "like", _tweet("1", "mine"), _tweet("2", "an agent's"), _tweet("3", "untagged"))
    store.set_post_tags("1", ["Cooking"], description="Dinner")
    store.save_tagging_result(
        "2",
        tags=["Trains"],
        description="A train",
        tagger="codex",
        sources=["https://a.example/"],
        model="some-model",
        effort="high",
        rules_version="r1",
    )

    posts = _by_id(_export(store, tmp_path))

    assert posts["1"]["tags"] == {
        "tags": ["Cooking"],
        "description": "Dinner",
        "description_by": "owner",
        "tagger": None,
    }
    tagger = posts["2"]["tags"]["tagger"]
    assert tagger.pop("tagged_at").endswith("Z")
    assert tagger == {
        "name": "codex",
        "model": "some-model",
        "effort": "high",
        "rules_version": "r1",
        "unsure": [],
        "sources": ["https://a.example/"],
    }
    assert posts["2"]["tags"]["description_by"] == "codex"
    assert posts["3"]["tags"] is None


def test_export_history_and_raw_payloads_are_optional(store, tmp_path) -> None:
    _save(store, "like", _tweet("1", "noted"))
    for text, seen_at in (("First", "2026-03-15T00:00:00Z"), ("Second", "2026-03-16T00:00:00Z")):
        store.record_community_note("1", {"text": text}, seen_at=seen_at)

    [post] = _export(store, tmp_path, history=True, raw=True)["posts"]

    assert [version["text"] for version in post["note_versions"]] == ["Second", "First"]
    assert "saved" in {event["type"] for event in post["history"]["events"]}
    assert post["raw_json"]["legacy"]["full_text"] == "noted"


def test_raw_payloads_are_exported_as_saved(store, tmp_path) -> None:
    link = "https://t.co/note1"
    noted = make_tweet_result("2", "noted")
    noted["birdwatch_pivot"] = {
        "subtitle": {
            "text": "See example.org",
            "entities": [{"fromIndex": 4, "toIndex": 15, "ref": {"url": link}}],
        }
    }
    _save(store, "like", _tweet("1", "first copy"), replace(_tweet("2", "noted"), raw_json=noted))
    # Post 1 is shown from the copy a later check fetched, not the one saved with the like.
    fetched = make_tweet_result("1", "fetched copy")
    row = store._get_row("tweet_object:1")
    store.merge_rows([dict(row, raw_json=json.dumps(fetched), enrichment_state="done")])
    store.record_community_note("1", {"text": "Later note"}, seen_at="2026-03-16T00:00:00Z")
    with store.transaction():
        store.conn.execute(
            "UPDATE archive SET final_url = 'https://example.org/page' WHERE record_type = 'url'"
        )
    assert store.resolved_urls([link]) == {link: "https://example.org/page"}

    posts = _by_id(_export(store, tmp_path, raw=True))

    assert posts["1"]["note"]["text"] == "Later note"
    assert posts["1"]["raw_json"] == fetched
    assert posts["2"]["raw_json"] == noted


def test_export_query_filters_as_search_does(store, tmp_path) -> None:
    _save(store, "like", *(_tweet(str(n), f"coffee {n}") for n in range(1, 4)), _tweet("9", "tea"))
    _save(store, "bookmark", _tweet("5", "coffee bookmark"))
    store.set_tweet_hidden("3", True)

    payload = _export(store, tmp_path, collection="likes", query="coffee")

    assert payload["query"] == "coffee"
    assert set(_by_id(payload)) == {"1", "2"}
    assert _export(store, tmp_path, query="nothing-like-this")["posts"] == []


def _save_conversation(store) -> None:
    """Post 20 is liked: it answers 10 and is answered by 30, which quotes 5. Post 40 also
    answers 10, so it is beside the liked post rather than above or below it."""
    quoted = make_tweet_result("5", "quoted")
    root = _tweet("10", "root")
    liked = _tweet("20", "liked", in_reply_to_status_id="10", conversation_id="10")
    reply = _tweet(
        "30", "reply", in_reply_to_status_id="20", conversation_id="10", quoted_tweet=quoted
    )
    beside = _tweet("40", "beside", in_reply_to_status_id="10", conversation_id="10")
    _save(store, "like", liked)
    tweets = [root, liked, reply, beside]
    store.persist_thread_detail(
        focal_tweet_id="20",
        tweets=tweets,
        raw_json=make_tweet_detail_response([tweet.raw_json for tweet in tweets]),
    )


def test_export_related_adds_the_posts_around_each_one(store, tmp_path) -> None:
    _save_conversation(store)

    assert [post["tweet_id"] for post in _export(store, tmp_path)["posts"]] == ["20"]

    posts = _export(store, tmp_path, related=True)["posts"]
    assert [(post["tweet_id"], post["related"]) for post in posts] == [
        ("20", False),
        ("30", True),
        ("10", True),
        ("5", True),
    ]
    assert posts[1]["collections"] == []
    assert posts[1]["in_reply_to"]["tweet_id"] == "20"


def test_export_formats_follow_the_file_name(store, tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(export_module, "BATCH_SIZE", 2)
    _save(store, "like", *(_tweet(str(n), f"post {n}") for n in range(1, 6)))
    lines_path = tmp_path / "posts.jsonl"
    packed_path = tmp_path / "posts.jsonl.gz"
    json_path = tmp_path / "posts.json.gz"

    for path in (lines_path, packed_path, json_path):
        assert export_json_archive(store, collection="all", out_path=path).posts == 5

    posts = [json.loads(line) for line in lines_path.read_text(encoding="utf-8").splitlines()]
    assert sorted(post["tweet_id"] for post in posts) == ["1", "2", "3", "4", "5"]
    assert {post["schema_version"] for post in posts} == {1}
    assert gzip.decompress(packed_path.read_bytes()) == lines_path.read_bytes()
    assert len(json.loads(gzip.decompress(json_path.read_bytes()))["posts"]) == 5


def _write_media(data_dir: Path, relative: str, content: bytes) -> None:
    path = data_dir / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)


def test_export_bundles_the_media_its_posts_name(store, paths, tmp_path) -> None:
    _save(store, "bookmark", _complex_tweet())
    photo, video, poster = b"photo" * 500, b"video" * 500, b"poster"
    _mark_downloaded(store, "3_root", "media/100/root.jpg", checksum=sha256(photo).hexdigest())
    # The quoted post's video is named only inside the post that quotes it.
    _mark_downloaded(
        store,
        "7_quoted",
        "media/200/clip.mp4",
        "media/200/clip-poster.jpg",
        checksum=sha256(video).hexdigest(),
        thumbnail_checksum=sha256(poster).hexdigest(),
    )
    _write_media(paths.data_dir, "media/100/root.jpg", photo)
    _write_media(paths.data_dir, "media/200/clip.mp4", video)
    _write_media(paths.data_dir, "media/200/clip-poster.jpg", poster)
    _write_media(paths.data_dir, "media/999/unrelated.jpg", b"not in the export")
    os.utime(paths.data_dir / "media/100/root.jpg", (0, 0))  # Before the oldest date a ZIP holds.

    for name, entry in (("all.zip", "posts.json"), ("all.jsonl.zip", "posts.jsonl")):
        out_path = tmp_path / name
        summary = export_json_archive(
            store, collection="all", out_path=out_path, media_from=paths.data_dir
        )

        assert summary == ExportSummary(posts=1, files=3, missing_files=0, changed_files=0)
        with ZipFile(out_path) as bundle:
            assert bundle.testzip() is None
            assert bundle.namelist()[0] == entry
            assert {name: bundle.read(name) for name in bundle.namelist()[1:]} == {
                "media/100/root.jpg": photo,
                "media/200/clip.mp4": video,
                "media/200/clip-poster.jpg": poster,
            }
            assert bundle.getinfo("media/200/clip.mp4").compress_type == ZIP_STORED
            payload = json.loads(bundle.read(entry))
        post = payload["posts"][0] if entry == "posts.json" else payload
        assert post["media"][0]["file"]["path"] == "media/100/root.jpg"


def test_export_leaves_out_files_it_cannot_bundle(store, paths, tmp_path) -> None:
    _save(store, "bookmark", _complex_tweet())
    _mark_downloaded(store, "3_root", "media/100/deleted.jpg")
    # A path that leads out of the media folder must never pull in a private file.
    _mark_downloaded(store, "7_quoted", "media/../web-session.key")
    _write_media(paths.data_dir, "web-session.key", b"secret")
    (paths.data_dir / "media").mkdir(exist_ok=True)
    out_path = tmp_path / "all.zip"

    summary = export_json_archive(
        store, collection="all", out_path=out_path, media_from=paths.data_dir
    )

    assert (summary.posts, summary.files, summary.missing_files) == (1, 0, 2)
    with ZipFile(out_path) as bundle:
        assert bundle.namelist() == ["posts.json"]


def test_export_counts_files_that_no_longer_match_their_checksum(store, paths, tmp_path) -> None:
    raw = make_tweet_result("1", "a story")
    raw["card"] = make_link_card()
    _save(store, "like", replace(_tweet("1", "a story"), raw_json=raw))
    _save(store, "bookmark", _complex_tweet())
    [card_key] = [
        row["media_key"] for row in store.list_media_rows() if row["source"] == "link_card"
    ]
    original = sha256(b"original").hexdigest()
    # A damaged photo and link image, a sound video, and its poster saved without a checksum.
    _mark_downloaded(store, "3_root", "media/100/root.jpg", checksum=original)
    _mark_downloaded(store, card_key, "media/1/card.jpg", checksum=original)
    _mark_downloaded(
        store,
        "7_quoted",
        "media/200/clip.mp4",
        "media/200/clip-poster.jpg",
        checksum=original,
    )
    _write_media(paths.data_dir, "media/100/root.jpg", b"0riginal")
    _write_media(paths.data_dir, "media/1/card.jpg", b"0riginal")
    _write_media(paths.data_dir, "media/200/clip.mp4", b"original")
    _write_media(paths.data_dir, "media/200/clip-poster.jpg", b"poster")
    out_path = tmp_path / "all.zip"

    summary = export_json_archive(
        store, collection="all", out_path=out_path, media_from=paths.data_dir
    )

    assert summary == ExportSummary(posts=2, files=4, missing_files=0, changed_files=2)
    with ZipFile(out_path) as bundle:
        assert bundle.read("media/100/root.jpg") == b"0riginal"
        posts = _by_id(json.loads(bundle.read("posts.json")))
    # The saved checksum is exported, so the damaged files can be told apart.
    assert posts["100"]["media"][0]["file"]["sha256"] == original
    assert posts["1"]["card"]["image"]["path"] == "media/1/card.jpg"
    assert posts["1"]["card"]["image"]["sha256"] == original


def test_failed_media_copy_leaves_no_bundle(store, paths, tmp_path, monkeypatch) -> None:
    import tweetnook.export.json_export as exporter

    _save(store, "bookmark", _complex_tweet())
    _mark_downloaded(store, "3_root", "media/100/root.jpg")
    _write_media(paths.data_dir, "media/100/root.jpg", b"photo")
    output = tmp_path / "exports" / "all.zip"

    class FailsOnceWritten:
        def update(self, _chunk):
            raise OSError("disk full")

    # Each chunk is hashed after it is written to the bundle.
    monkeypatch.setattr(exporter, "sha256", FailsOnceWritten)
    with pytest.raises(OSError, match="disk full"):
        export_json_archive(store, collection="all", out_path=output, media_from=paths.data_dir)
    assert list(output.parent.iterdir()) == []


def test_export_reads_one_snapshot(store, paths, tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(export_module, "BATCH_SIZE", 1)
    _save(store, "like", _tweet("1", "first"), _tweet("2", "second"))
    build = export_module.post_model
    edited = []

    def edit_while_exporting(row):
        if not edited:
            edited.append(row["tweet_id"])
            with sqlite3.connect(paths.database_path) as other:
                other.execute("DELETE FROM archive WHERE record_type = 'tweet'")
                other.execute("DELETE FROM archive WHERE record_type = 'tweet_object'")
        return build(row)

    monkeypatch.setattr(export_module, "post_model", edit_while_exporting)

    assert set(_by_id(_export(store, tmp_path))) == {"1", "2"}
    assert edited
    assert store.export_tweet_ids("all") == []


@pytest.mark.parametrize("existing", [False, True])
@pytest.mark.parametrize("failure", ["write", "close", "replace"])
def test_failed_export_cleans_owned_temporary(store, tmp_path, monkeypatch, existing, failure):
    import tweetnook.export.json_export as exporter

    _save(store, "bookmark", _tweet("1", "first"), _tweet("2", "second"))
    output = tmp_path / "exports" / "output.json"
    output.parent.mkdir()
    if existing:
        output.write_text("previous export")
    original_posts = exporter.export_posts
    original_open = Path.open
    original_replace = Path.replace

    def fail_after_one_post(*args, **kwargs):
        yield next(original_posts(*args, **kwargs))
        assert list(output.parent.glob(".output.json.*.tmp"))
        raise OSError("disk full")

    class CloseFailure:
        def __init__(self, handle):
            self.handle = handle

        def __enter__(self):
            return self.handle

        def __exit__(self, *args):
            self.handle.close()
            raise OSError("close failed")

    def open_file(path, *args, **kwargs):
        handle = original_open(path, *args, **kwargs)
        return CloseFailure(handle) if args and args[0] == "wb" else handle

    def replace(path, destination):
        assert path.stat().st_size > 0
        raise OSError("replace failed")

    if failure == "write":
        monkeypatch.setattr(exporter, "export_posts", fail_after_one_post)
    monkeypatch.setattr(Path, "open", open_file if failure == "close" else original_open)
    monkeypatch.setattr(Path, "replace", replace if failure == "replace" else original_replace)

    message = {"write": "disk full", "close": "close failed", "replace": "replace failed"}[failure]
    with pytest.raises(OSError, match=message):
        export_json_archive(store, collection="bookmarks", out_path=output)
    assert output.read_text() == "previous export" if existing else not output.exists()
    assert sorted(output.parent.iterdir()) == ([output] if existing else [])
