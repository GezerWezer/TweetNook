"""Archives created by each released schema upgrade to exactly today's schema.

The fixtures in tests/fixtures/schemas/ are the DDL each release created (see
scripts/dump_release_schema.py), so the starting point doesn't depend on what the current
code remembers older versions lacked.
"""

from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path
from types import SimpleNamespace

import pytest

from tweetnook.core.exceptions import ArchiveUpgradeError
from tweetnook.storage import schema as schema_module
from tweetnook.storage.backend import ArchiveStore
from tweetnook.storage.ocr import OcrLine, OcrPart, OcrReading, OcrTarget
from tweetnook.storage.schema import SCHEMA_VERSION
from tweetnook.storage.search_query import search_posts

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "schemas"
# The last release that created each schema. The change that raises SCHEMA_VERSION adds the
# fixture for the schema the latest release ships, from that release's tag.
RELEASED_SCHEMAS = {
    5: "v0.1.0",
    8: "v0.1.6",
    9: "v0.1.8",
    10: "v1.1.0",
    12: "v1.2.0",
    13: "v1.3.1",
    14: "v1.4.0",
    15: "v1.6.0",
}
# Schema 13 had already dropped the follow-up columns and merged duplicate media.
BEFORE_SCHEMA_13 = sorted(version for version in RELEASED_SCHEMAS if version < 13)


def schema_of(db_path: Path) -> dict[tuple[str, str], str]:
    connection = sqlite3.connect(db_path)
    try:
        rows = connection.execute(
            "SELECT type, name, sql FROM sqlite_master "
            "WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_stat%'"
        ).fetchall()
    finally:
        connection.close()
    return {(kind, name): re.sub(r"\s+", " ", sql).strip() for kind, name, sql in rows}


def released_archive(db_path: Path, version: int) -> None:
    """Create the released schema and save rows the way that release's columns hold them."""
    tweet = {
        "rest_id": "100",
        # X marks some organizations with only a type; released schemas read the flags alone.
        "core": {
            "user_results": {
                "result": {
                    "is_blue_verified": False,
                    "verification": {"verified": False, "verified_type": "Business"},
                }
            }
        },
        "legacy": {
            "full_text": "lighthouse upgrade sentinel",
            "favorite_count": 7,
            "retweet_count": 2,
            "entities": {"hashtags": [{"text": "Coast"}]},
        },
    }
    connection = sqlite3.connect(db_path)
    try:
        connection.executescript((FIXTURES / f"schema_v{version}.sql").read_text("utf-8"))
        connection.executemany(
            "INSERT INTO archive (row_key, record_type, tweet_id, collection_type, folder_id,"
            " text, author_username, created_at, created_at_ts, sort_index, raw_json)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
                (
                    "tweet:100",
                    "tweet",
                    "100",
                    None,
                    None,
                    "lighthouse upgrade sentinel",
                    "keeper",
                    "Wed Jan 04 12:00:00 +0000 2012",
                    1325678400,
                    None,
                    json.dumps(tweet),
                ),
                (
                    "tweet:bookmark::100",
                    "tweet",
                    "100",
                    "bookmark",
                    "",
                    "lighthouse upgrade sentinel",
                    "keeper",
                    "Wed Jan 04 12:00:00 +0000 2012",
                    1325678400,
                    "5",
                    json.dumps(tweet),
                ),
                (
                    "media_tag:100:3_1",
                    "media_tag",
                    "100",
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    json.dumps(
                        {
                            "description": "foghorn beside the rocks",
                            # Repeated in another case: one tag, kept at its first spelling.
                            "tags": ["Lighthouse", "lighthouse", "Coast", 3],
                            "tagged_by": "claude-code",
                            "sources": ["https://example.com/lighthouse"],
                        }
                    ),
                ),
            ],
        )
        connection.commit()
    finally:
        connection.close()


@pytest.mark.parametrize("version", sorted(RELEASED_SCHEMAS))
def test_released_schema_upgrades_to_the_fresh_schema(tmp_path: Path, version: int) -> None:
    fresh_path = tmp_path / "fresh.db"
    ArchiveStore(fresh_path, create=True).close()
    db_path = tmp_path / "released.db"
    released_archive(db_path, version)

    store = ArchiveStore(db_path, create=False)
    try:
        assert store.migration_report is not None
        assert store.migration_report.from_version == version
        assert [row["tweet_id"] for row in store.search_fts("sentinel")] == ["100"]
        facts = store.conn.execute(
            "SELECT favorite_count, retweet_count, hashtags FROM archive_tweet_facts"
            " WHERE row_key = 'tweet:100'"
        ).fetchone()
        assert tuple(facts) == (7, 2, "\x1fcoast\x1f")
        assert [row["tweet_id"] for row in search_posts(store, "is:verified").rows] == ["100"]
        assert store.saved_tags(["100"]) == {
            "100": {"tags": ["Lighthouse", "Coast"], "description": "foghorn beside the rocks"}
        }
        assert [row["tweet_id"] for row in search_posts(store, "foghorn in:description").rows] == [
            "100"
        ]
        tagging = store.conn.execute(
            "SELECT tagger, state, sources FROM post_tagging WHERE tweet_id = '100'"
        ).fetchone()
        assert tuple(tagging) == ("claude-code", "done", '["https://example.com/lighthouse"]')
        assert not store.conn.execute(
            "SELECT 1 FROM archive WHERE record_type = 'media_tag'"
        ).fetchone()
        line = OcrLine("Harbor closed", 0.9, ((0, 0), (90, 0), (90, 20), (0, 20)))
        photo = OcrTarget("100", "3_1", 0, OcrPart.IMAGE, "media/100/1.jpg")
        store.save_ocr(photo, [OcrReading(640, 480, (line,))], reader="test")
        assert [row["tweet_id"] for row in search_posts(store, "harbor").rows] == ["100"]
    finally:
        store.close()

    connection = sqlite3.connect(db_path)
    assert connection.execute("PRAGMA user_version").fetchone()[0] == SCHEMA_VERSION
    connection.close()
    assert schema_of(db_path) == schema_of(fresh_path)


# Each post's tag count, whether it has a description, and the usage log's requests for it as
# (status, content type). The first three are Gemini's.
GEMINI_CASES = {
    "201": (2, True, [("success", "media")]),
    "202": (5, False, [("success", "text")]),
    "203": (3, True, [("failed", "media"), ("success", "media")]),
    # Gemini always described a post with media, and always gave it two to five tags.
    "204": (3, False, [("success", "media")]),
    "205": (1, True, [("success", "media")]),
    "206": (6, True, [("success", "media")]),
    "207": (3, True, [("failed", "media")]),
    "208": (3, True, [("billing_unknown", "media")]),
    "209": (3, True, []),
}


def _gemini_tagged_archive(db_path: Path, version: int) -> None:
    released_archive(db_path, version)
    connection = sqlite3.connect(db_path)
    try:
        for tweet_id, (tags, described, _requests) in GEMINI_CASES.items():
            payload = {
                "description": "a harbor at dusk" if described else "",
                "tags": [f"Tag {number}" for number in range(tags)],
            }
            connection.execute(
                "INSERT INTO archive (row_key, record_type, tweet_id, enrichment_state, raw_json)"
                " VALUES (?, 'media_tag', ?, 'done', ?)",
                (f"media_tag:{tweet_id}", tweet_id, json.dumps(payload)),
            )
        # A later attempt at a tagged post failed, which kept its tags and left a retry row.
        connection.execute(
            "INSERT INTO archive (row_key, record_type, value) VALUES (?, 'metadata', ?)",
            ("tagging_retry:201", json.dumps({"attempts": 2, "next_retry_at": 1_765_000_000})),
        )
        connection.commit()
    finally:
        connection.close()


@pytest.mark.parametrize("version", [5, 12, 15])
def test_upgrade_marks_the_posts_geminis_usage_log_and_results_agree_on(
    tmp_path: Path, version: int
) -> None:
    db_path = tmp_path / "archive.db"
    _gemini_tagged_archive(db_path, version)
    records = [
        {"model": "gemini-3.6-flash", "content_type": kind, "status": status, "tweet_ids": [post]}
        for post, (_tags, _described, requests) in GEMINI_CASES.items()
        for status, kind in requests
    ]
    # Post 100 is an agent's, which looked at it after Gemini did.
    records.append({**records[0], "tweet_ids": ["100"]})
    log = tmp_path / "activity" / "ai-usage"
    log.mkdir(parents=True)
    lines = [json.dumps(record) for record in records]
    (log / "2026-10.jsonl").write_text("\n".join(lines[:3]) + "\n")
    # A crash can leave a line half written.
    damaged = [*lines[3:], "[]", '{"status": "success", "tweet_ids": 7}', '{"status": "succ']
    (log / "2026-11.jsonl").write_text("\n".join(damaged))

    store = ArchiveStore(db_path, create=False)
    try:
        rows = store.conn.execute("SELECT tweet_id, state, tagger, attempts FROM post_tagging")
        saved = {row[0]: tuple(row)[1:] for row in rows}
    finally:
        store.close()

    assert saved == {
        "100": ("done", "claude-code", 0),
        "201": ("gemini", "gemini-3.6-flash", 2),
        "202": ("gemini", "gemini-3.6-flash", 0),
        "203": ("gemini", "gemini-3.6-flash", 0),
    }


def test_upgrade_without_a_usage_log_leaves_every_tag_to_the_owner(tmp_path: Path) -> None:
    db_path = tmp_path / "archive.db"
    _gemini_tagged_archive(db_path, 15)
    store = ArchiveStore(db_path, create=False)
    try:
        rows = store.conn.execute("SELECT tweet_id, state FROM post_tagging ORDER BY tweet_id")
        assert [tuple(row) for row in rows] == [("100", "done"), ("201", "failed")]
        assert store.saved_tags(["201"])["201"]["tags"] == ["Tag 0", "Tag 1"]
    finally:
        store.close()


def test_upgrade_keeps_failed_attempts_and_posts_an_agent_left_untagged(tmp_path: Path) -> None:
    db_path = tmp_path / "archive.db"
    released_archive(db_path, 15)
    # As v1.6.0 wrote them: a failed first attempt with its retry, an agent's result with no
    # tags, and an owner's description left after its tags were removed.
    looked_at = {
        "description": "",
        "tags": [],
        "tagged_by": "codex",
        "tagged_at": 1_764_900_000.5,
        "unsure": ["Maru?"],
    }
    rows = [
        ("301", "failed", "{}", "1764990000.25"),
        ("302", "done", json.dumps(looked_at), "1764900000.5"),
        ("303", "done", json.dumps({"description": "a harbor", "tags": []}), "1764900000.5"),
    ]
    connection = sqlite3.connect(db_path)
    try:
        connection.executemany(
            "INSERT INTO archive (row_key, record_type, tweet_id, enrichment_state, raw_json,"
            " updated_at) VALUES ('media_tag:' || ?1, 'media_tag', ?1, ?2, ?3, ?4)",
            rows,
        )
        connection.execute(
            "INSERT INTO archive (row_key, record_type, key, value, updated_at)"
            " VALUES (?1, 'metadata', ?1, ?2, '1764990000.25')",
            ("tagging_retry:301", json.dumps({"attempts": 3, "next_retry_at": 1_765_004_400.25})),
        )
        connection.commit()
    finally:
        connection.close()

    store = ArchiveStore(db_path, create=False)
    try:
        moved = store.conn.execute(
            "SELECT tweet_id, state, tagger, tagged_at, attempts, next_retry_at, unsure"
            " FROM post_tagging WHERE tweet_id != '100' ORDER BY tweet_id"
        )
        assert [tuple(row) for row in moved] == [
            ("301", "failed", None, None, 3, 1_765_004_400.25, None),
            ("302", "done", "codex", 1_764_900_000.5, 0, None, '["Maru?"]'),
        ]
        assert store.saved_tags(["301", "302", "303"]) == {
            "303": {"tags": [], "description": "a harbor"}
        }
        assert not store.conn.execute(
            "SELECT 1 FROM archive WHERE row_key LIKE 'tagging_retry:%'"
        ).fetchone()
    finally:
        store.close()


def _save_stopped_followup_manifest(db_path: Path) -> None:
    connection = sqlite3.connect(db_path)
    try:
        with connection:
            connection.execute(
                "INSERT INTO archive (row_key, record_type, archive_digest, status, counts_json,"
                " enrichment_followup_status, enrichment_aborted_reason)"
                " VALUES ('import_manifest:abc', 'import_manifest', 'abc', 'completed',"
                " '{\"likes\": 4}', 'enrichment_aborted', 'stale query id')"
            )
    finally:
        connection.close()


def _archive_columns(db_path: Path) -> set[str]:
    connection = sqlite3.connect(db_path)
    try:
        return {row[1] for row in connection.execute("PRAGMA table_info(archive)")}
    finally:
        connection.close()


@pytest.mark.parametrize("version", BEFORE_SCHEMA_13)
def test_upgrade_drops_the_followup_columns_and_keeps_the_manifest(
    tmp_path: Path, version: int
) -> None:
    db_path = tmp_path / "released.db"
    released_archive(db_path, version)
    _save_stopped_followup_manifest(db_path)

    store = ArchiveStore(db_path, create=False)
    try:
        manifest = store.get_import_manifest("abc")
    finally:
        store.close()

    assert manifest is not None
    assert manifest["status"] == "completed"
    assert manifest["counts_json"] == '{"likes": 4}'
    assert "enrichment_followup_status" not in _archive_columns(db_path)
    assert "enrichment_aborted_reason" not in _archive_columns(db_path)


@pytest.mark.parametrize("version", [5, 12])
def test_failed_upgrade_keeps_the_columns_and_the_version(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, version: int
) -> None:
    db_path = tmp_path / "released.db"
    released_archive(db_path, version)
    _save_stopped_followup_manifest(db_path)
    dropped = []
    real_drop = ArchiveStore._drop_unread_followup_columns

    def drop_then_fail_next(self) -> None:
        real_drop(self)
        dropped.append(True)
        raise sqlite3.OperationalError("database or disk is full")

    monkeypatch.setattr(ArchiveStore, "_drop_unread_followup_columns", drop_then_fail_next)

    with pytest.raises(ArchiveUpgradeError):
        ArchiveStore(db_path, create=False)

    assert dropped == [True]
    assert "enrichment_followup_status" in _archive_columns(db_path)
    connection = sqlite3.connect(db_path)
    try:
        assert connection.execute("PRAGMA user_version").fetchone()[0] == version
        assert connection.execute(
            "SELECT enrichment_followup_status FROM archive WHERE row_key = 'import_manifest:abc'"
        ).fetchone() == ("enrichment_aborted",)
    finally:
        connection.close()


def _index_sql(db_path: Path, name: str) -> str:
    return schema_of(db_path)[("index", name)]


def test_schema_13_upgrade_rebuilds_indexes_with_little_free_space(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "released.db"
    released_archive(db_path, 13)
    # Far below what rewriting every row needs; schema 13 rewrites only derived data.
    free = SimpleNamespace(free=db_path.stat().st_size // 2)
    monkeypatch.setattr(schema_module.shutil, "disk_usage", lambda _path: free)

    store = ArchiveStore(db_path, create=False)
    try:
        assert store.migration_report.from_version == 13
        assert [row["tweet_id"] for row in search_posts(store, "sentinel").rows] == ["100"]
    finally:
        store.close()

    assert "created_at_ts, sort_index, record_type" in _index_sql(db_path, "idx_archive_membership")
    assert "media_type, source" in _index_sql(db_path, "idx_archive_search_attachment")


def test_schema_14_upgrade_builds_the_store_tables_from_saved_rows(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "released.db"
    released_archive(db_path, 14)
    connection = sqlite3.connect(db_path)
    with connection:
        connection.execute(
            "UPDATE archive SET author_id = '42', author_display_name = 'Lamp Keeper' "
            "WHERE row_key = 'tweet:100'"
        )
        connection.execute(
            "UPDATE archive SET raw_json = ? WHERE row_key = 'media_tag:100:3_1'",
            (json.dumps({"description": "foghorn", "tags": ["Coast", "Fog"]}),),
        )
    connection.close()
    # Like schema 13, this upgrade rewrites only derived data.
    free = SimpleNamespace(free=db_path.stat().st_size // 2)
    monkeypatch.setattr(schema_module.shutil, "disk_usage", lambda _path: free)

    store = ArchiveStore(db_path, create=False)
    try:
        assert store.migration_report.from_version == 14
        tags = store.conn.execute(
            "SELECT tweet_id, tag FROM post_tags ORDER BY position"
        ).fetchall()
        assert [tuple(row) for row in tags] == [("100", "Coast"), ("100", "Fog")]
        authors = store.conn.execute(
            "SELECT author_id, author_username, author_display_name FROM tweetnook_authors"
        ).fetchall()
        assert [tuple(row) for row in authors] == [("42", "keeper", "Lamp Keeper")]
        cards = store.conn.execute("SELECT id FROM tweetnook_web_cards_state").fetchall()
        assert [tuple(row) for row in cards] == [(1,)]
    finally:
        store.close()


def test_failed_index_upgrade_keeps_the_old_indexes_and_the_version(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "released.db"
    released_archive(db_path, 13)
    old_membership = _index_sql(db_path, "idx_archive_membership")
    real_create = ArchiveStore._create_search_indexes
    created = []

    def create_then_fail(self) -> None:
        real_create(self)
        created.append(True)
        raise sqlite3.OperationalError("database or disk is full")

    monkeypatch.setattr(ArchiveStore, "_create_search_indexes", create_then_fail)

    with pytest.raises(ArchiveUpgradeError):
        ArchiveStore(db_path, create=False)

    assert created == [True]
    assert _index_sql(db_path, "idx_archive_membership") == old_membership
    connection = sqlite3.connect(db_path)
    try:
        assert connection.execute("PRAGMA user_version").fetchone()[0] == 13
    finally:
        connection.close()


def _insert_media(connection: sqlite3.Connection, row_key: str, **columns: object) -> None:
    fields = {"row_key": row_key, "record_type": "media", "tweet_id": "100", **columns}
    placeholders = ", ".join("?" for _field in fields)
    connection.execute(
        f"INSERT INTO archive ({', '.join(fields)}) VALUES ({placeholders})",
        tuple(fields.values()),
    )


@pytest.mark.parametrize("version", [5, 12, 15])
def test_upgrade_makes_saved_alt_text_searchable(tmp_path: Path, version: int) -> None:
    db_path = tmp_path / "released.db"
    released_archive(db_path, version)
    connection = sqlite3.connect(db_path)
    try:
        for media_key, payload in (
            ("3_1", '{"ext_alt_text": "red tulips"}'),
            ("3_2", '{"ext_alt_text": null}'),
            ("3_3", "not JSON"),
        ):
            _insert_media(
                connection,
                f"media:100:{media_key}",
                media_key=media_key,
                media_type="photo",
                raw_json=payload,
            )
        connection.commit()
    finally:
        connection.close()

    store = ArchiveStore(db_path, create=False)
    try:
        saved = store.conn.execute(
            "SELECT media_key, alt_text FROM archive WHERE record_type = 'media' ORDER BY media_key"
        )
        assert [tuple(row) for row in saved] == [
            ("3_1", "red tulips"),
            ("3_2", None),
            ("3_3", None),
        ]
        assert [row["tweet_id"] for row in search_posts(store, "tulips in:media").rows] == ["100"]
    finally:
        store.close()


@pytest.mark.parametrize("version", BEFORE_SCHEMA_13)
def test_upgrade_merges_duplicate_media_and_keeps_saved_files(tmp_path: Path, version: int) -> None:
    db_path = tmp_path / "released.db"
    released_archive(db_path, version)
    connection = sqlite3.connect(db_path)
    try:
        # A live video the archive import also saved, with only the import's poster on disk.
        _insert_media(
            connection,
            "media:100:13_555",
            media_key="13_555",
            media_type="video",
            provenance_source="fxtwitter",
            media_url="https://video.twimg.com/fx.mp4",
            thumbnail_url="https://pbs.twimg.com/fx.jpg",
            duration_millis="1000",
            download_state="pending",
            thumbnail_local_path="media/100/13_555-poster.jpg",
            thumbnail_sha256="poster-sha",
            first_seen_at="2020-01-01T00:00:00+00:00",
        )
        _insert_media(
            connection,
            "media:100:7_555",
            media_key="7_555",
            media_type="video",
            provenance_source="live_graphql",
            media_url="https://video.twimg.com/live.mp4",
            download_state="failed",
            download_error="HTTP 503",
            local_path="media/100/7_555.mp4",
            sha256="main-sha",
            first_seen_at="2021-01-01T00:00:00+00:00",
        )
        # The same numeric id on another post, a different media id and an Article image.
        _insert_media(
            connection,
            "media:999:7_555",
            tweet_id="999",
            media_key="7_555",
            provenance_source="x_archive",
        )
        _insert_media(
            connection, "media:100:3_556", media_key="3_556", provenance_source="x_archive"
        )
        _insert_media(
            connection,
            "media:100:article-cover:100",
            media_key="article-cover:100",
            provenance_source="x_archive",
        )
        connection.commit()
    finally:
        connection.close()

    store = ArchiveStore(db_path, create=False)
    try:
        rows = {
            row["row_key"]: dict(row)
            for row in store.conn.execute("SELECT * FROM archive WHERE record_type = 'media'")
        }
        assert set(rows) == {
            "media:100:7_555",
            "media:999:7_555",
            "media:100:3_556",
            "media:100:article-cover:100",
        }
        merged = rows["media:100:7_555"]
        assert merged["provenance_source"] == "live_graphql"
        assert merged["media_url"] == "https://video.twimg.com/live.mp4"
        assert merged["local_path"] == "media/100/7_555.mp4"
        assert merged["sha256"] == "main-sha"
        assert merged["thumbnail_local_path"] == "media/100/13_555-poster.jpg"
        assert merged["thumbnail_sha256"] == "poster-sha"
        assert merged["thumbnail_url"] == "https://pbs.twimg.com/fx.jpg"
        assert merged["duration_millis"] == "1000"
        assert merged["first_seen_at"] == "2020-01-01T00:00:00+00:00"
        # Both of its files are saved now, so a failed earlier attempt no longer describes it.
        assert merged["download_state"] == "done"
        assert merged["download_error"] is None
    finally:
        store.close()
    assert schema_of(db_path) == _fresh_schema(tmp_path)


@pytest.mark.parametrize("version", sorted(RELEASED_SCHEMAS))
@pytest.mark.parametrize("media_type", ["video", "animated_gif"])
@pytest.mark.parametrize("saved_poster", [False, True])
def test_upgrade_fills_sparse_higher_priority_media(
    tmp_path: Path, version: int, media_type: str, saved_poster: bool
) -> None:
    db_path = tmp_path / "released.db"
    released_archive(db_path, version)
    richer_payload = {
        "media_key": "13_555",
        "type": media_type,
        "media_url_https": "https://pbs.twimg.com/poster.jpg",
        "video_info": {
            "aspect_ratio": [16, 9],
            "duration_millis": 1000,
            "variants": [{"content_type": "video/mp4", "url": "https://video.twimg.com/fx.mp4"}],
        },
    }
    connection = sqlite3.connect(db_path)
    try:
        _insert_media(
            connection,
            "media:100:13_555",
            media_key="13_555",
            media_type=media_type,
            source="tweet_media",
            position="0",
            provenance_source="fxtwitter",
            media_url="https://video.twimg.com/fx.mp4",
            thumbnail_url="https://pbs.twimg.com/poster.jpg",
            width="640",
            height="360",
            duration_millis="1000",
            variants_json=json.dumps(richer_payload["video_info"]["variants"]),
            raw_json=json.dumps(richer_payload),
            thumbnail_local_path="media/100/poster.jpg" if saved_poster else None,
            thumbnail_sha256="poster-sha" if saved_poster else None,
        )
        # A released extractor could save a keyed item with no type or video info.
        _insert_media(
            connection,
            "media:100:7_555",
            media_key="7_555",
            provenance_source="live_graphql",
            media_url="https://video.twimg.com/live.mp4",
            local_path="media/100/live.mp4",
            sha256="main-sha",
            download_state="done",
            raw_json=json.dumps({"media_key": "7_555", "video_info": {"duration_millis": None}}),
        )
        connection.commit()
    finally:
        connection.close()

    for _open in range(2):
        store = ArchiveStore(db_path, create=False)
        try:
            rows = store.conn.execute(
                "SELECT * FROM archive WHERE record_type = 'media'"
            ).fetchall()
            assert len(rows) == 1
            merged = rows[0]
            assert merged["row_key"] == "media:100:7_555"
            assert merged["provenance_source"] == "live_graphql"
            assert merged["media_type"] == media_type
            assert merged["source"] == "tweet_media"
            assert merged["position"] == "0"
            assert merged["media_url"] == "https://video.twimg.com/live.mp4"
            assert merged["local_path"] == "media/100/live.mp4"
            assert merged["sha256"] == "main-sha"
            assert (merged["width"], merged["height"], merged["duration_millis"]) == (
                "640",
                "360",
                "1000",
            )
            assert json.loads(merged["variants_json"]) == richer_payload["video_info"]["variants"]
            assert json.loads(merged["raw_json"]) == {**richer_payload, "media_key": "7_555"}
            assert merged["download_state"] == ("done" if saved_poster else "pending")
            assert merged["thumbnail_local_path"] == (
                "media/100/poster.jpg" if saved_poster else None
            )
            assert merged["thumbnail_sha256"] == ("poster-sha" if saved_poster else None)
            assert len(store.list_media_rows(states={"pending"})) == (0 if saved_poster else 1)
        finally:
            store.close()


@pytest.mark.parametrize("version", [5, 12])
def test_failed_upgrade_rolls_back_media_merge(tmp_path: Path, monkeypatch, version: int) -> None:
    db_path = tmp_path / "released.db"
    released_archive(db_path, version)
    connection = sqlite3.connect(db_path)
    try:
        _insert_media(
            connection, "media:100:7_555", media_key="7_555", provenance_source="live_graphql"
        )
        _insert_media(
            connection,
            "media:100:13_555",
            media_key="13_555",
            media_type="video",
            provenance_source="fxtwitter",
        )
        connection.commit()
    finally:
        connection.close()
    real_merge = ArchiveStore._merge_duplicate_media

    def merge_then_fail(self) -> None:
        real_merge(self)
        assert (
            self.conn.execute(
                "SELECT media_type FROM archive WHERE row_key = 'media:100:7_555'"
            ).fetchone()[0]
            == "video"
        )
        assert (
            self.conn.execute("SELECT 1 FROM archive WHERE row_key = 'media:100:13_555'").fetchone()
            is None
        )
        raise sqlite3.OperationalError("database or disk is full")

    monkeypatch.setattr(ArchiveStore, "_merge_duplicate_media", merge_then_fail)
    with pytest.raises(ArchiveUpgradeError):
        ArchiveStore(db_path, create=False)

    connection = sqlite3.connect(db_path)
    try:
        assert connection.execute("PRAGMA user_version").fetchone()[0] == version
        assert connection.execute(
            "SELECT media_key, media_type FROM archive WHERE record_type = 'media' ORDER BY row_key"
        ).fetchall() == [("13_555", "video"), ("7_555", None)]
    finally:
        connection.close()


@pytest.mark.parametrize("version", sorted(RELEASED_SCHEMAS))
def test_upgrade_replaces_every_stale_trigger_body(tmp_path: Path, version: int) -> None:
    db_path = tmp_path / "released.db"
    released_archive(db_path, version)
    fresh = _fresh_schema(tmp_path)
    connection = sqlite3.connect(db_path)
    try:
        for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'archive'"
        ).fetchall():
            connection.execute(f"DROP TRIGGER {row[0]}")
        # A body no definition has, under the name of every trigger a fresh archive has.
        for _type, name in fresh:
            if _type == "trigger":
                connection.execute(
                    f"CREATE TRIGGER {name} AFTER UPDATE ON archive BEGIN SELECT 1; END"
                )
        connection.commit()
    finally:
        connection.close()

    store = ArchiveStore(db_path, create=False)
    store.close()

    assert schema_of(db_path) == fresh


@pytest.mark.parametrize("version", sorted(RELEASED_SCHEMAS))
def test_refreshed_triggers_keep_working_after_upgrade(tmp_path: Path, version: int) -> None:
    db_path = tmp_path / "released.db"
    released_archive(db_path, version)
    connection = sqlite3.connect(db_path)
    try:
        connection.execute(
            "INSERT INTO archive "
            "(row_key, record_type, tweet_id, collection_type, sort_index, text) "
            "VALUES ('tweet:like::1', 'tweet', '1', 'like', '5', 'first words')"
        )
        for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'archive'"
        ).fetchall():
            connection.execute(f"DROP TRIGGER {row[0]}")
            connection.execute(
                f"CREATE TRIGGER {row[0]} AFTER UPDATE ON archive BEGIN SELECT 1; END"
            )
        connection.commit()
    finally:
        connection.close()

    store = ArchiveStore(db_path, create=False)
    try:

        def generation() -> int:
            return store.conn.execute(
                "SELECT generation FROM archive_revisions WHERE scope = 'like_order'"
            ).fetchone()[0]

        before = generation()
        store.conn.execute("UPDATE archive SET sort_index = '6' WHERE row_key = 'tweet:like::1'")
        assert generation() == before + 1
        # A membership's text is no part of its order.
        store.conn.execute("UPDATE archive SET text = 'second words' WHERE tweet_id = '1'")
        assert generation() == before + 1
        assert [row["tweet_id"] for row in search_posts(store, "second").rows] == ["1"]
        assert search_posts(store, "first").rows == []
    finally:
        store.close()


@pytest.mark.parametrize("version", sorted(RELEASED_SCHEMAS))
def test_upgrade_keeps_check_history_a_release_created_on_demand(
    tmp_path: Path, version: int
) -> None:
    db_path = tmp_path / "released.db"
    released_archive(db_path, version)
    connection = sqlite3.connect(db_path)
    try:
        # Releases created these on the first check, so some archives have them already.
        connection.execute(
            "CREATE TABLE IF NOT EXISTS tweet_checks ("
            "tweet_id TEXT PRIMARY KEY, checked_at TEXT NOT NULL, "
            "outcome TEXT NOT NULL, http_status INTEGER, scope TEXT, reason TEXT)"
        )
        connection.execute(
            "INSERT INTO tweet_checks (tweet_id, checked_at, outcome) "
            "VALUES ('1', '2026-01-01T00:00:00+00:00', 'available')"
        )
        connection.commit()
    finally:
        connection.close()

    store = ArchiveStore(db_path, create=False)
    try:
        assert store.get_tweet_check_outcomes(["1"]) == {"1": "available"}
        assert store.list_tweet_check_history("1") == []
        assert store.list_community_notes("1") == []
    finally:
        store.close()
    assert schema_of(db_path) == _fresh_schema(tmp_path)


def test_a_new_archive_has_its_check_tables(tmp_path: Path) -> None:
    store = ArchiveStore(tmp_path / "fresh.db", create=True)
    try:
        assert store.get_tweet_check("1") is None
        assert store.list_tweet_check_history("1") == []
        assert store.list_community_notes("1") == []
    finally:
        store.close()


def _fresh_schema(tmp_path: Path) -> dict[tuple[str, str], str]:
    fresh_path = tmp_path / "fresh.db"
    ArchiveStore(fresh_path, create=True).close()
    return schema_of(fresh_path)


def test_every_released_schema_has_a_fixture() -> None:
    names = {path.name for path in FIXTURES.glob("schema_v*.sql")}
    assert names == {f"schema_v{version}.sql" for version in RELEASED_SCHEMAS}
    for version, tag in RELEASED_SCHEMAS.items():
        text = (FIXTURES / f"schema_v{version}.sql").read_text("utf-8")
        assert f"tweetnook {tag}" in text
        assert text.rstrip().endswith(f"PRAGMA user_version = {version};")
