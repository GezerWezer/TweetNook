"""A saved conversation as the thread endpoint returns it: parents, the post and its replies."""

from __future__ import annotations

import html
import re
import unicodedata
from collections.abc import Collection
from typing import Any

from tweetnook.core.media_metadata import aspect_ratio_for_media
from tweetnook.storage.common import position_order
from tweetnook.web.availability import annotate_web_tweets, media_payload, missing_web_tweet
from tweetnook.web.post_model import post_model

PARENT_LIMIT = 50
# Direct replies that only @mention someone else move behind "Show other
# replies" unless they have at least this many likes.
OTHER_REPLY_LIKE_THRESHOLD = 5
_MENTION_RE = re.compile(r"(?<![\w@])@(\w{1,15})", re.ASCII)
_LEADING_MENTIONS_RE = re.compile(r"^(?:\s*@\w{1,15})+\s*", re.ASCII)


def _reply_body(legacy: dict) -> str:
    """The text a reply shows, without the automatic leading @mentions."""
    text = legacy.get("full_text")
    if not isinstance(text, str):
        return ""
    bounds = legacy.get("display_text_range")
    if (
        isinstance(bounds, list)
        and len(bounds) == 2
        and all(isinstance(value, int) for value in bounds)
        and 0 <= bounds[0] <= bounds[1] <= len(text)
    ):
        body = text[bounds[0] : bounds[1]]
    else:
        body = _LEADING_MENTIONS_RE.sub("", text)
    return html.unescape(body)


def _is_mention_only_reply(tweet: dict, op_username: str | None) -> bool:
    """True for a low-like reply whose text only @mentions accounts other than OP."""
    raw = tweet.get("raw_json")
    raw = raw if isinstance(raw, dict) else {}
    legacy = raw.get("legacy")
    if not isinstance(legacy, dict) or tweet.get("media"):
        return False
    try:
        likes = int(legacy.get("favorite_count") or 0)
    except (TypeError, ValueError):
        likes = 0
    if likes >= OTHER_REPLY_LIKE_THRESHOLD:
        return False
    entities = legacy.get("entities") or {}
    if (
        any(entities.get(key) for key in ("media", "urls", "hashtags", "symbols"))
        or (legacy.get("extended_entities") or {}).get("media")
        or legacy.get("is_quote_status")
        or legacy.get("quoted_status_id_str")
        or legacy.get("retweeted_status_id_str")
        or any(raw.get(key) for key in ("quoted_status_result", "card", "note_tweet", "article"))
    ):
        return False
    body = _reply_body(legacy)
    mentions = {name.lower() for name in _MENTION_RE.findall(body)}
    remainder = _MENTION_RE.sub("", body)
    if not mentions or any(
        not ch.isspace() and unicodedata.category(ch)[0] not in "PZ" for ch in remainder
    ):
        return False
    ignored = {(tweet.get("author") or {}).get("username") or "", op_username or ""}
    return bool(mentions - {name.lower() for name in ignored})


def is_other_reply(child: dict, descendants: list, op_username: str | None) -> bool:
    """Hide a mention-only branch unless any tweet in it is saved to the archive."""
    if child.get("memberships") or any(reply.get("memberships") for reply, _, _ in descendants):
        return False
    return _is_mention_only_reply(child, op_username)


def _conversation_author(main: dict, parents: list[dict], formatted: dict) -> str | None:
    raw = main.get("raw_json")
    legacy = raw.get("legacy") if isinstance(raw, dict) else None
    root_id = legacy.get("conversation_id_str") if isinstance(legacy, dict) else None
    root = formatted.get(root_id) if root_id else None
    root = root or (parents[0] if parents else main)
    return (root.get("author") or {}).get("username")


def _branches(relations: list[dict], roots: Collection[str]) -> list[dict]:
    """The tree's relations for these direct replies and everything under them."""
    kept = set(roots)
    branches = []
    # Nearest levels come first, so a reply's parent is always seen before it.
    for relation in relations:
        if relation["tweet_id"] in kept or (
            relation["depth"] > 1 and relation["target_tweet_id"] in kept
        ):
            kept.add(relation["tweet_id"])
            branches.append(relation)
    return branches


def conversation_payload(
    store: Any,
    tweet_id: str,
    *,
    reply_limit: int | None = None,
    only_replies: Collection[str] | None = None,
) -> dict[str, Any] | None:
    """The post with its saved parents and reply tree, or None when the archive lacks it.

    ``only_replies`` leaves out every direct reply but these, for adding them to a
    conversation already on screen.
    """
    ancestor_ids = store.ancestor_chain(tweet_id, limit=PARENT_LIMIT + 1)
    parents_truncated = len(ancestor_ids) > PARENT_LIMIT
    ancestor_ids = ancestor_ids[:PARENT_LIMIT]
    related_ids = {tweet_id, *ancestor_ids}

    descendant_relations, reply_tree_truncated = store.reply_subtree(tweet_id, limit=reply_limit)
    if only_replies is not None:
        descendant_relations = _branches(descendant_relations, only_replies)
    all_relations = descendant_relations
    for relation in descendant_relations:
        related_ids.add(relation["tweet_id"])
        related_ids.add(relation["target_tweet_id"])

    observations = store.thread_observations(related_ids)
    objs, media = observations.objects, observations.media
    col_rows, tags_dict = observations.memberships, observations.tags

    memberships_by_id: dict[str, list[dict]] = {}
    membership_by_id = {}
    for c in col_rows:
        memberships_by_id.setdefault(c["tweet_id"], []).append(
            {
                "type": c["collection_type"],
                "folder_id": c.get("folder_id") or None,
                "added_at": c.get("added_at"),
                "synced_at": c.get("synced_at"),
            }
        )
        membership_by_id.setdefault(c["tweet_id"], c)

    media_by_tweet_id = {}
    for row in sorted(media, key=position_order):
        if row.get("tweet_id"):
            media_by_tweet_id.setdefault(row["tweet_id"], []).append(row)

    # Payloads stay text until annotation, which parses only the copy each post shows.
    # Video and GIF geometry is read from that parse afterwards.
    playable: list[tuple[str, dict, dict]] = []

    def thread_tweet(tid: str, row: dict) -> dict:
        tweet_media = []
        for item in media_by_tweet_id.get(tid, []):
            tweet_media.append(media_payload(item))
            if item.get("media_type") in {"video", "animated_gif"}:
                playable.append((tid, tweet_media[-1], item))
        return {
            "tweet_id": tid,
            "text": row.get("text") or "",
            "memberships": memberships_by_id.get(tid, []),
            "author": {
                "id": row.get("author_id"),
                "username": row.get("author_username"),
                "display_name": row.get("author_display_name"),
            },
            "created_at": row.get("created_at"),
            "synced_at": row.get("synced_at"),
            "media": tweet_media,
            "raw_json": row.get("raw_json") or None,
            "tags": tags_dict.get(tid),
        }

    formatted = {}
    for obj in objs:
        tid = obj["tweet_id"]
        formatted[tid] = thread_tweet(tid, obj)
    for tid, membership in membership_by_id.items():
        if tid in formatted:
            continue
        formatted[tid] = thread_tweet(tid, membership)

    known_relation_ids = set(ancestor_ids) | {
        value
        for relation in all_relations
        for value in (relation.get("tweet_id"), relation.get("target_tweet_id"))
        if value
    }
    if ancestor_ids:
        known_relation_ids.add(tweet_id)
    for tid in related_ids:
        if tid not in formatted and tid in known_relation_ids:
            formatted[tid] = missing_web_tweet(tid)

    if tweet_id not in formatted:
        return None

    annotate_web_tweets(store, list(formatted.values()))
    for tid, payload, item in playable:
        aspect_ratio = aspect_ratio_for_media(
            formatted[tid].get("raw_json"), item.get("position"), item.get("media_type")
        )
        if aspect_ratio is not None:
            payload["aspect_ratio"] = aspect_ratio

    main_tweet = formatted[tweet_id]
    parents = [formatted[parent_id] for parent_id in ancestor_ids if parent_id in formatted]

    # The tree holds each reply once, under one parent.
    replies_by_parent: dict[str, list[dict]] = {}
    for relation in descendant_relations:
        replies_by_parent.setdefault(relation["target_tweet_id"], []).append(relation)

    def nested_replies(child_id: str) -> list[tuple[dict, int, str]]:
        """A reply's descendants, depth-first, as (post, depth, parent id). Collected in a
        loop, because a chain of replies can run deeper than Python's recursion limit."""
        nested: list[tuple[dict, int, str]] = []
        waiting = replies_by_parent.get(child_id, [])[::-1]
        while waiting:
            relation = waiting.pop()
            nested_id = relation["tweet_id"]
            nested.append((formatted[nested_id], relation["depth"], relation["target_tweet_id"]))
            waiting.extend(reversed(replies_by_parent.get(nested_id, [])))
        return nested

    replies = [
        (formatted[relation["tweet_id"]], nested_replies(relation["tweet_id"]))
        for relation in replies_by_parent.get(tweet_id, [])
    ]

    parents.sort(key=lambda x: x["created_at"] or "")

    def get_likes(t):
        raw = t.get("raw_json", {}) or {}
        return int(raw.get("legacy", {}).get("favorite_count", 0))

    replies.sort(key=lambda reply: (len(reply[1]) > 0, get_likes(reply[0])), reverse=True)
    op_username = _conversation_author(main_tweet, parents, formatted)

    def reply_payload(child: dict, descendants: list[tuple[dict, int, str]]) -> dict:
        return {
            "tweet": post_model(child),
            "collapsed": is_other_reply(child, descendants, op_username),
            "descendants": [
                {"tweet": post_model(reply), "depth": depth, "parent_tweet_id": parent_id}
                for reply, depth, parent_id in descendants
            ],
        }

    return {
        "main": post_model(main_tweet),
        "saved_quote_count": store.quote_count(tweet_id),
        "parents": [post_model(tweet) for tweet in parents],
        "replies": [reply_payload(*reply) for reply in replies],
        "parents_truncated": parents_truncated,
        "reply_tree_truncated": reply_tree_truncated,
    }
