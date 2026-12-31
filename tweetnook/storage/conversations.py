"""Indexed conversation traversal, thread observations and reverse quote pages."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from .common import clause_in
from .record_types import RecordType
from .records import RecordsMixin
from .tags import TagsMixin


@dataclass(slots=True)
class ThreadObservations:
    objects: list[dict[str, Any]]
    media: list[dict[str, Any]]
    memberships: list[dict[str, Any]]
    tags: dict[str, dict[str, Any]]


class ConversationsMixin(RecordsMixin, TagsMixin):
    def reply_subtree(
        self,
        tweet_id: str,
        *,
        limit: int | None = None,
    ) -> tuple[list[dict], bool]:
        """Load a reply tree level by level with indexed, globally deduplicated frontiers.

        Each reply appears once, under one parent. Returns at most ``limit`` replies, the
        nearest levels first, and whether that left any out.
        """
        query_limit = None if limit is None else limit + 1
        seen = {tweet_id}
        frontier = [tweet_id]
        normalized: list[dict] = []
        depth = 1

        while frontier and (query_limit is None or len(normalized) < query_limit):
            children = clause_in("relation.target_tweet_id", frontier)
            parents = clause_in("relation.tweet_id", frontier)
            # A grouped child can appear only once per directional lookup. Allow room for
            # every already-seen ID so cycles cannot crowd unseen children out of the cap.
            # SQLite reads -1 as no limit.
            candidate_limit = -1 if query_limit is None else query_limit + len(seen)
            rows = self.conn.execute(
                f"""
                /* tweetnook_reply_frontier */
                SELECT child_id, MIN(parent_id) AS parent_id
                FROM (
                    SELECT relation.tweet_id AS child_id,
                           relation.target_tweet_id AS parent_id
                    FROM archive AS relation INDEXED BY idx_archive_target_tweet_id
                    WHERE relation.record_type = '{RecordType.TWEET_RELATION}'
                      AND relation.relation_type IN ('reply_to', 'thread_parent')
                      AND {children.sql}
                    UNION ALL
                    SELECT relation.target_tweet_id AS child_id,
                           relation.tweet_id AS parent_id
                    FROM archive AS relation INDEXED BY idx_archive_tweet_record
                    WHERE relation.record_type = '{RecordType.TWEET_RELATION}'
                      AND relation.relation_type = 'thread_child'
                      AND {parents.sql}
                )
                WHERE child_id IS NOT NULL AND parent_id IS NOT NULL
                GROUP BY child_id
                ORDER BY child_id
                LIMIT ?
                """,
                (*children.params, *parents.params, candidate_limit),
            ).fetchall()

            next_frontier = []
            for row in rows:
                child_id = str(row[0])
                parent_id = str(row[1])
                if child_id in seen:
                    continue
                seen.add(child_id)
                next_frontier.append(child_id)
                normalized.append(
                    {
                        "tweet_id": child_id,
                        "target_tweet_id": parent_id,
                        "relation_type": "reply_to",
                        "depth": depth,
                    }
                )
                if len(normalized) == query_limit:
                    break

            frontier = next_frontier
            depth += 1

        return normalized[:limit], limit is not None and len(normalized) > limit

    def ancestor_chain(self, tweet_id: str, *, limit: int = 50) -> list[str]:
        """Resolve one chain in directional lookup order, excluding cycles and the focal ID.

        A recursive query prefers the post's own reply_to/thread_parent relation
        at each step, then a thread_child relation pointing at it.
        """
        relation = f"'{RecordType.TWEET_RELATION}'"

        def parent_of(child: str) -> str:
            return f"""COALESCE(
                (SELECT relation.target_tweet_id
                 FROM archive AS relation INDEXED BY idx_archive_tweet_record
                 WHERE relation.record_type = {relation} AND relation.tweet_id = {child}
                   AND relation.relation_type IN ('reply_to', 'thread_parent')
                   AND COALESCE(relation.target_tweet_id, '') != '' LIMIT 1),
                (SELECT relation.tweet_id
                 FROM archive AS relation INDEXED BY idx_archive_target_tweet_id
                 WHERE relation.record_type = {relation} AND relation.target_tweet_id = {child}
                   AND relation.relation_type = 'thread_child'
                   AND COALESCE(relation.tweet_id, '') != '' LIMIT 1))"""

        rows = self.conn.execute(
            f"""
            WITH RECURSIVE chain(id, depth, path, parent) AS (
                SELECT ?1, 0, ',' || ?1 || ',', {parent_of("?1")}
                UNION ALL
                SELECT chain.parent, chain.depth + 1, chain.path || chain.parent || ',',
                       {parent_of("chain.parent")}
                FROM chain
                WHERE chain.parent IS NOT NULL AND chain.depth < ?2
                  AND instr(chain.path, ',' || chain.parent || ',') = 0
            )
            SELECT id FROM chain WHERE depth > 0 ORDER BY depth
            """,
            (tweet_id, limit),
        ).fetchall()
        return [str(row[0]) for row in rows]

    def thread_observations(self, related_ids: set[str]) -> ThreadObservations:
        related = clause_in("tweet_id", related_ids)
        related_count = len(related_ids)
        objs = self._query(
            f"record_type = '{RecordType.TWEET_OBJECT}' AND {related.sql}",
            related.params,
            cols=[
                "tweet_id",
                "text",
                "author_id",
                "author_username",
                "author_display_name",
                "created_at",
                "synced_at",
                "raw_json",
            ],
            limit=related_count,
            indexed_by="idx_archive_tweet_record",
        )
        media = self._query(
            f"record_type = '{RecordType.MEDIA}' AND {related.sql}",
            related.params,
            cols=[
                "source",
                "tweet_id",
                "media_key",
                "position",
                "media_type",
                "media_url",
                "thumbnail_url",
                "width",
                "height",
                "duration_millis",
                "alt_text",
                "local_path",
                "thumbnail_local_path",
            ],
            # No row cap: a post can carry up to twenty media items.
            indexed_by="idx_archive_tweet_record",
        )
        col_rows = self._query(
            f"record_type = '{RecordType.TWEET}' AND {related.sql}",
            related.params,
            cols=[
                "tweet_id",
                "collection_type",
                "text",
                "author_id",
                "author_username",
                "author_display_name",
                "created_at",
                "synced_at",
                "row_key",
                "folder_id",
                "added_at",
            ],
            limit=related_count * 3,
            indexed_by="idx_archive_tweet_record",
        )
        tags = self.saved_tags(related_ids)

        # A membership's payload is shown only for a post without a stored object, so the
        # large raw_json column is read for those memberships alone.
        object_ids = {row.get("tweet_id") for row in objs}
        needed = [row["row_key"] for row in col_rows if row.get("tweet_id") not in object_ids]
        payloads: dict[str, Any] = {}
        for start in range(0, len(needed), 200):
            keys = clause_in("row_key", set(needed[start : start + 200]))
            for row in self._query(keys.sql, keys.params, cols=["row_key", "raw_json"]):
                payloads[row["row_key"]] = row.get("raw_json")
        # Row-key order, as fetch_tweets_by_ids lists memberships and picks the shown copy.
        col_rows.sort(key=lambda row: row["row_key"])
        for row in col_rows:
            row["raw_json"] = payloads.get(row.pop("row_key"))

        if media:
            self.attach_caption_metadata(media)
        return ThreadObservations(objs, media, col_rows, tags)

    def knows_tweet(self, tweet_id: str) -> bool:
        """Whether the archive holds the post, or a reply or quote relation naming it: every
        post the web app can show, placeholders included."""
        return (
            self.conn.execute(
                f"""
                SELECT 1 FROM archive
                WHERE tweet_id = ?
                  AND record_type IN (
                    '{RecordType.TWEET}', '{RecordType.TWEET_OBJECT}', '{RecordType.TWEET_RELATION}'
                  )
                UNION ALL
                SELECT 1 FROM archive INDEXED BY idx_archive_target_tweet_id
                WHERE target_tweet_id = ? AND record_type = '{RecordType.TWEET_RELATION}'
                LIMIT 1
                """,
                (tweet_id, tweet_id),
            ).fetchone()
            is not None
        )

    def quote_count(self, tweet_id: str) -> int:
        return self.conn.execute(
            f"""
                SELECT COUNT(DISTINCT tweet_id)
                FROM archive INDEXED BY idx_archive_target_tweet_id
                WHERE record_type = '{RecordType.TWEET_RELATION}'
                  AND relation_type = 'quote_of'
                  AND target_tweet_id = ?
                """,
            (tweet_id,),
        ).fetchone()[0]

    def quote_page(self, tweet_id: str, *, before: str | None, limit: int) -> list[str]:
        """IDs of posts quoting it, in descending ID order, continuing after `before`."""
        expr = (
            f"record_type = '{RecordType.TWEET_RELATION}' AND relation_type = 'quote_of' "
            "AND target_tweet_id = ?"
        )
        params: tuple[str, ...] = (tweet_id,)
        if before is not None:
            expr += " AND tweet_id < ?"
            params += (before,)
        rows = self._query(
            expr,
            params,
            cols=["DISTINCT tweet_id"],
            order_by="tweet_id DESC",
            limit=limit,
            indexed_by="idx_archive_target_tweet_id",
        )
        return [row_id for r in rows if (row_id := r.get("tweet_id"))]

    def stored_tweet_json(self, tweet_id: str) -> str | None:
        rows = self._query(
            f"record_type = '{RecordType.TWEET_OBJECT}' AND tweet_id = ?",
            (tweet_id,),
            cols=["raw_json"],
            limit=1,
            indexed_by="idx_archive_tweet_record",
        )
        return rows[0].get("raw_json") if rows else None
