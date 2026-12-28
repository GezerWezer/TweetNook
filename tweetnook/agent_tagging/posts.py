"""Posts as an agent reads them: their words, their media as numbered items, the post they
quote, the text OCR read where the images alone may not show it, and existing tags their
words name.

An agent pays for every word it reads, once per post and again on every later turn of a
long session, so a view carries only what tagging uses. A quoted post shown earlier in the
batch, or already tagged, is summed up rather than sent again. An agent reads a photo's text
better than OCR does, and a misread name sends its research astray, so OCR text comes only
with media the agent sees too small, too briefly or not at all. Hints use it either way.
"""

from __future__ import annotations

import json
import re
from collections.abc import Collection
from datetime import UTC, datetime
from typing import Any

from tweetnook.config import XDGPaths
from tweetnook.storage import ArchiveStore

from .media import SHEET_FROM, loses_small_text, saved_media_file
from .vocabulary import Vocabulary

MAX_TEXT_CHARS = 1500
MAX_IMAGE_TEXT_CHARS = 1200
MAX_HINTS = 8
_LINK = re.compile(r"\s*https://t\.co/\w+")


class PostReader:
    """Reads the posts of one batch together, so each lookup is one query per batch."""

    def __init__(self, store: ArchiveStore, paths: XDGPaths, vocabulary: Vocabulary):
        self.store = store
        self.paths = paths
        self.vocabulary = vocabulary

    def views(self, tweet_ids: list[str]) -> list[dict[str, Any]]:
        quotes = self.store.tagging_quote_targets(tweet_ids)
        related = list(dict.fromkeys([*tweet_ids, *quotes.values()]))
        objects = self.store.agent_post_objects(related)
        media = self.store.agent_post_media(related)
        saved = self.store.agent_saved_tags(related)
        image_text = self.store.deduped_ocr_texts(related)
        captions = self.store.caption_texts(related)
        views: list[dict[str, Any]] = []
        for index, tweet_id in enumerate(tweet_ids):
            tweet = objects.get(tweet_id)
            if tweet is None:
                views.append({"id": tweet_id, "missing": True})
                continue
            quoted_id = str(
                quotes.get(tweet_id) or _legacy(tweet).get("quoted_status_id_str") or ""
            )
            quoted = objects.get(quoted_id) if quoted_id else None
            view = self._post(tweet, media.get(tweet_id, []), image_text.get(tweet_id, ""))
            view["captions"] = _image_text(captions.get(tweet_id, ""))
            view["kind"] = (
                "quote"
                if quoted
                else "reply"
                if _legacy(tweet).get("in_reply_to_status_id_str")
                else "post"
            )
            hint_text = [view["text"], _image_text(image_text.get(tweet_id, ""))]
            hint_text.extend(
                [view["captions"], *(item.get("alt_text", "") for item in view["media"])]
            )
            view["quoted"] = None
            if quoted is not None:
                shown = quoted_id in tweet_ids[:index]
                tagged = saved.get(quoted_id)
                summary = self._post(
                    quoted, media.get(quoted_id, []), image_text.get(quoted_id, "")
                )
                summary["captions"] = _image_text(captions.get(quoted_id, ""))
                hint_text.extend(
                    [
                        summary["captions"],
                        summary["image_text"],
                        *(item.get("alt_text", "") for item in summary["media"]),
                    ]
                )
                summary.update(shown_above=shown, tagged=tagged)
                if shown or tagged:
                    # Its images are in this batch already, or its result sums it up.
                    summary.update(
                        media=[item for item in summary["media"] if item.get("alt_text")],
                        image_text="",
                    )
                else:
                    hint_text.append(summary["text"])
                view["quoted"] = summary
            view["hints"] = self.hints(" ".join(hint_text))
            views.append(view)
        return views

    def hints(self, text: str) -> dict[str, list[str]]:
        named = self.vocabulary.named_in(text, limit=MAX_HINTS)
        return {
            "named": named,
            "sharing_words": self.vocabulary.sharing_words(text, skip=named, limit=MAX_HINTS),
        }

    def _post(self, tweet: dict[str, Any], media: list[dict[str, Any]], image_text: str):
        return {
            "id": str(tweet["tweet_id"]),
            "date": post_date(tweet.get("created_at_ts")),
            "author": author(tweet),
            "text": body(tweet.get("text")),
            "image_text": _image_text(image_text) if self._needs_ocr(image_text, media) else "",
            "media": [self._media(number, row) for number, row in enumerate(media, start=1)],
        }

    def _needs_ocr(self, image_text: str, media: list[dict[str, Any]]) -> bool:
        """Whether the post has text its images may not show the agent: captions between a
        video's frames, small text on a contact sheet or a shrunken photo, or an image that
        isn't sent (a file no longer saved, a link card's)."""
        if not image_text:
            return False
        if not media or len(media) >= SHEET_FROM:
            return True
        if any((row.get("media_type") or "photo") != "photo" for row in media):
            return True
        paths = [saved_media_file(self.paths, row.get("local_path")) for row in media]
        return any(path is None or loses_small_text(path) for path in paths)

    def _media(self, number: int, row: dict[str, Any]) -> dict[str, Any]:
        kind = row.get("media_type") or "photo"
        item: dict[str, Any] = {"number": number, "type": kind, "media_key": row["media_key"]}
        if row.get("alt_text"):
            item["alt_text"] = row["alt_text"]
        item["file"] = saved_media_file(self.paths, row.get("local_path")) is not None
        if kind != "photo":
            item["still"] = (
                saved_media_file(self.paths, row.get("thumbnail_local_path")) is not None
            )
            item["seconds"] = _seconds(row.get("duration_millis"))
        return item


def media_rows(store: ArchiveStore, tweet_id: str) -> list[dict[str, Any]]:
    """A post's media in the numbering its view gives them."""
    return store.agent_post_media([tweet_id]).get(tweet_id, [])


def post_date(ts: Any) -> str | None:
    return datetime.fromtimestamp(int(ts), UTC).strftime("%Y-%m-%d") if ts else None


def author(tweet: dict[str, Any]) -> str:
    name = tweet.get("author_display_name") or ""
    handle = tweet.get("author_username") or ""
    return f"{name} (@{handle})" if name and handle else name or (f"@{handle}" if handle else "")


def body(text: str | None) -> str:
    return _cap(_LINK.sub("", text or "").strip(), MAX_TEXT_CHARS)


def media_summary(items: Collection[dict[str, Any]]) -> str:
    photos = sum(1 for item in items if (item.get("media_type") or "photo") == "photo")
    others = len(items) - photos
    parts = [f"{photos} photo{'s' * (photos != 1)}"] * bool(photos)
    parts += [f"{others} video{'s' * (others != 1)}"] * bool(others)
    return ", ".join(parts) or "no media"


def _legacy(tweet: dict[str, Any]) -> dict[str, Any]:
    try:
        raw = json.loads(tweet.get("raw_json") or "{}")
    except (TypeError, ValueError):
        return {}
    legacy = raw.get("legacy") if isinstance(raw, dict) else None
    return legacy if isinstance(legacy, dict) else {}


def _seconds(millis: Any) -> int | None:
    try:
        return round(int(millis) / 1000) if millis else None
    except (TypeError, ValueError):
        return None


def _image_text(text: str) -> str:
    return _cap(" ".join(text.split()), MAX_IMAGE_TEXT_CHARS)


def _cap(text: str, limit: int) -> str:
    return text[: limit - 1] + "…" if len(text) > limit else text
