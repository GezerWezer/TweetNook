"""Canonical Web presentation for tweet availability and attached tweets."""

from __future__ import annotations

import json
from typing import Any, TypeGuard

from tweetnook.core import fastjson
from tweetnook.core.extractor import (
    embedded_result,
    extract_note_tweet_text,
)
from tweetnook.core.media_metadata import aspect_ratio_for_media, raw_tweet_media
from tweetnook.core.tweet_presentations import (
    legacy_target_id,
    normalized_embedded_tweet,
    raw_media_payloads,
)
from tweetnook.core.unavailability import (
    TOMBSTONE_TYPENAMES,
    UNAVAILABLE_REASONS,
    classify_tweet_unavailability,
    extract_tweet_unavailability_detail,
    is_placeholder_text,
)

UNAVAILABLE_MESSAGES = {reason.key: reason.message for reason in UNAVAILABLE_REASONS}


def _json_dict(value: Any) -> dict[str, Any] | None:
    if isinstance(value, dict):
        return value
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = fastjson.loads(value)
    except json.JSONDecodeError:
        return None
    return parsed if isinstance(parsed, dict) else None


def _payload(row: dict[str, Any]) -> dict[str, Any] | None:
    """A row's X payload, parsed from its stored text the first time it's read.

    Fetches leave payloads as text, so a post shown from its enriched object never
    parses the copy saved with its membership, and an object row read for both its
    availability and its content is parsed once.
    """
    raw = row.get("raw_json")
    if isinstance(raw, str):
        raw = row["raw_json"] = _json_dict(raw)
    return raw if isinstance(raw, dict) else None


def _direct_tombstone(raw: dict[str, Any] | None) -> dict[str, Any] | None:
    if not raw:
        return None
    typename = raw.get("__typename") or raw.get("__typename__")
    if typename in TOMBSTONE_TYPENAMES or raw.get("__tombstone__") is True:
        return raw
    return None


def _fallback_unavailable_reason(tweet: dict[str, Any]) -> str | None:
    raw = _payload(tweet)
    tombstone = _direct_tombstone(raw)
    if tombstone is not None:
        typename = str(tombstone.get("__typename") or tombstone.get("__typename__") or "")
        detail = extract_tweet_unavailability_detail(tombstone)
        return classify_tweet_unavailability(typename, detail)

    text = tweet.get("text")
    if not isinstance(text, str) or not text:
        return None
    if not is_placeholder_text(text):
        return None
    normalized = " ".join(text.casefold().split())
    reason = classify_tweet_unavailability("", text)
    if reason != "unavailable_unknown":
        return reason
    if "post is unavailable" in normalized or "tweet is unavailable" in normalized:
        return "unavailable_unknown"
    return None


def _has_archived_copy(tweet: dict[str, Any]) -> bool:
    """Recognize saved content independently of the post's current availability."""
    raw = _payload(tweet) or {}
    if _direct_tombstone(raw) is not None:
        raw = {}
    legacy = raw.get("legacy")
    legacy = legacy if isinstance(legacy, dict) else {}
    media = raw_tweet_media(raw)
    article = tweet.get("article") or {}
    return bool(
        _is_saved_post_text(legacy.get("full_text"))
        or extract_note_tweet_text(raw)
        or media
        or _is_saved_post_text(tweet.get("text"))
        or tweet.get("media")
        or tweet.get("card_media")
        or article.get("media")
        or any(
            article.get(key) for key in ("title", "summary_text", "content_text", "content_state")
        )
    )


def _is_saved_post_text(text: Any) -> bool:
    return isinstance(text, str) and bool(text.strip()) and not is_placeholder_text(text)


def availability_for_tweet(
    tweet: dict[str, Any],
    object_row: dict[str, Any] | None,
    *,
    relation_only: bool = False,
) -> dict[str, Any]:
    """Return a stable availability contract without trusting display text as primary state."""
    row = object_row or {}
    enrichment_state = row.get("enrichment_state")
    if enrichment_state == "terminal_unavailable":
        reason = str(row.get("enrichment_reason") or "unavailable_unknown")
        if reason not in UNAVAILABLE_MESSAGES:
            reason = "unavailable_unknown"
        return {
            "state": "unavailable",
            "enrichment_state": enrichment_state,
            "reason": reason,
            "message": UNAVAILABLE_MESSAGES[reason],
            "placeholder": not _has_archived_copy(tweet),
            "confirmed": True,
            "retryable": bool(row.get("enrichment_retry_eligible")),
            "checked_at": row.get("enrichment_checked_at"),
        }

    if enrichment_state in {"done", "resurrected"}:
        return {
            "state": "available",
            "enrichment_state": enrichment_state,
            "reason": None,
            "message": None,
            "placeholder": False,
            "confirmed": True,
            "retryable": False,
            "checked_at": row.get("enrichment_checked_at"),
        }

    inferred_reason = _fallback_unavailable_reason(tweet)
    if inferred_reason:
        return {
            "state": "unavailable",
            "enrichment_state": enrichment_state,
            "reason": inferred_reason,
            "message": UNAVAILABLE_MESSAGES[inferred_reason],
            "placeholder": not _has_archived_copy(tweet),
            "confirmed": False,
            "retryable": None,
            "checked_at": row.get("enrichment_checked_at"),
        }

    if relation_only and not _has_archived_copy(tweet):
        return {
            "state": "not_archived",
            "enrichment_state": None,
            "reason": "not_archived",
            "message": "This tweet was not captured in the local archive.",
            "placeholder": True,
            "confirmed": False,
            "retryable": None,
            "checked_at": None,
        }

    if enrichment_state in {"pending", "transient_failure"} or object_row is None:
        has_content = _has_archived_copy(tweet) or bool(tweet.get("raw_json"))
        return {
            "state": "incomplete",
            "enrichment_state": enrichment_state,
            "reason": None if has_content else "details_not_archived",
            "message": None if has_content else "Tweet details have not been archived yet.",
            "placeholder": not has_content,
            "confirmed": False,
            "retryable": None,
            "checked_at": row.get("enrichment_checked_at"),
        }

    return {
        "state": "available",
        "enrichment_state": enrichment_state,
        "reason": None,
        "message": None,
        "placeholder": False,
        "confirmed": False,
        "retryable": False,
        "checked_at": row.get("enrichment_checked_at"),
    }


def missing_web_tweet(tweet_id: str) -> dict[str, Any]:
    """Create a relation-backed placeholder without claiming remote unavailability."""
    tweet = {
        "tweet_id": tweet_id,
        "text": "",
        "author": {"id": None, "username": None, "display_name": None},
        "created_at": None,
        "synced_at": None,
        "raw_json": None,
        "media": [],
        "qt_media": [],
        "media_tags": None,
        "qt_media_tags": None,
        "_relation_only": True,
    }
    tweet["availability"] = availability_for_tweet(tweet, None, relation_only=True)
    return tweet


def media_payload(row: dict[str, Any], raw_tweet: dict[str, Any] | None = None) -> dict[str, Any]:
    """The media fields a feed card reads, from a saved media row."""
    payload = {
        "source": row.get("source"),
        "type": row.get("media_type"),
        "url": row.get("media_url"),
        "thumbnail_url": row.get("thumbnail_url"),
        "width": row.get("width"),
        "height": row.get("height"),
        "duration_millis": row.get("duration_millis"),
        "download": {
            "local_path": row.get("local_path"),
            "thumbnail_local_path": row.get("thumbnail_local_path"),
        },
    }
    aspect_ratio = aspect_ratio_for_media(raw_tweet, row.get("position"), row.get("media_type"))
    if aspect_ratio is not None:
        payload["aspect_ratio"] = aspect_ratio
    return payload


def _object_content(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "text": row.get("text") or "",
        "author": {
            "id": row.get("author_id"),
            "username": row.get("author_username"),
            "display_name": row.get("author_display_name"),
        },
        "created_at": row.get("created_at"),
        "synced_at": row.get("synced_at"),
        "raw_json": _payload(row),
    }


def _normalized_object_tweet(row: dict[str, Any]) -> dict[str, Any]:
    content = _object_content(row)
    return {
        "tweet_id": row.get("tweet_id"),
        **content,
        "media": raw_media_payloads(content["raw_json"]),
        "media_tags": None,
    }


def _use_canonical_object_content(
    object_row: dict[str, Any] | None, tweet: dict[str, Any]
) -> TypeGuard[dict[str, Any]]:
    if object_row is None:
        return False
    if object_row.get("enrichment_state") in {"done", "resurrected"}:
        return True
    if object_row.get("enrichment_state") == "terminal_unavailable":
        return _has_archived_copy(object_row) or not _has_archived_copy(tweet)
    return not bool(tweet.get("text") or _payload(tweet))


def _overlay_object_content(tweet: dict[str, Any], object_row: dict[str, Any]) -> None:
    # The post keeps its own media rows, so the object's media payloads aren't built.
    tweet.update(_object_content(object_row))


def annotate_web_tweets(store: Any, tweets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Attach canonical availability and normalized quote/retweet targets in bounded batches."""
    from tweetnook.web.articles import annotate_web_articles
    from tweetnook.web.cards import annotate_web_link_cards

    tweet_ids = [str(tweet["tweet_id"]) for tweet in tweets if tweet.get("tweet_id")]
    observations = store.post_observations(tweet_ids)
    objects_by_id = {
        str(row["tweet_id"]): row for row in observations.objects if row.get("tweet_id")
    }
    hidden_ids = observations.hidden_ids

    for tweet in tweets:
        tweet_id = str(tweet.get("tweet_id") or "")
        tweet["hidden"] = tweet_id in hidden_ids
        object_row = objects_by_id.get(tweet_id)
        if not _use_canonical_object_content(object_row, tweet):
            _payload(tweet)  # Shown from its own copy: everything after reads it parsed.
            continue
        _overlay_object_content(tweet, object_row)
        tweet["_relation_only"] = False

    # Articles are stored separately and can be the only saved body of a post.
    annotate_web_articles(store, tweets)
    for tweet in tweets:
        object_row = objects_by_id.get(str(tweet.get("tweet_id") or ""))
        relation_only = bool(tweet.pop("_relation_only", False))
        tweet["availability"] = availability_for_tweet(
            tweet, object_row, relation_only=relation_only
        )
        if tweet["availability"]["placeholder"]:
            tweet["media"] = []
            tweet["raw_json"] = None
            tweet.pop("article", None)
        elif not tweet.get("media"):
            tweet["media"] = raw_media_payloads(_payload(tweet))

    _attach_targets(store, tweets, ("quote_of", "retweet_of"))
    # Like X, show one more level: a quote's own quote. A retweet displays its
    # original, so the original's quote attaches first.
    originals = [tweet["retweeted_tweet"] for tweet in tweets if tweet.get("retweeted_tweet")]
    _attach_targets(store, originals, ("quote_of",))
    quotes = [tweet["quoted_tweet"] for tweet in (*tweets, *originals) if tweet.get("quoted_tweet")]
    _attach_targets(store, quotes, ("quote_of",))
    annotate_web_link_cards(store, tweets)
    _overlay_community_notes(store, tweets)
    _resolve_note_links(store, tweets)
    return tweets


def _overlay_community_notes(store: Any, tweets: list[dict[str, Any]]) -> None:
    """Show the note the check last saw in place of the captured one, and flag
    tweets whose note has a history (``note_history``) for the Web menu.

    A note has a history once it has had more than one version, counting the one saved
    with the tweet, or a version was taken down; a note seen unchanged has none. A tweet
    whose recorded notes were all removed shows none. A proposed note stays until a check
    sees a published one, since checks never see proposed notes. The stored X payload is
    left unchanged; only the Web copy changes.
    """
    if not tweets:
        return
    by_id: dict[str, list[dict[str, Any]]] = {}
    pending = list(tweets)
    seen: set[int] = set()
    while pending:
        tweet = pending.pop()
        if id(tweet) in seen:
            continue
        seen.add(id(tweet))
        if tweet.get("tweet_id") and not tweet.get("availability", {}).get("placeholder"):
            by_id.setdefault(str(tweet["tweet_id"]), []).append(tweet)
        for field in ("quoted_tweet", "retweeted_tweet"):
            attached = tweet.get(field)
            if isinstance(attached, dict):
                pending.append(attached)
    ids = list(by_id)
    if not ids:
        return
    from tweetnook.core.fxtwitter_payloads import community_note_pivot, is_proposed_note

    for tweet_id, observation in store.note_observations(ids).items():
        pivot = community_note_pivot(observation.note) if observation.note else None
        for tweet in by_id.get(tweet_id, []):
            raw = _payload(tweet)
            captured = (raw or {}).get("birdwatch_pivot")
            proposed = is_proposed_note(captured)
            # A proposed note was never shown on X, so it is not a version of the note.
            captured_text = (
                None if proposed else ((captured or {}).get("subtitle") or {}).get("text")
            )
            versions = observation.texts | ({captured_text} if captured_text else set())
            history = observation.removed or len(versions) > 1
            if history:
                tweet["note_history"] = True
            if raw is None:
                continue
            original = raw
            # A version seeded from the saved tweet keeps only its text, so the same note
            # stays on X's pivot, which carries the link entities.
            if pivot is not None:
                if captured_text != pivot["subtitle"]["text"]:
                    raw = {**raw, "birdwatch_pivot": pivot}
            elif captured and not proposed:
                raw = {key: value for key, value in raw.items() if key != "birdwatch_pivot"}
            shown = raw.get("birdwatch_pivot")
            if history and isinstance(shown, dict):
                # Gives the note's header a history button.
                raw = {**raw, "birdwatch_pivot": {**shown, "note_history": True}}
            if raw is not original:
                tweet["raw_json"] = raw


# Keys that lead from a Web tweet to another tweet, or to an X payload, that may carry a note.
_NOTE_HOLDER_KEYS = (
    "raw_json",
    "quoted_tweet",
    "retweeted_tweet",
    "legacy",
    "quoted_status_result",
    "retweeted_status_result",
    "result",
    "tweet",
)


def _note_link_refs(node: Any, refs: list[dict[str, Any]], seen: set[int]) -> None:
    """Collect the link refs of every community note in a Web tweet, nested copies included."""
    if not isinstance(node, dict) or id(node) in seen:
        return
    seen.add(id(node))
    pivot = node.get("birdwatch_pivot")
    if isinstance(pivot, dict):
        for entity in (pivot.get("subtitle") or {}).get("entities") or []:
            ref = entity.get("ref") if isinstance(entity, dict) else None
            if isinstance(ref, dict) and isinstance(ref.get("url"), str):
                refs.append(ref)
    for key in _NOTE_HOLDER_KEYS:
        _note_link_refs(node.get(key), refs, seen)


def _resolve_note_links(store: Any, tweets: list[dict[str, Any]]) -> None:
    """Give each note link the destination the unfurl job found behind its t.co URL
    (``expanded_url``), which the Web shows in place of X's shortened text."""
    refs: list[dict[str, Any]] = []
    seen: set[int] = set()
    for tweet in tweets:
        _note_link_refs(tweet, refs, seen)
    if not refs:
        return
    resolved = store.resolved_urls(list({ref["url"] for ref in refs}))
    for ref in refs:
        if destination := resolved.get(ref["url"]):
            ref["expanded_url"] = destination


def _attach_targets(
    store: Any, tweets: list[dict[str, Any]], relation_types: tuple[str, ...]
) -> None:
    """Attach the normalized targets of annotated tweets' relations in bounded batches."""
    sources = [tweet for tweet in tweets if not tweet["availability"]["placeholder"]]
    source_ids = [str(tweet["tweet_id"]) for tweet in sources if tweet.get("tweet_id")]
    relations = store.presentation_targets(source_ids, relation_types)

    attached_specs: dict[tuple[str, str], tuple[str | None, dict[str, Any] | None]] = {}
    attached_ids: list[str] = []
    for tweet in sources:
        source_id = str(tweet.get("tweet_id") or "")
        raw = _payload(tweet)
        for relation_type in relation_types:
            embedded = embedded_result(raw, relation_type)
            legacy = (raw or {}).get("legacy") or {}
            target_id = (
                relations.get((source_id, relation_type))
                or legacy_target_id(raw, relation_type)
                or (str(embedded.get("rest_id")) if embedded and embedded.get("rest_id") else None)
            )
            has_quote_marker = relation_type == "quote_of" and bool(
                legacy.get("is_quote_status") or legacy.get("quoted_status_permalink")
            )
            if target_id or embedded or has_quote_marker:
                attached_specs[(source_id, relation_type)] = (target_id, embedded)
            if target_id:
                attached_ids.append(target_id)

    observations = store.attachment_observations(attached_ids)
    attached_objects = {
        str(row["tweet_id"]): row for row in observations.objects if row.get("tweet_id")
    }
    media_rows = observations.media
    media_by_id: dict[str, list[dict[str, Any]]] = {}
    for row in media_rows:
        if row.get("tweet_id"):
            media_by_id.setdefault(str(row["tweet_id"]), []).append(row)
    tag_rows = observations.tags
    tags_by_id: dict[str, dict[str, Any]] = {}
    for row in tag_rows:
        payload = _json_dict(row.get("raw_json"))
        if row.get("tweet_id") and payload is not None:
            tags_by_id[str(row["tweet_id"])] = payload

    pending: list[tuple[dict[str, Any], dict[str, Any] | None, bool]] = []
    for tweet in tweets:
        tweet_id = str(tweet.get("tweet_id") or "")
        for relation_type in relation_types:
            field_name = "quoted_tweet" if relation_type == "quote_of" else "retweeted_tweet"
            spec = attached_specs.get((tweet_id, relation_type))
            if spec is None or tweet["availability"]["placeholder"]:
                tweet[field_name] = None
                continue
            target_id, embedded = spec
            target_object = attached_objects.get(target_id or "")
            embedded_tweet = (
                normalized_embedded_tweet(embedded, target_id) if embedded is not None else None
            )
            if _use_canonical_object_content(target_object, embedded_tweet or {}):
                attached = _normalized_object_tweet(target_object)
            elif embedded_tweet is not None:
                attached = embedded_tweet
            elif target_object is not None:
                attached = _normalized_object_tweet(target_object)
            elif target_id:
                attached = missing_web_tweet(target_id)
            elif relation_type == "quote_of":
                attached = missing_web_tweet("")
            else:
                attached = None
            if attached is None:
                tweet[field_name] = None
                continue
            if target_id and media_by_id.get(target_id):
                media_source_raw = _payload(target_object) if target_object else None
                if media_source_raw is None:
                    media_source_raw = attached.get("raw_json")
                attached["media"] = [
                    media_payload(row, media_source_raw) for row in media_by_id[target_id][:10]
                ]
            if target_id:
                attached["media_tags"] = tags_by_id.get(target_id)
            tweet[field_name] = attached
            pending.append((attached, target_object, target_object is None and embedded is None))

    from tweetnook.web.articles import annotate_web_articles

    annotate_web_articles(store, [attached for attached, _, _ in pending])
    for attached, target_object, relation_only in pending:
        attached["availability"] = availability_for_tweet(
            attached,
            target_object,
            relation_only=relation_only,
        )
        if attached["availability"]["placeholder"]:
            attached["raw_json"] = None
            attached["media"] = []
            attached.pop("article", None)

    for tweet in tweets:
        if "quote_of" in relation_types:
            quote = tweet.get("quoted_tweet")
            tweet["qt_media"] = quote.get("media", []) if isinstance(quote, dict) else []
            tweet["qt_media_tags"] = quote.get("media_tags") if isinstance(quote, dict) else None
