"""SQL fragments, source names and parsers shared by the storage modules."""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from collections.abc import Iterable
from datetime import datetime
from typing import Any, NamedTuple

from tweetnook.core.unavailability import (
    PERMANENT_REASONS,
    PLACEHOLDER_TEXT_MARKER,
    PLACEHOLDER_TEXT_PREFIXES,
)

from .record_types import RecordType


def raw_capture_row_key(capture_id: str) -> str:
    return f"raw_capture:{capture_id}"


def archive_capture_id(archive_digest: str, operation: str, filename: str) -> str:
    """A stable capture ID for one export file, so a re-import replaces its capture."""
    return hashlib.sha256(f"{archive_digest}\0{operation}\0{filename}".encode()).hexdigest()


_NUMERIC_MEDIA_KEY = re.compile(r"\d+_(\d+)")


def create_text_index(conn: sqlite3.Connection, name: str, *, table: str, column: str) -> None:
    """Full-text index ``{name}_fts`` of one text column, kept current by triggers on its table.

    Rows share the table row's rowid, so the table needs an INTEGER PRIMARY KEY: a VACUUM may
    renumber the rows of any other table. The index keeps its own copy of the text, so the triggers
    delete by rowid without the old text. Like the archive's other derived structures it is
    rebuilt on upgrade; the triggers are recreated so a changed body reaches old archives.
    """
    index = f"{name}_fts"
    exists = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (index,)
    ).fetchone()
    conn.execute(f"CREATE VIRTUAL TABLE IF NOT EXISTS {index} USING fts5({column})")
    insert = f"INSERT INTO {index} (rowid, {column}) VALUES (new.rowid, new.{column})"
    delete = f"DELETE FROM {index} WHERE rowid = old.rowid"
    for suffix, event, body in (
        ("ai", "INSERT", f"{insert};"),
        ("au", f"UPDATE OF {column}", f"{delete}; {insert};"),
        ("ad", "DELETE", f"{delete};"),
    ):
        conn.execute(f"DROP TRIGGER IF EXISTS {name}_{suffix}")
        conn.execute(f"CREATE TRIGGER {name}_{suffix} AFTER {event} ON {table} BEGIN {body} END")
    if not exists:
        conn.execute(f"INSERT INTO {index} (rowid, {column}) SELECT rowid, {column} FROM {table}")


def folder_key(folder_id: str | None) -> str:
    return folder_id or ""


def tag_key(tag: str) -> str:
    """What makes two tags the same tag; saved tags keep the spelling they were written with."""
    return tag.strip().casefold()


def numeric_media_id(media_key: Any) -> str | None:
    """The media id inside a key like 7_123, which sources agree on even when prefixes differ."""
    match = _NUMERIC_MEDIA_KEY.fullmatch(media_key) if isinstance(media_key, str) else None
    return match[1] if match else None


def position_order(row: dict[str, Any]) -> tuple[str, int]:
    """Sort key placing a tweet's media or links in post order.

    Archive columns are TEXT, so a stored position reads back as "10" and would sort before
    "2"; positions compare as numbers here, and a missing one sorts last.
    """
    position = row.get("position")
    try:
        order = int(position) if position is not None else 1_000_000
    except (TypeError, ValueError):
        order = 1_000_000
    return (row.get("tweet_id") or "", order)


def created_at_timestamp(value: Any) -> int | None:
    """The epoch seconds stored beside a creation date, which search and ordering read."""
    parsed = parse_created_at(value)
    return int(parsed.timestamp()) if parsed is not None else None


class Clause(NamedTuple):
    """A WHERE fragment and the values bound to its ? placeholders, in order."""

    sql: str
    params: tuple[Any, ...] = ()


# Past this many values an IN list binds one JSON array instead of a placeholder per value,
# which keeps large ID sets under SQLite's bound-variable limit.
_MAX_IN_PLACEHOLDERS = 500


def clause_in(field: str, values: Iterable[Any], *, negate: bool = False) -> Clause:
    operator = "NOT IN" if negate else "IN"
    # Sorted so equal sets build equal SQL, which keeps statement and count caches warm.
    ordered = tuple(sorted(values))
    if len(ordered) > _MAX_IN_PLACEHOLDERS:
        return Clause(
            f"{field} {operator} (SELECT value FROM json_each(?))", (json.dumps(ordered),)
        )
    return Clause(f"{field} {operator} ({', '.join('?' for _value in ordered)})", ordered)


def _pending_state_expr(field: str) -> str:
    return f"({field} IS NULL OR {field} = '' OR {field} = 'pending')"


def state_filter(field: str, states: set[str]) -> Clause:
    clauses: list[Clause] = []
    explicit_states = {state for state in states if state != "pending"}
    if explicit_states:
        clauses.append(clause_in(field, explicit_states))
    if "pending" in states:
        clauses.append(Clause(_pending_state_expr(field)))
    if not clauses:
        raise ValueError("state filter requires at least one state")
    if len(clauses) == 1:
        return clauses[0]
    joined = join_clauses(" OR ", clauses)
    return Clause(f"({joined.sql})", joined.params)


def join_clauses(separator: str, clauses: Iterable[Clause | str]) -> Clause:
    """Join fragments, skipping empty ones, and keep their parameters in placeholder order."""
    parts = [Clause(clause) if isinstance(clause, str) else clause for clause in clauses]
    parts = [part for part in parts if part.sql]
    return Clause(
        separator.join(part.sql for part in parts),
        tuple(param for part in parts for param in part.params),
    )


def and_clauses(*clauses: Clause | str) -> Clause:
    return join_clauses(" AND ", clauses)


def parse_created_at(raw: str | None) -> datetime | None:
    if not raw:
        return None
    try:
        return datetime.strptime(raw, "%a %b %d %H:%M:%S %z %Y")
    except (TypeError, ValueError):
        return None


class DateBounds:
    """Oldest and newest raw dates, keeping parsed values so each date parses only once."""

    __slots__ = ("_newest_dt", "_oldest_dt", "newest", "oldest")

    def __init__(self) -> None:
        self.oldest: str | None = None
        self.newest: str | None = None
        self._oldest_dt: datetime | None = None
        self._newest_dt: datetime | None = None

    def add(self, raw: str | None, parsed: datetime) -> None:
        if self._oldest_dt is None or parsed < self._oldest_dt:
            self.oldest, self._oldest_dt = raw, parsed
        if self._newest_dt is None or parsed > self._newest_dt:
            self.newest, self._newest_dt = raw, parsed


LIVE_SOURCE = "live_graphql"
ARCHIVE_SOURCE = "x_archive"
FX_SOURCE = "fxtwitter"
# Higher ranks replace lower ones: a live GraphQL response replaces an FxTwitter
# placeholder, which replaces a sparse official-archive row. Unknown sources rank 0.
SOURCE_RANK = {ARCHIVE_SOURCE: 0, FX_SOURCE: 1, LIVE_SOURCE: 2}
AVAILABLE_SOURCES = frozenset({LIVE_SOURCE, FX_SOURCE})
SEARCH_COLLECTION_ORDER = ("bookmark", "like", "tweet")
# Tweets hidden from Web lists and searches; `is:hidden` still finds them.
HIDDEN_TWEET_IDS_SQL = (
    "SELECT hidden.tweet_id FROM archive AS hidden "
    f"WHERE hidden.record_type = '{RecordType.TWEET_HIDDEN}' AND hidden.tweet_id IS NOT NULL"
)


def saved_post_text_sql(value: str) -> str:
    """SQL for non-empty text that is not X's placeholder, close to is_placeholder_text.

    This runs in triggers, which must work for direct SQL writes, so it can't call Python. It
    treats tab, newline, carriage return and no-break space as spaces, and curly apostrophes as
    straight ones; LIKE ignores ASCII case. It doesn't collapse repeated spaces, other Unicode
    spaces or non-ASCII case, so a placeholder written with those still counts as content.
    """
    spaced = f"COALESCE({value}, '')"
    for code in (9, 10, 13, 160):
        spaced = f"REPLACE({spaced}, char({code}), ' ')"
    text = f"TRIM(REPLACE({spaced}, '\u2019', ''''))"
    patterns = (f"%{PLACEHOLDER_TEXT_MARKER}%", *(f"{p}%" for p in PLACEHOLDER_TEXT_PREFIXES))
    placeholder = " OR ".join(
        f"{text} LIKE '{pattern.replace(chr(39), chr(39) * 2)}'" for pattern in patterns
    )
    return f"({text} != '' AND NOT ({placeholder}))"


# A post is uncaptured when no copy holds its text or JSON and none of its secondary
# content was saved either: an official archive or partial capture can store useful
# media or an Article without post text/JSON. Uses indexed IDs and scalar columns, not
# raw JSON. The conditions apply to a has_content = 0 row aliased `content`.
_UNCAPTURED_CONDITIONS = (
    "NOT EXISTS (SELECT 1 FROM archive_tweet_content AS captured "
    "WHERE captured.tweet_id = content.tweet_id AND captured.has_content = 1) "
    "AND NOT EXISTS (SELECT 1 FROM archive AS saved "
    "WHERE saved.tweet_id = content.tweet_id AND ("
    f"(saved.record_type = '{RecordType.MEDIA}' AND ("
    "COALESCE(saved.media_url, '') != '' OR COALESCE(saved.local_path, '') != '' OR "
    "COALESCE(saved.thumbnail_url, '') != '' OR "
    "COALESCE(saved.thumbnail_local_path, '') != '')) OR "
    f"(saved.record_type = '{RecordType.ARTICLE}' AND ("
    "COALESCE(saved.title, '') != '' OR COALESCE(saved.summary_text, '') != '' OR "
    "COALESCE(saved.content_text, '') != ''))))"
)
UNCAPTURED_TWEET_IDS_SQL = (
    "SELECT DISTINCT content.tweet_id FROM archive_tweet_content AS content "
    "WHERE content.has_content = 0 AND content.tweet_id IS NOT NULL "
    f"AND {_UNCAPTURED_CONDITIONS}"
)


def uncaptured_tweet_sql(column: str) -> str:
    """True when the post ID in `column` is uncaptured, probing the index once per row.

    `column NOT IN (UNCAPTURED_TWEET_IDS_SQL)` builds the whole set before the first row,
    which costs as much as a page of results; a list page tests only the rows it reads.
    """
    return (
        "EXISTS (SELECT 1 FROM archive_tweet_content AS content "
        f"WHERE content.has_content = 0 AND content.tweet_id = {column} "
        f"AND {_UNCAPTURED_CONDITIONS})"
    )


def listed_tweet_sql(column: str, *, exclude_hidden: bool, exclude_uncaptured: bool) -> str:
    """The condition Web lists put on the post ID in `column`, or "" for none.

    Hidden posts are few, so their set is built once per statement; uncaptured posts
    are probed per row (uncaptured_tweet_sql), which also leaves out NULL IDs.
    """
    conditions = []
    if exclude_hidden:
        conditions.append(f"{column} NOT IN ({HIDDEN_TWEET_IDS_SQL})")
    if exclude_uncaptured:
        conditions.append(f"{column} IS NOT NULL AND NOT {uncaptured_tweet_sql(column)}")
    return " AND ".join(conditions)


COMMUNITY_NOTE_TWEET_IDS_SQL = (
    "SELECT tweet_id FROM archive_tweet_content WHERE has_note = 1 "
    "UNION SELECT tweet_id FROM community_notes"
)

# NULL retry eligibility is conservative; a missing reason does not exclude an
# otherwise explicitly retryable observation. Every queue/count uses this predicate.
# The bare eligibility comparison keeps the enrichment indexes seekable, but makes the
# predicate NULL for unknown eligibility, so its complement must be IS NOT TRUE.
RESURRECTION_ELIGIBLE_SQL = (
    "(deleted_at IS NULL AND enrichment_retry_eligible = 1 "
    "AND COALESCE(enrichment_reason, '') NOT IN "
    f"({', '.join(repr(reason) for reason in sorted(PERMANENT_REASONS))}))"
)


def is_resurrection_candidate(row: dict[str, Any]) -> bool:
    """RESURRECTION_ELIGIBLE_SQL for an unavailable row already in hand, staged or saved."""

    return (
        row.get("enrichment_state") == "terminal_unavailable"
        and row.get("deleted_at") is None
        and row.get("enrichment_retry_eligible") == 1
        and row.get("enrichment_reason") not in PERMANENT_REASONS
    )


RESURRECTION_PERMANENT_SQL = f"({RESURRECTION_ELIGIBLE_SQL} IS NOT TRUE)"
