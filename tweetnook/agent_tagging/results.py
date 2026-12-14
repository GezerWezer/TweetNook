"""An agent's result for a post: checked, matched to existing spellings, and reviewed for
what it misses.

Tags arrive as ``{tag, why}`` pairs. Asking for a reason makes the agent weigh each tag
against the rules, but the reason isn't kept: the post and its tags say the same thing.
The checks after saving catch habits seen across many tagging runs, each with a fix the
agent can make by submitting the post again, which replaces it.
"""

from __future__ import annotations

import re
from collections.abc import Collection
from dataclasses import dataclass, field
from typing import Any

from .vocabulary import (
    Vocabulary,
    bracket_mismatches,
    left_out,
    match_key,
    missing_parent_works,
    strip_redundant_bracket,
    tag_words,
)

MAX_TAGS = 12
MAX_TAG_CHARS = 80
MAX_NOTE_CHARS = 500
MAX_DESCRIPTION_CHARS = 1000
MIN_DESCRIPTION_WORDS = 5

_CUE_WORDS = r"(?:meme|format|template|parody|emote|emoticon|trend|story)"
_QUOTE_BEFORE_CUE = re.compile(
    r'(?:["“]([^"”]{3,60})["”]|(?<!\w)\'([^\']{3,60})\'(?!\w))'
    r"\s+(?:\w+\s+)?" + _CUE_WORDS + r"\b",
    re.I,
)
_QUOTE_AFTER_CUE = re.compile(
    r"\b(?:parody|version|redraw|edit|reference)\s+(?:of|to)\s+(?:the\s+)?(?:\w+\s+){0,2}"
    r'(?:["“]([^"”]{3,60})["”]|(?<!\w)\'([^\']{3,60})\'(?!\w))',
    re.I,
)
_CAP_PART = r"(?:[A-Z][A-Za-z0-9'-]*|of|the|to|in|for|a|on|is|and|with|at|from)"
_CAP_BEFORE_CUE = re.compile(
    r"(?<![A-Za-z0-9])([A-Z][A-Za-z0-9'-]*(?:\s+" + _CAP_PART + r"){1,6})\s+" + _CUE_WORDS + r"\b"
)
_SHORTCODE = re.compile(r":([a-z0-9_+-]{3,30}):", re.I)
_LEADING_FILLER = frozenset(
    {
        "a",
        "an",
        "the",
        "this",
        "that",
        "its",
        "his",
        "her",
        "their",
        "my",
        "one",
        "two",
        "three",
        "another",
        "animated",
        "classic",
        "edited",
        "fake",
        "new",
        "old",
        "original",
        "parody",
        "reaction",
        "real",
        "short",
        "viral",
    }
)
_SENTENCE_BREAK = re.compile(r"[.!?]\s+\S")
_STRINGIFIED_TAG = re.compile(r'^\s*\{.*["\']?tag["\']?\s*:', re.S)


class ResultError(ValueError):
    pass


@dataclass
class Result:
    post_id: str
    tags: list[str]
    description: str
    unsure: list[str] = field(default_factory=list)
    sources: list[str] = field(default_factory=list)


def tag_names(value: Any) -> list[str]:
    """Tag names from ``[{tag, why}]`` or plain strings."""
    if value is None:
        return []
    if not isinstance(value, list):
        raise ResultError("tags must be a list of {tag, why}")
    names: list[str] = []
    for item in value:
        if isinstance(item, dict):
            names.append(str(item.get("tag") or ""))
            continue
        raw = str(item)
        if _STRINGIFIED_TAG.match(raw):
            raise ResultError("tags must be {tag, why} objects, not serialized strings")
        names.append(raw)
    return names


def parse_result(item: Any, vocabulary: Vocabulary) -> Result:
    """A result with tags in their existing spellings; new tags keep the agent's."""
    if not isinstance(item, dict):
        raise ResultError("each post must be an object with post_id, tags and description")
    post_id = str(item.get("post_id") or "").strip()
    if not post_id:
        raise ResultError("a post has no post_id")
    names = [
        strip_redundant_bracket(name) for name in clean_list(tag_names(item.get("tags")), "tags")
    ]
    # Matching spellings here saves the agent looking up every name it uses.
    tags = [vocabulary.spelling(name) or name for name in names]
    return Result(
        post_id=post_id,
        tags=clean_list(tags, "tags"),
        description=" ".join(str(item.get("description") or "").split())[:MAX_DESCRIPTION_CHARS],
        unsure=clean_list(item.get("unsure"), "unsure", limit=MAX_NOTE_CHARS),
        sources=clean_list(item.get("sources"), "sources", limit=MAX_NOTE_CHARS),
    )


def clean_list(value: Any, name: str, *, limit: int = MAX_TAG_CHARS) -> list[str]:
    """Up to MAX_TAGS distinct, whitespace-collapsed strings."""
    if value is None:
        return []
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list):
        raise ResultError(f"{name} must be a list of strings")
    cleaned: list[str] = []
    seen: set[str] = set()
    for item in value:
        text = " ".join(str(item).split())[:limit]
        key = match_key(text) or text
        if text and key not in seen:
            seen.add(key)
            cleaned.append(text)
        if len(cleaned) >= MAX_TAGS:
            break
    return cleaned


def warnings(
    result: Result,
    vocabulary: Vocabulary,
    *,
    same_description_as: str | None = None,
    quoted_tags: Collection[str] = (),
    tool: str = "submit",
) -> list[str]:
    """What a saved result misses that the agent can fix by submitting it again."""
    found = []
    retry = "submit it again" if tool == "submit" else f"resubmit it with {tool}"
    if same_description_as:
        found.append(
            f"the description is the same as post {same_description_as}'s; describe each post "
            "on its own."
        )
    elif len(result.description.split()) < MIN_DESCRIPTION_WORDS:
        found.append(
            "the description is too short: say in one sentence what the post is about and why "
            "it was posted."
        )
    # A quote post's description names what it quotes, whose tags the rules keep off it.
    named = [tag for tag in vocabulary.named_in(result.description) if tag not in quoted_tags]
    missed = left_out(named, result.tags)
    if missed:
        found.append(
            f"the description names existing tags you didn't tag: {', '.join(missed)}. If they "
            f"fit, {retry} with them."
        )
    cues = untagged_cue_names(result.description, [*result.tags, *quoted_tags, *missed])
    if cues:
        found.append(
            f"the description names a meme, format or emote you didn't tag ({', '.join(cues)}). "
            "If it's an established name people would search for (skip a post's own caption or "
            f"reaction text), {retry} with it."
        )
    for _tag, parent, work in bracket_mismatches(result.tags):
        found.append(
            f"character bracket ({parent}) doesn't match specific work tag {work}. If the post "
            f"shows {work}'s version, use ({work}), and {retry}."
        )
    for entry, parent in missing_parent_works(result.tags, vocabulary):
        found.append(
            f"{entry!r} is missing its parent series/work tag {parent!r}. If it belongs to that "
            f"series/work, {retry} with {parent!r}."
        )
    if result.unsure and not result.sources:
        # A guess left unresearched usually had an answer a search would have found.
        found.append(
            "unsure lists guesses but no sources. Search for them; tag what a source confirms "
            "and note the source in sources."
        )
    return found


def untagged_cue_names(description: str, covered: Collection[str]) -> list[str]:
    """Names of a meme, format or emote the description calls out that no tag covers.

    Only phrases anchored to a cue count: quoted or capitalized words beside "meme",
    "format", "parody" and the like, or a ``:shortcode:`` emote. An ordinary quoted
    punchline isn't flagged.
    """
    covered_words = [tag_words(tag) for tag in covered if tag_words(tag)]
    found: list[str] = []
    seen: set[str] = set()

    def is_covered(phrase: str) -> bool:
        phrase_words = tag_words(phrase)
        if not phrase_words:
            return True
        phrase_set = set(phrase_words.split())
        for given in [*covered_words, *(tag_words(name) for name in found)]:
            given_set = set(given.split())
            if (
                f" {phrase_words} " in f" {given} "
                or (len(given_set) >= 2 and f" {given} " in f" {phrase_words} ")
                or len(phrase_set & given_set) >= 2
            ):
                return True
        return False

    covered_single = {
        word for given in covered_words for word in given.split() if len(given.split()) == 1
    }

    def is_quote_caption(phrase: str) -> bool:
        words = phrase.split()
        # A single lowercase word ("twin"), multi-sentence quote, or shouted ALL-CAPS caption
        # (3+ words) is almost always quoted post text rather than a searchable format name.
        if len(words) == 1 and phrase.islower():
            return True
        if _SENTENCE_BREAK.search(phrase):
            return True
        alpha = [w for w in words if any(c.isalpha() for c in w)]
        return len(alpha) >= 3 and all(w.isupper() for w in alpha)

    def add(raw: str) -> None:
        phrase = raw.strip().strip("'\"\u2018\u2019\u201c\u201d")
        key = match_key(phrase)
        if phrase and key and key not in seen and not is_covered(phrase):
            seen.add(key)
            found.append(phrase)

    for pattern in (_QUOTE_BEFORE_CUE, _QUOTE_AFTER_CUE):
        for match in pattern.finditer(description):
            raw = (match.group(1) or match.group(2) or "").strip()
            if raw and not is_quote_caption(raw):
                add(raw)
    for match in _CAP_BEFORE_CUE.finditer(description):
        parts = match.group(1).strip().split()
        while parts and parts[0].casefold() in _LEADING_FILLER:
            parts.pop(0)
        # Skip capitalized phrases whose only extra words are an already-tagged work name
        # ("Two Work meme", "Work HUD meme") or a single capitalized sentence starter.
        novel_caps = [
            part
            for part in parts
            if part[0].isupper()
            and part.casefold() not in _LEADING_FILLER
            and tag_words(part) not in covered_single
        ]
        if len(novel_caps) >= 2:
            add(" ".join(parts))
    for match in _SHORTCODE.finditer(description):
        add(match.group(1))
    return found
