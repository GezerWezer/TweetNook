"""Archive statistics endpoints backed by the shared report registry."""

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends
from fastapi.responses import Response

from tweetnook.storage import ArchiveStore
from tweetnook.web.deps import API_V1, require_store, verify_credentials
from tweetnook.web.responses import json_response
from tweetnook.web.schemas.archive import (
    EnrichmentIncomplete,
    LatestSync,
    Stats,
    StatsStatus,
)
from tweetnook.web.schemas.common import errors
from tweetnook.web.stats_cache import CachedStatsReport, web_stats_cache

router = APIRouter(
    prefix=f"{API_V1}/stats",
    tags=["Archive"],
    dependencies=[Depends(verify_credentials)],
    responses=errors(401, 503),
)


def _format_ts(ts: int | float | str | None) -> str | None:
    if not ts:
        return None
    if isinstance(ts, str):
        try:
            parsed = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        except ValueError:
            from tweetnook.storage.common import parse_created_at

            parsed = parse_created_at(ts)
            if parsed is None:
                return None
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=UTC)
    else:
        parsed = datetime.fromtimestamp(ts, tz=UTC)
    return parsed.astimezone(UTC).strftime("%b %d, %Y")


def _format_stats_timestamp(raw: str | None) -> str:
    if not raw:
        return "-"
    try:
        from tweetnook.storage.common import parse_created_at

        parsed = parse_created_at(raw)
        if parsed is None:
            parsed = datetime.fromisoformat(raw)
        local_dt = parsed.astimezone() if parsed.tzinfo is not None else parsed
        date_part = local_dt.strftime("%b %d, %Y")
        time_part = local_dt.strftime("%I:%M %p").lower().lstrip("0")
        return f"{date_part} {time_part}"
    except Exception:
        return raw


def _summary_payload(data: dict[str, Any]) -> dict[str, Any]:
    result = dict(data)
    for key in ("oldest_post", "newest_post", "latest_sync"):
        result[key] = _format_ts(result[key])
    result.pop("collection_memberships", None)
    result.pop("raw_captures", None)
    result.pop("latest_capture", None)
    return result


def _collections_payload(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            **row,
            "oldest": _format_stats_timestamp(row["oldest"]),
            "newest": _format_stats_timestamp(row["newest"]),
            "last_synced": _format_stats_timestamp(row["last_synced"]),
        }
        for row in rows
    ]


def _health_payload(data: dict[str, Any]) -> dict[str, Any]:
    result = dict(data)
    result.pop("missing_tweet_objects", None)
    result.pop("pending_thread_memberships", None)
    result.pop("pending_linked_statuses", None)
    result["enrichment"] = dict(result["enrichment"])
    result["enrichment"].pop("transient_due", None)
    result["enrichment"].pop("transient_delayed", None)
    return result


def _cached_snapshot_payload(cached: CachedStatsReport) -> dict[str, Any]:
    report = cached.report
    return {
        "generated_at": report.generated_at,
        "age_seconds": round(cached.age_seconds, 1),
        "refreshing": cached.refreshing,
        "refresh_failed": cached.refresh_failed,
        "summary": _summary_payload(report.section("overview").data),
        "collections": _collections_payload(report.section("collections").rows),
        "health": _health_payload(report.section("archive_status").data),
        "storage": report.section("storage").data,
        "tags": report.section("tagging").data,
        "insights": report.section("insights").data,
    }


def _cached_status_payload(cached: CachedStatsReport) -> dict[str, Any]:
    """Return refresh metadata without serializing the cached report again."""
    return {
        "generated_at": cached.report.generated_at,
        "age_seconds": round(cached.age_seconds, 1),
        "refreshing": cached.refreshing,
        "refresh_failed": cached.refresh_failed,
    }


@router.get(
    "",
    response_model=Stats,
    operation_id="getStats",
    summary="Get the archive report",
)
def get_cached_stats_snapshot(
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
) -> Response:
    """The report Analytics shows, collected once a day. The first request after the
    server starts waits for it to be collected."""
    return json_response(_cached_snapshot_payload(web_stats_cache.get(store)))


@router.get(
    "/status",
    response_model=StatsStatus,
    operation_id="getStatsStatus",
    summary="Get the report's age",
)
def get_cached_stats_status(
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
) -> Response:
    """When the report was collected and whether a refresh is running; cheap to poll."""
    return json_response(_cached_status_payload(web_stats_cache.get(store)))


@router.post(
    "/refresh",
    response_model=StatsStatus,
    operation_id="refreshStats",
    summary="Collect the report again",
)
def refresh_cached_stats(
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
) -> Response:
    """Start collecting a new report; the current one is served until it is ready."""
    return json_response(_cached_status_payload(web_stats_cache.refresh(store)))


@router.get(
    "/enrichment-incomplete",
    response_model=EnrichmentIncomplete,
    operation_id="getEnrichmentIncomplete",
    summary="Count posts waiting for enrichment",
)
def get_enrichment_incomplete(
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
) -> Response:
    """Saved posts whose details haven't been fetched yet; cheap to poll."""
    return json_response({"incomplete": store.count_incomplete_initial_enrichment()})


@router.get(
    "/latest-sync",
    response_model=LatestSync,
    operation_id="getLatestSync",
    summary="Get the last sync's date",
)
def get_latest_sync(
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
) -> Response:
    """The day of the last completed sync; cheap to poll."""
    return json_response({"latest_sync": _format_ts(store.latest_sync_at())})
