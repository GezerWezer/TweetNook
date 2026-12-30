"""The storage section: what each row counts, and that the rows add up to what is on disk."""

from __future__ import annotations

import json
import os
from io import StringIO
from pathlib import Path

import pytest
from rich.console import Console

from tweetnook.stats import build_stats_report, build_stats_section
from tweetnook.stats import service as stats_service
from tweetnook.stats.render_cli import render_stats_report
from tweetnook.storage import ArchiveStore, report_facts

KB = 1024
MB = 1024 * KB


def _write(path: Path, size: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"x" * size)


def _disk_bytes(folder: Path) -> int:
    return sum(path.stat().st_size for path in folder.rglob("*") if path.is_file())


def _storage(store: ArchiveStore) -> dict:
    data = build_stats_section(store, "storage").data
    for key in ("segments", "simplified_segments"):
        sizes = [segment["bytes"] for segment in data[key]]
        assert sum(sizes) == data["total_bytes"]
        assert sizes == sorted(sizes, reverse=True)
        assert min(sizes) >= 0
    return data


def _rows(data: dict, key: str = "segments") -> dict[str, dict]:
    return {segment["id"]: segment for segment in data[key]}


def _media(tweet_id: str, name: str, media_type: str | None, poster: str | None = None) -> dict:
    return {
        "row_key": f"media:{tweet_id}:{name}",
        "record_type": "media",
        "tweet_id": tweet_id,
        "media_key": name,
        "media_type": media_type,
        "local_path": f"media/{tweet_id}/{name}",
        "thumbnail_local_path": f"media/{tweet_id}/{poster}" if poster else None,
    }


@pytest.fixture
def store(tmp_path):
    archive = ArchiveStore(tmp_path / "archive.db", create=True)
    yield archive
    archive.close()


def _add(store: ArchiveStore, *records: dict) -> None:
    store._merge_records([store._record(**record) for record in records])


SAVED_TWEET = {
    "row_key": "tweet:like::1",
    "record_type": "tweet",
    "tweet_id": "1",
    "collection_type": "like",
}


def test_media_rows_split_by_type_and_by_saved_or_context(store, tmp_path) -> None:
    _add(
        store,
        SAVED_TWEET,
        {
            "row_key": "tweet_relation:1:quote_of:2",
            "record_type": "tweet_relation",
            "tweet_id": "1",
            "relation_type": "quote_of",
            "target_tweet_id": "2",
        },
        _media("1", "clip.mp4", "video", "clip-poster.jpg"),
        _media("1", "card.jpg", "photo"),
        _media("2", "quoted.jpg", "photo"),
        _media("3", "reply.mp4", "animated_gif"),
        _media("3", "untyped.webm", None),
        _media("3", "reply.jpg", "photo"),
    )
    media = tmp_path / "media"
    for name, size in {
        "1/clip.mp4": 50_000,
        "1/clip-poster.jpg": 700,
        "1/card.jpg": 1_000,
        "2/quoted.jpg": 2_000,
        "3/reply.mp4": 9_000,
        "3/untyped.webm": 500,
        "3/reply.jpg": 300,
        "avatars/a.jpg": 40,
        "avatars/core/b.jpg": 60,
    }.items():
        _write(media / name, size)

    data = _storage(store)
    rows = _rows(data)

    assert (rows["videos"]["bytes"], rows["videos"]["count"]) == (59_500, 3)
    assert rows["videos"]["formatted_count"] == "1 saved · 2 thread context"
    assert "tweets use 48.83 KB, and thread context 9.28 KB." in rows["videos"]["description"]
    # A quoted tweet's media counts as saved, as a card shows it with the saved tweet.
    assert (rows["photos"]["bytes"], rows["photos"]["count"]) == (3_300, 3)
    assert rows["photos"]["formatted_count"] == "2 saved · 1 thread context"
    assert (rows["posters"]["bytes"], rows["posters"]["count"]) == (700, 1)
    assert (rows["avatars"]["bytes"], rows["avatars"]["count"]) == (100, 2)
    assert "unreferenced_media" not in rows
    simplified = _rows(data, "simplified_segments")
    assert simplified["media"]["bytes"] == 63_600
    assert (
        simplified["media"]["formatted_count"] == "3 photos (3.22 KB) · 3 videos & GIFs (58.11 KB)"
    )


def test_unreferenced_files_are_not_called_context_media(store, tmp_path) -> None:
    _add(store, SAVED_TWEET, _media("1", "photo.jpg", "photo"))
    _write(tmp_path / "media/1/photo.jpg", 1_000)
    # Left behind by a merge: the same name as a used file, a poster no row names, and a video.
    _write(tmp_path / "media/9/photo.jpg", 2_000)
    _write(tmp_path / "media/9/old-poster.jpg", 300)
    _write(tmp_path / "media/9/old.mp4", 40_000)

    rows = _rows(_storage(store))

    assert (rows["photos"]["bytes"], rows["photos"]["count"]) == (1_000, 1)
    assert "videos" not in rows and "posters" not in rows
    unreferenced = rows["unreferenced_media"]
    assert (unreferenced["bytes"], unreferenced["count"]) == (42_300, 3)


def test_a_file_two_tweets_share_counts_once_as_saved(store, tmp_path) -> None:
    shared = _media("1", "photo.jpg", "photo")
    _add(store, SAVED_TWEET, shared, {**shared, "row_key": "media:7:photo", "tweet_id": "7"})
    _write(tmp_path / "media/1/photo.jpg", 1_000)

    photos = _rows(_storage(store))["photos"]

    assert (photos["bytes"], photos["formatted_count"]) == (1_000, "1 saved")


def _fill_database(store: ArchiveStore) -> dict[str, int]:
    """Give every database row content of a known size, far above its tables' empty pages.

    The values are long or fit a page well, so little of each page stays unused.
    """
    text = "é" * 100  # 200 bytes: a character count would report half.

    def rows(record_type: str, count: int, size: int, column: str = "raw_json", **fields) -> int:
        _add(
            store,
            *(
                {
                    "row_key": f"{record_type}:{n}",
                    "record_type": record_type,
                    "tweet_id": str(n),
                    column: text * (size // 200),
                    **fields,
                }
                for n in range(count)
            ),
        )
        return count * size

    sizes = {
        "core": rows("tweet", 50, 8_000, collection_type="like"),
        "raw_captures": rows("raw_capture", 10, 100_000, operation="Likes"),
        "threads": rows("tweet_object", 100, 6_000) + rows("url", 100, 1_000, "description"),
        "articles": rows("article", 20, 15_000, "content_text"),
    }
    connection = store.conn
    lines = json.dumps(["x" * 1_990])
    connection.executemany(
        "INSERT INTO ocr_readings VALUES (?, 'm', 'image', NULL, 10, 10, ?)",
        [(str(n), lines) for n in range(100)],
    )
    connection.executemany(
        "INSERT INTO captions VALUES (?, 'm', ?, '2026-01-01', ?, ?)",
        [
            ("1", "saved", "y" * 100_000, '[{"language":"en"},{"language":"de"}]'),
            ("2", "no_track", "[]", "[]"),
        ],
    )
    connection.executemany(
        "INSERT INTO tweetnook_web_cards VALUES (?, 'list', 1, ?)",
        [(str(n), b"z" * 40_000) for n in range(20)],
    )
    connection.executemany(
        "INSERT INTO post_descriptions (tweet_id, description, written_by, updated_at) "
        "VALUES (?, ?, 'owner', 1)",
        [(str(n), "d" * 40_000) for n in range(10)],
    )
    connection.commit()
    _add(store, *({**_media(str(n), "p.jpg", "photo"), "alt_text": "a" * 2_000} for n in range(50)))
    # OCR readings, one saved track and the alt texts; their indexes come on top.
    sizes["media_text"] = 100 * len(lines) + 100_000 + 50 * 2_000
    sizes["web_cards"] = 20 * 40_000
    sizes["tags"] = 10 * 40_000
    return sizes


@pytest.mark.parametrize("dbstat", [True, False], ids=["dbstat", "content only"])
def test_database_rows_hold_the_content_they_name(store, tmp_path, monkeypatch, dbstat) -> None:
    content = _fill_database(store)
    if not dbstat:
        # SQLite then answers as a build without the table does: "no such table".
        monkeypatch.setattr(report_facts, "_DBSTAT", "dbstat_missing")

    data = _storage(store)
    rows = _rows(data)

    for part, size in content.items():
        # Pages add row headers and unused space, and media text its indexes, but a row that
        # also held another part's content would be far over.
        limit = 2.6 if part == "media_text" else 1.25
        assert size <= rows[part]["bytes"] <= size * limit, part
    assert rows["search_index"]["bytes"] > 0
    assert rows["core"]["count"] == 50
    assert rows["raw_captures"]["count"] == 10
    assert rows["threads"]["formatted_count"] == "100 post objects · 50 thread context"
    assert rows["media_text"]["formatted_count"] == (
        "100 OCR readings · 2 caption tracks · 50 alt texts"
    )
    assert (rows["tags"]["count"], rows["web_cards"]["count"]) == (10, 20)
    assert data["total_bytes"] == _disk_bytes(tmp_path)


def test_page_usage_counts_what_content_alone_leaves_out(store, monkeypatch) -> None:
    store.conn.executemany(
        "INSERT INTO post_tags VALUES (?, 0, ?, ?)",
        [(str(n), f"Tag {n}", f"tag {n}") for n in range(5_000)],
    )
    store.conn.commit()
    pages = sum(
        row[0]
        for row in store.conn.execute(
            "SELECT pgsize FROM dbstat WHERE aggregate = 1 AND name IN ('post_tags', "
            "'post_tags_key', 'sqlite_autoindex_post_tags_1', 'sqlite_autoindex_post_tags_2')"
        )
    )

    measured = _rows(_storage(store))["tags"]["bytes"]
    monkeypatch.setattr(report_facts, "_DBSTAT", "dbstat_missing")
    content = _rows(_storage(store))["tags"]["bytes"]

    # The tagging tables that hold no rows add at most a few empty pages.
    assert pages <= measured <= pages + 15 * 4096
    assert content == sum(len(f"{n}0Tag {n}tag {n}") for n in range(5_000))


def test_an_archive_without_a_feature_has_no_row_for_it(store) -> None:
    rows = _rows(_storage(store))

    # The empty tables' pages are overhead, so no row reads "0 tagged tweets · 32 KB".
    assert list(rows) == ["search_index"]


def test_free_space_is_part_of_overhead_and_worth_a_note_from_a_megabyte(store) -> None:
    def overhead() -> dict:
        return _rows(_storage(store))["search_index"]

    _add(
        store,
        *(
            {"row_key": f"raw_capture:{n}", "record_type": "raw_capture", "raw_json": "x" * 100_000}
            for n in range(30)
        ),
    )
    assert "free space" not in overhead()["description"]
    before = overhead()["bytes"]

    store.conn.execute("DELETE FROM archive WHERE row_key = 'raw_capture:0'")
    store.conn.commit()
    assert "free space" not in overhead()["description"]

    store.conn.execute("DELETE FROM archive WHERE record_type = 'raw_capture'")
    store.conn.commit()
    free = store.conn.execute("PRAGMA freelist_count").fetchone()[0] * 4096

    assert free >= 3_000_000
    freed = overhead()
    assert f"{free / MB:.2f} MB of free space" in freed["description"]
    assert "tweetnook optimize" in freed["description"]
    assert freed["bytes"] >= before + free


def test_open_transaction_pages_do_not_push_rows_over_the_total(store) -> None:
    store.conn.executemany(
        "INSERT INTO archive (row_key, record_type, raw_json) VALUES (?, 'raw_capture', ?)",
        [(f"raw_capture:{n}", "x" * 100_000) for n in range(20)],
    )
    assert store.conn.in_transaction

    rows = _rows(_storage(store))

    assert 2_000_000 <= rows["raw_captures"]["bytes"] <= 2_200_000
    store.conn.rollback()


def test_app_data_counts_toward_the_total_and_lists_its_folders(store, tmp_path) -> None:
    assert "app_data" not in _rows(_storage(store), "simplified_segments")
    _write(tmp_path / "ocr-models/v6/rec.onnx", 5_000)
    _write(tmp_path / "logs/server.log", 300)
    _write(tmp_path / "logs/server.log.1", 700)
    _write(tmp_path / "activity/runs/one.json", 200)
    _write(tmp_path / "activity/ai-usage/2026-08.jsonl", 100)
    _write(tmp_path / "setup/archive.zip", 90_000)

    data = _storage(store)

    row = _rows(data)["app_data"]
    assert (row["bytes"], row["count"]) == (96_300, 6)
    assert row["description"] == (
        "X archive waiting to import 87.89 KB · OCR models 4.88 KB · Server logs 1000 B · "
        "Job history 200 B · AI usage history 100 B"
    )
    assert _rows(data, "simplified_segments")["app_data"]["bytes"] == 96_300
    assert data["total_bytes"] == _disk_bytes(tmp_path)


def test_a_file_removed_during_the_walk_is_skipped(tmp_path, monkeypatch) -> None:
    _write(tmp_path / "kept.jpg", 10)
    _write(tmp_path / "gone.tmp", 20)
    scandir = os.scandir

    class Listing:
        """The folder as listed, just before the temporary file is published elsewhere."""

        def __init__(self, folder):
            with scandir(folder) as entries:
                self.entries = list(entries)
            (tmp_path / "gone.tmp").unlink()

        def __enter__(self):
            return self

        def __exit__(self, *_exc):
            return None

        def __iter__(self):
            return iter(self.entries)

    monkeypatch.setattr(stats_service.os, "scandir", Listing)

    assert list(stats_service._files(tmp_path)) == [("kept.jpg", 10)]


def test_cli_prints_the_media_split_and_every_detailed_row(store, tmp_path) -> None:
    _fill_database(store)
    _write(tmp_path / "media/1/p.jpg", 4_000)
    _write(tmp_path / "logs/server.log", 300)
    report = build_stats_report(store)

    def rendered(*, detailed: bool) -> str:
        buffer = StringIO()
        console = Console(file=buffer, force_terminal=False, width=160)
        render_stats_report(console, report, detailed=detailed)
        return " ".join(buffer.getvalue().split())

    summary = rendered(detailed=False)
    assert "1 photos (3.91 KB)" in summary
    assert "App Data & Models" in summary
    detailed = rendered(detailed=True)
    for segment in report.section("storage").data["segments"]:
        assert segment["name"] in detailed
    assert "Raw Sync Captures" in detailed
