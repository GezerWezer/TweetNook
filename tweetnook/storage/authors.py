"""Author lookups: avatars, handle resolution, profile snapshots and handle search."""

from __future__ import annotations

import json
from typing import Any

from tweetnook.core.extractor import extract_verified_type
from tweetnook.core.utils import utc_now

from .db import ConnectionMixin
from .record_types import RecordType


class AuthorsMixin(ConnectionMixin):
    def list_unnamed_missing_posts(self) -> list[dict[str, Any]]:
        """Missing posts whose author isn't known at all but whose text has a t.co link."""
        return self._query(
            f"record_type = '{RecordType.TWEET_OBJECT}' "
            "AND enrichment_state = 'terminal_unavailable' "
            "AND author_id IS NULL AND author_username IS NULL "
            "AND text LIKE '%https://t.co/%'",
            cols=["tweet_id", "text"],
            order_by="tweet_id",
        )

    def save_author_name(self, tweet_id: str, username: str) -> None:
        """Name a post's author wherever it is saved without one. Any captured author wins."""
        with self.transaction():
            self.conn.execute(
                "UPDATE archive SET author_username = ?, updated_at = ? WHERE tweet_id = ? "
                f"AND record_type IN ('{RecordType.TWEET}', '{RecordType.TWEET_OBJECT}') "
                "AND author_id IS NULL AND author_username IS NULL",
                (username, utc_now(), tweet_id),
            )

    def avatar_source_urls(self, author_id: str, *, limit: int = 8) -> list[str]:
        """Return distinct captured profile URLs, newest first, using the author index."""
        rows = self.conn.execute(
            f"""
            SELECT avatar_url FROM (
                SELECT last_seen_at,
                    CASE WHEN json_valid(raw_json) THEN COALESCE(
                        NULLIF(json_extract(raw_json,
                            '$.core.user_results.result.avatar.image_url'), ''),
                        NULLIF(json_extract(raw_json,
                            '$.core.user_results.result.legacy.profile_image_url_https'), '')
                    ) END AS avatar_url
                FROM archive
                WHERE author_id IS NOT NULL AND author_id != '' AND author_id = ?
                    AND record_type IN ('{RecordType.TWEET}', '{RecordType.TWEET_OBJECT}')
            )
            WHERE typeof(avatar_url) = 'text' AND avatar_url != ''
            GROUP BY avatar_url
            ORDER BY MAX(last_seen_at) DESC, avatar_url
            LIMIT ?
            """,
            (author_id, limit),
        ).fetchall()
        return [row[0] for row in rows]

    def core_author_ids(self) -> list[str]:
        """Return authors of saved posts and of the posts those quote, retweet or link to.

        Their avatars are the ones every saved card shows; authors seen only in conversation
        context are left to the on-demand avatar cache.
        """
        rows = self.conn.execute(
            f"""
            WITH core_tweets(tweet_id) AS (
                SELECT tweet_id FROM archive
                WHERE record_type = '{RecordType.TWEET}' AND tweet_id IS NOT NULL
                UNION
                SELECT relation.target_tweet_id
                FROM archive AS membership
                JOIN archive AS relation ON relation.tweet_id = membership.tweet_id
                WHERE membership.record_type = '{RecordType.TWEET}'
                    AND relation.record_type = '{RecordType.TWEET_RELATION}'
                    AND relation.relation_type IN ('quote_of', 'retweet_of', 'links_to_status')
                    AND relation.target_tweet_id IS NOT NULL
            )
            SELECT DISTINCT archive.author_id
            FROM core_tweets JOIN archive ON archive.tweet_id = core_tweets.tweet_id
            WHERE archive.record_type IN ('{RecordType.TWEET}', '{RecordType.TWEET_OBJECT}')
                AND archive.author_id IS NOT NULL AND archive.author_id != ''
            ORDER BY archive.author_id
            """
        ).fetchall()
        return [row[0] for row in rows]

    def author_profile_snapshots(self, author_id: str, *, limit: int = 50) -> list[dict[str, Any]]:
        """Return distinct captured profile states, most recently fetched first.

        A profile is a snapshot taken when a tweet was fetched, so ordering follows
        fetch time rather than tweet age. Captures without profile details (such as
        archive imports) are skipped.
        """
        rows = self.conn.execute(
            f"""
            SELECT display_name, username, description, followers_count, following_count,
                -- With MAX, SQLite reads this from the newest capture of each state.
                verified_json, MAX(last_seen_at) AS fetched_at
            FROM (
                SELECT last_seen_at,
                    COALESCE(json_extract(user_json, '$.legacy.name'),
                        json_extract(user_json, '$.core.name')) AS display_name,
                    COALESCE(json_extract(user_json, '$.legacy.screen_name'),
                        json_extract(user_json, '$.core.screen_name')) AS username,
                    json_extract(user_json, '$.legacy.description') AS description,
                    json_extract(user_json, '$.legacy.followers_count') AS followers_count,
                    json_extract(user_json, '$.legacy.friends_count') AS following_count,
                    json_object(
                        'is_blue_verified', json_extract(user_json, '$.is_blue_verified'),
                        'verification', json_extract(user_json, '$.verification'),
                        'legacy', json_object(
                            'verified', json_extract(user_json, '$.legacy.verified'),
                            'verified_type', json_extract(user_json, '$.legacy.verified_type')
                        )
                    ) AS verified_json
                FROM (
                    SELECT last_seen_at,
                        CASE WHEN json_valid(raw_json) THEN CASE
                            WHEN json_type(raw_json, '$.core.user_results.result') = 'object'
                            THEN json_extract(raw_json, '$.core.user_results.result')
                        END END AS user_json
                    FROM archive
                    WHERE author_id IS NOT NULL AND author_id != '' AND author_id = ?
                        AND record_type IN ('{RecordType.TWEET}', '{RecordType.TWEET_OBJECT}')
                )
            )
            WHERE description IS NOT NULL OR followers_count IS NOT NULL
            GROUP BY display_name, username, description, followers_count, following_count
            ORDER BY fetched_at DESC
            LIMIT ?
            """,
            (author_id, limit),
        ).fetchall()
        return [
            {
                "display_name": row["display_name"],
                "username": row["username"],
                "description": row["description"] or "",
                "followers_count": row["followers_count"] or 0,
                "following_count": row["following_count"] or 0,
                "verified_type": extract_verified_type(json.loads(row["verified_json"])),
                "fetched_at": row["fetched_at"],
            }
            for row in rows
        ]

    def author_identity(self, author_id: str) -> dict[str, str | None] | None:
        """The handle and name an author's newest capture carries; None for an unknown ID."""
        row = self.conn.execute(
            f"""
            SELECT author_username, author_display_name FROM archive
            WHERE author_id IS NOT NULL AND author_id != '' AND author_id = ?
                AND record_type IN ('{RecordType.TWEET}', '{RecordType.TWEET_OBJECT}')
            ORDER BY last_seen_at DESC
            LIMIT 1
            """,
            (author_id,),
        ).fetchone()
        if row is None:
            return None
        return {
            "id": author_id,
            "username": row["author_username"],
            "display_name": row["author_display_name"],
        }

    def search_authors(
        self, query: str = "", limit: int = 10, *, username: str = ""
    ) -> list[dict[str, str]]:
        """Authors of saved posts whose handle or name contains `query`, exact handles first.

        `username` keeps only the author whose handle it is; with both, both must match.
        """
        query = query.lstrip("@")
        username = username.lstrip("@")
        if not query and not username:
            return []

        # tweetnook_authors holds each handle's latest saved row, so a keystroke scans one
        # small row per handle instead of every saved post.
        conditions: list[str] = []
        params: list[Any] = []
        if query:
            escaped = query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            pattern = f"%{escaped}%"
            conditions.append(
                "(username_key LIKE LOWER(?) ESCAPE '\\' OR display_key LIKE LOWER(?) ESCAPE '\\')"
            )
            params += [pattern, pattern]
        else:
            escaped = ""
        if username:
            conditions.append("name_key = LOWER(?)")
            params.append(username)
        sql = f"""
            SELECT author_id, author_username, author_display_name
            FROM tweetnook_authors
            WHERE {" AND ".join(conditions)}
            ORDER BY CASE
                WHEN username_key = LOWER(?) THEN 0
                WHEN username_key LIKE LOWER(?) ESCAPE '\\' THEN 1
                ELSE 2
            END, username_key
            LIMIT ?
        """
        params += [query, f"{escaped}%", limit]
        rows = self.conn.execute(sql, params).fetchall()
        return [
            {
                "id": r["author_id"],
                "username": r["author_username"],
                "display_name": r["author_display_name"],
            }
            for r in rows
        ]
