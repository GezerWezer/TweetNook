"""The archive's tags as an agent's results are matched against them.

Agents write tag names freehand, so a name is matched to an existing tag loosely: case,
spaces and punctuation don't count, and a spelling a cleanup retired comes back as the tag
it became. The same vocabulary finds existing tags that a post's words name, as hints while
tagging and as candidates for backfill.
"""

from __future__ import annotations

import re
from collections.abc import Collection, Iterable
from dataclasses import dataclass, field

from tweetnook.storage import ArchiveStore

_WORD = re.compile(r"[^\W_]+")
_NOT_WORD = re.compile(r"[\W_]")
# A numbered series entry ("Series 3", "Series 5 Royal", "Left 4 Dead 2"); greedy base finds
# the rightmost entry number so titles with internal digits stay intact.
_NUMBERED_ENTRY = re.compile(
    r"^(?P<base>.+)\s+(?P<num>0|[1-9]|1[0-5]|II|III|IV|V|VI|VII|VIII|IX|X)"
    r"(?:\s+(?P<subtitle>[A-Z][A-Za-z0-9'&-]*))?$"
)
# A bracket that only names the tag's form, which a multi-word name doesn't need.
_FORM_BRACKETS = frozenset({"meme", "format", "template"})
# A tag whose name is shorter than this matches too many ordinary words to hint at.
MIN_HINT_CHARS = 4
# A word in more tag names than this (a series name, "game") doesn't single one out.
COMMON_WORD_TAGS = 10
# Function words, and everyday words too common in posts or descriptions to tie one to a name
# on their own.
STOP_WORDS = frozenset(
    "a about actually after again all also always an and another any are around as at away "
    "back be because been before being best better between big both but by call came can come "
    "could day did do does doing done down each even every everyone everything find first for "
    "found from game games gave get give goes going good got great had has have her here him "
    "his hit how in into is it its just keep know last let like little long look made make man "
    "many may maybe might more most much must never new next night not nothing now off old on "
    "one only or other our out over own people put quit real really right said same say says "
    "see she should show showing shows since some someone something soon still stop such take "
    "than that the their them then there these they thing think this those through time to too "
    "try trying two under until use used using very video want was way well went were what "
    "when where which while who why will with without work world would year yes yet you "
    "your".split()
)


def match_key(text: str) -> str:
    """Looser than the archive's tag key, so an agent's "persona-5" finds "Persona 5"."""
    return _NOT_WORD.sub("", text.casefold())


def words(text: str) -> list[str]:
    return _WORD.findall(text.casefold())


def base_name(tag: str) -> str:
    """A tag without its bracket: "Link (Zelda)" is "Link"."""
    return tag.split(" (")[0]


def tag_words(tag: str) -> str:
    """A tag's base name as space-separated lowercase words."""
    return " ".join(words(base_name(tag)))


def distinctive_words(text: str) -> set[str]:
    """Words that can tell one name from another: three letters or more, not a stop word,
    with a trailing plural "s" dropped so "shoe" meets "shoes"."""
    found = set()
    for word in words(text):
        if len(word) >= 3 and word not in STOP_WORDS:
            found.add(word[:-1] if len(word) > 3 and word.endswith("s") else word)
    return found


def strip_redundant_bracket(tag: str) -> str:
    """Drop a bracket that repeats the name ("Name (Name)") or names only the form
    ("(Meme)", "(Format)") of a multi-word name, which isn't ambiguous without it."""
    name, _, bracket = tag.partition(" (")
    if not bracket.endswith(")"):
        return tag
    inner = match_key(bracket[:-1])
    if inner == match_key(name):
        return name
    if inner in _FORM_BRACKETS and len(tag_words(name).split()) >= 2:
        return name
    return tag


def left_out(named: Iterable[str], tags: Collection[str]) -> list[str]:
    """Tags among ``named`` that ``tags`` don't cover.

    Only names of two or more words count: a one-word tag (an animal, a place) turns up as
    an ordinary word far more often than as a missed tag. A name inside a given tag
    ("Series" in "Series 2") is covered.
    """
    given = [f" {tag_words(tag)} " for tag in tags]
    return [
        tag
        for tag in named
        if len(tag_words(tag).split()) >= 2 and not any(f" {tag_words(tag)} " in g for g in given)
    ]


@dataclass
class Vocabulary:
    """The archive's tags, most used first, with one entry per loose key."""

    tags: list[tuple[str, int]]
    # Every saved spelling under each loose key, and retired spellings' replacements.
    variants: dict[str, set[str]]
    aliases: dict[str, str]
    _spellings: dict[str, str] = field(init=False)
    _rank: dict[str, int] = field(init=False)
    _counts: dict[str, int] = field(init=False)
    _needles: dict[str, list[str]] = field(init=False)
    _needle_lengths: list[int] = field(init=False)
    _word_tags: dict[str, list[str]] = field(init=False)
    _tag_word_sets: dict[str, frozenset[str]] = field(init=False)
    _colon_prefix_counts: dict[str, int] = field(init=False)

    def __post_init__(self) -> None:
        self._spellings = {match_key(tag): tag for tag, _count in self.tags}
        self._spellings.update(self.aliases)
        self._rank = {tag: index for index, (tag, _count) in enumerate(self.tags)}
        self._counts = dict(self.tags)
        self._needles = {}
        for tag, _count in self.tags:
            needle = tag_words(tag)
            if len(needle) >= MIN_HINT_CHARS:
                self._needles.setdefault(needle, []).append(tag)
        self._needle_lengths = sorted({len(needle.split()) for needle in self._needles})
        named = [(tag, distinctive_words(base_name(tag))) for tag, _count in self.tags]
        spread: dict[str, int] = {}
        for _tag, tag_word_set in named:
            for word in tag_word_set:
                spread[word] = spread.get(word, 0) + 1
        self._word_tags = {}
        self._tag_word_sets = {}
        for tag, tag_word_set in named:
            kept = frozenset(word for word in tag_word_set if spread[word] <= COMMON_WORD_TAGS)
            if len(kept) >= 2:
                self._tag_word_sets[tag] = kept
                for word in kept:
                    self._word_tags.setdefault(word, []).append(tag)
        self._colon_prefix_counts = {}
        for tag, _count in self.tags:
            if " (" not in tag and ": " in tag:
                prefix = match_key(tag.split(": ", 1)[0])
                if prefix:
                    self._colon_prefix_counts[prefix] = self._colon_prefix_counts.get(prefix, 0) + 1

    @classmethod
    def load(cls, store: ArchiveStore) -> Vocabulary:
        counts: dict[str, list] = {}
        variants: dict[str, set[str]] = {}
        # Spellings most used first, so each loose key keeps its most used spelling.
        for tag, count in sorted(store.agent_tag_spellings(), key=lambda item: -item[1]):
            key = match_key(tag)
            if not key:
                continue
            counts.setdefault(key, [tag, 0])[1] += count
            variants.setdefault(key, set()).add(tag)
        tags = sorted(((tag, count) for tag, count in counts.values()), key=lambda t: -t[1])
        return cls(tags=tags, variants=variants, aliases=store.agent_aliases())

    def count(self, tag: str) -> int:
        spelling = self._spellings.get(match_key(tag))
        return self._counts.get(spelling, 0) if spelling else 0

    def exists(self, tag: str) -> bool:
        return match_key(tag) in self.variants

    def spelling(self, tag: str) -> str | None:
        """The existing spelling of a tag, or None for a new one.

        A character ("Name (Work)") also matches across a leading "The", where "The Doorman"
        and "Doorman" are one character; for a title such as The Boys it would merge two
        different things.
        """
        key = match_key(tag)
        candidates = [key]
        if " (" in tag:
            candidates += [key.removeprefix("the"), f"the{key}"]
        for candidate in candidates:
            if candidate in self._spellings:
                return self._spellings[candidate]
        return None

    def named_in(self, text: str, limit: int | None = None) -> list[str]:
        """Existing tags whose whole name appears in the text's words, most used first."""
        text_words = words(text)
        found: set[str] = set()
        for length in self._needle_lengths:
            for start in range(len(text_words) - length + 1):
                found.update(self._needles.get(" ".join(text_words[start : start + length]), ()))
        return sorted(found, key=self._rank.__getitem__)[:limit]

    def sharing_words(
        self, text: str, skip: Collection[str] = (), limit: int | None = None
    ) -> list[str]:
        """Existing tags with two or more of their distinctive words in the text.

        Posts allude to a story, meme or event in their own words ("potential shoe sale")
        far more often than they spell out its name, so whole-name matches miss them.
        """
        hits: dict[str, int] = {}
        for word in distinctive_words(text):
            for tag in self._word_tags.get(word, ()):
                hits[tag] = hits.get(tag, 0) + 1
        found = [
            tag
            for tag, count in hits.items()
            if count >= max(2, (len(self._tag_word_sets[tag]) + 1) // 2) and tag not in skip
        ]
        return sorted(found, key=self._rank.__getitem__)[:limit]

    def word_set(self, tag: str) -> frozenset[str]:
        """A multi-word tag's distinctive words, or an empty set."""
        return self._tag_word_sets.get(tag, frozenset())

    def multi_word_tags(self) -> dict[str, frozenset[str]]:
        return self._tag_word_sets

    def colon_prefix_count(self, parent: str) -> int:
        return self._colon_prefix_counts.get(match_key(parent), 0)


def bracket_mismatches(tags: Collection[str]) -> list[tuple[str, str, str]]:
    """``(bracketed_tag, bracket_parent, work_tag)`` where ``Name (Parent)`` names a parent
    that isn't tagged on the post while a more specific ``Parent ...`` work tag is."""
    tag_keys = {match_key(tag) for tag in tags}
    works = [(tag, tag_words(tag)) for tag in tags if " (" not in tag]
    mismatches: list[tuple[str, str, str]] = []
    for tag in tags:
        if " (" not in tag or not tag.endswith(")"):
            continue
        parent = tag.split(" (", 1)[1][:-1].strip()
        if not parent or not parent[:1].isupper() or match_key(parent) in tag_keys:
            continue
        parent_words = tag_words(parent)
        if not parent_words:
            continue
        for work, work_words in works:
            if work_words.startswith(f"{parent_words} "):
                mismatches.append((tag, parent, work))
                break
    return mismatches


def missing_parent_works(tags: Collection[str], vocabulary: Vocabulary) -> list[tuple[str, str]]:
    """``(entry_tag, parent_work)`` for sub-games or numbered series entries on a post whose
    parent work/series tag is missing.

    Requires vocabulary or character-bracket evidence so standalone titles containing colons
    or numbers ("Cyberpunk 2077", "Formula 1", "For sale: ...") are left alone.
    """
    tag_keys = {match_key(tag) for tag in tags}
    bracket_keys = {
        match_key(tag.split(" (", 1)[1][:-1]) for tag in tags if " (" in tag and tag.endswith(")")
    }
    found: list[tuple[str, str]] = []
    seen_parents: set[str] = set()
    for tag in tags:
        if " (" in tag:
            continue
        parent: str | None = None
        if ": " in tag:
            candidate = tag.split(": ", 1)[0].strip()
            if len(candidate) >= MIN_HINT_CHARS and (
                vocabulary.exists(candidate) or vocabulary.colon_prefix_count(candidate) >= 2
            ):
                parent = vocabulary.spelling(candidate) or candidate
        elif matched := _NUMBERED_ENTRY.match(tag):
            candidate = matched.group("base").strip()
            if len(candidate) >= MIN_HINT_CHARS and (
                vocabulary.exists(candidate)
                or match_key(tag) in bracket_keys
                or match_key(candidate) in bracket_keys
            ):
                parent = vocabulary.spelling(candidate) or candidate
        if parent:
            pkey = match_key(parent)
            if pkey not in tag_keys and pkey not in seen_parents:
                seen_parents.add(pkey)
                found.append((tag, parent))
    return found
