"""How lines read from a video's frames compare, and merging one video's lines.

A caption followed through a video can still be saved more than once: read again after a blur
or a fade, read whole once and as a piece another time, or with a letter misread. These rules
compare lines only by where they sit, when they are on screen and how their letters compare, so
they hold for any script and any archive: they use no word lists, dictionaries or score floors.
"""

from __future__ import annotations

import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass, replace
from difflib import SequenceMatcher

from tweetnook.storage.ocr import OcrLine, line_words

Rect = tuple[float, float, float, float]  # x0, y0, x1, y1 in pixels

# Lines at one place this close in time may be one line read twice.
GAP_MS = 1000
# Lines that overlap on screen by this much, or half the shorter one's time, are up together.
TOGETHER_MS = 150


def _words(text: str) -> list[str]:
    return [word.group() for word in line_words(unicodedata.normalize("NFKC", text).casefold())]


def compact(text: str) -> str:
    """A line's words run together, so a line read with or without its spaces compares alike."""
    return "".join(_words(text))


def weight(text: str) -> int:
    """A text's length, counting a wide (CJK) character as two, since each carries about a word."""
    return sum(2 if unicodedata.east_asian_width(c) in "WF" else 1 for c in text)


def similarity(a: str, b: str) -> float:
    return 1.0 if a == b else SequenceMatcher(None, a, b, autojunk=False).ratio()


def partial(short: str, long: str) -> float:
    """How well the shorter text matches its best stretch of the longer one."""
    if not short:
        return 0.0
    if short in long:
        return 1.0
    k = len(short)
    if k >= len(long):
        return similarity(short, long)
    best = 0.0
    for i in range(len(long) - k + 1):
        best = max(best, similarity(short, long[i : i + k]))
    return best


def same_place(a: Rect, b: Rect) -> bool:
    """Whether two boxes are one line's place: about as tall, on one row, one across the other.

    A line read whole and a piece of it share a place, so the narrower box need only lie mostly
    within the wider, grown by half a line's height each side.
    """
    ax0, ay0, ax1, ay1 = a
    bx0, by0, bx1, by1 = b
    ha, hb = ay1 - ay0, by1 - by0
    if min(ha, hb) <= 0 or min(ha, hb) / max(ha, hb) < 0.6:
        return False
    if (min(ay1, by1) - max(ay0, by0)) / min(ha, hb) < 0.5:
        return False
    if ax1 - ax0 > bx1 - bx0:
        ax0, ax1, bx0, bx1 = bx0, bx1, ax0, ax1
    pad = 0.5 * max(ha, hb)
    return (min(ax1, bx1 + pad) - max(ax0, bx0 - pad)) / max(1.0, ax1 - ax0) >= 0.6


def relation(new: str, old: str) -> str:
    """How a line read now compares with one on screen in the same place.

    "same" is the line again, perhaps misread; "piece" part of it, as a frame mid-fade reads;
    "whole" the line it was a piece of; "other" different text.
    """
    a, b = compact(new), compact(old)
    if not a or not b:
        return "other"
    if similarity(a, b) >= 0.8:
        return "same"
    if len(a) * 1.15 < len(b) and partial(a, b) >= 0.85:
        return "piece"
    if len(b) * 1.15 < len(a) and partial(b, a) >= 0.85:
        return "whole"
    # A misread keeps about the length; a line much longer or shorter is another caption.
    if min(len(a), len(b)) >= 0.75 * max(len(a), len(b)) and similarity(a, b) >= 0.6:
        return "same"
    return "other"


def box_rect(box: tuple[tuple[int, int], ...]) -> Rect:
    xs = [x for x, _ in box]
    ys = [y for _, y in box]
    return min(xs), min(ys), max(xs), max(ys)


@dataclass(slots=True)
class _Member:
    line: OcrLine
    order: int
    compact: str
    spaced: str
    rect: Rect
    span: tuple[int, int]


def _member(line: OcrLine, order: int) -> _Member:
    words = _words(line.text)
    span = line.span or (0, 0)
    return _Member(line, order, "".join(words), " ".join(words), box_rect(line.box), span)


def _joins(member: _Member, group: list[_Member], members: list[_Member]) -> bool:
    """Whether a line is the same line as a group's, whose first member is its anchor.

    Lines up together are one when one is a stretch of the other, or a misread of about its
    length. Across a gap, a line is one with the group only if no other text showed at its place
    in between, and only when it repeats the line or grows or shrinks from its start, as typed
    or erased text does: two captions in a row often share words, and sometimes a short start.
    """
    anchor = group[0]
    if not member.compact or not anchor.compact:
        return False
    if not same_place(member.rect, anchor.rect):
        return False
    shown = member.span[1] - member.span[0]
    nearest = max(group, key=lambda m: _overlap(member.span, m.span))
    overlap = _overlap(member.span, nearest.span)
    together = overlap > 0 and overlap >= min(TOGETHER_MS, 0.5 * max(1, shown))
    if not together:
        if -overlap > GAP_MS:
            return False
        # Another line in between replaced it, unless it was up with it: a misread piece of
        # the line, as it fades in or out, shares the screen with it.
        gap = (min(member.span[1], nearest.span[1]), max(member.span[0], nearest.span[0]))
        if any(
            _overlap(other.span, gap) > 0
            and not _together(other.span, member.span)
            and not _together(other.span, nearest.span)
            and same_place(other.rect, anchor.rect)
            and relation(other.line.text, anchor.line.text) == "other"
            for other in members
        ):
            return False
    if member.compact == anchor.compact or similarity(member.spaced, anchor.spaced) >= 0.9:
        return True
    short, long = sorted((member.compact, anchor.compact), key=weight)
    if together:
        if partial(short, long) >= 0.85:
            return True
        return (
            weight(short) >= 0.75 * weight(long) and similarity(member.spaced, anchor.spaced) >= 0.6
        )
    return len(short) >= 4 and similarity(short, long[: len(short)]) >= 0.9


def _overlap(a: tuple[int, int], b: tuple[int, int]) -> int:
    """How long two spans overlap, or less than 0 by the gap between them."""
    return min(a[1], b[1]) - max(a[0], b[0])


def _together(a: tuple[int, int], b: tuple[int, int]) -> bool:
    shorter = min(a[1] - a[0], b[1] - b[0])
    overlap = _overlap(a, b)
    return overlap > 0 and overlap >= min(TOGETHER_MS, 0.5 * max(1, shorter))


def _representative(members: list[_Member]) -> _Member:
    """The line a group is saved as.

    A line that is a stretch of a longer one is a piece of it, even when it scored better: a
    truncated read is often the most confident. Among the rest, of about the longest length,
    the read that agrees with the others and scores best wins, not the longest, since a misread
    can add letters.
    """

    def piece(member: _Member) -> bool:
        return any(
            weight(other.compact) > weight(member.compact)
            and partial(member.compact, other.compact) >= 0.85
            for other in members
        )

    whole = [m for m in members if not piece(m)] or members
    longest = max(weight(m.compact) for m in whole)
    near = [m for m in whole if weight(m.compact) >= 0.85 * longest]

    def standing(member: _Member) -> tuple[float, float]:
        others = [other for other in members if other is not member]
        agree = sum(similarity(member.spaced, other.spaced) >= 0.9 for other in others)
        return member.line.score + 0.02 * agree, member.line.score

    return max(near, key=standing)


def merge_video_lines(lines: Sequence[OcrLine]) -> list[tuple[int, OcrLine]]:
    """One video's lines, with repeats, pieces and misreads of a line folded into it.

    Each line needs its span. Groups form around the longest, best-scored lines first, so a
    piece joins the line it is part of rather than starting its own. A group is saved as its
    representative's text and box, on screen from its first member's start to its last's end,
    with the index of its earliest line, in that order.
    """
    members = [_member(line, order) for order, line in enumerate(lines)]
    groups: list[list[_Member]] = []
    for member in sorted(members, key=lambda m: (-weight(m.compact), -m.line.score, m.order)):
        for group in groups:
            if _joins(member, group, members):
                group.append(member)
                break
        else:
            groups.append([member])
    merged = []
    for group in groups:
        chosen = _representative(group)
        span = (min(m.span[0] for m in group), max(m.span[1] for m in group))
        merged.append((min(m.order for m in group), replace(chosen.line, span=span)))
    merged.sort(key=lambda item: item[0])
    return merged
