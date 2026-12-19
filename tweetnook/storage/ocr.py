"""Text read from archived images and video frames, kept in a sidecar database.

The text is derived from saved media and can be rebuilt from it at any time, so it lives in its
own file beside the archive rather than in the archive schema. It needs no migration: a file
written with another layout is discarded and read again. The run that fills it never writes to
the archive, so it needn't take the archive's lock for the hours a full run lasts.

Each media item is read in parts: a photo or link-card image, a video's poster, and a video's
frames. A part keeps each line it read with the line's box in the image's own pixels,
so a client can mark where a match is. A post's lines are also merged into one text, indexed
with FTS5's default tokenizer as the archive's own index is, so a search query matches both
the same way.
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
from pathlib import Path
from typing import Any

from tweetnook.config import OCR_DB_FILENAME
from tweetnook.core.utils import utc_now

from .db import connect_read_only
from .record_types import RecordType

# Bump when the tables change. A file with another version is discarded, not migrated.
SCHEMA_VERSION = 1

_SCHEMA = """
CREATE TABLE media_part (
    tweet_id TEXT NOT NULL,
    media_key TEXT NOT NULL,
    part TEXT NOT NULL,
    position INTEGER NOT NULL,
    reader TEXT NOT NULL,
    read_at TEXT NOT NULL,
    error TEXT,
    PRIMARY KEY (tweet_id, media_key, part)
);
CREATE TABLE reading (
    tweet_id TEXT NOT NULL,
    media_key TEXT NOT NULL,
    part TEXT NOT NULL,
    time_ms INTEGER,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    lines TEXT NOT NULL
);
CREATE INDEX reading_post ON reading (tweet_id, media_key, part);
CREATE TABLE post (
    id INTEGER PRIMARY KEY,
    tweet_id TEXT NOT NULL UNIQUE,
    text TEXT NOT NULL
);
CREATE VIRTUAL TABLE post_fts USING fts5(text);
"""


def ocr_db_beside(archive_db_path: Path) -> Path:
    return archive_db_path.with_name(OCR_DB_FILENAME)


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
_CORE_POSTS = f"""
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


def ocr_targets(conn: sqlite3.Connection) -> list[OcrTarget]:
    """The saved media files of the archive's core posts, newest post first.

    Core posts are those the Stats page counts as core: saved posts and the posts they quote or
    link to. Media seen only in thread and conversation context, most of a typical archive's
    media, is left out: nobody saved those posts, and reading them multiplies a run's length.
    The rows are fetched at once, so the caller can close the archive before reading files.
    """
    rows = conn.execute(
        f"""
        {_CORE_POSTS}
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
    its first frame showing it to the frame after its last. None for a still image, and for
    video lines read before the reader followed captions.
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


class OcrIndex:
    """The sidecar opened for writing. One OCR run writes at a time, under the OCR lock."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.conn = self._open()

    def _open(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path, timeout=30)
        try:
            version = conn.execute("PRAGMA user_version").fetchone()[0]
            if version == SCHEMA_VERSION:
                return conn
            tables = conn.execute("SELECT count(*) FROM sqlite_master").fetchone()[0]
            if tables:
                conn.close()
                for suffix in ("", "-wal", "-shm"):
                    Path(f"{self.path}{suffix}").unlink(missing_ok=True)
                conn = sqlite3.connect(self.path, timeout=30)
            conn.execute("PRAGMA journal_mode=WAL")
            with conn:
                conn.executescript(_SCHEMA)
                conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
            return conn
        except BaseException:
            conn.close()
            raise

    def close(self) -> None:
        self.conn.close()

    def __enter__(self) -> OcrIndex:
        return self

    def __exit__(self, *_exc: object) -> None:
        self.close()

    def read_parts(self) -> PartStates:
        """(reader, error) for each part read so far, by (tweet_id, media_key, part)."""
        return _part_states(self.conn)

    def save(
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
        with self.conn:
            self.conn.execute(
                "DELETE FROM reading WHERE tweet_id = ? AND media_key = ? AND part = ?", key
            )
            self.conn.executemany(
                "INSERT INTO reading (tweet_id, media_key, part, time_ms, width, height, lines) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                [
                    (*key, r.time_ms, r.width, r.height, _lines_json(r.lines))
                    for r in readings
                    if r.lines
                ],
            )
            self.conn.execute(
                "INSERT OR REPLACE INTO media_part "
                "(tweet_id, media_key, part, position, reader, read_at, error) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (*key, target.position, reader, utc_now(), error),
            )
            self._refresh_post(target.tweet_id)

    def _refresh_post(self, tweet_id: str) -> None:
        rows = self.conn.execute(
            "SELECT reading.media_key, reading.part, reading.lines FROM reading "
            "JOIN media_part USING (tweet_id, media_key, part) "
            "WHERE reading.tweet_id = ? "
            "ORDER BY media_part.position, reading.media_key, reading.time_ms",
            (tweet_id,),
        ).fetchall()
        # A video's poster is usually one of its frames, so a video whose frames found text
        # lists only those, as the Tags dialog does. Its poster still counts when they found
        # none: some posters are a title card the video never shows.
        played = {key for key, part, _lines in rows if part == OcrPart.FRAMES}
        rows = [row for row in rows if not (row[1] == OcrPart.POSTER and row[0] in played)]
        rows.sort(key=lambda row: _PART_ORDER[OcrPart(row[1])])  # stable: keeps the rest
        text = "\n".join(
            merge_lines(line["text"] for _key, _part, lines in rows for line in json.loads(lines))
        )
        row = self.conn.execute("SELECT id FROM post WHERE tweet_id = ?", (tweet_id,)).fetchone()
        if row is not None:
            self.conn.execute("DELETE FROM post_fts WHERE rowid = ?", (row[0],))
            self.conn.execute("DELETE FROM post WHERE id = ?", (row[0],))
        if text:
            post_id = self.conn.execute(
                "INSERT INTO post (tweet_id, text) VALUES (?, ?)", (tweet_id, text)
            ).lastrowid
            self.conn.execute("INSERT INTO post_fts (rowid, text) VALUES (?, ?)", (post_id, text))


def _open_for_reading(archive_db_path: Path) -> sqlite3.Connection | None:
    """The sidecar beside an archive, or None when OCR hasn't written one this layout reads."""
    path = ocr_db_beside(archive_db_path)
    if not path.exists():
        return None
    conn = connect_read_only(path)
    try:
        if conn.execute("PRAGMA user_version").fetchone()[0] == SCHEMA_VERSION:
            return conn
    except sqlite3.DatabaseError:
        pass
    conn.close()
    return None


def _part_states(conn: sqlite3.Connection) -> PartStates:
    return {
        (row[0], row[1], row[2]): (row[3], row[4])
        for row in conn.execute("SELECT tweet_id, media_key, part, reader, error FROM media_part")
    }


def ocr_part_states(archive_db_path: Path) -> PartStates:
    """OcrIndex.read_parts without creating the sidecar; empty when OCR hasn't run."""
    conn = _open_for_reading(archive_db_path)
    if conn is None:
        return {}
    try:
        return _part_states(conn)
    finally:
        conn.close()


def ocr_text_matches(archive_db_path: Path, fts_query: str) -> list[tuple[str, float]]:
    """(tweet_id, BM25 rank) for each post whose media text matches an FTS5 query.

    The query is the one prepared for the archive's index, and the sidecar uses the same
    tokenizer, so both match alike.
    """
    if not fts_query:
        return []
    conn = _open_for_reading(archive_db_path)
    if conn is None:
        return []
    try:
        return [
            (str(tweet_id), float(rank))
            for tweet_id, rank in conn.execute(
                "SELECT post.tweet_id, post_fts.rank FROM post_fts "
                "JOIN post ON post.id = post_fts.rowid WHERE post_fts MATCH ?",
                (fts_query,),
            )
        ]
    finally:
        conn.close()


def _reading_payload(row: Sequence[Any], lines: list[dict[str, Any]]) -> dict[str, Any]:
    media_key, part, time_ms, width, height = row
    return {
        "media_key": media_key,
        "part": part,
        "time_ms": time_ms,
        "width": width,
        "height": height,
        "lines": lines,
    }


_READINGS_SQL = (
    "SELECT reading.tweet_id, reading.media_key, reading.part, reading.time_ms, "
    "reading.width, reading.height, reading.lines FROM reading "
    "JOIN media_part USING (tweet_id, media_key, part) "
    "WHERE reading.tweet_id IN ({marks}) "
    "ORDER BY reading.tweet_id, media_part.position, reading.media_key, "
    "reading.part = 'frames', reading.time_ms"
)


def ocr_post_text(archive_db_path: Path, tweet_id: str) -> dict[str, Any] | None:
    """A post's media text: its merged text, the parts read, and each reading's lines.

    None when no part of the post's media has been read.
    """
    conn = _open_for_reading(archive_db_path)
    if conn is None:
        return None
    try:
        parts = conn.execute(
            "SELECT media_key, part, reader, read_at, error FROM media_part "
            "WHERE tweet_id = ? ORDER BY position, media_key, part = 'frames'",
            (tweet_id,),
        ).fetchall()
        if not parts:
            return None
        text = conn.execute("SELECT text FROM post WHERE tweet_id = ?", (tweet_id,)).fetchone()
        readings = [
            _reading_payload(row[1:6], json.loads(row[6]))
            for row in conn.execute(_READINGS_SQL.format(marks="?"), (tweet_id,))
        ]
    finally:
        conn.close()
    return {
        "tweet_id": tweet_id,
        "text": text[0] if text else "",
        "parts": [
            {"media_key": key, "part": part, "reader": reader, "read_at": read_at, "error": error}
            for key, part, reader, read_at, error in parts
        ],
        "readings": readings,
    }


def ocr_post_texts(archive_db_path: Path, tweet_ids: Iterable[str]) -> dict[str, str]:
    """Each post's merged media text, for posts whose media OCR has read text in."""
    conn = _open_for_reading(archive_db_path)
    if conn is None:
        return {}
    unique = list(dict.fromkeys(tweet_ids))
    texts: dict[str, str] = {}
    try:
        for start in range(0, len(unique), 500):
            chunk = unique[start : start + 500]
            marks = ", ".join("?" for _ in chunk)
            for tweet_id, text in conn.execute(
                f"SELECT tweet_id, text FROM post WHERE tweet_id IN ({marks})", chunk
            ):
                if text:
                    texts[tweet_id] = text
    finally:
        conn.close()
    return texts


def _fold(word: str) -> str:
    # FTS5's default tokenizer folds case and Latin diacritics; matching words the same way
    # marks what the index matched.
    decomposed = unicodedata.normalize("NFKD", word.casefold())
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def _words(text: str) -> list[str]:
    """Folded line_words(text), one for each, so an index names a word of the line."""
    return [_fold(word.group()) for word in line_words(text)]


def _term_patterns(highlight_terms: Iterable[str]) -> list[tuple[list[str], bool]]:
    """Each text term as its words and whether its last word is a prefix."""
    patterns = []
    for term in highlight_terms:
        if term.startswith("#"):  # a hashtag filter, matched against entities, not text
            continue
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


def ocr_matching_lines(
    archive_db_path: Path, tweet_ids: Sequence[str], highlight_terms: Iterable[str]
) -> dict[str, list[dict[str, Any]]]:
    """For each post, the readings with lines that contain a search's terms, and those lines.

    Lines are matched word by word as the archive's index tokenizes them, and each line lists
    the indexes of its matching words in `matched`. A video can match in several frames; each
    is listed with its time, earliest first.
    """
    patterns = _term_patterns(highlight_terms)
    if not patterns or not tweet_ids:
        return {}
    conn = _open_for_reading(archive_db_path)
    if conn is None:
        return {}
    matches: dict[str, list[dict[str, Any]]] = {}
    try:
        for start in range(0, len(tweet_ids), 500):
            chunk = list(tweet_ids[start : start + 500])
            sql = _READINGS_SQL.format(marks=", ".join("?" * len(chunk)))
            for row in conn.execute(sql, chunk):
                lines = []
                for line in json.loads(row[6]):
                    matched = _matched_words(_words(line["text"]), patterns)
                    if matched:
                        lines.append({**line, "matched": matched})
                if lines:
                    matches.setdefault(row[0], []).append(_reading_payload(row[1:6], lines))
    finally:
        conn.close()
    return matches


def ocr_post_languages(conn: sqlite3.Connection) -> dict[str, int]:
    """How many of the core posts with a saved image or video each language has.

    The language is X's code for the post's text ("" when it has none), which suggests what
    the images carry: Settings uses it to pick which languages to read.
    """
    rows = conn.execute(
        f"""
        {_CORE_POSTS},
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
