"""Timed speech and comparison with on-screen text."""

import re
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
    vtt: str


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


def repeats_speech(text: str, time_ms: int | None, cues: list[Cue]) -> bool:
    """Match each word at most once, allowing small OCR errors near a cue boundary."""
    if time_ms is None:
        return False
    words = _words(text)
    available = [
        word
        for cue in cues
        if cue["start_ms"] - 1500 <= time_ms <= cue["end_ms"] + 1500
        for word in _words(cue["text"])
    ]
    matches = []
    for word in words:
        if word in available:
            available.remove(word)
            matches.append(word)
        elif len(word) >= 4:
            for other in available:
                if len(other) >= 4 and SequenceMatcher(None, word, other).ratio() >= 0.8:
                    available.remove(other)
                    matches.append(word)
                    break
    return len(matches) * 4 >= len(words) * 3 and any(
        len(word) >= 3 and word not in _STOP and word.isalpha() for word in matches
    )
