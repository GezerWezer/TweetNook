"""What agent tagging keeps between requests: claims on posts being worked, cleanups and the
spellings they retired, and which posts the follow-up passes have already looked at.

Agents connect through the tagging MCP, which talks to the web server, so several workers
can run at once. Claims live in the archive so a pick and its claim happen in one
transaction, and an agent that crashes leaves claims that expire instead of posts that stay
out of reach. Tag keys here are the agent's loose match keys (``agent_tagging.vocabulary``),
which storage treats as opaque.
"""

from __future__ import annotations

import json
import sqlite3
import time
from collections.abc import Iterator
from typing import Any

from .common import clause_in, saved_post_text_sql
from .record_types import RecordType
from .tag_schema import QUEUED_FOR_RETAG, TAGGED_BY_GEMINI
from .tags import AVAILABLE_ENRICHMENT_STATES, TagsMixin

TAG_PASS = "tag"
AUDIT_PASS = "audit"
CLAIM_SECONDS = 10 * 60
# How long results go on being recorded with what a lead agent reported. A run asks for status
# far more often than this, and a later run that reports nothing should be saved as unknown
# rather than with an old run's model.
RUN_SECONDS = 24 * 3600

# Rows keyed by post, which pruning a post removes along with its tags.
AGENT_POST_TABLES = ("agent_claims", "agent_audits", "agent_backfill_reviewed")

_STATES = ", ".join(f"'{state}'" for state in AVAILABLE_ENRICHMENT_STATES)


def _available_sql(column: str) -> str:
    """Whether agents can tag the post ID in ``column``: its content was captured, or X no
    longer serves it but its text or a media file is saved. The notice X shows in a post's
    place ("This Post is from a suspended account") can be saved as its text, and leaves
    nothing to tag."""
    return f"""EXISTS (
        SELECT 1 FROM archive o INDEXED BY idx_archive_tweet_record
        WHERE o.tweet_id = {column} AND o.record_type = '{RecordType.TWEET_OBJECT}'
          AND (
              o.enrichment_state IN ({_STATES})
              OR (
                  o.enrichment_state = 'terminal_unavailable'
                  AND (
                      {saved_post_text_sql("o.text")}
                      OR EXISTS (
                          SELECT 1 FROM archive m INDEXED BY idx_archive_tweet_record
                          WHERE m.tweet_id = o.tweet_id AND m.record_type = '{RecordType.MEDIA}'
                            AND COALESCE(m.source, '') != 'link_card'
                            AND (COALESCE(m.local_path, '') != ''
                                 OR COALESCE(m.thumbnail_local_path, '') != '')
                      )
                  )
              )
          )
    )"""


# Posts the owner queued for retagging. Until an agent saves its own result, everything here
# treats their tags as gone: they aren't names to reuse, merge or leave alone.
_QUEUED_SQL = f"(SELECT tweet_id FROM post_tagging WHERE state = '{QUEUED_FOR_RETAG}')"

# Looked at: an agent saved a result for it, with or without tags, or it carries tags from
# anyone and isn't queued for retagging. A post with only a hand-written description is not,
# so tags can join it.
_DONE_SQL = f"""(
    EXISTS (SELECT 1 FROM post_tagging pg WHERE pg.tweet_id = {{id}} AND pg.state = 'done')
    OR (
        EXISTS (SELECT 1 FROM post_tags pt WHERE pt.tweet_id = {{id}})
        AND NOT EXISTS (
            SELECT 1 FROM post_tagging pg
            WHERE pg.tweet_id = {{id}} AND pg.state = '{QUEUED_FOR_RETAG}'
        )
    )
)"""


def create_agent_tables(conn: sqlite3.Connection) -> None:
    """Agent tagging's own state; canonical, so no rebuild touches it."""
    # A post handed to a worker in a batch. released marks a batch whose results came
    # back: posts it left out stay claimed until they expire but no longer keep their week
    # busy (see agent_tagging.picker).
    conn.execute(
        "CREATE TABLE IF NOT EXISTS agent_claims (pass TEXT NOT NULL, tweet_id TEXT NOT NULL, "
        "batch_id TEXT NOT NULL, claimed_at REAL NOT NULL, released INTEGER NOT NULL DEFAULT 0, "
        "PRIMARY KEY (pass, tweet_id)) WITHOUT ROWID"
    )
    # The model and effort a lead agent said its run uses, by its MCP client and session.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS agent_runs (client TEXT NOT NULL, session TEXT NOT NULL, "
        "model TEXT NOT NULL, effort TEXT, reported_at REAL NOT NULL, "
        "PRIMARY KEY (client, session)) WITHOUT ROWID"
    )
    # A spelling an applied cleanup retired, and the tag it became, so later results that
    # use the old spelling save the kept one.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS agent_tag_aliases (alias_key TEXT PRIMARY KEY, "
        "tag TEXT NOT NULL, plan_id INTEGER) WITHOUT ROWID"
    )
    # What each cleanup did. changes is a JSON list of {action, tag, into, why}; outcome is
    # one of what each change did, with the tags its posts had before, which undoing needs.
    # state is applied, or undone once every change is.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS agent_cleanup_plans (id INTEGER PRIMARY KEY, "
        "created_at REAL NOT NULL, client TEXT, changes TEXT NOT NULL, "
        "state TEXT NOT NULL, outcome TEXT)"
    )
    # Tags a cleanup has seen, so the next one can tell which are new.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS agent_cleanup_reviewed (tag_key TEXT PRIMARY KEY, "
        "plan_id INTEGER) WITHOUT ROWID"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS agent_audits (tweet_id TEXT PRIMARY KEY, "
        "audited_at REAL NOT NULL, changed INTEGER NOT NULL) WITHOUT ROWID"
    )
    # A tag a backfill page suggested for a post, which the agent decided on.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS agent_backfill_reviewed (tweet_id TEXT NOT NULL, "
        "tag_key TEXT NOT NULL, reviewed_at REAL NOT NULL, PRIMARY KEY (tweet_id, tag_key)) "
        "WITHOUT ROWID"
    )


def _retaggable_sql(column: str) -> str:
    """Whether the post ID in ``column`` is a saved post agents can tag, as
    agent_untagged_posts hands them out."""
    return (
        "EXISTS (SELECT 1 FROM archive t INDEXED BY idx_archive_tweet_record "
        f"WHERE t.tweet_id = {column} AND t.record_type = '{RecordType.TWEET}') "
        f"AND {_available_sql(column)}"
    )


class AgentTaggingMixin(TagsMixin):
    # Posts to tag ---------------------------------------------------------------------------

    def agent_untagged_posts(self) -> Iterator[tuple[str, int | None]]:
        """Saved posts agents haven't looked at, newest first, undated last.

        Streams from the membership page index, so a caller that stops early reads only the
        newest weeks. A post saved to several collections comes once.
        """
        cursor = self.conn.execute(
            "SELECT t.tweet_id, t.created_at_ts FROM archive t INDEXED BY idx_archive_record_page "
            f"WHERE t.record_type = '{RecordType.TWEET}' "
            f"AND {_available_sql('t.tweet_id')} "
            f"AND NOT {_DONE_SQL.format(id='t.tweet_id')} "
            # The page index's own order, so SQLite streams it without sorting; DESC puts
            # undated posts last.
            "ORDER BY t.created_at_ts DESC, CAST(t.sort_index AS INTEGER) DESC, t.tweet_id DESC"
        )
        seen: set[str] = set()
        try:
            for tweet_id, ts in cursor:
                if tweet_id not in seen:
                    seen.add(tweet_id)
                    yield str(tweet_id), int(ts) if ts is not None else None
        finally:
            cursor.close()

    def agent_untagged_count(self) -> int:
        row = self.conn.execute(
            "SELECT COUNT(DISTINCT t.tweet_id) FROM archive t "
            f"WHERE t.record_type = '{RecordType.TWEET}' "
            f"AND {_available_sql('t.tweet_id')} "
            f"AND NOT {_DONE_SQL.format(id='t.tweet_id')}"
        ).fetchone()
        return int(row[0]) if row else 0

    def agent_needs_tags(self, tweet_ids: list[str]) -> set[str]:
        """The posts among these that are available and not looked at yet."""
        if not tweet_ids:
            return set()
        # Not aliased o: _available_sql's subquery is, and would compare the post to itself.
        ids = clause_in("p.tweet_id", tweet_ids)
        rows = self.conn.execute(
            f"SELECT DISTINCT p.tweet_id FROM archive p INDEXED BY idx_archive_tweet_record "
            f"WHERE p.record_type = '{RecordType.TWEET_OBJECT}' AND {ids.sql} "
            f"AND {_available_sql('p.tweet_id')} "
            f"AND NOT {_DONE_SQL.format(id='p.tweet_id')}",
            ids.params,
        )
        return {str(row[0]) for row in rows}

    def agent_tagged_count(self) -> int:
        """Posts an agent saved a result for."""
        return int(
            self.conn.execute("SELECT COUNT(*) FROM post_tagging WHERE state = 'done'").fetchone()[
                0
            ]
        )

    def agent_tagged_posts(self, after: int = 0) -> Iterator[dict[str, Any]]:
        """Posts an agent looked at, oldest first by ID (X's IDs grow with time), after the
        ID given, with the agent's notes. The owner's own tags aren't here: an edit takes
        the post over (see set_post_tags). Nor are Gemini's."""
        cursor = self.conn.execute(
            "SELECT tweet_id, unsure, sources FROM post_tagging "
            "WHERE state = 'done' AND CAST(tweet_id AS INTEGER) > ? "
            "ORDER BY CAST(tweet_id AS INTEGER)",
            (after,),
        )
        try:
            for tweet_id, unsure, sources in cursor:
                yield {
                    "tweet_id": str(tweet_id),
                    "unsure": _json_strings(unsure),
                    "sources": _json_strings(sources),
                }
        finally:
            cursor.close()

    def agent_tagging_records(self, tweet_ids: list[str]) -> dict[str, dict[str, Any]]:
        if not tweet_ids:
            return {}
        ids = clause_in("tweet_id", tweet_ids)
        return {
            str(row[0]): {
                "tagger": row[1],
                "state": row[2],
                "unsure": _json_strings(row[3]),
                "sources": _json_strings(row[4]),
            }
            for row in self.conn.execute(
                "SELECT tweet_id, tagger, state, unsure, sources FROM post_tagging "
                f"WHERE {ids.sql}",
                ids.params,
            )
        }

    # Gemini's posts ------------------------------------------------------------------------

    def agent_gemini_posts(self) -> dict[str, int]:
        """How many saved posts agents could retag still carry Gemini's tags: ``kept`` as they
        are, and ``queued`` for agents to tag again."""
        counts = dict(
            self.conn.execute(
                "SELECT pg.state, COUNT(*) FROM post_tagging pg "
                f"WHERE pg.state IN ('{TAGGED_BY_GEMINI}', '{QUEUED_FOR_RETAG}') "
                f"AND {_retaggable_sql('pg.tweet_id')} GROUP BY pg.state"
            )
        )
        return {
            "kept": int(counts.get(TAGGED_BY_GEMINI, 0)),
            "queued": int(counts.get(QUEUED_FOR_RETAG, 0)),
        }

    def agent_queue_gemini_posts(self) -> None:
        """Hand every post that carries Gemini's tags back to agents. Each keeps its tags until
        an agent's result replaces them."""
        queue = (
            f"UPDATE post_tagging SET state = '{QUEUED_FOR_RETAG}' "
            f"WHERE state = '{TAGGED_BY_GEMINI}' AND "
        )
        with self.transaction():
            self.conn.execute(queue + _retaggable_sql("post_tagging.tweet_id"))
            # A post that is only quoted is handed out with the post quoting it, never alone,
            # so it is queued only when that one is.
            self.conn.execute(
                f"{queue}{_available_sql('post_tagging.tweet_id')} AND EXISTS ("
                "SELECT 1 FROM archive r INDEXED BY idx_archive_target_tweet_id "
                "WHERE r.target_tweet_id = post_tagging.tweet_id "
                f"AND r.record_type = '{RecordType.TWEET_RELATION}' "
                f"AND r.relation_type = 'quote_of' AND r.tweet_id IN {_QUEUED_SQL})"
            )

    def agent_unqueue_gemini_posts(self) -> None:
        """Keep Gemini's tags on the posts agents haven't retagged yet."""
        with self.transaction():
            self.conn.execute(
                "UPDATE post_tagging SET state = ? WHERE state = ?",
                (TAGGED_BY_GEMINI, QUEUED_FOR_RETAG),
            )

    def agent_saved_tags(self, tweet_ids: list[str]) -> dict[str, dict[str, Any]]:
        """``saved_tags`` without the posts queued for retagging."""
        saved = self.saved_tags(tweet_ids)
        if saved:
            ids = clause_in("tweet_id", list(saved))
            for (tweet_id,) in self.conn.execute(
                f"SELECT tweet_id FROM post_tagging WHERE state = ? AND {ids.sql}",
                (QUEUED_FOR_RETAG, *ids.params),
            ):
                del saved[str(tweet_id)]
        return saved

    # Post content ---------------------------------------------------------------------------

    def agent_post_objects(self, tweet_ids: list[str]) -> dict[str, dict[str, Any]]:
        if not tweet_ids:
            return {}
        ids = clause_in("tweet_id", tweet_ids)
        rows = self.conn.execute(
            "SELECT tweet_id, raw_json, author_display_name, author_username, text, "
            "created_at_ts FROM archive INDEXED BY idx_archive_tweet_record "
            f"WHERE record_type = '{RecordType.TWEET_OBJECT}' AND {ids.sql}",
            ids.params,
        )
        return {str(row["tweet_id"]): dict(row) for row in rows}

    def agent_post_media(self, tweet_ids: list[str]) -> dict[str, list[dict[str, Any]]]:
        """Each post's own media in display order, without link-card images."""
        if not tweet_ids:
            return {}
        ids = clause_in("tweet_id", tweet_ids)
        media: dict[str, list[dict[str, Any]]] = {}
        for row in self.conn.execute(
            "SELECT tweet_id, media_key, media_type, alt_text, local_path, thumbnail_local_path, "
            "duration_millis FROM archive INDEXED BY idx_archive_tweet_record "
            f"WHERE record_type = '{RecordType.MEDIA}' AND {ids.sql} "
            "AND COALESCE(source, '') != 'link_card' "
            # Positions are stored as text, so "10" would sort before "2".
            "ORDER BY tweet_id, position IS NULL, CAST(position AS INTEGER), row_key",
            ids.params,
        ):
            media.setdefault(str(row["tweet_id"]), []).append(dict(row))
        return media

    def agent_tag_counts_between(self, start: int, end: int) -> list[tuple[str, int]]:
        """Each tag (in one of its spellings) and how many saved posts from the span carry it."""
        rows = self.conn.execute(
            "SELECT MIN(pt.tag), COUNT(DISTINCT pt.tweet_id) FROM post_tags pt "
            "WHERE pt.tweet_id IN (SELECT t.tweet_id FROM archive t "
            "INDEXED BY idx_archive_record_page "
            f"WHERE t.record_type = '{RecordType.TWEET}' AND t.created_at_ts BETWEEN ? AND ?) "
            f"AND pt.tweet_id NOT IN {_QUEUED_SQL} GROUP BY pt.tag_key",
            (start, end),
        )
        return [(str(tag), int(count)) for tag, count in rows]

    def agent_tag_spellings(self) -> list[tuple[str, int]]:
        """Every saved spelling of every tag with its post count."""
        return [
            (str(tag), int(count))
            for tag, count in self.conn.execute(
                "SELECT tag, COUNT(*) FROM post_tags "
                f"WHERE tweet_id NOT IN {_QUEUED_SQL} GROUP BY tag ORDER BY tag"
            )
        ]

    def agent_sample_description(self, spellings: list[str]) -> str:
        """The description of a post carrying one of these spellings, or ''."""
        if not spellings:
            return ""
        tags = clause_in("pt.tag", spellings)
        row = self.conn.execute(
            "SELECT pd.description FROM post_tags pt JOIN post_descriptions pd "
            f"ON pd.tweet_id = pt.tweet_id WHERE {tags.sql} "
            f"AND pt.tweet_id NOT IN {_QUEUED_SQL} LIMIT 1",
            tags.params,
        ).fetchone()
        return str(row[0]) if row else ""

    def agent_posts_with_tags(self, spellings: list[str]) -> list[str]:
        """The posts carrying any of these exact spellings."""
        if not spellings:
            return []
        tags = clause_in("tag", spellings)
        return [
            str(row[0])
            for row in self.conn.execute(
                f"SELECT DISTINCT tweet_id FROM post_tags WHERE {tags.sql} "
                f"AND tweet_id NOT IN {_QUEUED_SQL} ORDER BY tweet_id",
                tags.params,
            )
        ]

    def agent_tags_on_owner_posts(self) -> set[str]:
        """Every spelling on a post whose tags are the owner's: one without an agent's record,
        which an owner's edit removes (see set_post_tags). Gemini's tags count while the owner
        keeps them."""
        return {
            str(row[0])
            for row in self.conn.execute(
                "SELECT DISTINCT pt.tag FROM post_tags pt WHERE NOT EXISTS ("
                "SELECT 1 FROM post_tagging pg WHERE pg.tweet_id = pt.tweet_id "
                f"AND pg.state IN ('done', '{QUEUED_FOR_RETAG}'))"
            )
        }

    # Claims ---------------------------------------------------------------------------------

    def agent_live_claims(self, pass_name: str) -> list[tuple[str, bool]]:
        """Unexpired claims of a pass as (post, released), dropping expired ones."""
        with self.transaction():
            self.conn.execute(
                "DELETE FROM agent_claims WHERE pass = ? AND claimed_at < ?",
                (pass_name, time.time() - CLAIM_SECONDS),
            )
        return [
            (str(tweet_id), bool(released))
            for tweet_id, released in self.conn.execute(
                "SELECT tweet_id, released FROM agent_claims WHERE pass = ?", (pass_name,)
            )
        ]

    def agent_live_claim_count(self, pass_name: str) -> int:
        """How many unexpired claims a pass has, without writing: a page asking shouldn't wait
        for a job that is."""
        return int(
            self.conn.execute(
                "SELECT COUNT(*) FROM agent_claims WHERE pass = ? AND claimed_at >= ?",
                (pass_name, time.time() - CLAIM_SECONDS),
            ).fetchone()[0]
        )

    def agent_claim(self, pass_name: str, tweet_ids: list[str], batch_id: str) -> None:
        now = time.time()
        with self.transaction():
            self.conn.executemany(
                "INSERT INTO agent_claims (pass, tweet_id, batch_id, claimed_at) "
                "VALUES (?, ?, ?, ?)",
                [(pass_name, tweet_id, batch_id, now) for tweet_id in tweet_ids],
            )

    def agent_finish_claims(self, pass_name: str, tweet_ids: list[str]) -> None:
        """Results came back for these posts: their claims end, and the batches they came in
        stop holding their weeks."""
        if not tweet_ids:
            return
        ids = clause_in("tweet_id", tweet_ids)
        with self.transaction():
            self.conn.execute(
                "UPDATE agent_claims SET released = 1 WHERE pass = ? AND batch_id IN "
                f"(SELECT batch_id FROM agent_claims WHERE pass = ? AND {ids.sql})",
                (pass_name, pass_name, *ids.params),
            )
            self.conn.execute(
                f"DELETE FROM agent_claims WHERE pass = ? AND {ids.sql}", (pass_name, *ids.params)
            )

    def agent_post_weeks(self, tweet_ids: list[str]) -> dict[str, int | None]:
        """Each post's saved date, for placing claims in weeks."""
        if not tweet_ids:
            return {}
        ids = clause_in("tweet_id", tweet_ids)
        return {
            str(tweet_id): int(ts) if ts is not None else None
            for tweet_id, ts in self.conn.execute(
                "SELECT tweet_id, MAX(created_at_ts) FROM archive "
                "INDEXED BY idx_archive_tweet_record "
                f"WHERE record_type = '{RecordType.TWEET}' AND {ids.sql} GROUP BY tweet_id",
                ids.params,
            )
        }

    # Runs -----------------------------------------------------------------------------------

    def agent_report_run(self, client: str, session: str, model: str, effort: str | None) -> None:
        now = time.time()
        with self.transaction():
            self.conn.execute("DELETE FROM agent_runs WHERE reported_at < ?", (now - RUN_SECONDS,))
            self.conn.execute(
                "INSERT OR REPLACE INTO agent_runs (client, session, model, effort, reported_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (client, session, model, effort, now),
            )

    def agent_run(self, client: str, session: str) -> dict[str, str | None] | None:
        """The model and effort of the run a request belongs to, or None when no lead agent
        reported one lately. Some clients give each subagent a session of its own, so a session
        nothing was reported in belongs to its client's latest run."""
        row = self.conn.execute(
            "SELECT model, effort FROM agent_runs WHERE client = ? AND reported_at >= ? "
            "ORDER BY session = ? DESC, reported_at DESC LIMIT 1",
            (client, time.time() - RUN_SECONDS, session),
        ).fetchone()
        return {"model": row[0], "effort": row[1]} if row else None

    # Audits and backfill --------------------------------------------------------------------

    def agent_audited(self) -> set[str]:
        return {str(row[0]) for row in self.conn.execute("SELECT tweet_id FROM agent_audits")}

    def agent_audit_count(self) -> int:
        return int(self.conn.execute("SELECT COUNT(*) FROM agent_audits").fetchone()[0])

    def agent_mark_audited(self, tweet_id: str, *, changed: bool) -> None:
        with self.transaction():
            self.conn.execute(
                "INSERT OR REPLACE INTO agent_audits (tweet_id, audited_at, changed) "
                "VALUES (?, ?, ?)",
                (tweet_id, time.time(), int(changed)),
            )

    def agent_backfill_reviewed(self) -> set[tuple[str, str]]:
        return {
            (str(tweet_id), str(key))
            for tweet_id, key in self.conn.execute(
                "SELECT tweet_id, tag_key FROM agent_backfill_reviewed"
            )
        }

    def agent_mark_backfill_reviewed(self, pairs: list[tuple[str, str]]) -> None:
        now = time.time()
        with self.transaction():
            self.conn.executemany(
                "INSERT OR REPLACE INTO agent_backfill_reviewed (tweet_id, tag_key, reviewed_at) "
                "VALUES (?, ?, ?)",
                [(tweet_id, key, now) for tweet_id, key in pairs],
            )

    def agent_forget_reviews(self, tweet_id: str) -> None:
        """A new tagging result starts the post's follow-up passes over."""
        with self.transaction():
            for table in ("agent_audits", "agent_backfill_reviewed"):
                self.conn.execute(f"DELETE FROM {table} WHERE tweet_id = ?", (tweet_id,))

    def add_post_tags(self, tweet_id: str, tags: list[str]) -> list[str]:
        """Append tags a post doesn't carry yet, keeping its description and tagger's record.
        Returns the tags added."""
        if not tags:
            return []
        with self.transaction():
            saved = self.saved_tags([tweet_id]).get(tweet_id) or {"tags": []}
            merged = self._replace_tags(tweet_id, [*saved["tags"], *tags])
        return merged[len(saved["tags"]) :]

    def agent_rewrite_tags(self, tweet_id: str, tags: list[str]) -> None:
        """Replace a post's tags for a cleanup, keeping its description and the tagger's
        record, so the post still counts as tagged by an agent."""
        with self.transaction():
            self._replace_tags(tweet_id, tags)

    # Cleanups and aliases -------------------------------------------------------------------

    def agent_aliases(self) -> dict[str, str]:
        return {
            str(key): str(tag)
            for key, tag in self.conn.execute("SELECT alias_key, tag FROM agent_tag_aliases")
        }

    def agent_replace_aliases(self, aliases: dict[str, tuple[str, int]]) -> None:
        with self.transaction():
            self.conn.execute("DELETE FROM agent_tag_aliases")
            self.conn.executemany(
                "INSERT INTO agent_tag_aliases (alias_key, tag, plan_id) VALUES (?, ?, ?)",
                [(key, tag, plan_id) for key, (tag, plan_id) in aliases.items()],
            )

    def agent_alias_plans(self) -> dict[str, tuple[str, int]]:
        return {
            str(key): (str(tag), int(plan_id or 0))
            for key, tag, plan_id in self.conn.execute(
                "SELECT alias_key, tag, plan_id FROM agent_tag_aliases"
            )
        }

    def agent_reviewed_tag_keys(self) -> set[str]:
        return {
            str(row[0]) for row in self.conn.execute("SELECT tag_key FROM agent_cleanup_reviewed")
        }

    def agent_mark_tags_reviewed(self, keys: list[str], plan_id: int) -> None:
        with self.transaction():
            self.conn.executemany(
                "INSERT OR REPLACE INTO agent_cleanup_reviewed (tag_key, plan_id) VALUES (?, ?)",
                [(key, plan_id) for key in keys],
            )

    def agent_save_cleanup(
        self, client: str, changes: list[dict[str, Any]], outcome: list[dict[str, Any]]
    ) -> int:
        """Record an applied cleanup; returns its ID."""
        with self.transaction():
            cursor = self.conn.execute(
                "INSERT INTO agent_cleanup_plans "
                "(created_at, client, changes, state, outcome) "
                "VALUES (?, ?, ?, 'applied', ?)",
                (time.time(), client, json.dumps(changes), json.dumps(outcome)),
            )
        return int(cursor.lastrowid or 0)

    def agent_cleanup(self, cleanup_id: int) -> dict[str, Any] | None:
        found = self._agent_cleanups("id = ?", (cleanup_id,), 1)
        return found[0] if found else None

    def agent_recent_cleanups(self, limit: int) -> list[dict[str, Any]]:
        """Cleanups that changed something, newest first."""
        return self._agent_cleanups("state IN ('applied', 'undone') AND changes != '[]'", (), limit)

    def _agent_cleanups(
        self, where: str, params: tuple[Any, ...], limit: int
    ) -> list[dict[str, Any]]:
        return [
            {
                "id": int(row[0]),
                "created_at": row[1],
                "client": row[2],
                "changes": json.loads(row[3]),
                "state": row[4],
                "outcome": json.loads(row[5]) if row[5] else None,
            }
            for row in self.conn.execute(
                "SELECT id, created_at, client, changes, state, outcome "
                f"FROM agent_cleanup_plans WHERE {where} ORDER BY id DESC LIMIT ?",
                (*params, limit),
            )
        ]

    def agent_update_cleanup(
        self, cleanup_id: int, state: str, outcome: list[dict[str, Any]]
    ) -> None:
        with self.transaction():
            self.conn.execute(
                "UPDATE agent_cleanup_plans SET state = ?, outcome = ? WHERE id = ?",
                (state, json.dumps(outcome), cleanup_id),
            )

    def agent_undone_tags(self) -> set[str]:
        """Tags whose cleanup change the owner took back; never auto-changed again."""
        undone: set[str] = set()
        for (raw,) in self.conn.execute(
            "SELECT outcome FROM agent_cleanup_plans "
            "WHERE state IN ('applied', 'undone') AND outcome IS NOT NULL"
        ):
            try:
                entries = json.loads(raw)
            except ValueError:
                continue
            if not isinstance(entries, list):
                continue
            for entry in entries:
                if isinstance(entry, dict) and entry.get("undone") and entry.get("tag"):
                    undone.add(str(entry["tag"]))
        return undone

    def agent_tag_cooccurrences(self, min_shared: int = 2) -> list[tuple[str, str, int]]:
        """Pairs of saved tag spellings that appear together on at least ``min_shared`` posts."""
        return [
            (str(first), str(second), int(shared))
            for first, second, shared in self.conn.execute(
                "SELECT a.tag, b.tag, COUNT(*) AS shared "
                "FROM post_tags a "
                "JOIN post_tags b ON b.tweet_id = a.tweet_id AND a.tag < b.tag "
                f"WHERE a.tweet_id NOT IN {_QUEUED_SQL} "
                "GROUP BY a.tag, b.tag "
                "HAVING COUNT(*) >= ? "
                "ORDER BY shared DESC, a.tag, b.tag",
                (min_shared,),
            )
        ]


def _json_strings(value: str | None) -> list[str]:
    if not value:
        return []
    try:
        items = json.loads(value)
    except ValueError:
        return []
    return [str(item) for item in items] if isinstance(items, list) else []
