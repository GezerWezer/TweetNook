"""Media tags, global tag edits, hidden tweets and automated-tagging candidates."""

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

AVAILABLE_ENRICHMENT_STATES = ("done", "resurrected")


TAGGING_RETRY_KEY_PREFIX = "tagging_retry:"


def _media_tag_key(tweet_id: str) -> str:
    return f"{RecordType.MEDIA_TAG}:{tweet_id}"


def _tweet_hidden_key(tweet_id: str) -> str:
    return f"{RecordType.TWEET_HIDDEN}:{tweet_id}"


def _tagging_retry_key(tweet_id: str) -> str:
    return f"{TAGGING_RETRY_KEY_PREFIX}{tweet_id}"


class TaggingCandidate(TypedDict):
    tweet_id: str
    quoted_tweet_id: str | None
    content_type: Literal["media", "text"]
    sort_ts: int


class TagsMixin(ConnectionMixin):
    def _write_media_tag(self, tweet_id: str, raw_json: str, state: str, updated_at: str) -> None:
        self.conn.execute(
            "INSERT OR REPLACE INTO archive "
            "(row_key, record_type, tweet_id, raw_json, enrichment_state, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (_media_tag_key(tweet_id), RecordType.MEDIA_TAG, tweet_id, raw_json, state, updated_at),
        )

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
        valid_tag_sql = f"""
            NOT EXISTS (
                SELECT 1 FROM archive retry
                WHERE retry.row_key = '{TAGGING_RETRY_KEY_PREFIX}' || {{tweet_id}}
                  AND CASE WHEN json_valid(retry.value)
                      THEN CAST(json_extract(retry.value, '$.next_retry_at') AS REAL)
                      ELSE 0 END > CAST(strftime('%s', 'now') AS REAL)
            ) AND
            NOT EXISTS (
                SELECT 1
                FROM archive tag INDEXED BY idx_archive_tweet_id
                WHERE tag.tweet_id = {{tweet_id}}
                  AND tag.record_type = '{RecordType.MEDIA_TAG}'
                  AND (tag.enrichment_state = 'done' OR tag.enrichment_state IS NULL)
                  AND json_valid(tag.raw_json)
                  AND json_type(tag.raw_json, '$.tags') = 'array'
                  AND json_array_length(tag.raw_json, '$.tags') > 0
            )
        """
        saved_query = f"""
            SELECT t.tweet_id, t.created_at_ts AS sort_ts
            FROM archive t INDEXED BY idx_archive_record_page
            WHERE t.record_type = '{RecordType.TWEET}'
              AND EXISTS (
                  SELECT 1
                  FROM archive o INDEXED BY idx_archive_tweet_id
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
                        FROM archive saved INDEXED BY idx_archive_tweet_id
                        WHERE saved.tweet_id = relation.tweet_id
                          AND saved.record_type = '{RecordType.TWEET}'
                          AND EXISTS (
                              SELECT 1
                              FROM archive source_object INDEXED BY idx_archive_tweet_id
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
                      FROM archive o INDEXED BY idx_archive_tweet_id
                      WHERE o.tweet_id = t.tweet_id
                        AND o.record_type = '{RecordType.TWEET_OBJECT}'
                        AND o.enrichment_state IN ({state_placeholders})
                  )
            ),
            quoted AS (
                SELECT DISTINCT relation.target_tweet_id AS tweet_id
                FROM saved
                CROSS JOIN archive relation INDEXED BY idx_archive_tweet_id
                WHERE relation.tweet_id = saved.tweet_id
                  AND relation.record_type = '{RecordType.TWEET_RELATION}'
                  AND relation.relation_type = 'quote_of'
                  AND EXISTS (
                      SELECT 1
                      FROM archive quoted_object INDEXED BY idx_archive_tweet_id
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
                    SELECT 1
                    FROM archive tg INDEXED BY idx_archive_tweet_id
                    WHERE tg.tweet_id = eligible_tweets.tweet_id
                      AND tg.record_type = '{RecordType.MEDIA_TAG}'
                      AND (tg.enrichment_state = 'done' OR tg.enrichment_state IS NULL)
                      AND json_valid(tg.raw_json)
                      AND json_type(tg.raw_json, '$.tags') = 'array'
                      AND json_array_length(tg.raw_json, '$.tags') > 0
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
        """Persist backoff separately so explicit retries preserve existing tags."""
        with self.transaction():
            now = time.time()
            for tweet_id in tweet_ids:
                key = _tagging_retry_key(tweet_id)
                row = self.conn.execute(
                    "SELECT value FROM archive WHERE row_key = ?", (key,)
                ).fetchone()
                try:
                    previous = json.loads(row[0]) if row else {}
                    attempts = max(int(previous.get("attempts", 0)), 0) + 1
                except (TypeError, ValueError, AttributeError):
                    attempts = 1
                delay = min(3600 * 2 ** min(attempts - 1, 8), 7 * 86400)
                self.conn.execute(
                    "INSERT OR REPLACE INTO archive "
                    "(row_key, record_type, key, value, updated_at) VALUES (?, ?, ?, ?, ?)",
                    (
                        key,
                        RecordType.METADATA,
                        key,
                        json.dumps({"attempts": attempts, "next_retry_at": now + delay}),
                        str(now),
                    ),
                )

    def delete_media_tag(self, tweet_id: str) -> None:
        with self.transaction():
            self.conn.execute(
                f"DELETE FROM archive WHERE record_type = '{RecordType.MEDIA_TAG}' "
                "AND tweet_id = ?",
                (tweet_id,),
            )

    def update_media_tags(
        self,
        tweet_id: str,
        tags: list[str],
        *,
        description: str | None = None,
    ) -> dict[str, Any] | None:
        """Overwrite tags and optionally the description, returning the saved payload."""
        with self.transaction():
            normalized_tags: list[str] = []
            seen: set[str] = set()
            for tag in tags:
                cleaned = tag.strip()
                folded = tag_key(tag)
                if not cleaned or folded in seen:
                    continue
                seen.add(folded)
                normalized_tags.append(cleaned)

            row = self.conn.execute(
                f"SELECT raw_json FROM archive WHERE record_type = '{RecordType.MEDIA_TAG}' AND "
                "tweet_id = ?",
                (tweet_id,),
            ).fetchone()

            cleaned_description = description.strip() if description is not None else None
            now_ts = str(time.time())
            if row and row["raw_json"]:
                try:
                    data = json.loads(row["raw_json"])
                except json.JSONDecodeError:
                    data = {}
                if not isinstance(data, dict):
                    data = {}
                data["tags"] = normalized_tags
            else:
                data = {"description": "", "tags": normalized_tags}

            if cleaned_description is not None:
                data["description"] = cleaned_description

            if not normalized_tags and not data.get("description"):
                self.delete_media_tag(tweet_id)
                return None

            payload = json.dumps(data)

            self._write_media_tag(tweet_id, payload, "done", now_ts)
            return data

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
        """Delete a tag globally across all tweets."""
        with self.transaction():
            sql = f"""
            SELECT a.tweet_id, a.raw_json
            FROM archive a,
                 json_each(
                   CASE WHEN json_valid(a.raw_json) THEN a.raw_json ELSE '{{"tags":[]}}' END,
                   '$.tags'
                 ) as t
            WHERE a.record_type = '{RecordType.MEDIA_TAG}' AND tweetnook_tag_key(t.value) = ?
            """
            deleted_key = tag_key(tag)
            rows = self.conn.execute(sql, (deleted_key,)).fetchall()

            now_ts = str(time.time())
            for row in rows:
                tid = row["tweet_id"]
                if not row["raw_json"]:
                    continue
                try:
                    data = json.loads(row["raw_json"])
                    if "tags" in data:
                        data["tags"] = [
                            t
                            for t in data["tags"]
                            if not isinstance(t, str) or tag_key(t) != deleted_key
                        ]
                        if not data["tags"] and not data.get("description"):
                            self.conn.execute(
                                f"DELETE FROM archive WHERE record_type = '{RecordType.MEDIA_TAG}' "
                                "AND tweet_id = ?",
                                (tid,),
                            )
                        else:
                            self.conn.execute(
                                "UPDATE archive SET raw_json = ?, updated_at = ? "
                                f"WHERE record_type = '{RecordType.MEDIA_TAG}' AND tweet_id = ?",
                                (json.dumps(data), now_ts, tid),
                            )
                except json.JSONDecodeError:
                    pass

    def merge_global_tags(self, primary_tag: str, merge_tags: list[str]) -> None:
        """Merge a list of tags into a primary tag globally."""
        with self.transaction():
            primary_tag = primary_tag.strip()
            primary_key = tag_key(primary_tag)
            normalized_merge_tags = list(
                dict.fromkeys(
                    tag_key(tag)
                    for tag in merge_tags
                    if tag.strip() and tag_key(tag) != primary_key
                )
            )
            if not primary_tag or not normalized_merge_tags:
                return

            merge_tags_lower = set(normalized_merge_tags)
            placeholders = ",".join("?" for _ in normalized_merge_tags)

            sql = f"""
            SELECT DISTINCT a.tweet_id, a.raw_json
            FROM archive a,
                 json_each(
                   CASE WHEN json_valid(a.raw_json) THEN a.raw_json ELSE '{{"tags":[]}}' END,
                   '$.tags'
                 ) as t
            WHERE a.record_type = '{RecordType.MEDIA_TAG}'
              AND tweetnook_tag_key(t.value) IN ({placeholders})
            """

            rows = self.conn.execute(sql, tuple(normalized_merge_tags)).fetchall()
            now_ts = str(time.time())

            for row in rows:
                tid = row["tweet_id"]
                if not row["raw_json"]:
                    continue
                try:
                    data = json.loads(row["raw_json"])
                    if "tags" in data:
                        existing_tags = data["tags"]
                        new_tags: list[str] = []
                        seen_tags: set[str] = set()
                        has_primary = False

                        for t in existing_tags:
                            if not isinstance(t, str):
                                continue
                            t_low = tag_key(t)
                            if t_low == primary_key:
                                has_primary = True
                                if t_low not in seen_tags:
                                    new_tags.append(t)
                                    seen_tags.add(t_low)
                            elif t_low not in merge_tags_lower and t_low not in seen_tags:
                                new_tags.append(t)
                                seen_tags.add(t_low)

                        if not has_primary:
                            new_tags.append(primary_tag)

                        data["tags"] = new_tags

                        self.conn.execute(
                            "UPDATE archive SET raw_json = ?, updated_at = ? "
                            f"WHERE record_type = '{RecordType.MEDIA_TAG}' AND tweet_id = ?",
                            (json.dumps(data), now_ts, tid),
                        )
                except json.JSONDecodeError:
                    pass

    def get_tag_counts(
        self, query: str = "", limit: int = 50, *, after: tuple[int, str] | None = None
    ) -> list[dict[str, Any]]:
        """Tags by use, most-used first; `after` continues past a (count, tag key) pair."""
        sql = "SELECT MIN(tag) AS tag, count(*) AS count FROM tweetnook_tags WHERE counted = 1"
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
            "SELECT MIN(tag) AS tag, count(*) AS count FROM tweetnook_tags "
            "WHERE counted = 1 AND tag_key = ?",
            (tag_key(tag),),
        ).fetchone()
        return {"tag": row["tag"] or tag.strip(), "count": row["count"]}

    def _saved_tag_payload(self, tweet_id: str) -> dict[str, Any]:
        row = self.conn.execute(
            "SELECT raw_json FROM archive WHERE row_key = ?", (_media_tag_key(tweet_id),)
        ).fetchone()
        try:
            payload = json.loads(row[0]) if row and row[0] else {}
        except json.JSONDecodeError:
            return {}
        return payload if isinstance(payload, dict) else {}

    def mark_tagging_failed(self, tweet_ids: list[str]) -> None:
        with self.transaction():
            for tweet_id in tweet_ids:
                # A failed attempt is only a retry marker; it never replaces saved content.
                saved = self._saved_tag_payload(tweet_id)
                if saved.get("tags") or saved.get("description"):
                    continue
                self._write_media_tag(tweet_id, "{}", "failed", str(time.time()))

    def tagging_quote_targets(self, tweet_ids: list[str]) -> dict[str, str]:
        if not tweet_ids:
            return {}
        placeholders = ", ".join("?" for _tweet_id in tweet_ids)
        rows = self.conn.execute(
            f"""
            SELECT tweet_id, target_tweet_id
            FROM archive INDEXED BY idx_archive_tweet_id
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
            FROM archive INDEXED BY idx_archive_tweet_id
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
            FROM archive INDEXED BY idx_archive_tweet_id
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
                FROM archive INDEXED BY idx_archive_tweet_id
                WHERE record_type = '{RecordType.TWEET_OBJECT}' AND tweet_id IN ({placeholders})
                """,
                context_ids,
            ).fetchall()
        }

        return dict(all_media), tweet_objs

    def save_tagging_result(self, tweet_id: str, payload: dict[str, Any]) -> None:
        with self.transaction():
            # A description that outlived its tags stays a tagging candidate, so generated
            # tags join it. Replacing existing tags still replaces their description.
            saved = self._saved_tag_payload(tweet_id)
            if saved.get("description") and not saved.get("tags"):
                payload = {**payload, "description": saved["description"]}
            self._write_media_tag(tweet_id, json.dumps(payload), "done", str(time.time()))
            self.conn.execute(
                "DELETE FROM archive WHERE row_key = ?", (_tagging_retry_key(tweet_id),)
            )

    def tagging_choice(self, tweet_id: str) -> dict[str, Any] | None:
        rows = self._query(
            f"record_type = '{RecordType.TWEET_OBJECT}' AND tweet_id = ?",
            (tweet_id,),
            cols=["tweet_id", "author_display_name", "author_username", "text"],
            limit=1,
            indexed_by="idx_archive_tweet_id",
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
            indexed_by="idx_archive_tweet_id",
        )
        return {str(row["tweet_id"]) for row in rows if row.get("tweet_id")}
