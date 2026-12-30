"""Timed speech and comparison with on-screen text."""

import html
import re
from collections.abc import Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher
from typing import TypedDict


class Cue(TypedDict):
    start_ms: int
    end_ms: int
    text: str


@dataclass(frozen=True)
class Track:
    language: str
    auto: bool
    cues: list[Cue]


# Any language: X translates its notes, and keeps each on a line of its own.
_NOTE = re.compile(r"\s*\([^()]*\)\s*")


def without_notes(cues: list[Cue]) -> list[Cue]:
    """An automatic track without the lines X adds in round brackets: that captions are
    auto-generated, and where it couldn't transcribe the audio. Only for automatic tracks:
    in an uploaded one, such a line can describe a sound."""
    spoken = []
    for cue in cues:
        lines = [line for line in cue["text"].split("\n") if not _NOTE.fullmatch(line)]
        if text := "\n".join(lines).strip():
            spoken.append(Cue(start_ms=cue["start_ms"], end_ms=cue["end_ms"], text=text))
    return spoken


def _stamp(ms: int) -> str:
    seconds, fraction = divmod(ms, 1000)
    minutes, second = divmod(seconds, 60)
    hours, minute = divmod(minutes, 60)
    return f"{hours:02}:{minute:02}:{second:02}.{fraction:03}"


def webvtt(cues: list[Cue]) -> str:
    """A track as a WebVTT file. Players that don't decode character references show them as
    they are, so quotes and apostrophes, which WebVTT allows, stay plain."""
    blocks = [
        f"{_stamp(cue['start_ms'])} --> {_stamp(cue['end_ms'])}\n"
        f"{html.escape(cue['text'], quote=False)}"
        for cue in cues
    ]
    return "WEBVTT\n\n" + "\n\n".join(blocks) + "\n"


_STOP = frozenset(
    (
        "the and for are you your this that with from was were have has had will would can "
        "could there "
        "here what when where how why not but just all out about into they "
        "their them our she his her him its"
    ).split()
)


def _words(text: str) -> list[str]:
    return re.findall(r"[^\W_]+", text.casefold())


def _match_joined(word: str, available: list[str]) -> bool:
    for start, first in enumerate(available):
        if not first or not word.startswith(first):
            continue
        joined = first
        for end in range(start + 1, len(available)):
            part = available[end]
            if not part or not word.startswith(part, len(joined)):
                break
            joined += part
            if joined == word:
                available[start : end + 1] = [""] * (end - start + 1)
                return True
    return False


def repeats_speech(
    text: str, time_ms: int | None, cues: list[Cue], span: Sequence[int] | None = None
) -> bool:
    """Match each word at most once, allowing small OCR errors near a cue boundary."""
    if span is not None:
        start_ms, end_ms = span
    elif time_ms is not None:
        start_ms = end_ms = time_ms
    else:
        return False
    words = _words(text)
    available = [
        word
        for cue in cues
        if cue["end_ms"] >= start_ms - 1500 and cue["start_ms"] <= end_ms + 1500
        for word in _words(cue["text"])
    ]
    matches = []
    # Leave gaps for consumed words so a join can't bridge unrelated words.
    for word in words:
        if word in available:
            available[available.index(word)] = ""
            matches.append(word)
        elif len(word) >= 4:
            if _match_joined(word, available):
                matches.append(word)
                continue
            for i, other in enumerate(available):
                if len(other) >= 4 and SequenceMatcher(None, word, other).ratio() >= 0.8:
                    available[i] = ""
                    matches.append(word)
                    break
    return len(matches) * 4 >= len(words) * 3 and any(
        len(word) >= 3 and word not in _STOP and word.isalpha() for word in matches
    )
