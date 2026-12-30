"""Collect the canonical archive statistics report."""

from __future__ import annotations

import os
from collections.abc import Iterator
from contextlib import suppress
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from tweetnook.config import XDGPaths
from tweetnook.core.unavailability import UNAVAILABLE_REASONS
from tweetnook.stats.models import (
    StatsReport,
    StatsSection,
    StatsSectionSpec,
    TableColumn,
)
from tweetnook.storage import ArchiveStore
from tweetnook.storage.insight_facts import ActivitySeries, ContextFacts, GoneFacts
from tweetnook.storage.report_facts import HealthFacts, StatisticsFacts, StorageFacts

UNAVAILABLE_REASON_LABELS = tuple((reason.key, reason.label) for reason in UNAVAILABLE_REASONS)


@dataclass(slots=True)
class _StatsContext:
    store: ArchiveStore
    facts: StatisticsFacts


def _percentage(count: int, total: int) -> float:
    return round((count / total) * 100, 1) if total else 0.0


def format_bytes(size: float) -> str:
    """Format storage bytes for the Web compatibility payload."""
    for unit in ("B", "KB", "MB", "GB", "TB", "PB"):
        if size < 1024.0 or unit == "PB":
            return f"{size:.2f} {unit}" if unit != "B" else f"{int(size)} B"
        size /= 1024.0
    return f"{size:.2f} PB"


def _backfill_status(cursor: str | None, incomplete: bool) -> str:
    if incomplete and cursor:
        return "resume older"
    if incomplete:
        return "incomplete"
    if cursor:
        return "saved cursor"
    return "none saved"


def _unavailable_breakdown(
    facts: HealthFacts,
) -> dict[str, Any]:
    counts_by_reason = facts.reason_counts
    archive_total, unavailable_total = facts.archive_total, facts.unavailable_total
    labels = dict(UNAVAILABLE_REASON_LABELS)
    ordered_reasons = [reason for reason, _label in UNAVAILABLE_REASON_LABELS]
    ordered_reasons.extend(sorted(set(counts_by_reason) - set(ordered_reasons)))
    reasons = []
    for reason in ordered_reasons:
        counts = counts_by_reason.get(
            reason,
            {"count": 0, "permanent": 0, "retryable": 0, "due": 0, "delayed": 0},
        )
        count = counts["count"]
        reasons.append(
            {
                "reason": reason,
                "label": labels.get(reason, reason.replace("_", " ").title()),
                "count": count,
                "percent_of_missing": _percentage(count, unavailable_total),
                "percent_of_archive": _percentage(count, archive_total),
                "retryable": counts["retryable"],
                "due": counts["due"],
                "delayed": counts["delayed"],
                "permanent": counts["permanent"],
            }
        )
    return {
        "total": unavailable_total,
        "percent_of_archive": _percentage(unavailable_total, archive_total),
        "retryable": sum(item["retryable"] for item in reasons),
        "due": sum(item["due"] for item in reasons),
        "delayed": sum(item["delayed"] for item in reasons),
        "permanent": sum(item["permanent"] for item in reasons),
        "reasons": reasons,
    }


def _collect_overview(context: _StatsContext, spec: StatsSectionSpec) -> StatsSection:
    facts = context.facts.overview
    assert facts is not None
    unique_posts = facts.unique_posts
    collection_memberships = facts.collection_memberships
    articles, raw_captures = facts.articles, facts.raw_captures
    media_rows, urls, profiles = facts.media_rows, facts.urls, facts.profiles
    oldest_post, newest_post = facts.oldest_post, facts.newest_post
    latest_capture, latest_sync = facts.latest_capture, facts.latest_sync
    archive_tweets, missing_archive_tweets = facts.archive_tweets, facts.missing_archive_tweets
    owner = context.facts.owner or "Local Vault"
    missing_pct = _percentage(missing_archive_tweets, archive_tweets)
    data = {
        "owner_user_id": owner,
        "unique_posts": unique_posts,
        "articles": articles,
        "collection_memberships": collection_memberships,
        "raw_captures": raw_captures,
        "media_rows": media_rows,
        "urls": urls,
        "profiles": profiles,
        "archive_tweets": archive_tweets,
        "missing_archive_tweets": missing_archive_tweets,
        "missing_archive_pct": missing_pct,
        "context_posts": facts.context_posts,
        "oldest_post": oldest_post,
        "newest_post": newest_post,
        "latest_capture": latest_capture,
        "latest_sync": latest_sync,
    }
    return StatsSection(
        id=spec.id,
        title=spec.title,
        data=data,
    )


def _collect_collections(context: _StatsContext, spec: StatsSectionSpec) -> StatsSection:
    rows: list[dict[str, Any]] = []
    names = {"bookmark": "Bookmarks", "like": "Likes", "tweet": "Authored Tweets"}
    for collection in context.facts.collections or []:
        rows.append(
            {
                "collection": names.get(
                    collection.collection_type, collection.collection_type.title()
                ),
                "raw_type": collection.collection_type,
                "count": collection.post_count,
                "oldest": collection.oldest_created_at,
                "newest": collection.newest_created_at,
                "last_synced": collection.last_synced_at,
                "backfill_status": _backfill_status(
                    collection.backfill_cursor,
                    collection.backfill_incomplete,
                ),
            }
        )
    return StatsSection(
        id=spec.id,
        title=spec.title,
        columns=[
            TableColumn("collection", "Collection"),
            TableColumn("count", "Tweets", format="integer", align="right"),
            TableColumn("oldest", "First", format="datetime"),
            TableColumn("newest", "Last", format="datetime"),
            TableColumn("last_synced", "Last sync", format="datetime"),
            TableColumn("backfill_status", "Backfill"),
        ],
        rows=rows,
    )


def _collect_archive_status(context: _StatsContext, spec: StatsSectionSpec) -> StatsSection:
    facts = context.facts.health
    assert facts is not None
    stats = facts.stats
    unavailable = _unavailable_breakdown(facts)
    incomplete = facts.incomplete
    available = stats.done_enrichment_count + stats.resurrected_enrichment_count
    data = {
        "enrichment": {
            "available": available,
            "done": stats.done_enrichment_count,
            "resurrected": stats.resurrected_enrichment_count,
            "pending": stats.pending_enrichment_count,
            "transient": stats.transient_enrichment_failure_count,
            "transient_due": stats.transient_enrichment_due_count,
            "transient_delayed": stats.transient_enrichment_delayed_count,
            "incomplete": incomplete,
            "terminal": stats.terminal_enrichment_count,
            "unavailable": unavailable,
        },
        "threads_expanded": stats.expanded_thread_target_count,
        "preview_articles": stats.preview_article_count,
        "missing_tweet_objects": stats.missing_tweet_object_count,
        "pending_thread_memberships": stats.pending_thread_membership_count,
        "pending_linked_statuses": stats.pending_thread_linked_status_count,
    }
    return StatsSection(
        id=spec.id,
        title=spec.title,
        data=data,
    )


def _collect_tags(context: _StatsContext, spec: StatsSectionSpec) -> StatsSection:
    facts = context.facts.tagging
    assert facts is not None
    eligible_tweets, tagged_tweets = facts.eligible_tweets, facts.tagged_tweets
    unique_tags, total_tag_instances, top_tags = (
        facts.unique_tags,
        facts.total_tag_instances,
        facts.top_tags,
    )
    coverage_pct = _percentage(tagged_tweets, eligible_tweets)
    avg_tags = (
        round(total_tag_instances / facts.usage_tagged_tweets, 1)
        if facts.usage_tagged_tweets
        else 0.0
    )
    data = {
        "eligible_tweets": eligible_tweets,
        "tagged_tweets": tagged_tweets,
        "untagged_eligible": max(0, eligible_tweets - tagged_tweets),
        "unique_tags": unique_tags,
        "total_tag_instances": total_tag_instances,
        "coverage_pct": coverage_pct,
        "avg_tags_per_tweet": avg_tags,
        "top_tags": top_tags,
    }
    return StatsSection(
        id=spec.id,
        title=spec.title,
        data=data,
    )


def _files(root: Path) -> Iterator[tuple[str, int]]:
    """Yield (path below root, size) for every file under it.

    A large archive holds hundreds of thousands of files; scandir entries carry their
    type and pathlib's per-file objects dominated the time this walk took.
    """
    pending = [(str(root), "")]
    while pending:
        folder, prefix = pending.pop()
        try:
            entries = os.scandir(folder)
        except (FileNotFoundError, NotADirectoryError):
            continue
        with entries:
            for entry in entries:
                if entry.is_dir(follow_symlinks=False):
                    pending.append((entry.path, f"{prefix}{entry.name}/"))
                    continue
                try:
                    size = entry.stat().st_size if entry.is_file() else None
                except FileNotFoundError:
                    # Downloads and log rotation rename files while this walks.
                    continue
                if size is not None:
                    yield f"{prefix}{entry.name}", size


@dataclass(slots=True)
class _Tally:
    count: int = 0
    bytes: int = 0

    def add(self, size: int) -> None:
        self.count += 1
        self.bytes += size

    def __add__(self, other: _Tally) -> _Tally:
        return _Tally(self.count + other.count, self.bytes + other.bytes)


@dataclass(slots=True)
class _MediaUsage:
    """Files in the media folder. Photos and videos are split by whether a saved or quoted
    tweet shows them or only its thread context does."""

    saved_videos: _Tally = field(default_factory=_Tally)
    context_videos: _Tally = field(default_factory=_Tally)
    saved_photos: _Tally = field(default_factory=_Tally)
    context_photos: _Tally = field(default_factory=_Tally)
    posters: _Tally = field(default_factory=_Tally)
    avatars: _Tally = field(default_factory=_Tally)
    unreferenced: _Tally = field(default_factory=_Tally)

    @property
    def videos(self) -> _Tally:
        return self.saved_videos + self.context_videos

    @property
    def photos(self) -> _Tally:
        return self.saved_photos + self.context_photos

    @property
    def total(self) -> _Tally:
        return self.videos + self.photos + self.posters + self.avatars + self.unreferenced


_VIDEO_TYPES = frozenset({"video", "animated_gif"})
_VIDEO_SUFFIXES = (".mp4", ".mov", ".m3u8", ".ts", ".webm")


def _measure_media(data_dir: Path, facts: StorageFacts) -> _MediaUsage:
    # Whether a saved tweet uses each file, and whether it is a video. Posts can share a file.
    files: dict[str, tuple[bool, bool]] = {}
    posters: set[str] = set()
    for tweet_id, local_path, poster_path, media_type in facts.media_rows:
        if poster_path:
            posters.add(poster_path)
        if not local_path:
            continue
        saved = tweet_id in facts.core_tweet_ids or files.get(local_path, (False,))[0]
        is_video = (
            media_type in _VIDEO_TYPES
            if media_type
            else local_path.lower().endswith(_VIDEO_SUFFIXES)
        )
        files[local_path] = (saved, is_video)
    usage = _MediaUsage()
    tallies = {
        (True, True): usage.saved_videos,
        (True, False): usage.saved_photos,
        (False, True): usage.context_videos,
        (False, False): usage.context_photos,
    }
    for name, size in _files(data_dir / "media"):
        # Rows store paths from the data folder. Matching the whole path keeps a leftover
        # copy apart from the file of the same name under another tweet.
        path = f"media/{name}"
        if name.startswith("avatars/"):
            usage.avatars.add(size)
        elif path in files:
            tallies[files[path]].add(size)
        elif path in posters:
            usage.posters.add(size)
        else:
            usage.unreferenced.add(size)
    return usage


def _measure_app_data(data_dir: Path) -> dict[str, _Tally]:
    """What the data folder holds besides the archive and its media, by label."""
    # Only the data folder's own paths are read.
    paths = XDGPaths(config_dir=data_dir, data_dir=data_dir, cache_dir=data_dir)
    usage: dict[str, _Tally] = {}
    for label, folder in (
        ("OCR models", paths.ocr_models_dir),
        ("Server logs", paths.server_log_file.parent),
        ("Job history", paths.activity_runs_dir),
        ("AI usage history", paths.ai_usage_dir),
    ):
        usage[label] = tally = _Tally()
        for _name, size in _files(folder):
            tally.add(size)
    usage["X archive waiting to import"] = staged = _Tally()
    with suppress(FileNotFoundError, NotADirectoryError):
        staged.add(paths.staged_archive_file.stat().st_size)
    return {label: tally for label, tally in usage.items() if tally.count}


def _segment(
    segment_id: str,
    group: str,
    name: str,
    size: int,
    count: int,
    unit: str,
    description: str,
    contents: str | None = None,
) -> dict[str, Any]:
    segment = {
        "id": segment_id,
        "group": group,
        "name": name,
        "bytes": size,
        "count": count,
        "unit": unit,
        "description": description,
    }
    if contents:
        segment["formatted_count"] = contents
    return segment


def _counted(*parts: tuple[int, str]) -> str:
    return " · ".join(f"{count:,} {label}" for count, label in parts if count)


def _media_type_segment(
    segment_id: str, name: str, lead: str, saved: _Tally, context: _Tally
) -> dict[str, Any]:
    total = saved + context
    return _segment(
        segment_id,
        "media",
        name,
        total.bytes,
        total.count,
        "files",
        f"{lead} Saved and quoted tweets use {format_bytes(saved.bytes)}, and thread context "
        f"{format_bytes(context.bytes)}.",
        _counted((saved.count, "saved"), (context.count, "thread context")),
    )


def _media_segments(media: _MediaUsage) -> list[dict[str, Any]]:
    return [
        _media_type_segment(
            "videos",
            "Videos & GIFs",
            "Downloaded videos and GIFs.",
            media.saved_videos,
            media.context_videos,
        ),
        _media_type_segment(
            "photos",
            "Photos & Images",
            "Downloaded photos, link card images and article images.",
            media.saved_photos,
            media.context_photos,
        ),
        _segment(
            "posters",
            "media",
            "Posters & Thumbnails",
            media.posters.bytes,
            media.posters.count,
            "images",
            "Still images shown for videos and GIFs before they play.",
        ),
        _segment(
            "avatars",
            "media",
            "Avatar Image Cache",
            media.avatars.bytes,
            media.avatars.count,
            "avatars",
            "Locally cached author profile images.",
        ),
        _segment(
            "unreferenced_media",
            "media",
            "Unreferenced Media Files",
            media.unreferenced.bytes,
            media.unreferenced.count,
            "files",
            "Files in the media folder that no tweet in the archive uses, such as copies left "
            "behind when duplicate media was merged.",
        ),
    ]


# Free space worth pointing out; every busy archive has a few free pages.
_RECLAIMABLE_BYTES = 1024 * 1024


def _database_segments(facts: StorageFacts, total_bytes: int) -> list[dict[str, Any]]:
    database, counts, text = facts.database, facts.counts, facts.media_text

    def segment(part: str, name: str, unit: str, description: str, contents: str | None = None):
        size = database.parts.get(part, 0)
        return _segment(part, "database", name, size, counts[part], unit, description, contents)

    overhead = "Full-text and database indexes, lookup tables, page overhead and SQLite's sidecars."
    if database.free_bytes >= _RECLAIMABLE_BYTES:
        overhead += (
            f" Includes {format_bytes(database.free_bytes)} of free space that running "
            "tweetnook optimize reclaims."
        )
    return [
        segment(
            "core",
            "Core Tweet Database",
            "tweets",
            "Saved tweets with their raw data, author names, Community Notes and "
            "availability checks.",
        ),
        segment(
            "raw_captures",
            "Raw Sync Captures",
            "captures",
            "Original responses and imported files, kept so tweets can be rebuilt from them.",
        ),
        segment(
            "threads",
            "Thread Extensions & Context",
            "objects",
            "Full post objects for saved tweets and their threads, with their relations, links "
            "and media details.",
            _counted((counts["threads"], "post objects"), (facts.context_posts, "thread context")),
        ),
        segment(
            "media_text",
            "Media Text (OCR, Captions & Alt Text)",
            "items",
            "Text read from images and videos, caption tracks and image descriptions, with "
            "their search indexes.",
            _counted(
                (text.ocr_readings, "OCR readings"),
                (text.caption_tracks, "caption tracks"),
                (text.alt_texts, "alt texts"),
            )
            or "No text found so far",
        ),
        segment(
            "articles",
            "Article Content & Cards",
            "articles",
            "Article bodies, previews and cards.",
        ),
        segment(
            "tags",
            "Tagging & Topic Metadata",
            "tagged tweets",
            "Tags and descriptions, with the tagging history behind them.",
        ),
        segment(
            "web_cards",
            "Web Card Cache",
            "cards",
            "Prepared feed cards that make browsing faster. They are rebuilt when needed.",
        ),
        _segment(
            "search_index",
            "database",
            "Search Indexes & DB Overhead",
            total_bytes - sum(database.parts.values()),
            1,
            "index",
            overhead,
            "Search, indexes and SQLite overhead",
        ),
    ]


def _app_data_segment(app_data: dict[str, _Tally]) -> dict[str, Any]:
    total = sum(app_data.values(), _Tally())
    breakdown = sorted(app_data.items(), key=lambda item: item[1].bytes, reverse=True)
    return _segment(
        "app_data",
        "app",
        "App Data & Models",
        total.bytes,
        total.count,
        "files",
        " · ".join(f"{label} {format_bytes(tally.bytes)}" for label, tally in breakdown),
    )


def _finished_segments(segments: list[dict[str, Any]], total_bytes: int) -> list[dict[str, Any]]:
    """Drop empty segments, put the largest first and add their display values."""
    shown = [segment for segment in segments if segment["bytes"] or segment["count"]]
    shown.sort(key=lambda segment: segment["bytes"], reverse=True)
    for segment in shown:
        segment["formatted_size"] = format_bytes(segment["bytes"])
        segment["percent"] = round(segment["bytes"] / total_bytes * 100, 2) if total_bytes else 0.0
    return shown


def _collect_storage(context: _StatsContext, spec: StatsSectionSpec) -> StatsSection:
    facts = context.facts.storage
    assert facts is not None
    db_path = context.store.db_path
    data_dir = db_path.parent
    media = _measure_media(data_dir, facts)
    app_data = _app_data_segment(_measure_app_data(data_dir))
    file_bytes = 0
    for suffix in ("", "-wal", "-shm"):
        with suppress(FileNotFoundError):
            file_bytes += db_path.with_name(db_path.name + suffix).stat().st_size
    # Pages of a caller's open transaction may not have reached the disk yet.
    database_bytes = max(file_bytes, facts.database.total_bytes)
    total_bytes = media.total.bytes + database_bytes + app_data["bytes"]
    media_split = " · ".join(
        f"{tally.count:,} {label} ({format_bytes(tally.bytes)})"
        for tally, label in ((media.photos, "photos"), (media.videos, "videos & GIFs"))
        if tally.count
    )
    simplified = [
        _segment(
            "database",
            "database",
            "Database & Indexes",
            database_bytes,
            facts.counts["core"],
            "records",
            "Primary SQLite archive, full-text indexes, and active sidecars.",
            "SQLite Archive & Full-Text Search Indexes",
        ),
        _segment(
            "media",
            "media",
            "Media Files & Avatars",
            media.total.bytes,
            media.total.count,
            "files",
            "Downloaded tweet media, thread attachments, and cached avatars.",
            media_split,
        ),
        dict(app_data),
    ]
    data = {
        "total_bytes": total_bytes,
        "formatted_total": format_bytes(total_bytes),
        "segments": _finished_segments(
            [*_media_segments(media), *_database_segments(facts, database_bytes), app_data],
            total_bytes,
        ),
        "simplified_segments": _finished_segments(simplified, total_bytes),
    }
    return StatsSection(
        id=spec.id,
        title=spec.title,
        data=data,
    )


def _activity_payload(series: ActivitySeries) -> dict[str, Any]:
    return {
        "total": series.total,
        "by_year": [
            {"year": year, "count": series.by_year[year]} for year in sorted(series.by_year)
        ],
        "week_hours": series.week_hours,
        # [day, count] pairs, days since 1970-01-01 in UTC, for the calendar.
        "days": [[day, series.days[day]] for day in sorted(series.days)],
    }


def _gone_payload(gone: GoneFacts) -> dict[str, Any]:
    # Listed under "Why they're gone", where "Unknown availability" would read oddly.
    labels = {**dict(UNAVAILABLE_REASON_LABELS), "unavailable_unknown": "Reason unknown"}
    reasons = sorted(gone.reasons.items(), key=lambda item: (-item[1], item[0]))
    return {
        "saved": gone.saved,
        "context": gone.context,
        "resurrected": gone.resurrected,
        "reasons": [
            {
                "reason": reason,
                "label": labels.get(reason, reason.replace("_", " ").capitalize()),
                "count": count,
            }
            for reason, count in reasons
        ],
    }


def _collect_insights(context: _StatsContext, spec: StatsSectionSpec) -> StatsSection:
    facts = context.facts.insights
    assert facts is not None
    streak_days, streak_start, streak_end = facts.longest_streak
    data = {
        # Posting times are UTC; browsers shift the week grid into local time.
        "activity": {name: _activity_payload(series) for name, series in facts.activity.items()},
        "busiest_day": (
            {"date": facts.busiest_day[0], "count": facts.busiest_day[1]}
            if facts.busiest_day
            else None
        ),
        "longest_streak": {"days": streak_days, "start": streak_start, "end": streak_end},
        "top_authors": facts.top_authors,
        "authors": {
            "total": facts.author_count,
            "one_time": facts.one_time_authors,
            "regulars": facts.regular_authors,
        },
        "post_mix": facts.post_mix,
        "likes_on_x": facts.likes_on_x,
        "hashtags": [{"tag": tag, "count": count} for tag, count in facts.hashtags],
        "mentions": [{"username": name, "count": count} for name, count in facts.mentions],
        "media_types": facts.media_types,
        "video_seconds": facts.video_seconds,
        "words": facts.words,
        "saved_twice": facts.saved_twice,
        "viral": facts.viral,
        "gone": _gone_payload(facts.gone),
        "context": _context_payload(facts.context),
    }
    return StatsSection(id=spec.id, title=spec.title, data=data)


def _context_payload(context: ContextFacts) -> dict[str, Any]:
    return {
        "posts": context.posts,
        "words": context.words,
        "media_types": context.media_types,
        "video_seconds": context.video_seconds,
        "activity": _activity_payload(context.activity),
        "reply_authors": context.reply_authors,
    }


STATS_SECTION_SPECS = (
    StatsSectionSpec("overview", "Overview"),
    StatsSectionSpec("collections", "Collections"),
    StatsSectionSpec("archive_status", "Archive status"),
    StatsSectionSpec("storage", "Storage"),
    StatsSectionSpec("tagging", "Tagging & search"),
    StatsSectionSpec("insights", "Highlights"),
)

_COLLECTORS = {
    "overview": _collect_overview,
    "collections": _collect_collections,
    "archive_status": _collect_archive_status,
    "storage": _collect_storage,
    "tagging": _collect_tags,
    "insights": _collect_insights,
}


def _collect_registered_section(
    context: _StatsContext,
    spec: StatsSectionSpec,
) -> StatsSection:
    return _COLLECTORS[spec.id](context, spec)


def build_stats_section(store: ArchiveStore, section_id: str) -> StatsSection:
    """Collect one registered section without loading unrelated expensive sections."""
    spec = next((spec for spec in STATS_SECTION_SPECS if spec.id == section_id), None)
    if spec is None:
        raise KeyError(f"unknown statistics section: {section_id}")
    with store.read_snapshot() as reader:
        context = _StatsContext(reader, reader.statistics_facts({section_id}))
    return _collect_registered_section(context, spec)


def build_stats_report(
    store: ArchiveStore,
    *,
    include: set[str] | None = None,
) -> StatsReport:
    """Collect an ordered report from the shared section registry."""
    selected = {spec.id for spec in STATS_SECTION_SPECS} if include is None else include
    unknown = selected - {spec.id for spec in STATS_SECTION_SPECS}
    if unknown:
        raise KeyError(f"unknown statistics sections: {', '.join(sorted(unknown))}")
    with store.read_snapshot() as reader:
        context = _StatsContext(reader, reader.statistics_facts(selected))
    sections = [
        _collect_registered_section(context, spec)
        for spec in STATS_SECTION_SPECS
        if spec.id in selected
    ]
    return StatsReport(
        archive_path=str(store.db_path),
        owner=context.facts.owner or "Local Vault",
        generated_at=datetime.now(tz=UTC).isoformat(),
        sections=sections,
    )
