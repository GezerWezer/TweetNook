"""The backfill pass: existing tags that a tagged post's own words name but it doesn't carry.

A tag coined late, or settled by a cleanup, fits posts tagged before it existed. Matching is
loose on purpose (a whole name, two of its distinctive words, a character's name in the
description, or a rare word from a tag used within the same few weeks), so the agent
decides each suggestion with the post in front of it. A decision, adding the tag or not, is
recorded, so a suggestion isn't offered twice.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

from tweetnook.storage import ArchiveStore
from tweetnook.storage.ocr import ocr_post_texts

from .posts import body, media_summary
from .results import ResultError, tag_names
from .vocabulary import (
    STOP_WORDS,
    Vocabulary,
    base_name,
    distinctive_words,
    left_out,
    match_key,
    tag_words,
)

PAGE_SIZE = 30
BURST_DAYS = 14
_DAY = 24 * 3600
_CHUNK = 200


@dataclass
class _Index:
    """What the matchers need from the vocabulary, built once per request."""

    vocabulary: Vocabulary
    # "Name (Work)" tags whose name is one capitalized word: (tag, name, name's words).
    characters: list[tuple[str, str, str]]
    # Two-word tags on two or more posts with a long word no other tag has.
    burst_words: list[tuple[str, frozenset[str]]]
    burst_dates: dict[str, list[int]]

    @classmethod
    def build(cls, store: ArchiveStore, vocabulary: Vocabulary) -> _Index:
        characters = []
        for tag, _count in vocabulary.tags:
            name = base_name(tag).strip()
            name_words = tag_words(tag)
            if (
                " (" in tag
                and name[:1].isupper()
                and len(name_words.split()) == 1
                and len(name_words) >= 4
                and name_words not in STOP_WORDS
            ):
                characters.append((tag, name, name_words))
        spread: dict[str, int] = {}
        named = [(tag, count, distinctive_words(base_name(tag))) for tag, count in vocabulary.tags]
        for _tag, _count, tag_word_set in named:
            for word in tag_word_set:
                spread[word] = spread.get(word, 0) + 1
        burst_words = []
        for tag, count, tag_word_set in named:
            unique = frozenset(w for w in tag_word_set if len(w) >= 6 and spread[w] == 1)
            if count >= 2 and len(tag_words(tag).split()) == 2 and unique:
                burst_words.append((tag, unique))
        wanted = {match_key(tag) for tag, _words in burst_words}
        burst_dates: dict[str, list[int]] = {}
        if wanted:
            for tag, ts in store.agent_tag_dates():
                key = match_key(tag)
                if key in wanted:
                    burst_dates.setdefault(key, []).append(ts)
        return cls(vocabulary, characters, burst_words, burst_dates)

    def names(self, words: str, description: str, ts: int | None, carried: list[str]):
        """Existing tags the words suggest that ``carried`` (the post's own and its quoted
        post's tags) doesn't cover."""
        names = left_out(self.vocabulary.named_in(words), carried)
        seen = {match_key(tag) for tag in [*carried, *names]}
        carried_words = [f" {tag_words(tag)} " for tag in carried]
        carried_distinct = set().union(*(distinctive_words(base_name(t)) for t in carried))
        post_words = distinctive_words(words)

        def covered(tag: str, needle: str | None = None) -> bool:
            needle = needle if needle is not None else tag_words(tag)
            return match_key(tag) in seen or any(f" {needle} " in g for g in carried_words)

        for tag, tag_word_set in self.vocabulary.multi_word_tags().items():
            overlap = tag_word_set & post_words
            # A matched word the carried tags don't explain, so "Series 1" doesn't suggest
            # "Series 2".
            if len(overlap) >= 2 and overlap - carried_distinct and not covered(tag):
                seen.add(match_key(tag))
                names.append(tag)
        for tag, name, name_words in self.characters:
            if not covered(tag, name_words) and re.search(
                rf"(?<![^\W_]){re.escape(name)}(?![^\W_])", description
            ):
                seen.add(match_key(tag))
                names.append(tag)
        if ts:
            window = BURST_DAYS * _DAY
            for tag, unique in self.burst_words:
                dates = self.burst_dates.get(match_key(tag), ())
                if (
                    unique & post_words
                    and not covered(tag)
                    and any(abs(ts - other) <= window for other in dates)
                ):
                    seen.add(match_key(tag))
                    names.append(tag)
        return names


def backfill_page(
    store: ArchiveStore, vocabulary: Vocabulary, after: int = 0, limit: int = PAGE_SIZE
) -> tuple[list[dict[str, Any]], int | None]:
    """Tagged posts after ``after`` with suggestions, and the cursor for the next page (None
    when the scan reached the end)."""
    index = _Index.build(store, vocabulary)
    reviewed = store.agent_backfill_reviewed()
    found: list[dict[str, Any]] = []

    def fill(ids: list[str]) -> int | None:
        """Adds the posts' suggestions; the last post's ID once the page is full."""
        for item in _suggestions(store, index, ids, reviewed):
            found.append(item)
            if len(found) >= limit:
                return int(item["post_id"])
        return None

    chunk: list[str] = []
    for record in store.agent_tagged_posts(after):
        chunk.append(record["tweet_id"])
        if len(chunk) >= _CHUNK:
            cursor = fill(chunk)
            if cursor is not None:
                return found, cursor
            chunk = []
    return found, fill(chunk)


def add_tags(store: ArchiveStore, vocabulary: Vocabulary, posts: list[Any]) -> dict[str, Any]:
    """Add existing tags to tagged posts. Each post's suggestions count as decided, the ones
    added and the ones left off, so a page answered with no tags isn't offered again."""
    ids = [_post_id(item) for item in posts]
    records = store.agent_tagging_records(ids)
    decided = [tweet_id for tweet_id in ids if (records.get(tweet_id) or {}).get("state") == "done"]
    suggested = suggestions_for(store, vocabulary, decided)
    added = 0
    problems: list[str] = []
    reviewed: list[tuple[str, str]] = []
    with store.transaction():
        for item, tweet_id in zip(posts, ids, strict=True):
            if tweet_id not in decided:
                problems.append(f"Post {tweet_id!r}: not tagged by a tagger yet")
                continue
            try:
                names = tag_names(item.get("tags") if isinstance(item, dict) else None)
            except ResultError as exc:
                problems.append(f"Post {tweet_id}: {exc}")
                continue
            spellings = []
            for name in names:
                spelling = vocabulary.spelling(name)
                if spelling is None:
                    problems.append(f"Post {tweet_id}: {name!r} is not an existing tag")
                else:
                    spellings.append(spelling)
            added += len(store.add_post_tags(tweet_id, spellings))
            keys = {match_key(name) for name in [*suggested.get(tweet_id, []), *spellings]}
            reviewed.extend((tweet_id, key) for key in keys)
        store.agent_mark_backfill_reviewed(reviewed)
    return {"posts": len(decided), "added": added, "problems": problems}


def suggestions_for(
    store: ArchiveStore, vocabulary: Vocabulary, tweet_ids: list[str]
) -> dict[str, list[str]]:
    """The suggestions each of these posts has now, reviewed or not."""
    index = _Index.build(store, vocabulary)
    return {item["post_id"]: item["names"] for item in _suggestions(store, index, tweet_ids, set())}


def _suggestions(
    store: ArchiveStore, index: _Index, ids: list[str], reviewed: set[tuple[str, str]]
) -> Iterator[dict[str, Any]]:
    if not ids:
        return
    quotes = store.tagging_quote_targets(ids)
    saved = store.saved_tags([*ids, *quotes.values()])
    objects = store.agent_post_objects(ids)
    media = store.agent_post_media(ids)
    image_text = ocr_post_texts(store.db_path, ids)
    for tweet_id in ids:
        tweet = objects.get(tweet_id)
        if tweet is None:
            continue
        own = saved.get(tweet_id) or {"tags": [], "description": None}
        description = own["description"] or ""
        text = " ".join((tweet.get("text") or "").split())
        carried = [*own["tags"], *((saved.get(quotes.get(tweet_id, "")) or {}).get("tags") or [])]
        names = [
            name
            for name in index.names(
                " ".join([text, image_text.get(tweet_id, ""), description]),
                description,
                tweet.get("created_at_ts"),
                carried,
            )
            if (tweet_id, match_key(name)) not in reviewed
        ]
        if names:
            yield {
                "post_id": tweet_id,
                "text": body(text)[:300],
                "media": media_summary(media.get(tweet_id, [])),
                "description": own["description"],
                "tags": own["tags"],
                "names": names,
            }


def _post_id(item: Any) -> str:
    return str(item.get("post_id") or "").strip() if isinstance(item, dict) else ""
