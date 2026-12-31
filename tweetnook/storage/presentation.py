"""Batched saved-content, attachment, note and archive-save observations."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from tweetnook.core import fastjson
from tweetnook.core.extractor import canonicalize_url, url_hash

from .checks import ChecksMixin
from .record_types import RecordType
from .tags import TagsMixin

OBJECT_COLUMNS = [
    "tweet_id",
    "text",
    "author_id",
    "author_username",
    "author_display_name",
    "created_at",
    "synced_at",
    "source",
    "raw_json",
    "enrichment_state",
    "enrichment_checked_at",
    "enrichment_reason",
    "enrichment_retry_eligible",
]


ARTICLE_COLUMNS = [
    "tweet_id",
    "article_id",
    "title",
    "summary_text",
    "content_text",
    "canonical_url",
    "published_at",
    "status",
    "raw_json",
]
MEDIA_COLUMNS = [
    "tweet_id",
    "media_key",
    "source",
    "article_id",
    "media_type",
    "media_url",
    "thumbnail_url",
    "width",
    "height",
    "duration_millis",
    "local_path",
    "thumbnail_local_path",
    "raw_json",
    "position",
]


@dataclass(slots=True)
class PostObservations:
    objects: list[dict[str, Any]]
    hidden_ids: set[str]


@dataclass(slots=True)
class AttachmentObservations:
    objects: list[dict[str, Any]]
    media: list[dict[str, Any]]
    tags: dict[str, dict[str, Any]]


@dataclass(slots=True)
class ArticleObservations:
    articles: list[dict[str, Any]]
    media: list[dict[str, Any]]


@dataclass(slots=True)
class NoteObservation:
    # A missing dictionary entry means never observed; None means observed absent.
    note: dict[str, Any] | None
    # Text of every recorded version, and whether any version was taken down.
    texts: set[str] = field(default_factory=set)
    removed: bool = False


@dataclass(slots=True)
class ArchiveSaveObservation:
    saved_at: str | None
    collection: str | None = None
    related: bool = False


class PresentationMixin(ChecksMixin, TagsMixin):
    def post_observations(self, tweet_ids: list[str]) -> PostObservations:
        objects = self._rows_for_values(
            RecordType.TWEET_OBJECT, "tweet_id", tweet_ids, columns=OBJECT_COLUMNS
        )
        hidden = self._rows_for_values(
            RecordType.TWEET_HIDDEN, "tweet_id", tweet_ids, columns=["tweet_id"]
        )
        return PostObservations(
            objects, {str(row["tweet_id"]) for row in hidden if row.get("tweet_id")}
        )

    def presentation_targets(
        self, tweet_ids: list[str], relation_types: tuple[str, ...]
    ) -> dict[tuple[str, str], str]:
        rows = self._rows_for_values(
            RecordType.TWEET_RELATION,
            "tweet_id",
            tweet_ids,
            columns=["tweet_id", "target_tweet_id", "relation_type"],
            # Posts in conversations carry far more reply and thread relations than quote
            # or retweet links; filtering in SQL keeps those rows out of Python.
            where={"relation_type": relation_types},
        )
        return {
            (str(row["tweet_id"]), str(row["relation_type"])): str(row["target_tweet_id"])
            for row in rows
            if row.get("tweet_id") and row.get("target_tweet_id")
        }

    def attachment_observations(self, tweet_ids: list[str]) -> AttachmentObservations:
        objects = self._rows_for_values(
            RecordType.TWEET_OBJECT, "tweet_id", tweet_ids, columns=OBJECT_COLUMNS
        )
        media = self._rows_for_values(
            RecordType.MEDIA,
            "tweet_id",
            tweet_ids,
            columns=[
                "tweet_id",
                "media_key",
                "source",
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
        )
        self.attach_caption_metadata(media)
        return AttachmentObservations(objects, media, self.saved_tags(tweet_ids))

    def article_observations(self, tweet_ids: list[str]) -> ArticleObservations:
        articles = self._rows_for_values(
            RecordType.ARTICLE, "tweet_id", tweet_ids, columns=ARTICLE_COLUMNS
        )
        ids = [str(row["tweet_id"]) for row in articles if row.get("tweet_id")]
        media = (
            self._rows_for_values(RecordType.MEDIA, "tweet_id", ids, columns=MEDIA_COLUMNS)
            if ids
            else []
        )
        return ArticleObservations(articles, media)

    def link_card_observations(self, tweet_ids: list[str]) -> list[dict[str, Any]]:
        return self._rows_for_values(
            RecordType.MEDIA,
            "tweet_id",
            tweet_ids,
            columns=["tweet_id", "media_key", "source", "media_url", "thumbnail_url", "local_path"],
        )

    def media_files(self, tweet_id: str, media_key: str) -> dict[str, Any] | None:
        """The saved file and poster of one of a post's media items, relative to the data
        folder, or None when the post has no such item."""
        rows = self._query(
            f"record_type = '{RecordType.MEDIA}' AND tweet_id = ? AND media_key = ?",
            (tweet_id, media_key),
            cols=["local_path", "thumbnail_local_path"],
            limit=1,
            indexed_by="idx_archive_tweet_record",
        )
        return rows[0] if rows else None

    def note_observations(self, tweet_ids: list[str]) -> dict[str, NoteObservation]:
        if not tweet_ids:
            return {}
        observations: dict[str, NoteObservation] = {}
        for start in range(0, len(tweet_ids), 500):
            chunk = tweet_ids[start : start + 500]
            placeholders = ", ".join("?" for _ in chunk)
            for tweet_id, text, note_json, removed_at in self.conn.execute(
                "SELECT tweet_id, text, raw_json, removed_at FROM community_notes "
                f"WHERE tweet_id IN ({placeholders})",
                chunk,
            ).fetchall():
                observation = observations.setdefault(str(tweet_id), NoteObservation(None))
                observation.texts.add(text)
                if removed_at is not None:
                    observation.removed = True
                    continue
                try:
                    note = fastjson.loads(note_json) if note_json else None
                except (TypeError, ValueError):
                    note = None
                observation.note = note if isinstance(note, dict) else None
        return observations

    def resolved_urls(self, urls: list[str]) -> dict[str, str]:
        """Where each URL leads, for those the unfurl job has followed."""
        hashes: dict[str, list[str]] = {}
        for url in urls:
            canonical_url = canonicalize_url(url)
            if canonical_url:
                hashes.setdefault(url_hash(canonical_url), []).append(url)
        resolved: dict[str, str] = {}
        for row in self._rows_for_values(
            RecordType.URL, "url_hash", list(hashes), columns=["url_hash", "final_url"]
        ):
            if row.get("final_url"):
                for url in hashes[row["url_hash"]]:
                    resolved[url] = row["final_url"]
        return resolved

    def archive_save_observations(
        self, tweet_ids: list[str]
    ) -> dict[str, list[ArchiveSaveObservation]]:
        observations: dict[str, list[ArchiveSaveObservation]] = {}
        for row in self._rows_for_values(
            RecordType.TWEET,
            "tweet_id",
            tweet_ids,
            columns=["tweet_id", "collection_type", "first_seen_at"],
        ):
            observations.setdefault(str(row["tweet_id"]), []).append(
                ArchiveSaveObservation(row.get("first_seen_at"), row.get("collection_type"))
            )
        missing = [tweet_id for tweet_id in tweet_ids if tweet_id not in observations]
        for row in self._rows_for_values(
            RecordType.TWEET_OBJECT, "tweet_id", missing, columns=["tweet_id", "first_seen_at"]
        ):
            observations.setdefault(str(row["tweet_id"]), []).append(
                ArchiveSaveObservation(row.get("first_seen_at"), related=True)
            )
        return observations
