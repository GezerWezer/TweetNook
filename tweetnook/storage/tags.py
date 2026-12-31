"""Post tags and descriptions, global tag edits, hidden tweets and tagging candidates."""

from __future__ import annotations

import json
import sqlite3
import time
from collections import defaultdict
from collections.abc import Iterator
from typing import Any, Literal, TypedDict

from .common import clause_in, tag_key, uncaptured_tweet_sql
from .db import ConnectionMixin
from .record_types import RecordType
from .tag_schema import QUEUED_FOR_RETAG

AVAILABLE_ENRICHMENT_STATES = ("done", "resurrected")
# A description written in the app. A tagger never replaces it.
OWNER = "owner"


def _tweet_hidden_key(tweet_id: str) -> str:
    return f"{RecordType.TWEET_HIDDEN}:{tweet_id}"


def normalized_tags(tags: list[str]) -> list[str]:
    """Tags with surrounding space removed, empty ones dropped and case-insensitive repeats
    kept once, at their first position."""
    kept: list[str] = []
    seen: set[str] = set()
    for tag in tags:
        cleaned = tag.strip()
        key = tag_key(cleaned)
        if cleaned and key not in seen:
            seen.add(key)
            kept.append(cleaned)
    return kept


def _json_list(values: list[str] | tuple[str, ...]) -> str | None:
    return json.dumps(list(values)) if values else None


class TaggingCandidate(TypedDict):
    tweet_id: str
    quoted_tweet_id: str | None
    content_type: Literal["media", "text"]
    sort_ts: int


class TagsMixin(ConnectionMixin):
    def _replace_tags(self, tweet_id: str, tags: list[str]) -> list[str]:
        kept = normalized_tags(tags)
        self.conn.execute("DELETE FROM post_tags WHERE tweet_id = ?", (tweet_id,))
        self.conn.executemany(
            "INSERT INTO post_tags (tweet_id, position, tag, tag_key) VALUES (?, ?, ?, ?)",
            [(tweet_id, position, tag, tag_key(tag)) for position, tag in enumerate(kept)],
        )
        return kept

    def _write_description(self, tweet_id: str, description: str, written_by: str) -> None:
        if not description:
            self.conn.execute("DELETE FROM post_descriptions WHERE tweet_id = ?", (tweet_id,))
            return
        self.conn.execute(
            "INSERT INTO post_descriptions (tweet_id, description, written_by, updated_at) "
            "VALUES (?, ?, ?, ?) ON CONFLICT (tweet_id) DO UPDATE SET "
            "description = excluded.description, written_by = excluded.written_by, "
            "updated_at = excluded.updated_at",
            (tweet_id, description, written_by, time.time()),
        )

    def saved_tags(self, tweet_ids: list[str] | set[str]) -> dict[str, dict[str, Any]]:
        """Each post's tags and description, for posts that have either."""
        unique = [tweet_id for tweet_id in dict.fromkeys(tweet_ids) if tweet_id]
        saved: dict[str, dict[str, Any]] = {}
        for start in range(0, len(unique), 500):
            ids = clause_in("tweet_id", unique[start : start + 500])
            for row in self.conn.execute(
                f"SELECT tweet_id, tag FROM post_tags WHERE {ids.sql} ORDER BY tweet_id, position",
                ids.params,
            ):
                entry = saved.setdefault(row[0], {"tags": [], "description": None})
                entry["tags"].append(row[1])
            for row in self.conn.execute(
                f"SELECT tweet_id, description FROM post_descriptions WHERE {ids.sql}", ids.params
            ):
                saved.setdefault(row[0], {"tags": [], "description": None})["description"] = row[1]
        return saved

    def get_eligible_tagging_candidates(
        self,
        *,
        limit: int = 20,
        exclude_tweet_ids: set[str] | None = None,
    ) -> list[TaggingCandidate]:
        """Return one homogeneous batch of untagged saved or directly quoted tweets.

        Keep candidate discovery streaming.  A materialized CTE for the complete
        eligible population is particularly expensive here: large archives make
        SQLite sort that population into temporary B-trees before it can return
        even a one-tweet batch.  Walking the existing record/page index lets us
        stop as soon as the next homogeneous batch is full and keeps SQLite's
        temporary storage independent of archive size.

        Python memory still grows with the walk: every row sharing a timestamp is
        buffered to restore tweet-ID tie order, and each tweet passed over stays in
        ``seen``, including those of the other content type.  An archive whose
        remaining candidates are nearly all one type can walk to the end to fill a
        batch of the other.  That holds only tweet IDs and tie rows, which is small
        beside the sort this replaces, so it stays unbounded rather than capping a
        walk that would then miss eligible tweets.
        """
        if limit < 1:
            return []

        state_placeholders = ", ".join("?" for _state in AVAILABLE_ENRICHMENT_STATES)
        # Untagged, and not waiting out the backoff after a failed attempt.
        valid_tag_sql = """
            NOT EXISTS (
                SELECT 1 FROM post_tagging retry
                WHERE retry.tweet_id = {tweet_id}
                  AND retry.next_retry_at > CAST(strftime('%s', 'now') AS REAL)
            ) AND
            NOT EXISTS (SELECT 1 FROM post_tags tagged WHERE tagged.tweet_id = {tweet_id})
        """
        saved_query = f"""
            SELECT t.tweet_id, t.created_at_ts AS sort_ts
            FROM archive t INDEXED BY idx_archive_record_page
            WHERE t.record_type = '{RecordType.TWEET}'
              AND EXISTS (
                  SELECT 1
                  FROM archive o INDEXED BY idx_archive_tweet_record
                  WHERE o.tweet_id = t.tweet_id
                    AND o.record_type = '{RecordType.TWEET_OBJECT}'
                    AND o.enrichment_state IN ({state_placeholders})
              )
              AND {valid_tag_sql.format(tweet_id="t.tweet_id")}
            ORDER BY t.created_at_ts DESC,
                     CAST(t.sort_index AS INTEGER) DESC,
                     t.tweet_id DESC
        """
        quoted_query = f"""
            SELECT o.tweet_id, o.created_at_ts AS sort_ts
            FROM archive o INDEXED BY idx_archive_record_page
            WHERE o.record_type = '{RecordType.TWEET_OBJECT}'
              AND o.enrichment_state IN ({state_placeholders})
              AND {valid_tag_sql.format(tweet_id="o.tweet_id")}
              AND EXISTS (
                  SELECT 1
                  FROM archive relation INDEXED BY idx_archive_target_tweet_id
                  WHERE relation.target_tweet_id = o.tweet_id
                    AND relation.record_type = '{RecordType.TWEET_RELATION}'
                    AND relation.relation_type = 'quote_of'
                    AND EXISTS (
                        SELECT 1
                        FROM archive saved INDEXED BY idx_archive_tweet_record
                        WHERE saved.tweet_id = relation.tweet_id
                          AND saved.record_type = '{RecordType.TWEET}'
                          AND EXISTS (
                              SELECT 1
                              FROM archive source_object INDEXED BY idx_archive_tweet_record
                              WHERE source_object.tweet_id = saved.tweet_id
                                AND source_object.record_type = '{RecordType.TWEET_OBJECT}'
                                AND source_object.enrichment_state IN ({state_placeholders})
                          )
                    )
              )
            ORDER BY o.created_at_ts DESC,
                     CAST(o.sort_index AS INTEGER) DESC,
                     o.tweet_id DESC
        """
        excluded = exclude_tweet_ids or set()
        seen: set[str] = set()
        selected_type: str | None = None
        selected: list[TaggingCandidate] = []

        def ordered_unique_rows(rows: sqlite3.Cursor) -> Iterator[sqlite3.Row]:
            """Restore tweet-ID tie ordering without an SQLite temp sort."""
            group_ts: int | None = None
            group: dict[str, sqlite3.Row] = {}
            for row in rows:
                sort_ts = int(row["sort_ts"] or 0)
                if group_ts is not None and sort_ts != group_ts:
                    for tweet_id in sorted(group, reverse=True):
                        yield group[tweet_id]
                    group.clear()
                group_ts = sort_ts
                tweet_id = str(row["tweet_id"])
                group.setdefault(tweet_id, row)
            for tweet_id in sorted(group, reverse=True):
                yield group[tweet_id]

        def next_row(rows: Iterator[sqlite3.Row]) -> sqlite3.Row | None:
            return next(rows, None)

        def row_key(row: sqlite3.Row) -> tuple[int, str]:
            return int(row["sort_ts"] or 0), str(row["tweet_id"])

        saved_rows = self.conn.execute(saved_query, AVAILABLE_ENRICHMENT_STATES)
        quoted_rows = self.conn.execute(
            quoted_query,
            (*AVAILABLE_ENRICHMENT_STATES, *AVAILABLE_ENRICHMENT_STATES),
        )
        try:
            saved_stream = ordered_unique_rows(saved_rows)
            quoted_stream = ordered_unique_rows(quoted_rows)
            saved_row = next_row(saved_stream)
            quoted_row = next_row(quoted_stream)
            while saved_row is not None or quoted_row is not None:
                if quoted_row is None or (
                    saved_row is not None and row_key(saved_row) >= row_key(quoted_row)
                ):
                    row = saved_row
                    saved_row = next_row(saved_stream)
                else:
                    row = quoted_row
                    quoted_row = next_row(quoted_stream)
                if row is None:
                    continue
                tweet_id = str(row["tweet_id"])
                if tweet_id in seen:
                    continue
                seen.add(tweet_id)
                if tweet_id in excluded:
                    continue
                quote_targets = self.tagging_quote_targets([tweet_id])
                content_type = self.tagging_content_types([tweet_id], quote_targets)[tweet_id]
                if selected_type is None:
                    selected_type = content_type
                if content_type != selected_type:
                    continue
                selected.append(
                    {
                        "tweet_id": tweet_id,
                        "quoted_tweet_id": quote_targets.get(tweet_id),
                        "content_type": content_type,
                        "sort_ts": int(row["sort_ts"] or 0),
                    }
                )
                if len(selected) >= limit:
                    break
        finally:
            saved_rows.close()
            quoted_rows.close()
        return selected

    def get_tagging_coverage_counts(self) -> tuple[int, int]:
        """Return eligible and validly tagged tweet counts for coverage reporting."""
        state_placeholders = ", ".join("?" for _state in AVAILABLE_ENRICHMENT_STATES)
        query = f"""
            WITH saved AS (
                SELECT DISTINCT t.tweet_id
                FROM archive t INDEXED BY idx_archive_record_page
                WHERE t.record_type = '{RecordType.TWEET}'
                  AND EXISTS (
                      SELECT 1
                      FROM archive o INDEXED BY idx_archive_tweet_record
                      WHERE o.tweet_id = t.tweet_id
                        AND o.record_type = '{RecordType.TWEET_OBJECT}'
                        AND o.enrichment_state IN ({state_placeholders})
                  )
            ),
            quoted AS (
                SELECT DISTINCT relation.target_tweet_id AS tweet_id
                FROM saved
                CROSS JOIN archive relation INDEXED BY idx_archive_tweet_record
                WHERE relation.tweet_id = saved.tweet_id
                  AND relation.record_type = '{RecordType.TWEET_RELATION}'
                  AND relation.relation_type = 'quote_of'
                  AND EXISTS (
                      SELECT 1
                      FROM archive quoted_object INDEXED BY idx_archive_tweet_record
                      WHERE quoted_object.tweet_id = relation.target_tweet_id
                        AND quoted_object.record_type = '{RecordType.TWEET_OBJECT}'
                        AND quoted_object.enrichment_state IN ({state_placeholders})
                  )
            ),
            eligible_tweets AS (
                SELECT tweet_id FROM saved
                UNION
                SELECT tweet_id FROM quoted
            )
            SELECT
                COUNT(*) AS eligible_tweets,
                COALESCE(SUM(EXISTS (
                    SELECT 1 FROM post_tags tagged
                    WHERE tagged.tweet_id = eligible_tweets.tweet_id
                )), 0) AS tagged_tweets
            FROM eligible_tweets
        """
        row = self.conn.execute(
            query,
            (*AVAILABLE_ENRICHMENT_STATES, *AVAILABLE_ENRICHMENT_STATES),
        ).fetchone()
        if row is None:
            return 0, 0
        return int(row["eligible_tweets"]), int(row["tagged_tweets"])

    def defer_tagging_failure(self, tweet_ids: list[str]) -> None:
        """Back off a post after a failed attempt: an hour, doubling up to a week. A retry
        asked for explicitly still preserves the post's existing tags."""
        with self.transaction():
            now = time.time()
            for tweet_id in tweet_ids:
                row = self.conn.execute(
                    "SELECT attempts FROM post_tagging WHERE tweet_id = ?", (tweet_id,)
                ).fetchone()
                attempts = max(int(row[0] or 0), 0) + 1 if row else 1
                delay = min(3600 * 2 ** min(attempts - 1, 8), 7 * 86400)
                self.conn.execute(
                    "INSERT INTO post_tagging (tweet_id, state, attempts, next_retry_at) "
                    "VALUES (?, 'failed', ?, ?) ON CONFLICT (tweet_id) DO UPDATE SET "
                    "attempts = excluded.attempts, next_retry_at = excluded.next_retry_at",
                    (tweet_id, attempts, now + delay),
                )

    def clear_post_tags(self, tweet_id: str) -> None:
        """Remove a post's tags, its description and any tagger's record of it, so automated
        tagging treats it as never looked at."""
        with self.transaction():
            for table in ("post_tags", "post_descriptions", "post_tagging"):
                self.conn.execute(f"DELETE FROM {table} WHERE tweet_id = ?", (tweet_id,))

    def set_post_tags(
        self,
        tweet_id: str,
        tags: list[str],
        *,
        description: str | None = None,
    ) -> dict[str, Any] | None:
        """Replace a post's tags, and its description unless it is None, as the owner.

        The owner takes the post over: a tagger's record of it goes, so follow-up passes
        that revise a tagger's results leave the owner's tags alone. Returns what is saved,
        or None when that leaves neither tags nor a description, which clears the post as
        clear_post_tags does.
        """
        with self.transaction():
            self.conn.execute("DELETE FROM post_tagging WHERE tweet_id = ?", (tweet_id,))
            saved_tags = self._replace_tags(tweet_id, tags)
            if description is not None:
                self._write_description(tweet_id, description.strip(), OWNER)
            saved = self.saved_tags([tweet_id]).get(tweet_id)
            if saved is None:
                self.clear_post_tags(tweet_id)
                return None
            return {"tags": saved_tags, "description": saved["description"]}

    def set_tweet_hidden(self, tweet_id: str, hidden: bool) -> None:
        """Hide a tweet from lists and searches, or show it again."""
        with self.transaction():
            if hidden:
                self.conn.execute(
                    "INSERT OR IGNORE INTO archive (row_key, record_type, tweet_id, updated_at) "
                    "VALUES (?, ?, ?, ?)",
                    (
                        _tweet_hidden_key(tweet_id),
                        RecordType.TWEET_HIDDEN,
                        tweet_id,
                        str(time.time()),
                    ),
                )
            else:
                self.conn.execute(
                    f"DELETE FROM archive WHERE record_type = '{RecordType.TWEET_HIDDEN}' AND "
                    "tweet_id = ?",
                    (tweet_id,),
                )

    def _excluded_member_count(self, collection: str, *, hidden: bool, uncaptured: bool) -> int:
        """Count the hidden or uncaptured posts in this collection, deduplicating overlap.

        Only rows that can be excluded are read: hidden markers and posts without
        captured content, each checked for membership in the collection.
        """
        member = (
            "EXISTS (SELECT 1 FROM archive AS member INDEXED BY idx_archive_membership "
            f"WHERE member.record_type = '{RecordType.TWEET}' AND member.tweet_id = {{}}"
            + (" AND member.collection_type = ?)" if collection != "all" else ")")
        )
        member_params: tuple[str, ...] = (collection,) if collection != "all" else ()
        selects: list[str] = []
        params: list[str] = []
        if hidden:
            selects.append(
                "SELECT hidden.tweet_id FROM archive AS hidden "
                f"WHERE hidden.record_type = '{RecordType.TWEET_HIDDEN}' "
                f"AND hidden.tweet_id IS NOT NULL AND {member.format('hidden.tweet_id')}"
            )
            params.extend(member_params)
        if uncaptured:
            selects.append(
                "SELECT candidate.tweet_id FROM archive_tweet_content AS candidate "
                "WHERE candidate.has_content = 0 AND candidate.tweet_id IS NOT NULL "
                f"AND {member.format('candidate.tweet_id')} "
                f"AND {uncaptured_tweet_sql('candidate.tweet_id')}"
            )
            params.extend(member_params)
        if not selects:
            return 0
        # Hidden markers, captured content and saved media all feed this count, and no
        # revision scope covers them; any write changes this signature, as for search counts.
        signature = (
            self.conn.total_changes,
            self.conn.execute("PRAGMA data_version").fetchone()[0],
        )
        key = ("excluded", collection, hidden, uncaptured)
        cached = self._search_count_cache.get(key)
        if not self.conn.in_transaction and cached is not None and cached[0] == signature:
            return cached[1]
        count = int(
            self.conn.execute(
                f"SELECT COUNT(*) FROM ({' UNION '.join(selects)})", params
            ).fetchone()[0]
        )
        if len(self._search_count_cache) >= 64 or self.conn.in_transaction:
            self._search_count_cache.clear()
        if not self.conn.in_transaction:
            self._search_count_cache[key] = (signature, count)
        return count

    def delete_global_tag(self, tag: str) -> None:
        """Remove a tag, in any case, from every post. Descriptions and the taggers' records
        stay, so a post a tagger looked at isn't handed to it again for a dropped tag."""
        with self.transaction():
            self.conn.execute("DELETE FROM post_tags WHERE tag_key = ?", (tag_key(tag),))

    def merge_global_tags(self, primary_tag: str, merge_tags: list[str]) -> None:
        """Replace the merged tags with the primary tag on every post that carries one.

        A post without the primary tag gets it after its other tags.
        """
        primary_tag = primary_tag.strip()
        primary_key = tag_key(primary_tag)
        keys = list(
            dict.fromkeys(
                tag_key(tag) for tag in merge_tags if tag.strip() and tag_key(tag) != primary_key
            )
        )
        if not primary_tag or not keys:
            return
        merged = clause_in("tag_key", keys)
        with self.transaction():
            self.conn.execute(
                "INSERT INTO post_tags (tweet_id, position, tag, tag_key) "
                "SELECT carrying.tweet_id, (SELECT MAX(position) + 1 FROM post_tags AS last "
                "WHERE last.tweet_id = carrying.tweet_id), ?, ? "
                f"FROM (SELECT DISTINCT tweet_id FROM post_tags WHERE {merged.sql}) AS carrying "
                "WHERE NOT EXISTS (SELECT 1 FROM post_tags AS has WHERE "
                "has.tweet_id = carrying.tweet_id AND has.tag_key = ?)",
                (primary_tag, primary_key, *merged.params, primary_key),
            )
            self.conn.execute(f"DELETE FROM post_tags WHERE {merged.sql}", merged.params)

    def get_tag_counts(
        self,
        query: str = "",
        limit: int = 50,
        *,
        after: tuple[int, str] | None = None,
        skip_queued: bool = False,
    ) -> list[dict[str, Any]]:
        """Tags by use, most-used first; `after` continues past a (count, tag key) pair.

        `skip_queued` leaves out posts queued for retagging, whose tags agents don't reuse.
        """
        sql = "SELECT MIN(tag) AS tag, count(*) AS count FROM post_tags WHERE 1"
        if skip_queued:
            sql += (
                " AND tweet_id NOT IN (SELECT tweet_id FROM post_tagging "
                f"WHERE state = '{QUEUED_FOR_RETAG}')"
            )
        params: list[Any] = []
        # Each fragment must occur in the same tag; punctuation between them
        # does not prevent a match. instr keeps %, _ and other input literal.
        for fragment in query.casefold().split():
            sql += " AND instr(tag_key, ?) > 0"
            params.append(fragment)

        sql += " GROUP BY tag_key"
        if after is not None:
            sql += " HAVING count(*) < ? OR (count(*) = ? AND tag_key < ?)"
            params.extend((after[0], after[0], after[1]))
        # Ties in descending key order, as earlier releases listed equal counts.
        sql += " ORDER BY count DESC, tag_key DESC LIMIT ?"
        params.append(limit)

        rows = self.conn.execute(sql, tuple(params)).fetchall()
        return [dict(r) for r in rows]

    def tag_count(self, tag: str) -> dict[str, Any]:
        """One tag's use, spelled as `get_tag_counts` lists it; zero when no post carries it."""
        row = self.conn.execute(
            "SELECT MIN(tag) AS tag, count(*) AS count FROM post_tags WHERE tag_key = ?",
            (tag_key(tag),),
        ).fetchone()
        return {"tag": row["tag"] or tag.strip(), "count": row["count"]}

    def mark_tagging_failed(self, tweet_ids: list[str]) -> None:
        """Record a failed attempt. It never replaces a finished one or saved tags."""
        with self.transaction():
            for tweet_id in tweet_ids:
                if self.conn.execute(
                    "SELECT 1 FROM post_tags WHERE tweet_id = ? LIMIT 1", (tweet_id,)
                ).fetchone():
                    continue
                self.conn.execute(
                    "INSERT INTO post_tagging (tweet_id, state) VALUES (?, 'failed') "
                    "ON CONFLICT (tweet_id) DO UPDATE SET state = 'failed' "
                    "WHERE post_tagging.state != 'done'",
                    (tweet_id,),
                )

    def tagging_quote_targets(self, tweet_ids: list[str]) -> dict[str, str]:
        if not tweet_ids:
            return {}
        placeholders = ", ".join("?" for _tweet_id in tweet_ids)
        rows = self.conn.execute(
            f"""
            SELECT tweet_id, target_tweet_id
            FROM archive INDEXED BY idx_archive_tweet_record
            WHERE record_type = '{RecordType.TWEET_RELATION}'
              AND relation_type = 'quote_of'
              AND tweet_id IN ({placeholders})
            ORDER BY tweet_id, target_tweet_id
            """,
            tweet_ids,
        ).fetchall()
        targets: dict[str, str] = {}
        for row in rows:
            source_id = row["tweet_id"]
            target_id = row["target_tweet_id"]
            if source_id and target_id:
                targets.setdefault(source_id, target_id)
        return targets

    def tagging_content_types(
        self, tweet_ids: list[str], quote_targets: dict[str, str]
    ) -> dict[str, Literal["media", "text"]]:
        relevant_ids = list(dict.fromkeys([*tweet_ids, *quote_targets.values()]))
        if not relevant_ids:
            return {}
        placeholders = ", ".join("?" for _tweet_id in relevant_ids)
        rows = self.conn.execute(
            f"""
            SELECT DISTINCT tweet_id
            FROM archive INDEXED BY idx_archive_tweet_record
            WHERE record_type = '{RecordType.MEDIA}' AND tweet_id IN ({placeholders})
              AND COALESCE(source, '') != 'link_card'
            """,
            relevant_ids,
        ).fetchall()
        media_ids = {row["tweet_id"] for row in rows if row["tweet_id"]}
        return {
            tweet_id: (
                "media"
                if tweet_id in media_ids or quote_targets.get(tweet_id) in media_ids
                else "text"
            )
            for tweet_id in tweet_ids
        }

    def tagging_context(
        self, context_ids: list[str]
    ) -> tuple[dict[str, list[dict[str, Any]]], dict[str, dict[str, Any]]]:
        if not context_ids:
            return {}, {}
        placeholders = ", ".join("?" for _tweet_id in context_ids)
        all_media: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for row in self.conn.execute(
            f"""
            SELECT tweet_id, media_key, media_type, local_path
            FROM archive INDEXED BY idx_archive_tweet_record
            WHERE record_type = '{RecordType.MEDIA}' AND tweet_id IN ({placeholders})
              AND COALESCE(source, '') != 'link_card'
            """,
            context_ids,
        ).fetchall():
            media = dict(row)
            all_media[media["tweet_id"]].append(media)
        tweet_objs = {
            row["tweet_id"]: dict(row)
            for row in self.conn.execute(
                f"""
                SELECT tweet_id, raw_json, author_display_name, author_username, text
                FROM archive INDEXED BY idx_archive_tweet_record
                WHERE record_type = '{RecordType.TWEET_OBJECT}' AND tweet_id IN ({placeholders})
                """,
                context_ids,
            ).fetchall()
        }

        return dict(all_media), tweet_objs

    def save_tagging_result(
        self,
        tweet_id: str,
        *,
        tags: list[str],
        description: str,
        tagger: str,
        state: str = "done",
        unsure: list[str] | tuple[str, ...] = (),
        sources: list[str] | tuple[str, ...] = (),
        model: str | None = None,
        effort: str | None = None,
        rules_version: str | None = None,
    ) -> None:
        """Save what a tagger made of a post, replacing its tags and its last result. Gemini's
        results are saved as TAGGED_BY_GEMINI, so agents can tell them from their own.
        ``model``, ``effort`` and ``rules_version`` say how an agent's result was made.

        A description the owner wrote stays, and so does one saved before descriptions
        recorded their author on a post without tags: that one was written by hand.
        """
        with self.transaction():
            row = self.conn.execute(
                "SELECT written_by, EXISTS (SELECT 1 FROM post_tags WHERE tweet_id = ?) "
                "FROM post_descriptions WHERE tweet_id = ?",
                (tweet_id, tweet_id),
            ).fetchone()
            keep = row is not None and (row[0] == OWNER or (row[0] is None and not row[1]))
            self._replace_tags(tweet_id, tags)
            if not keep:
                self._write_description(tweet_id, description.strip(), tagger)
            self.conn.execute(
                "INSERT OR REPLACE INTO post_tagging "
                "(tweet_id, tagger, tagged_at, state, attempts, next_retry_at, unsure, sources, "
                "model, effort, rules_version) VALUES (?, ?, ?, ?, 0, NULL, ?, ?, ?, ?, ?)",
                (
                    tweet_id,
                    tagger,
                    time.time(),
                    state,
                    _json_list(unsure),
                    _json_list(sources),
                    model,
                    effort,
                    rules_version,
                ),
            )

    def tagging_choice(self, tweet_id: str) -> dict[str, Any] | None:
        rows = self._query(
            f"record_type = '{RecordType.TWEET_OBJECT}' AND tweet_id = ?",
            (tweet_id,),
            cols=["tweet_id", "author_display_name", "author_username", "text"],
            limit=1,
            indexed_by="idx_archive_tweet_record",
        )
        return rows[0] if rows else None

    def media_tweet_ids(self, tweet_ids: list[str]) -> set[str]:
        """Posts with any saved media; distinct from taggable media classification."""
        if not tweet_ids:
            return set()
        ids = clause_in("tweet_id", tweet_ids)
        rows = self._query(
            f"record_type = '{RecordType.MEDIA}' AND {ids.sql}",
            ids.params,
            cols=["DISTINCT tweet_id"],
            indexed_by="idx_archive_tweet_record",
        )
        return {str(row["tweet_id"]) for row in rows if row.get("tweet_id")}
