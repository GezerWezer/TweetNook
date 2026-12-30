"""Database facts for requested statistics sections, independent of presentation and files."""

from __future__ import annotations

import sqlite3
from dataclasses import dataclass, fields
from datetime import UTC, datetime
from typing import Any

from .common import (
    RESURRECTION_ELIGIBLE_SQL,
    RESURRECTION_PERMANENT_SQL,
    SEARCH_COLLECTION_ORDER,
)
from .insight_facts import InsightFacts, InsightFactsMixin
from .record_types import RecordType
from .stats import ArchiveCollectionStats, StatsMixin
from .tags import TagsMixin


@dataclass(slots=True)
class OverviewFacts:
    unique_posts: int
    collection_memberships: int
    articles: int
    raw_captures: int
    media_rows: int
    urls: int
    profiles: int
    oldest_post: str | None
    newest_post: str | None
    latest_capture: str | None
    latest_sync: str | None
    archive_tweets: int
    missing_archive_tweets: int
    # Post objects kept only as conversation context: parents, replies and quotes.
    context_posts: int


@dataclass(slots=True)
class TaggingFacts:
    eligible_tweets: int
    tagged_tweets: int
    unique_tags: int
    total_tag_instances: int
    top_tags: list[dict[str, Any]]
    usage_tagged_tweets: int = 0


@dataclass(slots=True)
class DatabaseSizes:
    """What the database's pages hold. The parts never add up to more than total_bytes;
    the rest is the archive table's indexes, lookup tables, free pages and page overhead."""

    total_bytes: int
    free_bytes: int
    parts: dict[str, int]


@dataclass(slots=True)
class MediaTextCounts:
    ocr_parts: int
    ocr_readings: int
    caption_checks: int
    caption_tracks: int
    alt_texts: int

    @property
    def items(self) -> int:
        return self.ocr_parts + self.caption_checks + self.alt_texts


@dataclass(slots=True)
class StorageFacts:
    core_tweet_ids: set[str]
    media_rows: list[Any]
    database: DatabaseSizes
    counts: dict[str, int]
    context_posts: int
    media_text: MediaTextCounts


@dataclass(slots=True)
class HealthCounts:
    done_enrichment_count: int
    resurrected_enrichment_count: int
    pending_enrichment_count: int
    transient_enrichment_failure_count: int
    transient_enrichment_due_count: int
    transient_enrichment_delayed_count: int
    terminal_enrichment_count: int
    expanded_thread_target_count: int
    preview_article_count: int
    missing_tweet_object_count: int
    pending_thread_membership_count: int
    pending_thread_linked_status_count: int


@dataclass(slots=True)
class HealthFacts:
    stats: HealthCounts
    archive_total: int
    unavailable_total: int
    incomplete: int
    reason_counts: dict[str, dict[str, int]]


@dataclass(slots=True)
class StatisticsFacts:
    owner: str | None
    overview: OverviewFacts | None = None
    collections: list[ArchiveCollectionStats] | None = None
    health: HealthFacts | None = None
    tagging: TaggingFacts | None = None
    storage: StorageFacts | None = None
    insights: InsightFacts | None = None


# The archive rows each part of the storage breakdown holds. A part counts its first type; the
# others describe those rows.
_ARCHIVE_PARTS = {
    "core": (RecordType.TWEET,),
    "raw_captures": (RecordType.RAW_CAPTURE,),
    "threads": (
        RecordType.TWEET_OBJECT,
        RecordType.TWEET_RELATION,
        RecordType.MEDIA,
        RecordType.URL,
        RecordType.URL_REF,
    ),
    "articles": (RecordType.ARTICLE,),
}
# The part a table or index outside the archive rows counts toward, by the start of its name or
# its table's. Anything else is overhead: search and archive indexes, and lookup tables.
_TABLE_PARTS = (
    ("tweetnook_authors", "core"),
    ("community_notes", "core"),
    ("tweet_check", "core"),
    ("ocr_", "media_text"),
    ("caption", "media_text"),
    ("alt_text", "media_text"),
    ("idx_archive_alt_text", "media_text"),
    ("post_tag", "tags"),
    ("post_descriptions", "tags"),
    ("agent_", "tags"),
    ("tweetnook_web_card", "web_cards"),
)
# SQLite's page-usage table, which not every build includes.
_DBSTAT = "dbstat"


def _table_part(name: str, table: str) -> str | None:
    for prefix, part in _TABLE_PARTS:
        if name.startswith(prefix) or table.startswith(prefix):
            return part
    return None


def _byte_length(column: str) -> str:
    # length() counts a text's characters. octet_length() (SQLite 3.43) also answers from the
    # row header, so a large value's overflow pages aren't read.
    if sqlite3.sqlite_version_info >= (3, 43):
        return f'ifnull(octet_length("{column}"), 0)'
    return f'ifnull(length(CAST("{column}" AS BLOB)), 0)'


def _iso_date(timestamp: int | None) -> str | None:
    # created_at_ts is the parsed created_at, so the ISO form names the same instant.
    if timestamp is None:
        return None
    return datetime.fromtimestamp(int(timestamp), tz=UTC).isoformat()


class ReportFactsMixin(InsightFactsMixin, StatsMixin, TagsMixin):
    def statistics_facts(self, include: set[str]) -> StatisticsFacts:
        return StatisticsFacts(
            owner=self.get_archive_owner_id(),
            overview=self.overview_facts() if "overview" in include else None,
            collections=self.collection_facts() if "collections" in include else None,
            health=self.health_facts() if "archive_status" in include else None,
            tagging=self.tagging_coverage() if "tagging" in include else None,
            storage=self.storage_facts() if "storage" in include else None,
            insights=self.insight_facts() if "insights" in include else None,
        )

    def latest_sync_at(self) -> str | None:
        row = self.conn.execute(
            f"SELECT max(updated_at) FROM archive WHERE record_type = '{RecordType.SYNC_STATE}'"
        ).fetchone()
        if row and isinstance(row[0], str) and row[0]:
            return row[0]
        return None

    def availability_counts(self) -> tuple[int, int]:
        row = self.conn.execute(
            f"""
            SELECT
                count(*),
                count(*) FILTER (WHERE enrichment_state = 'terminal_unavailable')
            FROM archive
            WHERE record_type = '{RecordType.TWEET_OBJECT}'
            """
        ).fetchone()
        return (int(row[0] or 0), int(row[1] or 0)) if row else (0, 0)

    def context_post_count(self) -> int:
        """Post objects that no collection membership saved."""
        return int(
            self.conn.execute(
                f"""
                SELECT count(*) FROM archive
                WHERE record_type = '{RecordType.TWEET_OBJECT}'
                  AND tweet_id NOT IN (
                      SELECT tweet_id FROM archive INDEXED BY idx_archive_membership
                      WHERE record_type = '{RecordType.TWEET}'
                  )
                """
            ).fetchone()[0]
        )

    def overview_facts(self) -> OverviewFacts:
        conn = self.conn

        def count(sql: str) -> int:
            return int(conn.execute(sql).fetchone()[0] or 0)

        unique_posts = count(
            f"SELECT count(DISTINCT tweet_id) FROM archive WHERE record_type = '{RecordType.TWEET}'"
        )
        collection_memberships = count(
            f"SELECT count(*) FROM archive WHERE record_type = '{RecordType.TWEET}'"
        )
        articles = count(f"SELECT count(*) FROM archive WHERE record_type = '{RecordType.ARTICLE}'")
        raw_captures = count(
            f"SELECT count(*) FROM archive WHERE record_type = '{RecordType.RAW_CAPTURE}'"
        )
        media_rows = count(f"SELECT count(*) FROM archive WHERE record_type = '{RecordType.MEDIA}'")
        urls = count(f"SELECT count(*) FROM archive WHERE record_type = '{RecordType.URL}'")
        profiles = count(
            """
            SELECT count(DISTINCT author_id)
            FROM archive
            WHERE author_id IS NOT NULL AND author_id != ''
            """
        )
        # created_at_ts holds the parsed created_at, so its bounds are the valid date bounds.
        bounds = conn.execute(
            f"""
            SELECT min(created_at_ts), max(created_at_ts)
            FROM archive INDEXED BY idx_archive_record_page
            WHERE record_type = '{RecordType.TWEET}' AND created_at_ts IS NOT NULL
            """
        ).fetchone()
        oldest_post, newest_post = _iso_date(bounds[0]), _iso_date(bounds[1])
        latest_capture_row = conn.execute(
            f"SELECT max(captured_at) FROM archive WHERE record_type = '{RecordType.RAW_CAPTURE}'"
        ).fetchone()
        latest_sync_row = conn.execute(
            f"SELECT max(updated_at) FROM archive WHERE record_type = '{RecordType.SYNC_STATE}'"
        ).fetchone()
        latest_capture = latest_capture_row[0] if latest_capture_row else None
        latest_sync = latest_sync_row[0] if latest_sync_row else None
        archive_tweets, missing_archive_tweets = self.availability_counts()
        return OverviewFacts(
            unique_posts,
            collection_memberships,
            articles,
            raw_captures,
            media_rows,
            urls,
            profiles,
            oldest_post,
            newest_post,
            latest_capture,
            latest_sync,
            archive_tweets,
            missing_archive_tweets,
            self.context_post_count(),
        )

    def collection_facts(self) -> list[ArchiveCollectionStats]:
        collections = {name: ArchiveCollectionStats(name) for name in SEARCH_COLLECTION_ORDER}
        for name, count, oldest, newest in self.conn.execute(
            f"""
            SELECT collection_type, count(*), min(created_at_ts), max(created_at_ts)
            FROM archive INDEXED BY idx_archive_record_collection_page
            WHERE record_type = '{RecordType.TWEET}'
            GROUP BY collection_type
            """
        ):
            if not isinstance(name, str) or not name:
                continue
            collection = collections.setdefault(name, ArchiveCollectionStats(name))
            collection.post_count = int(count)
            collection.oldest_created_at = _iso_date(oldest)
            collection.newest_created_at = _iso_date(newest)
        self._fold_sync_state(collections)
        names = [*SEARCH_COLLECTION_ORDER, *sorted(set(collections) - set(SEARCH_COLLECTION_ORDER))]
        return [collections[name] for name in names]

    def health_facts(self) -> HealthFacts:
        now = datetime.now(tz=UTC).isoformat()
        rows = self.conn.execute(
            f"""
            SELECT
                COALESCE(NULLIF(enrichment_reason, ''), 'unavailable_unknown') AS reason,
                count(*) AS count,
                sum(CASE WHEN {RESURRECTION_PERMANENT_SQL} THEN 1 ELSE 0 END) AS permanent,
                sum(CASE WHEN {RESURRECTION_ELIGIBLE_SQL} THEN 1 ELSE 0 END) AS retryable,
                sum(CASE WHEN {RESURRECTION_ELIGIBLE_SQL}
                    AND (enrichment_next_retry_at IS NULL OR enrichment_next_retry_at <= ?)
                    THEN 1 ELSE 0 END) AS due,
                sum(CASE WHEN {RESURRECTION_ELIGIBLE_SQL} AND enrichment_next_retry_at > ?
                    THEN 1 ELSE 0 END) AS delayed
            FROM archive
            WHERE record_type = '{RecordType.TWEET_OBJECT}'
              AND enrichment_state = 'terminal_unavailable'
            GROUP BY COALESCE(NULLIF(enrichment_reason, ''), 'unavailable_unknown')
            """,
            (now, now),
        ).fetchall()
        counts_by_reason = {
            str(row[0]): {
                "count": int(row[1] or 0),
                "permanent": int(row[2] or 0),
                "retryable": int(row[3] or 0),
                "due": int(row[4] or 0),
                "delayed": int(row[5] or 0),
            }
            for row in rows
        }
        archive_total, unavailable_total = self.availability_counts()
        stats = self.archive_stats(include_dates=False)
        return HealthFacts(
            HealthCounts(
                **{field.name: getattr(stats, field.name) for field in fields(HealthCounts)}
            ),
            archive_total,
            unavailable_total,
            self.count_incomplete_initial_enrichment(),
            counts_by_reason,
        )

    def tagging_coverage(self) -> TaggingFacts:
        conn = self.conn
        eligible_tweets, tagged_tweets = self.get_tagging_coverage_counts()
        # One pass over the tag arrays yields the distinct count, the total and the top tags.
        tag_counts = conn.execute(
            "SELECT tag_key AS tag, count(*) AS count FROM post_tags GROUP BY tag_key"
        ).fetchall()
        unique_tags = sum(1 for row in tag_counts if row[0] is not None)
        total_tag_instances = sum(int(row[1]) for row in tag_counts)
        top_tags_rows = sorted(
            (row for row in tag_counts if row[0] is not None),
            key=lambda row: (-int(row[1]), str(row[0])),
        )[:20]
        top_tags = [{"tag": row[0], "count": row[1]} for row in top_tags_rows]
        usage_tagged_tweets = int(
            self.conn.execute("SELECT COUNT(DISTINCT tweet_id) FROM post_tags").fetchone()[0]
        )
        return TaggingFacts(
            eligible_tweets,
            tagged_tweets,
            unique_tags,
            total_tag_instances,
            top_tags,
            usage_tagged_tweets,
        )

    def storage_facts(self) -> StorageFacts:
        core_tweet_ids = {
            str(row[0])
            for row in self.conn.execute(
                f"""
                SELECT tweet_id
                FROM archive INDEXED BY idx_archive_record_page
                WHERE record_type = '{RecordType.TWEET}' AND tweet_id IS NOT NULL
                """
            )
        }
        root_tweet_ids = sorted(core_tweet_ids)
        for start in range(0, len(root_tweet_ids), 500):
            chunk = root_tweet_ids[start : start + 500]
            placeholders = ", ".join("?" for _tweet_id in chunk)
            related_rows = self.conn.execute(
                f"""
                SELECT target_tweet_id
                FROM archive INDEXED BY idx_archive_tweet_record
                WHERE tweet_id IN ({placeholders})
                  AND record_type = '{RecordType.TWEET_RELATION}'
                  AND relation_type IN ('quote_of', 'quoted', 'links_to_status')
                  AND target_tweet_id IS NOT NULL
                """,
                chunk,
            ).fetchall()
            core_tweet_ids.update(str(row[0]) for row in related_rows)

        media_rows = self.conn.execute(
            f"""
            SELECT tweet_id, local_path, thumbnail_local_path, media_type
            FROM archive INDEXED BY idx_archive_record_page
            WHERE record_type = '{RecordType.MEDIA}'
            """
        ).fetchall()
        row_counts, row_bytes = self._archive_row_sizes()
        media_text = self._media_text_counts(row_counts.pop("media_text"))
        counts = {
            **row_counts,
            "media_text": media_text.items,
            "tags": self._count_of(
                "(SELECT tweet_id FROM post_tags UNION SELECT tweet_id FROM post_descriptions)"
            ),
            "web_cards": self._count_of("tweetnook_web_cards"),
        }
        return StorageFacts(
            core_tweet_ids,
            list(media_rows),
            self._database_sizes(counts, row_bytes),
            counts,
            self.context_post_count(),
            media_text,
        )

    def _count_of(self, source: str) -> int:
        return int(self.conn.execute(f"SELECT count(*) FROM {source}").fetchone()[0])

    def _media_text_counts(self, alt_texts: int) -> MediaTextCounts:
        caption_checks, caption_tracks = self.conn.execute(
            "SELECT count(*), sum(json_array_length(metadata)) FILTER (WHERE status = 'saved') "
            "FROM captions"
        ).fetchone()
        return MediaTextCounts(
            ocr_parts=self._count_of("ocr_parts"),
            ocr_readings=self._count_of("ocr_readings"),
            caption_checks=int(caption_checks),
            caption_tracks=int(caption_tracks or 0),
            alt_texts=alt_texts,
        )

    def _archive_row_sizes(self) -> tuple[dict[str, int], dict[str, int]]:
        """Each part's rows in the archive table, and the bytes they hold.

        Every type is measured in one pass in table order: by type, an index would seek to
        each row of a table that rarely fits in memory.
        """
        columns = [row[1] for row in self.conn.execute("PRAGMA table_info(archive)")]
        # A row's header spends at least a byte on each column, empty ones included.
        size = " + ".join([str(len(columns)), *map(_byte_length, columns)])
        names, aggregates = [], []
        for part, types in _ARCHIVE_PARTS.items():
            names.append(part)
            aggregates.append(f"count(*) FILTER (WHERE record_type = '{types[0]}')")
            in_part = ", ".join(f"'{record_type}'" for record_type in types)
            aggregates.append(f"sum(size) FILTER (WHERE record_type IN ({in_part}))")
        named = ", ".join(f"'{t}'" for types in _ARCHIVE_PARTS.values() for t in types)
        row = self.conn.execute(
            f"""
            SELECT {", ".join(aggregates)},
                count(*) FILTER (WHERE alt_bytes > 0), sum(alt_bytes),
                0, sum(size) FILTER (WHERE record_type NOT IN ({named}))
            FROM (
                SELECT record_type, {_byte_length("alt_text")} AS alt_bytes, {size} AS size
                FROM archive NOT INDEXED
            )
            """
        ).fetchone()
        values = [int(value or 0) for value in row]
        names += ["media_text", "other"]
        counts = dict(zip(names, values[::2], strict=True))
        sizes = dict(zip(names, values[1::2], strict=True))
        # Alt text sits in the media rows, which the threads part holds.
        sizes["threads"] -= sizes["media_text"]
        return counts, sizes

    def _table_pages(self, *names: str) -> int | None:
        """The bytes of a table's or index's pages, or None when SQLite can't tell."""
        try:
            return sum(
                int(
                    self.conn.execute(
                        f"SELECT sum(pgsize) FROM {_DBSTAT} WHERE name = ? AND aggregate = 1",
                        (name,),
                    ).fetchone()[0]
                    or 0
                )
                for name in names
            )
        except sqlite3.OperationalError as exc:
            if f"no such table: {_DBSTAT}" not in str(exc):
                raise
            return None

    def _table_content(self, table: str) -> int:
        columns = [row[1] for row in self.conn.execute(f'PRAGMA table_info("{table}")')]
        size = " + ".join(map(_byte_length, columns))
        return int(self.conn.execute(f'SELECT sum({size}) FROM "{table}"').fetchone()[0] or 0)

    def _database_sizes(self, counts: dict[str, int], row_bytes: dict[str, int]) -> DatabaseSizes:
        """Attribute the database's pages to what they hold.

        Tables and indexes are measured by their pages. The archive table holds several parts,
        so its pages are shared out by the bytes in each part's rows; its size is what the
        other tables leave, because walking it would read most of the database. Without page
        usage every part counts only the content it stores, and the rest reads as overhead.
        """
        page_size, page_count, free_pages = (
            int(self.conn.execute(f"PRAGMA {name}").fetchone()[0])
            for name in ("page_size", "page_count", "freelist_count")
        )
        exact = (schema_pages := self._table_pages("sqlite_schema", "sqlite_master")) is not None
        remaining = (page_count - free_pages) * page_size - (schema_pages or 0)
        parts: dict[str, int] = {}
        for kind, name, table in self.conn.execute(
            "SELECT type, name, tbl_name FROM sqlite_master WHERE rootpage > 0 "
            "AND name != 'archive'"
        ).fetchall():
            part = _table_part(name, table)
            if exact:
                size = self._table_pages(name) or 0
            elif part and kind == "table":
                size = self._table_content(name)
            else:
                continue
            remaining -= size
            # A feature that was never used still has its empty tables, which are overhead.
            if part and counts[part]:
                parts[part] = parts.get(part, 0) + size
        content = sum(row_bytes.values())
        archive_bytes = max(0, remaining if exact else min(content, remaining))
        for part, size in row_bytes.items():
            if part != "other" and size:
                parts[part] = parts.get(part, 0) + archive_bytes * size // content
        return DatabaseSizes(page_count * page_size, free_pages * page_size, parts)
