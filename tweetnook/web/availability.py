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


def _direct_tombstone(raw: dict[str, Any] | None) -> dict[str, Any] | None:
    if not raw:
        return None
    typename = raw.get("__typename") or raw.get("__typename__")
    if typename in TOMBSTONE_TYPENAMES or raw.get("__tombstone__") is True:
        return raw
    return None


def _fallback_unavailable_reason(tweet: dict[str, Any]) -> str | None:
    raw = _json_dict(tweet.get("raw_json"))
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
    raw = _json_dict(tweet.get("raw_json")) or {}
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
        "raw_json": _json_dict(row.get("raw_json")),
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
    return not bool(tweet.get("text") or tweet.get("raw_json"))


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
            tweet["media"] = raw_media_payloads(_json_dict(tweet.get("raw_json")))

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
    tweets whose note has a history (``note_history``), which its history button opens.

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
            raw = _json_dict(tweet.get("raw_json"))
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
        raw = _json_dict(tweet.get("raw_json"))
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
                media_source_raw = _json_dict((target_object or {}).get("raw_json"))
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


# The raw tweet fields the Web UI reads, by shape. Everything else in a stored
# GraphQL tweet (full user profiles, media variants, entity indices, edit history,
# and duplicate embedded quotes) is dropped from list and thread responses; the
# full document stays available from the raw endpoint for "Copy raw".
_USER_FIELDS = ("name", "screen_name", "id_str", "description", "followers_count", "friends_count")
_LEGACY_FIELDS = (
    "full_text",
    "display_text_range",
    "created_at",
    "in_reply_to_status_id_str",
    "in_reply_to_screen_name",
    "reply_count",
    "retweet_count",
    "quote_count",
    "favorite_count",
    "bookmark_count",
    "quoted_status_permalink",
)
_TWEET_FIELDS = (
    "__typename",
    "__typename__",
    "__tombstone__",
    "rest_id",
    "id_str",
    "text",
    "full_text",
    "created_at",
    "in_reply_to_screen_name",
    "synced_at",
    "tombstone",
    "card",
    "birdwatch_pivot",
)
_NESTED_TWEETS = ("quoted_status", "retweeted_status", "raw_json", "tweet")


def _pick(value: Any, fields: tuple[str, ...]) -> dict[str, Any]:
    return {key: value[key] for key in fields if key in value} if isinstance(value, dict) else {}


def _urls(items: Any, fields: tuple[str, ...]) -> list[Any]:
    return [_pick(item, fields) for item in items] if isinstance(items, list) else items


_URL_FIELDS = ("url", "expanded_url", "display_url")


def _note_urls(raw: dict[str, Any]) -> list[Any]:
    note = ((raw.get("note_tweet") or {}).get("note_tweet_results") or {}).get("result")
    entity_set = note.get("entity_set") if isinstance(note, dict) else None
    urls = entity_set.get("urls") if isinstance(entity_set, dict) else None
    return [item for item in urls if isinstance(item, dict)] if isinstance(urls, list) else []


def slim_raw_tweet(raw: Any) -> Any:
    """Keep only the raw tweet fields the Web UI renders, preserving their shape."""
    if not isinstance(raw, dict):
        return raw
    slim = _pick(raw, _TWEET_FIELDS)
    expandable = _pick(raw.get("note_tweet"), ("is_expandable",))
    if expandable:
        slim["note_tweet"] = expandable
    views = raw.get("views")
    if isinstance(views, dict) and "count" in views:
        slim["views"] = {"count": views["count"]}
    if isinstance(raw.get("user"), dict):
        slim["user"] = _pick(raw["user"], _USER_FIELDS)
    user = ((raw.get("core") or {}).get("user_results") or {}).get("result")
    if isinstance(user, dict):
        slim_user = _pick(user, ("rest_id",))
        if isinstance(user.get("legacy"), dict):
            slim_user["legacy"] = _pick(user["legacy"], _USER_FIELDS)
        if isinstance(user.get("core"), dict):
            slim_user["core"] = _pick(user["core"], ("name", "screen_name"))
        slim["core"] = {"user_results": {"result": slim_user}}
    legacy = raw.get("legacy")
    if isinstance(legacy, dict):
        slim_legacy = _pick(legacy, _LEGACY_FIELDS)
        entities = legacy.get("entities")
        if isinstance(entities, dict):
            slim_legacy["entities"] = {
                key: _urls(entities[key], fields)
                for key, fields in (
                    ("urls", _URL_FIELDS),
                    ("media", ("url",)),
                    ("user_mentions", ("screen_name", "indices")),
                )
                if key in entities
            }
        # Note tweets render their full text, whose links past the legacy cutoff
        # only appear in the note's own entity set.
        if note_urls := _note_urls(raw):
            urls = slim_legacy.setdefault("entities", {}).setdefault("urls", [])
            if isinstance(urls, list):
                known = {item.get("url") for item in urls if isinstance(item, dict)}
                urls.extend(
                    _pick(item, _URL_FIELDS) for item in note_urls if item.get("url") not in known
                )
        extended = legacy.get("extended_entities")
        if isinstance(extended, dict) and "media" in extended:
            slim_legacy["extended_entities"] = {"media": _urls(extended["media"], ("url",))}
        retweeted = legacy.get("retweeted_status_result")
        if isinstance(retweeted, dict):
            slim_legacy["retweeted_status_result"] = {
                "result": slim_raw_tweet(retweeted.get("result"))
            }
        slim["legacy"] = slim_legacy
    quoted = raw.get("quoted_status_result")
    if isinstance(quoted, dict):
        slim["quoted_status_result"] = {"result": slim_raw_tweet(quoted.get("result"))}
    for key in _NESTED_TWEETS:
        if key in raw:
            slim[key] = slim_raw_tweet(raw[key])
    return slim


# What a card, the lightbox and the players read from a media item. Variants,
# checksums, byte sizes, content types and download times are not shown.
_MEDIA_FIELDS = (
    "media_key",
    "media_id",
    "type",
    "source",
    "url",
    "thumbnail_url",
    "width",
    "height",
    "duration_millis",
    "aspect_ratio",
    "alt_text",
)
_DOWNLOAD_FIELDS = ("local_path", "thumbnail_local_path")
# The link card and poll fields the card renderer reads.
_CARD_BINDINGS = frozenset(
    {
        "title",
        "description",
        "vanity_url",
        "card_url",
        "counts_are_final",
        *(f"choice{i}_{part}" for i in range(1, 5) for part in ("label", "count")),
        "thumbnail_image_original",
        "summary_photo_image_original",
        "thumbnail_image_x_large",
        "thumbnail_image_large",
        "thumbnail_image",
        "photo_image_full_size",
        "summary_photo_image",
    }
)
# A list card shows an article's title and an excerpt; the article view fetches the
# post, which carries the full body.
_ARTICLE_EXCERPT_CHARS = 600


def _slim_media(items: Any) -> Any:
    if not isinstance(items, list):
        return items
    slim = []
    for item in items:
        if not isinstance(item, dict):
            slim.append(item)
            continue
        picked = _pick(item, _MEDIA_FIELDS)
        if isinstance(item.get("download"), dict):
            picked["download"] = _pick(item["download"], _DOWNLOAD_FIELDS)
        slim.append(picked)
    return slim


def _slim_bindings(bindings: Any) -> Any:
    if isinstance(bindings, list):
        return [
            item
            for item in bindings
            if not isinstance(item, dict) or item.get("key") in _CARD_BINDINGS
        ]
    if isinstance(bindings, dict):
        return {key: value for key, value in bindings.items() if key in _CARD_BINDINGS}
    return bindings


def _slim_card(card: Any) -> Any:
    if not isinstance(card, dict):
        return card
    slim = _pick(card, ("name", "url"))
    if "binding_values" in card:
        slim["binding_values"] = _slim_bindings(card["binding_values"])
    legacy = card.get("legacy")
    if isinstance(legacy, dict):
        slim_legacy = _pick(legacy, ("name", "url"))
        if "binding_values" in legacy:
            slim_legacy["binding_values"] = _slim_bindings(legacy["binding_values"])
        slim["legacy"] = slim_legacy
    return slim


def _slim_card_tree(raw: Any) -> None:
    """Prune card bindings in a slimmed raw tweet and its nested tweets."""
    if not isinstance(raw, dict):
        return
    if "card" in raw:
        raw["card"] = _slim_card(raw["card"])
    for key in _NESTED_TWEETS:
        _slim_card_tree(raw.get(key))
    for key in ("quoted_status_result",):
        _slim_card_tree((raw.get(key) or {}).get("result"))
    legacy = raw.get("legacy")
    if isinstance(legacy, dict):
        _slim_card_tree((legacy.get("retweeted_status_result") or {}).get("result"))


def _slim_article(article: Any) -> None:
    if not isinstance(article, dict):
        return
    article["media"] = _slim_media(article.get("media"))
    text = article.get("content_text")
    has_state = article.pop("content_state", None) is not None
    if isinstance(text, str) and len(text) > _ARTICLE_EXCERPT_CHARS:
        article["content_text"] = text[:_ARTICLE_EXCERPT_CHARS]
        article["content_preview"] = True
    elif has_state:
        article["content_preview"] = True


def slim_web_tweets(tweets: Any, *, list_cards: bool = False) -> None:
    """Prune annotated tweets and their quote/retweet attachments in place.

    Raw JSON keeps the fields the Web UI renders; media keeps what cards and players
    read. List cards also drop full article bodies, which only the post view shows.
    """
    for tweet in tweets:
        if not isinstance(tweet, dict):
            continue
        tweet["raw_json"] = slim_raw_tweet(tweet.get("raw_json"))
        _slim_card_tree(tweet["raw_json"])
        tweet.pop("urls", None)
        for key in ("media", "qt_media", "card_media"):
            if key in tweet:
                tweet[key] = _slim_media(tweet[key])
        if list_cards and "article" in tweet:
            _slim_article(tweet["article"])
        slim_web_tweets(
            (
                attached
                for field in ("quoted_tweet", "retweeted_tweet")
                if isinstance(attached := tweet.get(field), dict)
            ),
            list_cards=list_cards,
        )
