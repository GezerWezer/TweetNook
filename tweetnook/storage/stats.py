"""Archive counts and the health section's follow-up counts."""

from __future__ import annotations

from dataclasses import dataclass

from tweetnook.core.extractor import extract_status_id_from_url
from tweetnook.core.utils import utc_now

from .record_types import RecordType
from .relations import RelationsMixin
from .sync_state import SyncStateMixin


@dataclass(slots=True)
class ArchiveCollectionStats:
    collection_type: str
    post_count: int = 0
    oldest_created_at: str | None = None
    newest_created_at: str | None = None
    last_synced_at: str | None = None
    backfill_cursor: str | None = None
    backfill_incomplete: bool = False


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


class StatsMixin(SyncStateMixin, RelationsMixin):
    def _fold_sync_state(self, collections: dict[str, ArchiveCollectionStats]) -> None:
        """Copy each collection's newest sync state onto its stats."""
        for row in self._query(
            f"record_type = '{RecordType.SYNC_STATE}'",
            cols=["collection_type", "updated_at", "backfill_cursor", "backfill_incomplete"],
        ):
            name = row.get("collection_type")
            updated_at = row.get("updated_at")
            if not isinstance(name, str) or not name:
                continue
            collection = collections.setdefault(name, ArchiveCollectionStats(name))
            if not isinstance(updated_at, str) or not updated_at:
                continue
            if collection.last_synced_at is None or updated_at > collection.last_synced_at:
                collection.last_synced_at = updated_at
                cursor = row.get("backfill_cursor")
                collection.backfill_cursor = cursor if isinstance(cursor, str) and cursor else None
                collection.backfill_incomplete = self._parse_bool(row.get("backfill_incomplete"))

    def counts(self) -> dict[str, int]:
        tweet_rows = self._count(f"record_type = '{RecordType.TWEET}'")
        return {
            "raw_captures": self._count(f"record_type = '{RecordType.RAW_CAPTURE}'"),
            "tweets": tweet_rows,
            "collections": tweet_rows,
            "tweet_objects": self._count(f"record_type = '{RecordType.TWEET_OBJECT}'"),
            "tweet_relations": self._count(f"record_type = '{RecordType.TWEET_RELATION}'"),
            "media": self._count(f"record_type = '{RecordType.MEDIA}'"),
            "urls": self._count(f"record_type = '{RecordType.URL}'"),
            "url_refs": self._count(f"record_type = '{RecordType.URL_REF}'"),
            "articles": self._count(f"record_type = '{RecordType.ARTICLE}'"),
            "import_manifests": self._count(f"record_type = '{RecordType.IMPORT_MANIFEST}'"),
            "sync_state": self._count(f"record_type = '{RecordType.SYNC_STATE}'"),
        }

    def count_incomplete_initial_enrichment(self) -> int:
        return self._count(
            f"record_type = '{RecordType.TWEET_OBJECT}' "
            "AND (enrichment_state = 'pending' OR enrichment_state = 'transient_failure')"
        )

    def health_counts(self) -> HealthCounts:
        """Follow-up work the archive still has, for the statistics page's health section."""
        enrichment_counts = {
            row[0]: int(row[1])
            for row in self.conn.execute(
                f"""
                SELECT enrichment_state, count(*)
                FROM archive INDEXED BY idx_archive_enrichment_due
                WHERE record_type = '{RecordType.TWEET_OBJECT}'
                GROUP BY enrichment_state
                """
            ).fetchall()
            if isinstance(row[0], str)
        }
        transient_count = enrichment_counts.get("transient_failure", 0)
        transient_due_count = int(
            self.conn.execute(
                f"""
                SELECT count(*)
                FROM archive INDEXED BY idx_archive_enrichment_due
                WHERE record_type = '{RecordType.TWEET_OBJECT}'
                  AND enrichment_state = 'transient_failure'
                  AND (enrichment_next_retry_at IS NULL OR enrichment_next_retry_at <= ?)
                """,
                (utc_now(),),
            ).fetchone()[0]
        )
        preview_article_count = int(
            self.conn.execute(
                f"""
                SELECT count(*)
                FROM archive INDEXED BY idx_archive_record_page
                WHERE record_type = '{RecordType.ARTICLE}'
                  AND (status IS NULL OR status != 'body_present')
                """
            ).fetchone()[0]
        )
        missing_tweet_object_count = int(
            self.conn.execute(
                f"""
                SELECT count(DISTINCT tweet.tweet_id)
                FROM archive tweet INDEXED BY idx_archive_record_page
                WHERE tweet.record_type = '{RecordType.TWEET}'
                  AND tweet.tweet_id IS NOT NULL
                  AND NOT EXISTS (
                      SELECT 1
                      FROM archive object INDEXED BY idx_archive_tweet_record
                      WHERE object.tweet_id = tweet.tweet_id
                        AND object.record_type = '{RecordType.TWEET_OBJECT}'
                  )
                """
            ).fetchone()[0]
        )
        saved_posts = {
            row[0]
            for row in self.conn.execute(
                f"""
                SELECT DISTINCT tweet_id
                FROM archive INDEXED BY idx_archive_record_page
                WHERE record_type = '{RecordType.TWEET}'
                """
            ).fetchall()
            if isinstance(row[0], str) and row[0]
        }
        expanded = set(self.list_expanded_thread_target_ids())
        return HealthCounts(
            done_enrichment_count=enrichment_counts.get("done", 0),
            resurrected_enrichment_count=enrichment_counts.get("resurrected", 0),
            pending_enrichment_count=enrichment_counts.get("pending", 0),
            transient_enrichment_failure_count=transient_count,
            transient_enrichment_due_count=transient_due_count,
            transient_enrichment_delayed_count=transient_count - transient_due_count,
            terminal_enrichment_count=enrichment_counts.get("terminal_unavailable", 0),
            expanded_thread_target_count=len(expanded),
            preview_article_count=preview_article_count,
            missing_tweet_object_count=missing_tweet_object_count,
            pending_thread_membership_count=len(saved_posts - expanded),
            pending_thread_linked_status_count=self._pending_linked_count(saved_posts, expanded),
        )

    def _pending_linked_count(self, saved_posts: set[str], expanded: set[str]) -> int:
        """Posts the saved posts quote or link to whose conversation isn't expanded.

        A linked post that is already saved needs no expansion of its own; a quoted one does.
        """
        quoted = {
            row["target_tweet_id"]
            for row in self.list_quote_relation_rows(saved_posts)
            if row.get("target_tweet_id")
        }
        linked: set[str] = set()
        for source_id, *urls in self.conn.execute(
            f"""
            SELECT tweet_id, canonical_url, expanded_url, url
            FROM archive INDEXED BY idx_archive_record_page
            WHERE record_type = '{RecordType.URL_REF}'
            """
        ).fetchall():
            if source_id not in saved_posts:
                continue
            for url in urls:
                if isinstance(url, str) and (target_id := extract_status_id_from_url(url)):
                    linked.add(target_id)
                    break
        settled = saved_posts | expanded
        linked_only = sorted(linked - quoted - settled)
        known: set[str] = set()
        for start in range(0, len(linked_only), 500):
            chunk = linked_only[start : start + 500]
            placeholders = ", ".join("?" for _tweet_id in chunk)
            known.update(
                str(row[0])
                for row in self.conn.execute(
                    f"""
                    SELECT DISTINCT tweet_id
                    FROM archive INDEXED BY idx_archive_tweet_record
                    WHERE tweet_id IN ({placeholders})
                      AND record_type = '{RecordType.TWEET_OBJECT}'
                    """,
                    chunk,
                ).fetchall()
            )
        return len(quoted - settled) + len(linked_only) - len(known)
