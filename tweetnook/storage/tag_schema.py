"""Tables for a post's tags, its description and what tagging did with it, and the upgrade
that moves them out of the archive table.

Until schema 16 all three lived in one JSON payload per post, an archive row of type
``media_tag``; a trigger-fed table repeated its tags and an FTS index its description, and the
Gemini tagger kept its retry backoff in a separate metadata row. Each is now its own table, so
tags are queried directly, a description is written without rewriting the tags, and a
tagger's record of having looked at a post doesn't hide inside the owner's tags.
"""

from __future__ import annotations

import sqlite3

# The pre-16 record type and retry rows; only the upgrade reads them.
LEGACY_TAG_RECORD = "media_tag"
LEGACY_RETRY_PREFIX = "tagging_retry:"

_LEGACY_TRIGGERS = (
    "tweetnook_tags_insert",
    "tweetnook_tags_delete",
    "tweetnook_tags_update",
    "archive_description_ai",
    "archive_description_au",
    "archive_description_ad",
)
_LEGACY_TABLES = ("tweetnook_tags", "tweetnook_tags_pending", "archive_description_fts")


def create_tag_tables(conn: sqlite3.Connection) -> None:
    """Saved tags, descriptions and tagging state; canonical, so no rebuild touches them."""
    # One row per tag on a post, in the order it was written. tag_key is tag_key(tag),
    # computed in Python because SQLite's LOWER folds only ASCII.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS post_tags (tweet_id TEXT NOT NULL, position INTEGER "
        "NOT NULL, tag TEXT NOT NULL, tag_key TEXT NOT NULL, PRIMARY KEY (tweet_id, position), "
        "UNIQUE (tweet_id, tag_key)) WITHOUT ROWID"
    )
    # Covers tag counts and tag searches: the primary key rides along in the index.
    conn.execute("CREATE INDEX IF NOT EXISTS post_tags_key ON post_tags (tag_key, tag)")
    # written_by is 'owner' for a description written in the app, the tagger's name for a
    # generated one, and NULL for one saved before schema 16, whose author wasn't recorded.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS post_descriptions (tweet_id TEXT NOT NULL UNIQUE, "
        "description TEXT NOT NULL, written_by TEXT, updated_at REAL)"
    )
    # A tagger looked at the post (state 'done'), or its last attempt failed ('failed') and
    # it waits until next_retry_at. unsure and sources are JSON arrays from agent tagging.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS post_tagging (tweet_id TEXT PRIMARY KEY, tagger TEXT, "
        "tagged_at REAL, state TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, "
        "next_retry_at REAL, unsure TEXT, sources TEXT)"
    )


def create_description_index(conn: sqlite3.Connection) -> None:
    """Full-text index of descriptions, kept current by triggers on post_descriptions.

    Rows share the description row's rowid. The index keeps its own copy of the text, so the
    triggers delete by rowid without the old text. Like the archive's other derived structures
    it is rebuilt on upgrade; the triggers are recreated so a changed body reaches old archives.
    """
    exists = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'post_description_fts'"
    ).fetchone()
    conn.execute("CREATE VIRTUAL TABLE IF NOT EXISTS post_description_fts USING fts5(description)")
    for name in ("ai", "au", "ad"):
        conn.execute(f"DROP TRIGGER IF EXISTS post_description_{name}")
    insert = (
        "INSERT INTO post_description_fts (rowid, description) VALUES (new.rowid, new.description)"
    )
    delete = "DELETE FROM post_description_fts WHERE rowid = old.rowid"
    conn.execute(
        f"CREATE TRIGGER post_description_ai AFTER INSERT ON post_descriptions BEGIN {insert}; END"
    )
    conn.execute(
        "CREATE TRIGGER post_description_au AFTER UPDATE OF description ON post_descriptions "
        f"BEGIN {delete}; {insert}; END"
    )
    conn.execute(
        f"CREATE TRIGGER post_description_ad AFTER DELETE ON post_descriptions BEGIN {delete}; END"
    )
    if not exists:
        conn.execute(
            "INSERT INTO post_description_fts (rowid, description) "
            "SELECT rowid, description FROM post_descriptions"
        )


def _json_text(raw: str, path: str) -> str:
    return (
        f"CASE WHEN json_valid({raw}) AND json_type({raw}, '{path}') = 'text' "
        f"THEN json_extract({raw}, '{path}') END"
    )


def _json_list(raw: str, path: str) -> str:
    # Kept only when non-empty, as new writes store it.
    return (
        f"CASE WHEN json_valid({raw}) AND json_type({raw}, '{path}') = 'array' "
        f"AND json_array_length({raw}, '{path}') > 0 THEN json_extract({raw}, '{path}') END"
    )


def _legacy_timestamp(value: str) -> str:
    # Old rows wrote time.time() as text; anything else (an ISO date) isn't a timestamp.
    return f"CASE WHEN CAST({value} AS REAL) > 1000000000 THEN CAST({value} AS REAL) END"


def move_legacy_tag_rows(conn: sqlite3.Connection) -> None:
    """Move pre-16 tag payloads and retry rows into the tag tables, then delete them.

    Runs inside the upgrade's transaction, on a connection with tweetnook_tag_key registered,
    after create_tag_tables. Tags count only from finished payloads, as the tag list counted
    them; a failed attempt's payload had none. A tag repeated in one payload (in any case) is
    kept once, at its first position. The counts are checked before the old rows go.
    """
    for name in _LEGACY_TRIGGERS:
        conn.execute(f"DROP TRIGGER IF EXISTS {name}")
    for name in _LEGACY_TABLES:
        conn.execute(f"DROP TABLE IF EXISTS {name}")
    conn.execute("DROP INDEX IF EXISTS idx_archive_media_tag_lookup")

    legacy = f"record_type = '{LEGACY_TAG_RECORD}'"
    items = (
        "FROM archive AS tagged CROSS JOIN json_each(CASE WHEN json_valid(tagged.raw_json) "
        "THEN tagged.raw_json ELSE '{}' END, '$.tags') AS item "
        f"WHERE tagged.{legacy} AND item.type = 'text' "
        "AND (tagged.enrichment_state = 'done' OR tagged.enrichment_state IS NULL) "
        "AND tweetnook_tag_key(item.value) != ''"
    )
    conn.execute(
        "INSERT OR IGNORE INTO post_tags (tweet_id, position, tag, tag_key) "
        "SELECT tagged.tweet_id, CAST(item.key AS INTEGER), item.value, "
        f"tweetnook_tag_key(item.value) {items} "
        "ORDER BY tagged.tweet_id, CAST(item.key AS INTEGER)"
    )
    expected = conn.execute(
        f"SELECT COUNT(*) FROM (SELECT DISTINCT tagged.tweet_id, tweetnook_tag_key(item.value) "
        f"{items})"
    ).fetchone()[0]
    _check_moved(conn, "post_tags", expected)

    description = f"TRIM(COALESCE({_json_text('raw_json', '$.description')}, ''))"
    conn.execute(
        "INSERT OR REPLACE INTO post_descriptions (tweet_id, description, written_by, updated_at) "
        f"SELECT tweet_id, {description}, NULL, {_legacy_timestamp('updated_at')} "
        f"FROM archive WHERE {legacy} AND tweet_id IS NOT NULL AND {description} != ''"
    )
    expected = conn.execute(
        f"SELECT COUNT(DISTINCT tweet_id) FROM archive WHERE {legacy} "
        f"AND tweet_id IS NOT NULL AND {description} != ''"
    ).fetchone()[0]
    _check_moved(conn, "post_descriptions", expected)

    # Agent tagging marked the posts it looked at with tagged_by, even when it gave no tags.
    tagger = _json_text("raw_json", "$.tagged_by")
    conn.execute(
        "INSERT OR REPLACE INTO post_tagging (tweet_id, tagger, tagged_at, state, unsure, sources) "
        f"SELECT tweet_id, {tagger}, "
        "CASE WHEN json_valid(raw_json) AND json_type(raw_json, '$.tagged_at') IN "
        "('real', 'integer') THEN json_extract(raw_json, '$.tagged_at') END, "
        "CASE WHEN enrichment_state = 'failed' THEN 'failed' ELSE 'done' END, "
        f"{_json_list('raw_json', '$.unsure')}, {_json_list('raw_json', '$.sources')} "
        f"FROM archive WHERE {legacy} AND tweet_id IS NOT NULL "
        f"AND ({tagger} IS NOT NULL OR enrichment_state = 'failed')"
    )
    prefix = f"substr(row_key, 1, {len(LEGACY_RETRY_PREFIX)}) = '{LEGACY_RETRY_PREFIX}'"
    conn.execute(
        "INSERT INTO post_tagging (tweet_id, state, attempts, next_retry_at) "
        f"SELECT substr(row_key, {len(LEGACY_RETRY_PREFIX) + 1}), 'failed', "
        "COALESCE(CAST(json_extract(value, '$.attempts') AS INTEGER), 0), "
        "CAST(json_extract(value, '$.next_retry_at') AS REAL) "
        f"FROM archive WHERE record_type = 'metadata' AND {prefix} AND json_valid(value) "
        "ON CONFLICT (tweet_id) DO UPDATE SET attempts = excluded.attempts, "
        "next_retry_at = excluded.next_retry_at"
    )

    conn.execute(f"DELETE FROM archive WHERE {legacy}")
    conn.execute(f"DELETE FROM archive WHERE record_type = 'metadata' AND {prefix}")


def _check_moved(conn: sqlite3.Connection, table: str, expected: int) -> None:
    actual = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
    if actual != expected:
        raise RuntimeError(
            f"Moving saved tags into {table} produced an unexpected row count: "
            f"expected={expected}, actual={actual}"
        )
