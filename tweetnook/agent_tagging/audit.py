"""The audit pass: a second look at tagged posts whose results look under-researched.

A tagging pass decides in one turn whether a post needs web research, so a borderline post
often stops at broad tags where a search would have found the specific meme, event or
reference. Once tagging has run, the audit hands out the
posts that show the signs: a guess left unresolved, no tags at all, or only the archive's
broadest tags on a post with image text, video or a description that names a format, all
without a source.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from typing import Any

from tweetnook.storage import ArchiveStore

from .vocabulary import Vocabulary, bracket_mismatches, match_key, missing_parent_works, tag_words

# A tag is broad when it is among the most used and on at least a share of tagged posts,
# so an audit takes a similar share of a small or a large archive.
BROAD_TAGS = 30
BROAD_SHARE = 65
MIN_BROAD_COUNT = 3
# A media-less quote this short is a reaction, which the rules leave untagged.
MAX_REACTION_WORDS = 15
_CHUNK = 200

_FORMAT_CUE = re.compile(
    r"\b(meme|parody|edit|edited|format|template|emote|emoticon|reaction|redraw|"
    r"reference|clip|skit|screenshot)\b",
    re.I,
)
# Narrower cues that signal a named format even when the worker researched a character or work.
_MEME_CUE = re.compile(r"\b(meme|parody|format|template|redraw)\b", re.I)


def audit_candidates(
    store: ArchiveStore, vocabulary: Vocabulary, skip: set[str]
) -> Iterator[tuple[str, str]]:
    """(post, why it is flagged) for tagged posts not audited yet, oldest first, so a batch
    shares nearby tags."""
    broad_min = max(MIN_BROAD_COUNT, store.agent_tagged_count() // BROAD_SHARE)
    broad = {match_key(tag) for tag, count in vocabulary.tags[:BROAD_TAGS] if count >= broad_min}
    audited = store.agent_audited()
    chunk: list[dict[str, Any]] = []
    for record in store.agent_tagged_posts():
        if record["tweet_id"] in audited or record["tweet_id"] in skip:
            continue
        chunk.append(record)
        if len(chunk) >= _CHUNK:
            yield from _flagged(store, chunk, broad, vocabulary)
            chunk = []
    if chunk:
        yield from _flagged(store, chunk, broad, vocabulary)


def _flagged(
    store: ArchiveStore, records: list[dict[str, Any]], broad: set[str], vocabulary: Vocabulary
) -> Iterator[tuple[str, str]]:
    ids = [record["tweet_id"] for record in records]
    quotes = store.tagging_quote_targets(ids)
    saved = store.agent_saved_tags([*ids, *quotes.values()])
    objects = store.agent_post_objects(ids)
    media = store.agent_post_media(ids)
    image_text = store.deduped_ocr_texts(ids)
    captions = store.caption_texts(ids)
    for record in records:
        tweet_id = record["tweet_id"]
        if tweet_id not in objects:
            continue
        reason = _reason(
            record,
            saved=saved.get(tweet_id) or {"tags": [], "description": None},
            quoted_tags=(saved.get(quotes.get(tweet_id, "")) or {}).get("tags") or [],
            text=objects[tweet_id].get("text") or "",
            media=media.get(tweet_id, []),
            has_image_text=bool(
                image_text.get(tweet_id)
                or captions.get(tweet_id)
                or any(m.get("alt_text") for m in media.get(tweet_id, []))
            ),
            broad=broad,
            vocabulary=vocabulary,
        )
        if reason:
            yield tweet_id, reason


def _only_work_and_characters(tags: list[str]) -> bool:
    """True when every tag is a bracketed entry ("Name (Work)"), one of those works, or a
    parent series prefix of one, so no independent meme, format or topic tag was saved beside
    them."""
    bracket_works = [tag.split(" (", 1)[1].rstrip(")") for tag in tags if " (" in tag]
    if not bracket_works:
        return False
    work_keys = {match_key(work) for work in bracket_works}
    work_words = [tag_words(work) for work in bracket_works if tag_words(work)]

    def is_work(tag: str) -> bool:
        if " (" in tag or match_key(tag) in work_keys:
            return True
        words = tag_words(tag)
        return bool(words) and any(
            ww.startswith(f"{words} ") or words.startswith(f"{ww} ") for ww in work_words
        )

    return all(is_work(tag) for tag in tags)


def _reason(
    record: dict[str, Any],
    *,
    saved: dict[str, Any],
    quoted_tags: list[str],
    text: str,
    media: list[dict[str, Any]],
    has_image_text: bool,
    broad: set[str],
    vocabulary: Vocabulary,
) -> str | None:
    if record["unsure"]:
        return "unresolved guess in unsure"
    tags = saved["tags"]
    description = saved.get("description") or ""
    if mismatches := bracket_mismatches(tags):
        _tag, parent, work = mismatches[0]
        return (
            f"character bracket ({parent}) doesn't match specific work tag {work} — if the post "
            f"shows {work}'s version, use ({work}) (and add {parent} only if it's the parent "
            "series, not a publisher)"
        )
    if missing_parents := missing_parent_works(tags, vocabulary):
        entry, parent = missing_parents[0]
        return f"entry tag {entry!r} is missing its parent series/work tag {parent!r}"
    if record["sources"]:
        if _only_work_and_characters(tags) and _MEME_CUE.search(description):
            return "description names a meme or format, but only works and characters are tagged"
        return None
    has_video = any((row.get("media_type") or "photo") != "photo" for row in media)
    if not tags:
        if quoted_tags and not media and len(text.split()) <= MAX_REACTION_WORDS:
            return None
        return "no tags and no web research"
    if (
        len(tags) <= 2
        and all(match_key(tag) in broad for tag in tags)
        and (has_image_text or has_video or _FORMAT_CUE.search(description))
    ):
        return "only broad tags on a post with image text, video or a format named, unresearched"
    if _only_work_and_characters(tags) and _MEME_CUE.search(description):
        return "description names a meme or format, but only works and characters are tagged"
    if len(tags) == 1 and media and (has_image_text or has_video):
        return "a single tag on a post with image text or video, unresearched"
    return None
