"""A tweet's availability history for the History tab of Post details."""

from __future__ import annotations

import json
from datetime import datetime, timedelta
from typing import Any

from tweetnook.core.fxtwitter_payloads import community_note_pivot
from tweetnook.core.operations import DETAIL_CAPTURE_OPERATIONS, THREAD_EXPAND_DETAIL
from tweetnook.core.timeline_parsing import FocalResultKind, parse_tweet_detail_response
from tweetnook.storage.backend import ArchiveStore
from tweetnook.web.availability import (
    UNAVAILABLE_MESSAGES,
    note_link_refs,
    resolve_note_links,
)
from tweetnook.web.runs import iso_time

CHECK_SOURCE = "Availability check"
# A check run records its checks at its start time and writes copies as it goes.
CHECK_CAPTURE_WINDOW = timedelta(hours=6)
COLLECTION_LABELS = {"bookmark": "bookmarks", "like": "likes", "tweet": "your tweets"}
# Stored collection names to the API's, as in a post's `collections`.
COLLECTION_NAMES = {"bookmark": "bookmarks", "like": "likes", "tweet": "tweets"}
CHECK_LABELS = {
    "available": "Still on X",
    "restored": "Back on X; copy restored",
    "enriched": "Details filled in",
    "protected": "Protected account; not checked",
}
# A check outcome's event type, where it differs from the outcome. Other outcomes pass through.
CHECK_TYPES = {"tombstone": "missing", "not_found": "missing", "enriched": "details_filled"}


def _reason_message(reason: str | None) -> str:
    return UNAVAILABLE_MESSAGES.get(reason or "", UNAVAILABLE_MESSAGES["unavailable_unknown"])


def _reason_code(reason: str | None) -> str:
    """A stored reason in the codes of a post's availability, unknown ones folded."""
    return reason if reason in UNAVAILABLE_MESSAGES else "unavailable_unknown"


def _parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        return None


def _event(
    at: str | None,
    kind: str,
    event: str,
    via: str,
    status: str,
    *,
    reason: str | None = None,
    collection: str | None = None,
) -> dict[str, Any]:
    """``kind``, ``via`` and ``reason`` are codes for programs; ``event``, ``source`` and
    ``detail`` are their words."""
    return {
        "at": at,
        "type": kind,
        "event": event,
        "via": via,
        "source": SOURCE_LABELS[via],
        "collection": collection,
        "status": status,
        "reason": reason,
        "detail": _reason_message(reason) if reason else None,
    }


SOURCE_LABELS = {
    "archive": "Archive",
    "check": CHECK_SOURCE,
    "fxtwitter": "FxTwitter",
    "login": "Your login",
}


def _check_events(store: ArchiveStore, tweet_id: str) -> list[dict[str, Any]]:
    events = []
    for row in store.list_tweet_check_history(tweet_id):
        outcome = row["outcome"]
        if outcome in {"tombstone", "not_found"}:
            events.append(
                _event(
                    row["checked_at"],
                    "missing",
                    "Missing from X",
                    "check",
                    "unavailable",
                    reason=_reason_code(row.get("reason")),
                )
            )
        else:
            status = "protected" if outcome == "protected" else "available"
            label = CHECK_LABELS.get(outcome, outcome.replace("_", " ").capitalize())
            if row.get("scope") == "quote":
                label += " (checked with the post quoting it)"
            kind = CHECK_TYPES.get(outcome, outcome)
            events.append(_event(row["checked_at"], kind, label, "check", status))
    return events


def _login_event(tweet_id: str, capture: dict[str, Any]) -> dict[str, Any] | None:
    try:
        payload = json.loads(capture.get("raw_json") or "null")
    except json.JSONDecodeError:
        return None
    if not isinstance(payload, dict):
        return None
    at = capture.get("captured_at")
    thread = capture.get("operation") == THREAD_EXPAND_DETAIL
    if "http_status" in payload and "data" not in payload:
        return _event(at, "missing", "Missing from X", "login", "unavailable", reason="not_found")
    focal = parse_tweet_detail_response(payload, tweet_id)
    if focal.kind == FocalResultKind.AVAILABLE:
        if thread:
            return _event(at, "thread_saved", "Thread saved", "login", "available")
        return _event(at, "fetched", "Fetched", "login", "available")
    if focal.kind == FocalResultKind.EXPLICIT_UNAVAILABLE:
        assert focal.unavailable is not None
        return _event(
            at,
            "missing",
            "Missing from X",
            "login",
            "unavailable",
            reason=_reason_code(focal.unavailable.reason),
        )
    return _event(at, "not_returned", "Lookup didn't return the tweet", "login", "info")


def _fx_copy_events(
    store: ArchiveStore, tweet_id: str, check_events: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    """FxTwitter copies made outside a check, such as during import enrichment."""

    check_times = [
        moment
        for event in check_events
        if event["status"] in {"available", "unavailable"}
        and (moment := _parse_time(event["at"])) is not None
    ]
    events = []
    for capture in store.list_target_captures(tweet_id, ("FxTwitterStatus",)):
        captured = _parse_time(capture.get("captured_at"))
        if captured is not None and any(
            start <= captured <= start + CHECK_CAPTURE_WINDOW for start in check_times
        ):
            continue
        try:
            payload = json.loads(capture.get("raw_json") or "null")
        except json.JSONDecodeError:
            continue
        status = payload.get("status") if isinstance(payload, dict) else None
        if isinstance(status, dict) and status.get("type") == "status":
            events.append(
                _event(
                    capture.get("captured_at"),
                    "details_filled",
                    "Details filled in",
                    "fxtwitter",
                    "available",
                )
            )
        else:
            events.append(
                _event(
                    capture.get("captured_at"),
                    "missing",
                    "Missing from X",
                    "fxtwitter",
                    "unavailable",
                )
            )
    return events


def _archive_events(store: ArchiveStore, tweet_id: str) -> list[dict[str, Any]]:
    events = []
    for observation in store.archive_save_observations([tweet_id]).get(tweet_id, []):
        if observation.related:
            events.append(
                _event(
                    observation.saved_at,
                    "saved_related",
                    "Added as a related tweet",
                    "archive",
                    "info",
                )
            )
        else:
            stored = observation.collection or ""
            label = COLLECTION_LABELS.get(stored, stored)
            events.append(
                _event(
                    observation.saved_at,
                    "saved",
                    f"Saved to {label}",
                    "archive",
                    "info",
                    collection=COLLECTION_NAMES.get(stored, stored or None),
                )
            )
    return events


def _note_events(store: ArchiveStore, tweet_id: str) -> list[dict[str, Any]]:
    """Note changes only; the page fetches their text separately."""
    notes = store.list_community_notes(tweet_id)
    added = list(dict.fromkeys(note["first_seen_at"] for note in notes))
    removed = list(dict.fromkeys(note["removed_at"] for note in notes if note.get("removed_at")))
    events = []
    for at in added:
        # A new version replacing the old one in the same check is one change.
        if at in removed:
            events.append(_event(at, "note_changed", "Community note changed", "check", "note"))
        else:
            events.append(_event(at, "note_added", "Community note added", "check", "note"))
    for at in removed:
        if at not in added:
            events.append(_event(at, "note_removed", "Community note removed", "check", "note"))
    return events


def tweet_history(store: ArchiveStore, tweet_id: str) -> dict[str, Any]:
    """Every recorded event for one tweet, newest first, plus its current status."""

    check_events = _check_events(store, tweet_id)
    events = [
        *_archive_events(store, tweet_id),
        *check_events,
        *_fx_copy_events(store, tweet_id, check_events),
        *(
            event
            for capture in store.list_target_captures(tweet_id, DETAIL_CAPTURE_OPERATIONS)
            if (event := _login_event(tweet_id, capture)) is not None
        ),
        *_note_events(store, tweet_id),
    ]
    # Rows store their times in different spellings; the API sends one, which also sorts.
    for event in events:
        event["at"] = iso_time(event["at"])
    events.sort(key=lambda event: event["at"] or "", reverse=True)

    row = store.get_tweet_object_rows([tweet_id]).get(tweet_id) or {}
    missing = row.get("enrichment_state") == "terminal_unavailable"
    reason = row.get("enrichment_reason")
    last_check = store.get_tweet_check(tweet_id)
    outcome = (last_check or {}).get("outcome")
    state = "unknown"
    if missing:
        state = "unavailable"
    elif outcome in {"available", "restored", "enriched"}:
        state = "available"
    return {
        "tweet_id": tweet_id,
        "status": {
            "state": state,
            # The same codes as a post's availability, unknown ones folded the same way.
            "reason": (reason if reason in UNAVAILABLE_MESSAGES else "unavailable_unknown")
            if missing
            else None,
            "last_checked_at": iso_time((last_check or {}).get("checked_at")),
            "next_login_check_at": iso_time(row.get("enrichment_next_retry_at"))
            if missing
            else None,
        },
        "events": events,
    }


def _note_entities(note: dict[str, Any], stored: dict[str, Any] | None) -> list[Any]:
    """Link entities for one recorded note version."""

    try:
        recorded = json.loads(note.get("raw_json") or "null")
    except json.JSONDecodeError:
        recorded = None
    pivot = community_note_pivot(recorded) if isinstance(recorded, dict) else None
    entities = pivot["subtitle"]["entities"] if pivot else []
    # A version seeded from the saved tweet keeps only its text; the saved pivot has the links.
    if not entities and stored and stored.get("text") == note["text"]:
        entities = stored.get("entities") or []
    return entities


def tweet_note_history(store: ArchiveStore, tweet_id: str) -> dict[str, Any]:
    """Every version of a tweet's community note, newest first."""

    stored, stored_at = store.stored_community_note(tweet_id)
    versions = [
        {
            "text": note["text"],
            "entities": _note_entities(note, stored),
            "first_seen_at": note["first_seen_at"],
            "last_seen_at": note["last_seen_at"],
            "removed_at": note.get("removed_at"),
            "current": not note.get("removed_at"),
            "via": "check",
            "source": CHECK_SOURCE,
        }
        for note in store.list_community_notes(tweet_id)
    ]
    if stored and all(version["text"] != stored["text"] for version in versions):
        # Saved with the tweet before any check saw a different note.
        versions.append(
            {
                "text": stored["text"],
                "entities": stored.get("entities") or [],
                "first_seen_at": stored_at,
                "last_seen_at": None,
                "removed_at": min((v["first_seen_at"] for v in versions), default=None),
                "current": not versions,
                "via": "archive",
                "source": "Saved with the tweet",
            }
        )
    resolve_note_links(
        store, [ref for version in versions for ref in note_link_refs(version["entities"])]
    )
    for version in versions:
        for key in ("first_seen_at", "last_seen_at", "removed_at"):
            version[key] = iso_time(version[key])
    versions.sort(key=lambda version: version["first_seen_at"] or "", reverse=True)
    return {"tweet_id": tweet_id, "versions": versions}
