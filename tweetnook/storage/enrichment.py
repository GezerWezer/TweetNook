"""Enrichment queues: media downloads, URL unfurls, link cards and resurrection."""

from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

from tweetnook.core import fastjson
from tweetnook.core.extractor import (
    UrlData,
    canonicalize_url,
    extract_secondary_objects,
    link_card_has_image,
    link_card_identity,
    link_card_lacks_image,
    note_link_urls,
    restore_link_card_image,
    url_hash,
)
from tweetnook.core.operations import DETAIL_CAPTURE_OPERATIONS
from tweetnook.core.utils import utc_now

from .checks import ChecksMixin
from .common import (
    RESURRECTION_ELIGIBLE_SQL,
    RESURRECTION_PERMANENT_SQL,
    Clause,
    and_clauses,
    clause_in,
    is_resurrection_candidate,
    state_filter,
)
from .objects import ObjectsMixin
from .ownership import worker_changes
from .record_types import RecordType
from .records import PageBuffer


def _captured_link_card_tweets(
    raw_json: Any, wanted: dict[str, set[str]]
) -> dict[tuple[str, str], dict[str, Any]]:
    """Copies in one raw capture with an image for a wanted (tweet, card identity)."""
    if not isinstance(raw_json, str) or '"image_value"' not in raw_json:
        return {}
    try:
        payload = fastjson.loads(raw_json)
    except (TypeError, ValueError):
        return {}
    found: dict[tuple[str, str], dict[str, Any]] = {}
    stack = [payload]
    while stack:
        node = stack.pop()
        if isinstance(node, dict):
            rest_id = node.get("rest_id")
            if rest_id in wanted and link_card_has_image(node):
                identity = link_card_identity(node)
                if identity in wanted[rest_id]:
                    found[(rest_id, identity)] = node
            stack.extend(node.values())
        elif isinstance(node, list):
            stack.extend(node)
    return found


class EnrichmentMixin(ChecksMixin, ObjectsMixin):
    def _worker_result(
        self, record_type: RecordType, row_key: str, changes: dict[str, Any]
    ) -> dict[str, Any]:
        """A complete row carrying one worker's result over everything it doesn't own."""
        full_row = self._get_row(row_key)
        if full_row is None:
            raise KeyError(f"{record_type} row not found: {row_key}")
        return {**full_row, **worker_changes(record_type, changes), "updated_at": utc_now()}

    def backfill_link_card_media(self) -> int:
        """Queue saved card images once, without refetching tweets or rehydrating content."""
        key = "link_card_media_v1"
        marker = self._row_key_for_metadata(key)
        if self._get_row(marker) is not None:
            return 0
        added = 0
        after = 0
        while True:
            rows = self.conn.execute(
                "SELECT rowid, raw_json, source FROM archive "
                f"WHERE record_type IN ('{RecordType.TWEET_OBJECT}', '{RecordType.TWEET}') AND "
                "rowid > ? "
                "AND raw_json LIKE '%\"card\"%' ORDER BY rowid LIMIT 500",
                (after,),
            ).fetchall()
            if not rows:
                break
            buffer = PageBuffer()
            for row in rows:
                after = row["rowid"]
                try:
                    raw = fastjson.loads(row["raw_json"])
                except (TypeError, ValueError):
                    continue
                if not isinstance(raw, dict):
                    continue
                graph = extract_secondary_objects(raw)
                for media in graph.media.values():
                    if media.source != "link_card":
                        continue
                    row_key = self._row_key_for_media(media.tweet_id, media.media_key)
                    if row_key in buffer.records or self._get_row(row_key) is not None:
                        continue
                    self._queue_record(
                        self._media_record(
                            media,
                            provenance_source=self._normalized_source(row["source"]),
                            cursor=buffer,
                        ),
                        cursor=buffer,
                    )
                    added += 1
            self._merge_records(list(buffer.records.values()))
        self._queue_record(
            self._record(
                row_key=marker,
                record_type=RecordType.METADATA,
                key=key,
                value="done",
                updated_at=utc_now(),
            )
        )
        return added

    def backfill_note_link_urls(self) -> int:
        """Queue the links in saved community notes for unfurling, once per archive.

        Notes saved before their links became URL rows would otherwise never resolve.
        Returns the URL rows added.
        """
        key = "note_link_urls_v1"
        marker = self._row_key_for_metadata(key)
        if self._get_row(marker) is not None:
            return 0
        added = 0
        after = 0
        while True:
            rows = self.conn.execute(
                "SELECT rowid, raw_json, source FROM archive "
                f"WHERE record_type IN ('{RecordType.TWEET_OBJECT}', '{RecordType.TWEET}') AND "
                "rowid > ? "
                "AND raw_json LIKE '%\"birdwatch_pivot\"%' ORDER BY rowid LIMIT 500",
                (after,),
            ).fetchall()
            if not rows:
                break
            buffer = PageBuffer()
            for row in rows:
                after = row["rowid"]
                try:
                    raw = fastjson.loads(row["raw_json"])
                except (TypeError, ValueError):
                    continue
                if not isinstance(raw, dict):
                    continue
                for url in note_link_urls(raw):
                    row_key = self._row_key_for_url(url.url_hash)
                    if row_key in buffer.records or self._get_row(row_key) is not None:
                        continue
                    self._queue_record(
                        self._url_record(
                            url, source=self._normalized_source(row["source"]), cursor=buffer
                        ),
                        cursor=buffer,
                    )
                    added += 1
            self._merge_records(list(buffer.records.values()))
        self._queue_record(
            self._record(
                row_key=marker,
                record_type=RecordType.METADATA,
                key=key,
                value="done",
                updated_at=utc_now(),
            )
        )
        return added

    def restore_link_card_images(self) -> int:
        """Put back card images a later timeline copy dropped, once per archive.

        Detail and timeline captures keep each response as X sent it, so a card
        stored without its image bindings is restored from the newest capture
        of the same tweet that has them. Returns the card images queued.
        """
        key = "link_card_restore_v1"
        marker = self._row_key_for_metadata(key)
        if self._get_row(marker) is not None:
            return 0
        # Card by card, because a tweet's newest image may belong to a card it has since replaced.
        stripped: dict[str, set[str]] = {}
        after = 0
        while True:
            rows = self.conn.execute(
                "SELECT rowid, tweet_id, raw_json FROM archive "
                f"WHERE record_type IN ('{RecordType.TWEET_OBJECT}', '{RecordType.TWEET}') AND "
                "rowid > ? "
                "AND raw_json LIKE '%\"card\"%' ORDER BY rowid LIMIT 500",
                (after,),
            ).fetchall()
            if not rows:
                break
            for row in rows:
                after = row["rowid"]
                try:
                    raw = fastjson.loads(row["raw_json"])
                except (TypeError, ValueError):
                    continue
                identity = link_card_identity(raw)
                if row["tweet_id"] and identity and link_card_lacks_image(raw):
                    stripped.setdefault(str(row["tweet_id"]), set()).add(identity)
        donors: dict[tuple[str, str], dict[str, Any]] = {}
        for tweet_id, identities in stripped.items():
            # Newest first: a tweet's own detail captures are indexed by its id.
            for capture in reversed(self.list_target_captures(tweet_id, DETAIL_CAPTURE_OPERATIONS)):
                wanted = {tweet_id: {i for i in identities if (tweet_id, i) not in donors}}
                if not wanted[tweet_id]:
                    break
                donors.update(_captured_link_card_tweets(capture["raw_json"], wanted))
        missing = {
            tweet_id: remaining
            for tweet_id, identities in stripped.items()
            if (remaining := {i for i in identities if (tweet_id, i) not in donors})
        }
        if missing:
            # Timeline pages hold many tweets; read them once, newest last.
            rows = self.conn.execute(
                f"SELECT raw_json FROM archive WHERE record_type = '{RecordType.RAW_CAPTURE}' "
                "AND operation IN ('Likes', 'Bookmarks', 'UserTweets') "
                "AND raw_json LIKE '%image_value%' ORDER BY captured_at"
            ).fetchall()
            for row in rows:
                donors.update(_captured_link_card_tweets(row["raw_json"], missing))
        queued = 0
        stamp = utc_now()
        buffer = PageBuffer()
        with self.transaction():
            for tweet_id in {tweet_id for tweet_id, _identity in donors}:
                rows = self.conn.execute(
                    "SELECT row_key, raw_json, source FROM archive "
                    f"WHERE tweet_id = ? AND record_type IN ('{RecordType.TWEET_OBJECT}', "
                    f"'{RecordType.TWEET}')",
                    (tweet_id,),
                ).fetchall()
                for row in rows:
                    try:
                        raw = fastjson.loads(row["raw_json"])
                    except (TypeError, ValueError):
                        continue
                    identity = link_card_identity(raw)
                    if identity is None or not isinstance(raw, dict):
                        continue
                    if not restore_link_card_image(raw, donors.get((tweet_id, identity))):
                        continue
                    self.conn.execute(
                        "UPDATE archive SET raw_json = ?, updated_at = ? WHERE row_key = ?",
                        (self._json_value(raw), stamp, row["row_key"]),
                    )
                    for media in extract_secondary_objects(raw).media.values():
                        if media.source != "link_card":
                            continue
                        row_key = self._row_key_for_media(media.tweet_id, media.media_key)
                        if row_key in buffer.records or self._get_row(row_key) is not None:
                            continue
                        self._queue_record(
                            self._media_record(
                                media,
                                provenance_source=self._normalized_source(row["source"]),
                                cursor=buffer,
                            ),
                            cursor=buffer,
                        )
                        queued += 1
            self._merge_records(list(buffer.records.values()))
            self._queue_record(
                self._record(
                    row_key=marker,
                    record_type=RecordType.METADATA,
                    key=key,
                    value="done",
                    updated_at=utc_now(),
                )
            )
        return queued

    def list_media_rows(
        self,
        *,
        states: set[str] | None = None,
        media_types: set[str] | None = None,
        tweet_ids: set[str] | None = None,
        limit: int | None = None,
    ) -> list[dict[str, Any]]:
        if states is not None and not states:
            return []
        if media_types is not None and not media_types:
            return []
        if tweet_ids is not None and not tweet_ids:
            return []
        where = and_clauses(
            f"record_type = '{RecordType.MEDIA}'",
            state_filter("download_state", states) if states is not None else "",
            clause_in("media_type", media_types) if media_types is not None else "",
            clause_in("tweet_id", sorted(tweet_ids)) if tweet_ids is not None else "",
        )
        cols = [
            "row_key",
            "tweet_id",
            "position",
            "media_key",
            "media_type",
            "media_url",
            "thumbnail_url",
            "download_state",
            "local_path",
            "thumbnail_local_path",
            "sha256",
            "byte_size",
            "content_type",
            "thumbnail_sha256",
            "thumbnail_byte_size",
            "thumbnail_content_type",
            "downloaded_at",
            "variants_json",
            "source",
        ]
        return self._query(
            where.sql,
            where.params,
            cols=cols,
            order_by="COALESCE(tweet_id, ''), COALESCE(CAST(position AS INTEGER), 1000000), rowid",
            limit=limit,
        )

    def build_media_download_update(
        self,
        row: dict[str, Any],
        *,
        download_state: str,
        local_path: str | None,
        sha256: str | None,
        byte_size: int | None,
        content_type: str | None,
        thumbnail_local_path: str | None,
        thumbnail_sha256: str | None,
        thumbnail_byte_size: int | None,
        thumbnail_content_type: str | None,
        downloaded_at: str | None,
        download_error: str | None,
    ) -> dict[str, Any]:
        return self._worker_result(
            RecordType.MEDIA,
            row["row_key"],
            {
                "download_state": download_state,
                "local_path": local_path,
                "sha256": sha256,
                "byte_size": byte_size,
                "content_type": content_type,
                "thumbnail_local_path": thumbnail_local_path,
                "thumbnail_sha256": thumbnail_sha256,
                "thumbnail_byte_size": thumbnail_byte_size,
                "thumbnail_content_type": thumbnail_content_type,
                "downloaded_at": downloaded_at,
                "download_error": download_error,
            },
        )

    def list_url_rows(
        self,
        *,
        states: set[str] | None = None,
        limit: int | None = None,
    ) -> list[dict[str, Any]]:
        if states is not None and not states:
            return []
        where = and_clauses(
            f"record_type = '{RecordType.URL}'",
            state_filter("unfurl_state", states) if states is not None else "",
        )
        cols = [
            "row_key",
            "url_hash",
            "canonical_url",
            "url",
            "expanded_url",
            "final_url",
            "http_status",
            "title",
            "description",
            "site_name",
            "content_type",
            "unfurl_state",
        ]
        return self._query(
            where.sql,
            where.params,
            cols=cols,
            order_by="COALESCE(NULLIF(canonical_url, ''), url, ''), rowid",
            limit=limit,
        )

    def requeue_unfollowed_short_links(self) -> int:
        """Queue the t.co links saved as leading to t.co, whose destination was never read."""
        with self.transaction():
            return self.conn.execute(
                "UPDATE archive SET unfurl_state = 'pending', title = NULL, updated_at = ? "
                f"WHERE record_type = '{RecordType.URL}' AND unfurl_state = 'done' "
                "AND final_url LIKE 'https://t.co/%'",
                (utc_now(),),
            ).rowcount

    def saved_link_destination(self, url: str) -> tuple[bool, str | None]:
        """Whether a t.co link has been followed, and where it leads if anywhere."""
        canonical_url = canonicalize_url(url) or url
        row = self._get_row(self._row_key_for_url(url_hash(canonical_url))) or {}
        destination = row.get("final_url")
        # Fetched as a page, t.co answers for itself, which says nothing about the link.
        followed = bool(row.get("last_fetched_at")) and destination != canonical_url
        return followed, destination if followed else None

    def save_link_destination(self, url: str, destination: str | None, *, http_status: int) -> None:
        """Keep where a t.co link redirects to, so unfurling has no need to fetch it."""
        canonical_url = canonicalize_url(url) or url
        record = self._url_record(
            UrlData(
                url_hash=url_hash(canonical_url),
                canonical_url=canonical_url,
                expanded_url=canonical_url,
                host=urlsplit(canonical_url).hostname,
                raw_json={"url": url},
            )
        )
        record.update(
            final_url=destination,
            http_status=http_status,
            unfurl_state="done",
            last_fetched_at=utc_now(),
        )
        self.merge_rows([record])

    def build_url_unfurl_update(
        self,
        row: dict[str, Any],
        *,
        http_status: int | None,
        final_url: str | None,
        canonical_url: str | None,
        title: str | None,
        description: str | None,
        site_name: str | None,
        content_type: str | None,
        unfurl_state: str,
        last_fetched_at: str | None,
        download_error: str | None,
    ) -> dict[str, Any]:
        return self._worker_result(
            RecordType.URL,
            row["row_key"],
            {
                "http_status": http_status,
                "final_url": final_url,
                "canonical_url": canonical_url,
                "url": canonical_url or row.get("url"),
                "title": title,
                "description": description,
                "site_name": site_name,
                "content_type": content_type,
                "unfurl_state": unfurl_state,
                "last_fetched_at": last_fetched_at,
                "download_error": download_error,
            },
        )

    def get_article_tweet_ids(
        self,
        *,
        preview_only: bool = False,
        limit: int | None = None,
    ) -> list[str]:
        where = and_clauses(
            f"record_type = '{RecordType.ARTICLE}'",
            "(status IS NULL OR status != 'body_present')" if preview_only else "",
            "tweet_id IS NOT NULL AND tweet_id != ''",
        )
        rows = self._query(
            where.sql,
            cols=["tweet_id"],
            order_by="tweet_id, rowid",
            limit=limit,
        )
        return [row["tweet_id"] for row in rows]

    def list_tweet_objects_for_enrichment(
        self, *, limit: int | None = None, now: str | None = None
    ) -> list[dict[str, Any]]:
        now = now or utc_now()
        # Naming both states outside the OR lets SQLite look them up in an index. Without it,
        # the query reads every saved post, which takes half a minute on a large archive.
        return self._query(
            f"record_type = '{RecordType.TWEET_OBJECT}' "
            "AND enrichment_state IN ('pending', 'transient_failure') "
            "AND (enrichment_state = 'pending' OR "
            "enrichment_next_retry_at IS NULL OR enrichment_next_retry_at <= ?)",
            (now,),
            cols=[
                "tweet_id",
                "enrichment_checked_at",
                "enrichment_next_retry_at",
                "enrichment_retry_count",
            ],
            order_by=(
                "COALESCE(enrichment_next_retry_at, '') ASC, "
                "COALESCE(enrichment_checked_at, '') ASC, tweet_id ASC"
            ),
            limit=limit,
        )

    def count_pending_initial_enrichment(self) -> int:
        return self._count(
            f"record_type = '{RecordType.TWEET_OBJECT}' AND enrichment_state = 'pending'"
        )

    def count_due_transient_enrichment(self, now: str | None = None) -> int:
        now = now or utc_now()
        return self._count(
            f"record_type = '{RecordType.TWEET_OBJECT}' AND enrichment_state = 'transient_failure' "
            "AND (enrichment_next_retry_at IS NULL OR enrichment_next_retry_at <= ?)",
            (now,),
        )

    def count_delayed_transient_enrichment(self, now: str | None = None) -> int:
        now = now or utc_now()
        return self._count(
            f"record_type = '{RecordType.TWEET_OBJECT}' AND enrichment_state = 'transient_failure' "
            "AND enrichment_next_retry_at IS NOT NULL AND enrichment_next_retry_at > ?",
            (now,),
        )

    def enrichment_status_counts(self) -> dict[str, int]:
        return {
            "pending_initial_enrichment": self.count_pending_initial_enrichment(),
            "transient_initial_enrichment": self._count(
                f"record_type = '{RecordType.TWEET_OBJECT}' AND enrichment_state = "
                "'transient_failure'"
            ),
            "terminal_unavailable": self._count(
                f"record_type = '{RecordType.TWEET_OBJECT}' AND enrichment_state = "
                "'terminal_unavailable'"
            ),
            "retryable_unavailable": self._count(
                f"record_type = '{RecordType.TWEET_OBJECT}' AND enrichment_state = "
                "'terminal_unavailable' "
                f"AND {RESURRECTION_ELIGIBLE_SQL}"
            ),
            "permanent_unavailable": self._count(
                f"record_type = '{RecordType.TWEET_OBJECT}' AND enrichment_state = "
                "'terminal_unavailable' "
                f"AND {RESURRECTION_PERMANENT_SQL}"
            ),
            "done": self._count(
                f"record_type = '{RecordType.TWEET_OBJECT}' AND enrichment_state = 'done'"
            ),
            "resurrected": self._count(
                f"record_type = '{RecordType.TWEET_OBJECT}' AND enrichment_state = 'resurrected'"
            ),
        }

    def list_due_resurrection_tweets(
        self,
        *,
        reasons: set[str] | None = None,
        exclude_tweet_ids: set[str] | None = None,
        limit: int | None = None,
        now: str | None = None,
    ) -> list[dict[str, Any]]:
        now = now or utc_now()
        clauses = [
            f"record_type = '{RecordType.TWEET_OBJECT}'",
            "enrichment_state = 'terminal_unavailable'",
            RESURRECTION_ELIGIBLE_SQL,
            Clause("(enrichment_next_retry_at IS NULL OR enrichment_next_retry_at <= ?)", (now,)),
        ]
        if reasons:
            clauses.append(clause_in("enrichment_reason", reasons))
        if exclude_tweet_ids:
            clauses.append(clause_in("tweet_id", exclude_tweet_ids, negate=True))
        where = and_clauses(*clauses)
        return self._query(
            where.sql,
            where.params,
            cols=[
                "tweet_id",
                "author_id",
                "enrichment_state",
                "enrichment_reason",
                "enrichment_detail",
                "enrichment_checked_at",
                "enrichment_retry_count",
                "enrichment_next_retry_at",
            ],
            order_by=(
                "COALESCE(enrichment_next_retry_at, '') ASC, "
                "COALESCE(enrichment_checked_at, '') ASC, tweet_id ASC"
            ),
            limit=limit,
        )

    def current_resurrection_candidates(
        self, tweet_ids: list[str], *, cursor: PageBuffer | None = None
    ) -> dict[str, dict[str, Any]]:
        """The current rows of these posts that still await restoration, whenever they're due.

        Reads writes staged in ``cursor``, so a post restored earlier in a batch drops out.
        """

        return {
            tweet_id: row
            for tweet_id, row in self.current_objects(tweet_ids, cursor=cursor).items()
            if is_resurrection_candidate(row)
        }

    def list_same_author_resurrection_tweets(
        self,
        author_id: str,
        *,
        exclude_tweet_ids: set[str] | None = None,
        limit: int = 5,
        due_only: bool = False,
        now: str | None = None,
    ) -> list[dict[str, Any]]:
        now = now or utc_now()
        clauses = [
            f"record_type = '{RecordType.TWEET_OBJECT}'",
            "enrichment_state = 'terminal_unavailable'",
            RESURRECTION_ELIGIBLE_SQL,
            Clause("author_id = ?", (author_id,)),
        ]
        if due_only:
            clauses.append(
                Clause(
                    "(enrichment_next_retry_at IS NULL OR enrichment_next_retry_at <= ?)", (now,)
                )
            )
        if exclude_tweet_ids:
            clauses.append(clause_in("tweet_id", exclude_tweet_ids, negate=True))
        where = and_clauses(*clauses)
        return self._query(
            where.sql,
            where.params,
            cols=[
                "tweet_id",
                "author_id",
                "enrichment_state",
                "enrichment_reason",
                "enrichment_detail",
                "enrichment_checked_at",
                "enrichment_retry_count",
                "enrichment_next_retry_at",
            ],
            order_by=(
                "COALESCE(enrichment_next_retry_at, '') ASC, "
                "COALESCE(enrichment_checked_at, '') ASC, tweet_id ASC"
            ),
            limit=limit,
        )

    def mark_author_resurrection_due(
        self, author_id: str, *, exclude_tweet_ids: set[str] | None = None
    ) -> int:
        clauses = [
            f"record_type = '{RecordType.TWEET_OBJECT}'",
            "enrichment_state = 'terminal_unavailable'",
            RESURRECTION_ELIGIBLE_SQL,
            Clause("author_id = ?", (author_id,)),
        ]
        if exclude_tweet_ids:
            clauses.append(clause_in("tweet_id", exclude_tweet_ids, negate=True))
        where = and_clauses(*clauses)
        with self.transaction():
            cursor = self.conn.execute(
                "UPDATE archive SET enrichment_next_retry_at = ?, updated_at = ? "
                f"WHERE {where.sql}",
                (utc_now(), utc_now(), *where.params),
            )
        return cursor.rowcount

    def mark_tweets_resurrection_due(
        self,
        tweet_ids: set[str],
        *,
        due_at: str | None = None,
    ) -> int:
        if not tweet_ids:
            return 0
        now = due_at or utc_now()
        clauses = [
            f"record_type = '{RecordType.TWEET_OBJECT}'",
            "enrichment_state = 'terminal_unavailable'",
            RESURRECTION_ELIGIBLE_SQL,
            clause_in("tweet_id", tweet_ids),
        ]
        where = and_clauses(*clauses)
        with self.transaction():
            cursor = self.conn.execute(
                "UPDATE archive SET enrichment_next_retry_at = ?, updated_at = ? "
                f"WHERE {where.sql}",
                (now, now, *where.params),
            )
        return cursor.rowcount

    def count_due_resurrection_tweets(self, now: str | None = None) -> int:
        now = now or utc_now()
        return self._count(
            f"record_type = '{RecordType.TWEET_OBJECT}' "
            "AND enrichment_state = 'terminal_unavailable' "
            f"AND {RESURRECTION_ELIGIBLE_SQL} "
            "AND (enrichment_next_retry_at IS NULL OR enrichment_next_retry_at <= ?)",
            (now,),
        )
