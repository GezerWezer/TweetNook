"""Text read from archived images and video frames.

Each media item is read in parts: a photo or link-card image, a video's poster, and a video's
frames. A part keeps each line it read with the line's box in the image's own pixels,
so a client can mark where a match is. A post's lines are also merged into one text, indexed
with FTS5's default tokenizer as the archive's own index is, so a search query matches both
the same way.

The text can be read again from the saved media, but a large archive takes most of a day, so
an upgrade keeps these tables like any other saved data.
"""

from __future__ import annotations

import json
import re
import sqlite3
import unicodedata
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher
from enum import StrEnum
from itertools import accumulate, groupby
from math import dist
from operator import ne
from typing import Any

from tweetnook.core.captions import repeats_speech
from tweetnook.core.utils import utc_now

from .common import clause_in, create_text_index
from .db import ConnectionMixin
from .record_types import RecordType

# Rows keyed by post, which pruning a post removes.
OCR_POST_TABLES = ("ocr_parts", "ocr_readings", "ocr_text")


def create_ocr_tables(conn: sqlite3.Connection) -> None:
    """What OCR read; canonical, so no rebuild touches it."""
    # One row per part read, with the model and rules that read it, or why it couldn't be.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS ocr_parts (tweet_id TEXT NOT NULL, media_key TEXT NOT NULL, "
        "part TEXT NOT NULL, position INTEGER NOT NULL, reader TEXT NOT NULL, "
        "read_at TEXT NOT NULL, error TEXT, PRIMARY KEY (tweet_id, media_key, part)) "
        "WITHOUT ROWID"
    )
    # An image or frame of a part that had text; lines is a JSON array (see _line_json).
    conn.execute(
        "CREATE TABLE IF NOT EXISTS ocr_readings (tweet_id TEXT NOT NULL, "
        "media_key TEXT NOT NULL, part TEXT NOT NULL, time_ms INTEGER, width INTEGER NOT NULL, "
        "height INTEGER NOT NULL, lines TEXT NOT NULL)"
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS ocr_readings_part ON ocr_readings (tweet_id, media_key, part)"
    )
    # A post's lines merged into the one text that search and agents read.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS ocr_text (id INTEGER PRIMARY KEY, "
        "tweet_id TEXT NOT NULL UNIQUE, text TEXT NOT NULL)"
    )


def create_ocr_text_index(conn: sqlite3.Connection) -> None:
    create_text_index(conn, "ocr_text", table="ocr_text", column="text")


class OcrPart(StrEnum):
    IMAGE = "image"  # a photo or link-card image
    POSTER = "poster"  # a video's or GIF's poster
    FRAMES = "frames"  # frames read through a video or GIF


# A post's text lists its stills before what its videos show while playing.
_PART_ORDER = {OcrPart.IMAGE: 0, OcrPart.POSTER: 0, OcrPart.FRAMES: 1}


@dataclass(frozen=True, slots=True)
class OcrTarget:
    """One file to read, and the media item it belongs to."""

    tweet_id: str
    media_key: str
    position: int
    part: OcrPart
    rel_path: str  # relative to the data folder
    duration_ms: int | None = None  # a video's length, which X doesn't give for GIFs


# The archive's core posts, as a WITH clause naming them core(tweet_id).
CORE_POSTS = f"""
    WITH saved(tweet_id) AS (
        SELECT DISTINCT tweet_id FROM archive
        WHERE record_type = '{RecordType.TWEET}' AND tweet_id IS NOT NULL
    ),
    core(tweet_id) AS (
        SELECT tweet_id FROM saved
        UNION
        SELECT relation.target_tweet_id FROM archive AS relation
        WHERE relation.record_type = '{RecordType.TWEET_RELATION}'
          AND relation.relation_type IN ('quote_of', 'quoted', 'links_to_status')
          AND relation.target_tweet_id IS NOT NULL
          AND relation.tweet_id IN (SELECT tweet_id FROM saved)
    )
"""


@dataclass(frozen=True, slots=True)
class OcrLine:
    """One line of text, the recogniser's confidence in it, and its box.

    The box is the line's four corners in the original image's pixels, clockwise from the top
    left, whatever size the image was read at. words gives each of line_words(text) as the
    (start, end) fractions of the box's length it spans, from the left edge (0) to the right
    (1): a word's box is the line's box cut there. Two numbers a word, rather than four
    corners, since words share their line's slant and height. None when the reader couldn't
    place them.

    span is when a line read from a video is on screen, as (from, until) milliseconds: from
    its first frame showing it to the frame after its last. None for a still image.
    """

    text: str
    score: float
    box: tuple[tuple[int, int], ...]
    words: tuple[tuple[float, float], ...] | None = None
    span: tuple[int, int] | None = None


_WORD = re.compile(r"[^\W_]+")


def line_words(text: str) -> list[re.Match[str]]:
    """A line's words as search sees them: runs of letters and digits.

    FTS5's default tokenizer splits text the same way, so a matched word is one of these.
    """
    return list(_WORD.finditer(text))


@dataclass(frozen=True, slots=True)
class OcrReading:
    """The lines kept from one image or frame, in reading order.

    time_ms is the frame's time in its video, and None for a still image. A frame's lines are
    the ones that came on screen by then and were first read in it.
    """

    width: int
    height: int
    lines: tuple[OcrLine, ...]
    time_ms: int | None = None


def _line_json(line: OcrLine) -> dict[str, Any]:
    payload: dict[str, Any] = {"text": line.text, "score": round(line.score, 3), "box": line.box}
    if line.words is not None:
        payload["words"] = line.words
    if line.span is not None:
        payload["span"] = line.span
    return payload


def _lines_json(lines: Iterable[OcrLine]) -> str:
    return json.dumps([_line_json(line) for line in lines], ensure_ascii=False)


def _alike(word: str, other: str) -> bool:
    # A misread changes a letter or two of a word; a different word shares few. Short words
    # must match exactly, since one letter is most of them.
    if word == other:
        return True
    if min(len(word), len(other)) < 4:
        return False
    return SequenceMatcher(None, word, other, autojunk=False).ratio() >= 0.8


def _wide(text: str) -> bool:
    """Whether text is in a script written without spaces between words, such as CJK."""
    return any(unicodedata.east_asian_width(c) in "WF" for c in text)


def _within(words: list[str], other: list[str]) -> bool:
    """Whether a line's words read as a run of another line's, its end words perhaps cut off,
    as a piece of a caption read mid-fade or at the edge of the picture is."""
    k = len(words)
    if not k or k > len(other):
        return False
    if _wide("".join(words)):
        joined, longer = "".join(words), "".join(other)
        return joined in longer and joined != longer
    for j in range(len(other) - k + 1):
        run = other[j : j + k]
        if k == 1:
            word, around = words[0], run[0]
            # A lone word must be most of a word: one or two letters are in many words.
            longer = len(word) >= 3 and len(around) > len(word)
            if word == around or (longer and (around.startswith(word) or around.endswith(word))):
                return True
            continue
        if not all(map(_alike, words[1:-1], run[1:-1])):
            continue
        first, last = words[0], words[-1]
        if not (_alike(first, run[0]) or (len(first) >= 2 and run[0].endswith(first))):
            continue
        if _alike(last, run[-1]) or (len(last) >= 2 and run[-1].startswith(last)):
            return True
    return False


def merge_lines(lines: Iterable[str]) -> list[str]:
    """Lines in order, each kept once.

    The same caption read off several images or frames comes back with small misreads, so a
    line repeats an earlier one when it has as many words, each the same or a near-identical
    spelling, ignoring case and punctuation, or the same letters with the spaces read apart.
    Lines that differ by a word are both kept, so that word stays searchable. A line whose
    words all appear in a longer line, in order, is a piece of it and adds no word to search.
    """
    kept: list[tuple[str, list[str], str]] = []
    for line in lines:
        line = line.strip()
        words = [w.group() for w in line_words(unicodedata.normalize("NFKC", line).casefold())]
        if not words:
            continue
        joined = "".join(words)
        if any(
            joined == other_joined or (len(words) == len(other) and all(map(_alike, words, other)))
            for _, other, other_joined in kept
        ):
            continue
        kept.append((line, words, joined))
    return [
        line
        for line, words, joined in kept
        if not any(
            len(other_joined) > len(joined) and _within(words, other)
            for _, other, other_joined in kept
        )
    ]


# (reader, error) by (tweet_id, media_key, part)
PartStates = dict[tuple[str, str, str], tuple[str, str | None]]


def _reading_payload(row: sqlite3.Row, lines: list[dict[str, Any]]) -> dict[str, Any]:
    keys = ("media_key", "part", "time_ms", "width", "height")
    return {**{key: row[key] for key in keys}, "lines": lines}


_READINGS_SQL = (
    "SELECT reading.tweet_id, reading.media_key, reading.part, reading.time_ms, "
    "reading.width, reading.height, reading.lines FROM ocr_readings AS reading "
    "JOIN ocr_parts AS parts USING (tweet_id, media_key, part) WHERE {posts} "
    "ORDER BY reading.tweet_id, parts.position, reading.media_key, "
    "reading.part = 'frames', reading.time_ms"
)


def _fold(word: str) -> str:
    # FTS5's default tokenizer folds case and Latin diacritics; matching words the same way
    # marks what the index matched.
    decomposed = unicodedata.normalize("NFKD", word.casefold())
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def _words(text: str) -> list[str]:
    """Folded line_words(text), one for each, so an index names a word of the line."""
    return [_fold(word.group()) for word in line_words(text)]


def _term_patterns(terms: Iterable[str]) -> list[tuple[list[str], bool]]:
    """Each text term as its words and whether its last word is a prefix."""
    patterns = []
    for term in terms:
        words = _words(term)
        if words:
            patterns.append((words, term.endswith("*") and not term.startswith('"')))
    return patterns


def _matched_words(words: list[str], patterns: list[tuple[list[str], bool]]) -> list[int]:
    """The indexes of the words that a term matches, in order."""
    matched: set[int] = set()
    for pattern, prefix in patterns:
        n = len(pattern)
        for start in range(len(words) - n + 1):
            window = words[start : start + n]
            if window[:-1] != pattern[:-1]:
                continue
            last = window[-1]
            if last == pattern[-1] or (prefix and last.startswith(pattern[-1])):
                matched.update(range(start, start + n))
    return sorted(matched)


# Rough letter widths in a proportional typeface, against a lowercase letter's 1.
_NARROW = frozenset("fijlrtI1 .,:;'\u2019`\"!|()[]{}/\\-_·")
_WIDE = frozenset("mwMWGOQ@%&")

# A line this many times taller than wide was turned on its side to be read (RapidOCR's own
# threshold), so its words' places don't run along its box.
_TURNED = 1.5


def _letter_width(letter: str) -> float:
    if letter in _NARROW:
        return 0.55
    if letter in _WIDE:
        return 1.45
    return 1.2 if letter.isupper() else 1.0


def _place_words(line: dict[str, Any]) -> dict[str, Any]:
    """A saved line with a place of its own for each word that shares one.

    The recogniser places text between spaces as a whole, so the words of "GUCCI'D" or
    "end-to-end" are all saved with the extent of the whole. Each gets the part its letters
    take up, estimated from rough widths: usually within a tenth of the line's height. This
    is done to saved lines, since reading an archive's media again takes most of a day.
    """
    places = line.get("words")
    words = line_words(line["text"])
    if not places or len(places) != len(words) or all(map(ne, places, places[1:])):
        return line
    top_left, top_right, _, bottom_left = line["box"]
    if dist(top_left, bottom_left) > dist(top_left, top_right) * _TURNED:
        return line
    text = line["text"]
    placed = []
    for _place, group in groupby(range(len(words)), key=lambda i: tuple(places[i])):
        first, *rest = group
        if not rest:
            placed.append(places[first])
            continue
        last = rest[-1]
        # The piece is the run of text between spaces, up to the words placed apart from it.
        start = words[first - 1].end() if first else 0
        start = max(start, text.rfind(" ", 0, words[first].start()) + 1)
        end = words[last + 1].start() if last + 1 < len(words) else len(text)
        space = text.find(" ", words[last].end(), end)
        end = space if space >= 0 else end
        offsets = [0.0, *accumulate(map(_letter_width, text[start:end]))]
        left, right = places[first]
        scale = (right - left) / offsets[-1]
        placed += [
            [round(left + offsets[at - start] * scale, 3) for at in words[i].span()]
            for i in (first, *rest)
        ]
    return {**line, "words": placed}


class OcrMixin(ConnectionMixin):
    # What to read ------------------------------------------------------------------------

    def ocr_targets(self) -> list[OcrTarget]:
        """The saved media files of the archive's core posts, newest post first.

        Core posts are those the Stats page counts as core: saved posts and the posts they quote or
        link to. Media seen only in thread and conversation context, most of a typical archive's
        media, is left out: nobody saved those posts, and reading them multiplies a run's length.
        """
        rows = self.conn.execute(
            f"""
            {CORE_POSTS}
            SELECT tweet_id, media_key, position, media_type, local_path, thumbnail_local_path,
                   duration_millis
            FROM archive
            WHERE record_type = '{RecordType.MEDIA}'
              AND tweet_id IN (SELECT tweet_id FROM core)
              AND media_key IS NOT NULL AND media_key != ''
            ORDER BY CAST(tweet_id AS INTEGER) DESC, CAST(position AS INTEGER), media_key
            """
        ).fetchall()
        targets: list[OcrTarget] = []
        for tweet_id, media_key, position, media_type, local_path, poster_path, duration in rows:
            key = (str(tweet_id), str(media_key), int(position or 0))
            if media_type == "photo":
                if local_path:
                    targets.append(OcrTarget(*key, OcrPart.IMAGE, str(local_path)))
                continue
            if poster_path:
                targets.append(OcrTarget(*key, OcrPart.POSTER, str(poster_path)))
            if local_path:
                duration_ms = int(duration) if str(duration or "").isdigit() else None
                targets.append(OcrTarget(*key, OcrPart.FRAMES, str(local_path), duration_ms))
        return targets

    def ocr_part_states(self) -> PartStates:
        """(reader, error) for each part read so far, by (tweet_id, media_key, part)."""
        rows = self.conn.execute(
            "SELECT tweet_id, media_key, part, reader, error FROM ocr_parts"
        ).fetchall()
        return {(row[0], row[1], row[2]): (row[3], row[4]) for row in rows}

    def ocr_post_languages(self) -> dict[str, int]:
        """How many of the core posts with a saved image or video each language has.

        The language is X's code for the post's text ("" when it has none), which suggests what
        the images carry: Settings uses it to pick which languages to read.
        """
        rows = self.conn.execute(
            f"""
            {CORE_POSTS},
            with_media(tweet_id) AS (
                SELECT DISTINCT tweet_id FROM archive
                WHERE record_type = '{RecordType.MEDIA}'
                  AND tweet_id IN (SELECT tweet_id FROM core)
                  AND (COALESCE(local_path, '') != ''
                       OR (media_type != 'photo' AND COALESCE(thumbnail_local_path, '') != ''))
            )
            SELECT LOWER(COALESCE(post.lang, '')), COUNT(*) FROM archive AS post
            WHERE post.record_type = '{RecordType.TWEET_OBJECT}'
              AND post.tweet_id IN (SELECT tweet_id FROM with_media)
            GROUP BY 1
            """
        ).fetchall()
        return {str(lang): int(count) for lang, count in rows}

    # What was read -----------------------------------------------------------------------

    def save_ocr(
        self,
        target: OcrTarget,
        readings: Sequence[OcrReading],
        *,
        reader: str,
        error: str | None = None,
    ) -> None:
        """Replace one part's readings and refresh its post's text, in one transaction.

        A part that couldn't be read is recorded with its error and no readings, so later runs
        don't try it again unless asked to.
        """
        key = (target.tweet_id, target.media_key, str(target.part))
        with self.transaction():
            self.conn.execute(
                "DELETE FROM ocr_readings WHERE tweet_id = ? AND media_key = ? AND part = ?", key
            )
            self.conn.executemany(
                "INSERT INTO ocr_readings "
                "(tweet_id, media_key, part, time_ms, width, height, lines) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                [
                    (*key, r.time_ms, r.width, r.height, _lines_json(r.lines))
                    for r in readings
                    if r.lines
                ],
            )
            self.conn.execute(
                "INSERT OR REPLACE INTO ocr_parts "
                "(tweet_id, media_key, part, position, reader, read_at, error) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (*key, target.position, reader, utc_now(), error),
            )
            self._refresh_ocr_text(target.tweet_id)

    def _refresh_ocr_text(self, tweet_id: str) -> None:
        rows = [
            (row["media_key"], row["part"], row["lines"]) for row in self._ocr_readings([tweet_id])
        ]
        # A video's poster is usually one of its frames, so a video whose frames found text
        # lists only those, as Post details does. Its poster still counts when they found
        # none: some posters are a title card the video never shows.
        played = {key for key, part, _lines in rows if part == OcrPart.FRAMES}
        rows = [row for row in rows if not (row[1] == OcrPart.POSTER and row[0] in played)]
        rows.sort(key=lambda row: _PART_ORDER[OcrPart(row[1])])  # stable: keeps the rest
        text = "\n".join(
            merge_lines(line["text"] for _key, _part, lines in rows for line in json.loads(lines))
        )
        if text:
            self.conn.execute(
                "INSERT INTO ocr_text (tweet_id, text) VALUES (?, ?) "
                "ON CONFLICT (tweet_id) DO UPDATE SET text = excluded.text",
                (tweet_id, text),
            )
        else:
            self.conn.execute("DELETE FROM ocr_text WHERE tweet_id = ?", (tweet_id,))

    def _ocr_readings(self, tweet_ids: Iterable[str]) -> list[sqlite3.Row]:
        posts = clause_in("reading.tweet_id", tweet_ids)
        return self.conn.execute(_READINGS_SQL.format(posts=posts.sql), posts.params).fetchall()

    def ocr_readings(self, tweet_ids: Iterable[str]) -> dict[str, list[dict[str, Any]]]:
        """Each post's images and frames with text in them, and the lines as they were saved."""
        readings: dict[str, list[dict[str, Any]]] = {}
        for row in self._ocr_readings(tweet_ids):
            lines = json.loads(row["lines"])
            if lines:
                readings.setdefault(row["tweet_id"], []).append(_reading_payload(row, lines))
        return readings

    def deduped_ocr_texts(self, ids: Iterable[str]) -> dict[str, str]:
        texts = self.ocr_post_texts(ids)
        tracks = self.caption_tracks(texts)
        for tweet_id, items in tracks.items():
            cues = {t["media_key"]: t["cues"] for t in reversed(items)}
            rows = self._ocr_readings([tweet_id])
            played = {row["media_key"] for row in rows if row["part"] == OcrPart.FRAMES}
            lines = []
            for row in sorted(rows, key=lambda r: _PART_ORDER[OcrPart(r["part"])]):
                if row["part"] == OcrPart.POSTER and row["media_key"] in played:
                    continue
                for line in json.loads(row["lines"]):
                    text = line["text"]
                    if not repeats_speech(text, cues.get(row["media_key"], []), line.get("span")):
                        lines.append(text)
            texts[tweet_id] = "\n".join(merge_lines(lines))
        return texts

    def caption_matching_cues(self, ids: Sequence[str], terms: Iterable[str]) -> dict:
        """Cues with a searched word, by the post whose media they are in: a repost's card shows
        the reposted post's media. Each lists the indexes of its matching words in `matched`."""
        patterns = _term_patterns(terms)
        matches = {}
        if patterns:
            for tweet_id, tracks in self.caption_tracks(self._shown_posts(ids)).items():
                for track in tracks:
                    for cue in track["cues"]:
                        if matched := _matched_words(_words(cue["text"]), patterns):
                            matches.setdefault(tweet_id, []).append(
                                {
                                    **cue,
                                    "media_key": track["media_key"],
                                    "index": track["index"],
                                    "matched": matched,
                                }
                            )
        return matches

    def _shown_posts(self, ids: Sequence[str]) -> set[str]:
        posts = clause_in("tweet_id", ids)
        reposted = dict(
            self.conn.execute(
                "SELECT tweet_id, target_tweet_id FROM archive INDEXED BY idx_archive_tweet_record "
                f"WHERE record_type = '{RecordType.TWEET_RELATION}' "
                f"AND relation_type = 'retweet_of' AND {posts.sql}",
                posts.params,
            ).fetchall()
        )
        return {reposted.get(tweet_id, tweet_id) for tweet_id in ids}

    def ocr_post_text(self, tweet_id: str) -> dict[str, Any] | None:
        """A post's media text: its merged text, the parts read, and each reading's lines.

        None when no part of the post's media has been read.
        """
        parts = self.conn.execute(
            "SELECT media_key, part, reader, read_at, error FROM ocr_parts "
            "WHERE tweet_id = ? ORDER BY position, media_key, part = 'frames'",
            (tweet_id,),
        ).fetchall()
        if not parts:
            return None
        tracks = self.caption_tracks([tweet_id]).get(tweet_id, [])
        cues = {t["media_key"]: t["cues"] for t in reversed(tracks)}
        readings = []
        for row in self._ocr_readings([tweet_id]):
            lines = list(map(_place_words, json.loads(row["lines"])))
            for line in lines:
                if repeats_speech(line["text"], cues.get(row["media_key"], []), line.get("span")):
                    line["repeats_caption"] = True
            readings.append(_reading_payload(row, lines))
        return {
            "tweet_id": tweet_id,
            "text": self.ocr_post_texts([tweet_id]).get(tweet_id, ""),
            "parts": [dict(part) for part in parts],
            "readings": readings,
        }

    def ocr_post_texts(self, tweet_ids: Iterable[str]) -> dict[str, str]:
        """Each post's merged media text, for posts whose media OCR has read text in."""
        posts = clause_in("tweet_id", set(tweet_ids))
        rows = self.conn.execute(
            f"SELECT tweet_id, text FROM ocr_text WHERE {posts.sql}", posts.params
        ).fetchall()
        return {row[0]: row[1] for row in rows}

    def ocr_matching_lines(
        self, tweet_ids: Sequence[str], terms: Iterable[str]
    ) -> dict[str, list[dict[str, Any]]]:
        """For each post, the readings with lines that contain a search's terms, and those lines.

        Lines are matched word by word as the archive's index tokenizes them, and each line lists
        the indexes of its matching words in `matched`. A video can match in several frames; each
        is listed with its time, earliest first.
        """
        patterns = _term_patterns(terms)
        if not patterns or not tweet_ids:
            return {}
        matches: dict[str, list[dict[str, Any]]] = {}
        for row in self._ocr_readings(tweet_ids):
            lines = []
            for line in json.loads(row["lines"]):
                matched = _matched_words(_words(line["text"]), patterns)
                if matched:
                    lines.append({**_place_words(line), "matched": matched})
            if lines:
                matches.setdefault(row["tweet_id"], []).append(_reading_payload(row, lines))
        return matches
