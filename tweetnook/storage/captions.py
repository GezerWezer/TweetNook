"""Saved subtitle tracks and their searchable transcripts."""

import json
import sqlite3
from collections.abc import Iterable
from dataclasses import asdict
from typing import Any

from tweetnook.core.captions import Track
from tweetnook.core.utils import utc_now

from .common import clause_in, create_text_index
from .db import ConnectionMixin
from .ocr import CORE_POSTS
from .record_types import RecordType

CAPTION_POST_TABLES = ("captions", "caption_text")


def create_caption_tables(conn: sqlite3.Connection) -> None:
    conn.execute("""
        CREATE TABLE IF NOT EXISTS captions (
            tweet_id TEXT NOT NULL, media_key TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('saved','no_track','unavailable','failed')),
            checked_at TEXT NOT NULL, tracks TEXT NOT NULL, metadata TEXT NOT NULL,
            PRIMARY KEY (tweet_id, media_key)
        ) WITHOUT ROWID
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS caption_text (
            tweet_id TEXT PRIMARY KEY, text TEXT NOT NULL
        )
    """)


def create_media_indexes(conn: sqlite3.Connection) -> None:
    create_text_index(conn, "caption_text", table="caption_text", column="text")
    # Index only described attachments, keeping the archive rowid for the search join.
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_archive_alt_text ON archive(alt_text) WHERE alt_text > ''"
    )
    conn.execute(
        "CREATE VIEW IF NOT EXISTS alt_text AS SELECT rowid, tweet_id "
        "FROM archive WHERE alt_text != ''"
    )
    conn.execute("CREATE VIRTUAL TABLE IF NOT EXISTS alt_text_fts USING fts5(text)")
    conn.execute("DELETE FROM alt_text_fts")
    conn.execute(
        "INSERT INTO alt_text_fts(rowid,text) SELECT rowid,alt_text "
        "FROM archive WHERE alt_text != ''"
    )
    for event in ("INSERT", "UPDATE", "DELETE"):
        delete = "DELETE FROM alt_text_fts WHERE rowid=old.rowid;" if event != "INSERT" else ""
        insert = (
            (
                "INSERT INTO alt_text_fts(rowid,text) SELECT new.rowid,new.alt_text "
                "WHERE new.alt_text != '';"
            )
            if event != "DELETE"
            else ""
        )
        condition = {
            "INSERT": "new.alt_text != ''",
            "DELETE": "old.alt_text != ''",
            "UPDATE": "new.alt_text IS NOT old.alt_text",
        }[event]
        conn.execute(f"DROP TRIGGER IF EXISTS alt_text_{event}")
        conn.execute(
            f"CREATE TRIGGER alt_text_{event} AFTER {event} ON archive "
            f"WHEN {condition} BEGIN {delete}{insert} END"
        )


def caption_metadata(conn: sqlite3.Connection, ids: Iterable[str]) -> dict:
    posts = clause_in("tweet_id", ids)
    return {
        (row[0], row[1]): json.loads(row[2])
        for row in conn.execute(
            f"SELECT tweet_id, media_key, metadata FROM captions WHERE status='saved' "
            f"AND {posts.sql}",
            posts.params,
        )
    }


class CaptionsMixin(ConnectionMixin):
    def caption_targets(self, limit: int | None = None) -> list[sqlite3.Row]:
        return self.conn.execute(
            f"""
            {CORE_POSTS}
            SELECT a.tweet_id, a.media_key, a.variants_json FROM archive a
            LEFT JOIN captions c USING (tweet_id,media_key)
            WHERE a.record_type='{RecordType.MEDIA}' AND a.media_type='video'
            AND a.tweet_id IN (SELECT tweet_id FROM core)
            AND a.variants_json LIKE '%https://video.twimg.com/%.m3u8%'
            AND (c.status IS NULL OR c.status IN ('failed','unavailable'))
            ORDER BY c.checked_at, a.rowid LIMIT ?
        """,
            (-1 if limit is None else limit,),
        ).fetchall()

    def save_captions(
        self, tweet_id: str, media_key: str, status: str, tracks: list[Track]
    ) -> None:
        if bool(tracks) != (status == "saved"):
            raise ValueError("Saved captions require tracks")
        tracks = sorted(tracks, key=lambda t: (t.auto, t.language.lower().split("-")[0] != "en"))
        metadata = [{"language": t.language, "auto": t.auto} for t in tracks]
        with self.transaction():
            self.conn.execute(
                """
                INSERT INTO captions VALUES (?,?,?,?,?,?)
                ON CONFLICT(tweet_id, media_key) DO UPDATE SET status=excluded.status,
                checked_at=excluded.checked_at, tracks=excluded.tracks, metadata=excluded.metadata
            """,
                (
                    tweet_id,
                    media_key,
                    status,
                    utc_now(),
                    json.dumps([asdict(t) for t in tracks], ensure_ascii=False),
                    json.dumps(metadata),
                ),
            )
            self.conn.execute("DELETE FROM caption_text WHERE tweet_id=?", (tweet_id,))
            lines = [
                cue["text"]
                for track in self.caption_tracks([tweet_id]).get(tweet_id, [])
                for cue in track["cues"]
            ]
            if lines:
                self.conn.execute(
                    "INSERT INTO caption_text VALUES (?,?)", (tweet_id, "\n".join(lines))
                )

    def caption_tracks(
        self, ids: Iterable[str], *, include_vtt: bool = False
    ) -> dict[str, list[dict[str, Any]]]:
        posts = clause_in("c.tweet_id", ids)
        rows = self.conn.execute(
            f"""
            SELECT c.tweet_id,c.media_key,c.tracks FROM captions c
            LEFT JOIN archive a ON a.tweet_id=c.tweet_id AND a.media_key=c.media_key
                AND a.record_type='{RecordType.MEDIA}'
            WHERE c.status='saved' AND {posts.sql}
            ORDER BY CAST(a.position AS INTEGER), c.media_key
        """,
            posts.params,
        )
        result = {}
        for tweet_id, key, data in rows:
            for index, track in enumerate(json.loads(data)):
                if not include_vtt:
                    del track["vtt"]
                result.setdefault(tweet_id, []).append(dict(track, media_key=key, index=index))
        return result

    def caption_texts(self, ids: Iterable[str]) -> dict[str, str]:
        posts = clause_in("tweet_id", ids)
        return dict(
            self.conn.execute(
                f"SELECT tweet_id,text FROM caption_text WHERE {posts.sql}", posts.params
            )
        )
