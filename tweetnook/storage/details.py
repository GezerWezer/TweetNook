"""Writes from tweet detail, thread, unavailable-tweet and FxTwitter responses."""

from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass
from typing import Any

from tweetnook.core import fastjson
from tweetnook.core.extractor import (
    ExtractedTweetGraph,
    extract_note_tweet_text,
    extract_secondary_objects,
    extract_thread_objects,
)
from tweetnook.core.operations import FX_CONVERSATION, THREAD_EXPAND_DETAIL
from tweetnook.core.timeline_parsing import TimelineTweet
from tweetnook.core.utils import utc_now

from .common import FX_SOURCE, LIVE_SOURCE, created_at_timestamp, raw_capture_row_key
from .record_types import RecordType
from .records import PageBuffer, RecordContext
from .tweets import TweetsMixin

_UNSET = object()


@dataclass(slots=True)
class FxRepliesProgress:
    """Where loading a post's replies from FxTwitter stopped, and how many it had then: at the
    end, a higher count since means there are new ones to look for."""

    cursor: str | None
    ended: bool
    reply_count: int | None
    # Set when read back.
    saved_at: str | None = None


class DetailsMixin(TweetsMixin):
    def update_tweet_object_enrichment(
        self,
        tweet_id: str,
        *,
        enrichment_state: str,
        enrichment_checked_at: str | None,
        enrichment_http_status: int | None,
        enrichment_reason: str | None,
        enrichment_detail: str | None | object = _UNSET,
        enrichment_retry_count: int | None | object = _UNSET,
        enrichment_next_retry_at: str | None | object = _UNSET,
        enrichment_first_unavailable_at: str | None | object = _UNSET,
        enrichment_retry_eligible: bool | int | None | object = _UNSET,
        cursor: PageBuffer | None = None,
    ) -> None:
        changes = {
            "enrichment_state": enrichment_state,
            "enrichment_checked_at": enrichment_checked_at,
            "enrichment_http_status": enrichment_http_status,
            "enrichment_reason": enrichment_reason,
            "updated_at": utc_now(),
        }
        optional_updates = {
            "enrichment_detail": enrichment_detail,
            "enrichment_retry_count": enrichment_retry_count,
            "enrichment_next_retry_at": enrichment_next_retry_at,
            "enrichment_first_unavailable_at": enrichment_first_unavailable_at,
            "enrichment_retry_eligible": enrichment_retry_eligible,
        }
        for field_name, value in optional_updates.items():
            if value is _UNSET:
                continue
            if field_name == "enrichment_retry_eligible" and value is not None:
                value = int(bool(value))
            changes[field_name] = value
        row_key = self._row_key_for_tweet_object(tweet_id)
        if cursor is None:
            with self.transaction():
                result = self.conn.execute(
                    f"UPDATE archive SET {', '.join(f'{field} = ?' for field in changes)} "
                    "WHERE row_key = ?",
                    (*changes.values(), row_key),
                )
                if not result.rowcount:
                    raise KeyError(f"Tweet object row not found: {tweet_id}")
            return
        row = self._lookup_row(row_key, cursor=cursor)
        if row is None:
            raise KeyError(f"Tweet object row not found: {tweet_id}")
        updated = {**row, **changes}
        self._queue_record(updated, cursor=cursor)

    def _refresh_tweet_record_for_detail(
        self,
        row: dict[str, Any],
        tweet: TimelineTweet,
        *,
        cursor: PageBuffer,
        source: str,
        now: str,
    ) -> None:
        """Bring one saved collection row up to date; detail lookups never add memberships."""
        legacy = tweet.raw_json.get("legacy") or {}
        updated = dict(row)
        context = RecordContext(
            existing=row, now=now, first_seen_at=row["first_seen_at"], added_at=row["added_at"]
        )
        # A lower-ranked lookup keeps richer content but still fills what the row lacks, as it
        # does on the shared tweet object, so the two can't disagree about a recovered note.
        prefer_incoming = self._prefer_incoming_source(context, source)

        def merged(field_name: str, incoming: Any) -> Any:
            return self._merge_by_source_precedence(
                context, field_name, incoming, prefer_incoming=prefer_incoming
            )

        updated["text"], updated["note_tweet_text"] = self._merged_tweet_text(
            context,
            tweet.text,
            extract_note_tweet_text(tweet.raw_json),
            prefer_incoming=prefer_incoming,
        )
        updated["author_id"] = merged("author_id", tweet.author_id)
        updated["author_username"] = merged("author_username", tweet.author_username)
        updated["author_display_name"] = merged("author_display_name", tweet.author_display_name)
        updated["created_at"] = merged("created_at", tweet.created_at)
        updated["created_at_ts"] = created_at_timestamp(updated["created_at"])
        updated["conversation_id"] = merged("conversation_id", legacy.get("conversation_id_str"))
        updated["lang"] = merged("lang", legacy.get("lang"))
        updated["source"] = self._merged_source_value(
            context, source, prefer_incoming=prefer_incoming
        )
        updated["deleted_at"] = None
        updated["raw_json"] = self._merged_tweet_raw_json(
            context,
            tweet.raw_json,
            prefer_incoming=prefer_incoming,
            fallback_key=self._row_key_for_tweet_object(tweet.tweet_id),
            cursor=cursor,
        )
        updated["last_seen_at"] = now
        if prefer_incoming:
            updated["synced_at"] = now

        if row.get("enrichment_state") == "terminal_unavailable":
            updated["enrichment_state"] = "resurrected"

        cursor.records[updated["row_key"]] = updated

    def _refresh_tweet_records_for_details(
        self,
        tweets: list[TimelineTweet],
        *,
        cursor: PageBuffer,
        source: str = LIVE_SOURCE,
    ) -> None:
        tweet_ids = {tweet.tweet_id for tweet in tweets}
        # Merge against each row's latest version: one already queued in this batch is newer than
        # what's committed, and may not be committed at all.
        row_keys: dict[str, dict[str, dict[str, Any]]] = {}
        for row in self._rows_for_values(RecordType.TWEET, "tweet_id", list(tweet_ids)):
            row_keys.setdefault(row["tweet_id"], {})[row["row_key"]] = row
        for row_key, record in cursor.records.items():
            if (
                record.get("record_type") == RecordType.TWEET
                and record.get("tweet_id") in tweet_ids
            ):
                row_keys.setdefault(record["tweet_id"], {})[row_key] = record
        now = utc_now()
        for tweet in tweets:
            for row_key, row in row_keys.get(tweet.tweet_id, {}).items():
                self._refresh_tweet_record_for_detail(
                    cursor.records.get(row_key, row), tweet, cursor=cursor, source=source, now=now
                )

    def persist_tweet_detail(
        self,
        *,
        tweet: TimelineTweet,
        raw_json: dict[str, Any],
        http_status: int = 200,
        cursor: PageBuffer | None = None,
    ) -> None:
        owns_buffer = cursor is None
        buffer = cursor or PageBuffer()
        existing = self._lookup_row(self._row_key_for_tweet_object(tweet.tweet_id), cursor=buffer)
        prior_state = existing.get("enrichment_state") if existing is not None else None
        self.append_raw_capture(
            "TweetDetail",
            tweet.tweet_id,
            None,
            http_status,
            raw_json,
            source=LIVE_SOURCE,
            cursor=buffer,
        )
        self._refresh_tweet_records_for_details([tweet], cursor=buffer)

        self._buffer_secondary_graph(
            extract_secondary_objects(tweet.raw_json),
            source=LIVE_SOURCE,
            cursor=buffer,
        )

        self.update_tweet_object_enrichment(
            tweet.tweet_id,
            enrichment_state=(
                "resurrected" if prior_state in {"terminal_unavailable", "resurrected"} else "done"
            ),
            enrichment_checked_at=utc_now(),
            enrichment_http_status=http_status,
            enrichment_reason=None,
            enrichment_detail=None,
            enrichment_retry_count=0,
            enrichment_next_retry_at=None,
            enrichment_first_unavailable_at=None,
            enrichment_retry_eligible=False,
            cursor=buffer,
        )
        if owns_buffer:
            self._write_buffer(buffer)

    def persist_thread_detail(
        self,
        *,
        focal_tweet_id: str,
        tweets: list[TimelineTweet],
        raw_json: dict[str, Any],
        http_status: int = 200,
        cursor: PageBuffer | None = None,
    ) -> None:
        owns_buffer = cursor is None
        buffer = cursor or PageBuffer()
        self._refresh_tweet_records_for_details(tweets, cursor=buffer)
        self._buffer_secondary_graph(
            extract_thread_objects([tweet.raw_json for tweet in tweets]),
            source=LIVE_SOURCE,
            cursor=buffer,
        )
        # Write the completion marker after the canonical rows. A resurrected
        # object whose enrichment timestamp is newer than its last marker needs
        # one fresh expansion; a marker written here proves that refresh happened.
        self.append_raw_capture(
            THREAD_EXPAND_DETAIL,
            focal_tweet_id,
            None,
            http_status,
            raw_json,
            source=LIVE_SOURCE,
            cursor=buffer,
        )
        if owns_buffer:
            self._write_buffer(buffer)

    def persist_unavailable_tweet(
        self,
        *,
        tweet_id: str,
        operation: str,
        raw_json: dict[str, Any],
        http_status: int | None,
        reason: str,
        detail: str | None,
        retry_eligible: bool,
        next_retry_at: str | None,
        retry_count: int | None = None,
        checked_at: str | None = None,
        capture_source: str = LIVE_SOURCE,
        cursor: PageBuffer | None = None,
    ) -> None:
        """Record an unavailable post. ``capture_source`` names the provider that answered,
        which is a different fact from the provenance of the saved body."""
        owns_buffer = cursor is None
        buffer = cursor or PageBuffer()
        checked_at = checked_at or utc_now()
        self.append_raw_capture(
            operation,
            tweet_id,
            None,
            http_status or 0,
            raw_json,
            source=capture_source,
            cursor=buffer,
        )
        row_key = self._row_key_for_tweet_object(tweet_id)
        existing = self._lookup_row(row_key, cursor=buffer)
        if existing is None:
            existing = self._record(
                record_type=RecordType.TWEET_OBJECT,
                row_key=row_key,
                tweet_id=tweet_id,
                source=LIVE_SOURCE,
                raw_json=self._json_value(raw_json),
                first_seen_at=checked_at,
                added_at=checked_at,
            )
        updated = dict(existing)
        current_retry_count = int(updated.get("enrichment_retry_count") or 0)
        updated.update(
            {
                "enrichment_state": "terminal_unavailable",
                "enrichment_checked_at": checked_at,
                "enrichment_http_status": http_status,
                "enrichment_reason": reason,
                "enrichment_detail": detail,
                "enrichment_retry_count": (
                    current_retry_count if retry_count is None else retry_count
                ),
                "enrichment_next_retry_at": next_retry_at,
                "enrichment_first_unavailable_at": (
                    updated.get("enrichment_first_unavailable_at") or checked_at
                ),
                "enrichment_retry_eligible": int(retry_eligible),
                "updated_at": checked_at,
            }
        )
        self._queue_record(updated, cursor=buffer)
        if owns_buffer:
            self._write_buffer(buffer)

    def persist_fx_status(
        self,
        *,
        tweet: TimelineTweet,
        payload: Any,
        http_status: int = 200,
        cursor: PageBuffer | None = None,
    ) -> None:
        """Store an FxTwitter lookup as a placeholder that live GraphQL data later replaces."""

        owns_buffer = cursor is None
        buffer = cursor or PageBuffer()
        existing = self._lookup_row(self._row_key_for_tweet_object(tweet.tweet_id), cursor=buffer)
        prior_state = existing.get("enrichment_state") if existing is not None else None
        self.append_raw_capture(
            "FxTwitterStatus",
            tweet.tweet_id,
            None,
            http_status,
            payload,
            source=FX_SOURCE,
            cursor=buffer,
        )
        self._refresh_tweet_records_for_details([tweet], cursor=buffer, source=FX_SOURCE)
        self._buffer_secondary_graph(
            extract_secondary_objects(tweet.raw_json),
            source=FX_SOURCE,
            cursor=buffer,
        )
        self.update_tweet_object_enrichment(
            tweet.tweet_id,
            enrichment_state=(
                "resurrected" if prior_state in {"terminal_unavailable", "resurrected"} else "done"
            ),
            enrichment_checked_at=utc_now(),
            enrichment_http_status=http_status,
            enrichment_reason=None,
            enrichment_detail=None,
            enrichment_retry_count=0,
            enrichment_next_retry_at=None,
            enrichment_first_unavailable_at=None,
            enrichment_retry_eligible=False,
            cursor=buffer,
        )
        if owns_buffer:
            self._write_buffer(buffer)

    def fx_replies_progress(self, tweet_id: str) -> FxRepliesProgress | None:
        row = self._get_row(raw_capture_row_key(_fx_conversation_key(tweet_id)))
        if row is None:
            return None
        state = fastjson.loads(row["raw_json"])
        return FxRepliesProgress(
            row["cursor_out"], state["ended"], state["reply_count"], row["captured_at"]
        )

    def persist_fx_replies(
        self, tweet_id: str, replies: list[dict[str, Any]], progress: FxRepliesProgress
    ) -> list[str]:
        """Add one FxTwitter page's replies that aren't saved yet, with the place to continue.

        Returns the IDs of the replies added. This may run beside a job, so it takes one short
        transaction and only adds rows: whatever is there came from X or an earlier lookup, and a
        job may be about to write it. A reply saved without its link to the post it answers, such
        as an imported like, gets the link.
        """

        graph = extract_thread_objects(replies)
        buffer = PageBuffer()
        with self.transaction():
            known = self.current_objects(list(graph.tweet_objects))
            self._buffer_secondary_graph(
                _graph_of_new_tweets(graph, known.keys()), source=FX_SOURCE, cursor=buffer
            )
            for row_key, row in buffer.existing_rows.items():
                if row is not None:
                    buffer.records.pop(row_key, None)
            added = {
                record["tweet_id"]
                for record in buffer.records.values()
                if record["record_type"] in {RecordType.TWEET_OBJECT, RecordType.TWEET_RELATION}
            }
            self.append_raw_capture(
                FX_CONVERSATION,
                tweet_id,
                progress.cursor,
                200,
                {"ended": progress.ended, "reply_count": progress.reply_count},
                source=FX_SOURCE,
                capture_key=_fx_conversation_key(tweet_id),
                cursor=buffer,
            )
            self._write_buffer(buffer)
        return [reply["rest_id"] for reply in replies if reply["rest_id"] in added]


def _fx_conversation_key(tweet_id: str) -> str:
    return f"fx-conversation:{tweet_id}"


def _graph_of_new_tweets(graph: ExtractedTweetGraph, known: Collection[str]) -> ExtractedTweetGraph:
    """The graph without what it says about known tweets, except which posts they answer."""
    url_refs = {key: ref for key, ref in graph.url_refs.items() if ref.tweet_id not in known}
    url_hashes = {ref.url_hash for ref in url_refs.values()}
    return ExtractedTweetGraph(
        tweet_objects={key: item for key, item in graph.tweet_objects.items() if key not in known},
        relations={
            key: item
            for key, item in graph.relations.items()
            if item.relation_type == "reply_to" or item.source_tweet_id not in known
        },
        media={key: item for key, item in graph.media.items() if item.tweet_id not in known},
        urls={key: item for key, item in graph.urls.items() if key in url_hashes},
        url_refs=url_refs,
        articles={key: item for key, item in graph.articles.items() if key not in known},
    )
