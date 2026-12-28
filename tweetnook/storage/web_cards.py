"""Stored Web feed cards: each post's finished list-card JSON, kept until what it shows changes."""

from __future__ import annotations

import sqlite3
from pathlib import Path

from tweetnook.core.extractor import canonicalize_url, url_hash

from .db import ConnectionMixin
from .record_types import RecordType

# Every table a feed card reads from. Their triggers advance the archive generation and
# record, for each row they write, the source it belongs to: its post, or for a URL row
# the URL, which the Community Note links of a card read.
_CARD_TABLES = (
    "archive",
    "captions",
    "community_notes",
    "tweet_checks",
    "post_tags",
    "post_descriptions",
)
_EVENT_ROWS = {"INSERT": ("NEW",), "UPDATE": ("OLD", "NEW"), "DELETE": ("OLD",)}


def url_source(url: str | None) -> str | None:
    """The source a card records for a URL it shows the unfurled destination of."""
    canonical = canonicalize_url(url)
    return f"url:{url_hash(canonical)}" if canonical else None


def _changed_sources(table: str, row: str) -> list[str]:
    sources = [f"SELECT {row}.tweet_id AS source"]
    if table == "archive":
        sources.append(
            f"SELECT 'url:' || {row}.url_hash WHERE {row}.record_type = '{RecordType.URL}'"
        )
    return sources


def _card_triggers() -> dict[str, str]:
    """The triggers that record changes, by name, as sqlite_master stores them."""
    triggers = {}
    for table in _CARD_TABLES:
        for event, rows in _EVENT_ROWS.items():
            name = f"tweetnook_web_card_changes_{table}_{event.lower()}"
            sources = " UNION ".join(s for row in rows for s in _changed_sources(table, row))
            triggers[name] = (
                f"CREATE TRIGGER {name} AFTER {event} ON {table} BEGIN "
                "UPDATE tweetnook_web_cards_state SET generation = generation + 1 WHERE id = 1; "
                "INSERT INTO tweetnook_web_card_changes (source, generation) "
                f"SELECT changed.source, state.generation FROM ({sources}) AS changed, "
                "tweetnook_web_cards_state AS state "
                "WHERE state.id = 1 AND changed.source IS NOT NULL "
                "ON CONFLICT (source) DO UPDATE SET generation = excluded.generation; END"
            )
    return triggers


class WebCardsMixin(ConnectionMixin):
    def _ensure_web_card_table(self) -> None:
        """Create the card tables and the triggers that record what changes.

        The triggers only write rows, so they never call a Python function and work on
        any connection, including the sqlite3 shell and the legacy importer.
        """
        with self.transaction():
            tables = {
                row[0]
                for row in self.conn.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'table' "
                    "AND name LIKE 'tweetnook_web_card%'"
                )
            }
            if "tweetnook_web_cards" in tables and "tweetnook_web_card_changes" not in tables:
                # Cards stored before changes were recorded can't be checked against them.
                self.conn.execute("DELETE FROM tweetnook_web_cards")
            self.conn.execute(
                "CREATE TABLE IF NOT EXISTS tweetnook_web_cards (tweet_id TEXT NOT NULL, "
                "scope TEXT NOT NULL, generation INTEGER NOT NULL, card BLOB NOT NULL, "
                "PRIMARY KEY (scope, tweet_id)) WITHOUT ROWID"
            )
            # What each card shows besides its own post: the posts nested in it and the
            # URLs its note links read.
            self.conn.execute(
                "CREATE TABLE IF NOT EXISTS tweetnook_web_card_sources (scope TEXT NOT NULL, "
                "tweet_id TEXT NOT NULL, source TEXT NOT NULL, "
                "PRIMARY KEY (scope, tweet_id, source)) WITHOUT ROWID"
            )
            # The generation at which each source last changed, one row per source.
            self.conn.execute(
                "CREATE TABLE IF NOT EXISTS tweetnook_web_card_changes "
                "(source TEXT PRIMARY KEY, generation INTEGER NOT NULL) WITHOUT ROWID"
            )
            self.conn.execute(
                "CREATE TABLE IF NOT EXISTS tweetnook_web_cards_state "
                "(id INTEGER PRIMARY KEY CHECK (id = 1), generation INTEGER NOT NULL)"
            )
            self.conn.execute("INSERT OR IGNORE INTO tweetnook_web_cards_state VALUES (1, 0)")
            for (name,) in self.conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'trigger' "
                "AND name LIKE 'tweetnook_web_card%'"
            ).fetchall():
                self.conn.execute(f'DROP TRIGGER "{name}"')
            for sql in _card_triggers().values():
                self.conn.execute(sql)

    def _sync_web_card_triggers(self) -> None:
        """Rebuild the card triggers when the archive has other ones.

        A released schema keeps its version while the card cache changes, so an open
        checks the definitions rather than leaving the update to a migration.
        """
        installed = dict(
            self.conn.execute(
                "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' "
                "AND name LIKE 'tweetnook_web_card%'"
            ).fetchall()
        )
        if installed != _card_triggers():
            self._ensure_web_card_table()

    def web_cards(self, tweet_ids: list[str], scope: str) -> tuple[int, dict[str, bytes]]:
        """Return the current generation and the stored cards nothing has changed since.

        Read the generation before building a missing card: it dates the data the card
        is built from, so a write that lands during the build retires the card.
        """
        generation = int(
            self.conn.execute(
                "SELECT generation FROM tweetnook_web_cards_state WHERE id = 1"
            ).fetchone()[0]
        )
        if not tweet_ids:
            return generation, {}
        placeholders = ", ".join("?" for _ in tweet_ids)
        rows = self.conn.execute(
            "SELECT stored.tweet_id, stored.card FROM tweetnook_web_cards AS stored "
            f"WHERE stored.scope = ? AND stored.tweet_id IN ({placeholders}) "
            "AND NOT EXISTS (SELECT 1 FROM tweetnook_web_card_changes AS change "
            "WHERE change.source = stored.tweet_id AND change.generation > stored.generation) "
            "AND NOT EXISTS (SELECT 1 FROM tweetnook_web_card_sources AS shown "
            "JOIN tweetnook_web_card_changes AS change ON change.source = shown.source "
            "WHERE shown.scope = stored.scope AND shown.tweet_id = stored.tweet_id "
            "AND change.generation > stored.generation)",
            (scope, *tweet_ids),
        ).fetchall()
        return generation, {str(row[0]): bytes(row[1]) for row in rows}


def write_web_cards(
    db_path: Path,
    scope: str,
    generation: int,
    cards: dict[str, bytes],
    sources: dict[str, set[str]],
) -> None:
    """Store cards built at ``generation``; best effort, on a connection of its own.

    ``sources`` lists what each card shows besides its own post. A card that changed
    after ``generation`` would never be served, so it isn't stored. A busy archive skips
    the write rather than waiting for it.
    """
    conn = sqlite3.connect(db_path, timeout=0.2)
    try:
        with conn:
            keys = sorted({*cards, *(source for shown in sources.values() for source in shown)})
            changed: set[str] = set()
            for start in range(0, len(keys), 500):
                chunk = keys[start : start + 500]
                placeholders = ", ".join("?" for _ in chunk)
                changed.update(
                    row[0]
                    for row in conn.execute(
                        "SELECT source FROM tweetnook_web_card_changes "
                        f"WHERE generation > ? AND source IN ({placeholders})",
                        (generation, *chunk),
                    )
                )
            fresh = [
                tweet_id
                for tweet_id in cards
                if tweet_id not in changed and not sources.get(tweet_id, set()) & changed
            ]
            conn.executemany(
                "INSERT OR REPLACE INTO tweetnook_web_cards VALUES (?, ?, ?, ?)",
                [(tweet_id, scope, generation, cards[tweet_id]) for tweet_id in fresh],
            )
            conn.executemany(
                "DELETE FROM tweetnook_web_card_sources WHERE scope = ? AND tweet_id = ?",
                [(scope, tweet_id) for tweet_id in fresh],
            )
            conn.executemany(
                "INSERT INTO tweetnook_web_card_sources VALUES (?, ?, ?)",
                [
                    (scope, tweet_id, source)
                    for tweet_id in fresh
                    for source in sorted(sources.get(tweet_id, ()))
                ],
            )
    except sqlite3.Error:
        pass
    finally:
        conn.close()


def drop_other_card_formats(db_path: Path, card_format: str) -> None:
    """Delete the cards stored in any other format, which are never served; best effort."""
    conn = sqlite3.connect(db_path, timeout=0.2)
    try:
        with conn:
            # Cards are stored under their format, so both ranges come from the primary
            # key without reading the current cards. Older formats stored one scope per
            # collection filter ("post-2:like"); those sort after the format too.
            bounds = (card_format, card_format)
            for table in ("tweetnook_web_cards", "tweetnook_web_card_sources"):
                conn.execute(f"DELETE FROM {table} WHERE scope < ? OR scope > ?", bounds)
    except sqlite3.Error:
        pass
    finally:
        conn.close()
