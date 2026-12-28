"""The posts a searched word finds, and what each match adds to relevance.

A word is looked for in a post's own text, its author's name and the text read from its
media, unless ``in:`` says otherwise; descriptions are only looked in when it names them.

BM25 can't be compared between those places: each index scores a word by how rare it is
there, so a word common in posts and rare in images would put every image ahead of the posts
written about it. A match therefore counts as a share of the word's best match in the same
index. One word says little more about a post, so where it was found decides. With more, a
post that has them together is likelier to be the one meant than a post that has them
scattered, wherever they are.
"""

from __future__ import annotations

from .common import Clause, join_clauses
from .record_types import RecordType

# A description is written about a post rather than part of it, and the card doesn't show it,
# so a match there would look like a mistake to someone who didn't ask for it.
MEDIA_TABLES = ("ocr_text", "caption_text", "alt_text")
DEFAULT_PLACES = frozenset({"text", "author", "media"})

# The places from best to worst. For one word a whole step apart, more than any match is worth;
# for several only enough to settle a near tie.
_PLACE_LEVEL = {"text": 3, "author": 2, "media": 1, "description": 0}
_SEVERAL_WORDS_STEP = 0.02
# What two words next to each other in a search add to a post that has them side by side, and
# to one that has them in either order with a few others between.
SIDE_BY_SIDE = 1.0
NEARBY = 0.5
NEARBY_WORDS = 4
# A pasted link or ID puts its post first, whatever else matches.
_POST_ID_RANK = "-1000000.0"

_POST_COLUMNS = {
    "text": "{text note_tweet_text}",
    "author": "{author_username author_display_name}",
}

# A post is found by its description or by that of a post it quotes, as with tag:.
_DESCRIBED = (
    "(SELECT described.tweet_id, post_description_fts.rank AS rank FROM post_description_fts "
    "CROSS JOIN post_descriptions described ON described.rowid = post_description_fts.rowid "
    "WHERE post_description_fts MATCH ? UNION ALL "
    "SELECT relation.tweet_id, post_description_fts.rank FROM post_description_fts "
    "CROSS JOIN post_descriptions described ON described.rowid = post_description_fts.rowid "
    "CROSS JOIN archive relation INDEXED BY idx_archive_target_tweet_id "
    "ON relation.target_tweet_id = described.tweet_id "
    f"AND relation.record_type = '{RecordType.TWEET_RELATION}' "
    "AND relation.relation_type = 'quote_of' "
    "WHERE post_description_fts MATCH ?) AS found"
)


def place_bonus(place: str, words: int) -> float:
    """What a match in ``place`` adds to its strength, 0 to 1, in a search for ``words`` words."""
    return _PLACE_LEVEL[place] * (1.0 if words == 1 else _SEVERAL_WORDS_STEP)


def word_matches(
    query: str,
    *,
    places: frozenset[str],
    membership: Clause,
    ranked: bool,
    words: int = 1,
    narrowed: bool = False,
    tweet_id: str | None = None,
) -> Clause:
    """A SELECT of (tweet_id, rank), one row per post whose ``membership`` rows match.

    ``query`` is a prepared FTS5 expression and ``places`` where to look for it. ``narrowed``
    keeps to the posts in the ``structured_candidates`` CTE. ``tweet_id`` is a post the word
    names, which matches as well. ``words`` is how many the whole search looks for. The lowest
    rank is the best match; without ``ranked`` every rank is 0.
    """
    candidates = (
        " AND archive.tweet_id IN (SELECT tweet_id FROM structured_candidates)" if narrowed else ""
    )
    selects: list[Clause] = []

    def add(place: str, index: str, source: str, where: str, *queries: str) -> None:
        rank = f"MIN({index}.rank)" if ranked else "0.0"
        found = (
            f"SELECT archive.tweet_id AS tweet_id, {rank} AS rank "
            f"FROM {source} WHERE {where}{membership.sql}{candidates} "
            "GROUP BY archive.tweet_id"
        )
        if ranked:
            # FTS5 negates BM25 so that the lowest is the best match, and so does this.
            bonus = place_bonus(place, words) + (0.01 if index == "caption_text_fts" else 0)
            found = f"SELECT tweet_id, -(rank / MIN(rank) OVER ()) - {bonus} AS rank FROM ({found})"
        selects.append(Clause(found, (*queries, *membership.params)))

    in_post = [place for place in _POST_COLUMNS if place in places]
    if ranked or len(in_post) == 1:
        # BM25 initialization per row is costly for common terms, so even a narrowed search
        # scans FTS and ranks only the rows of its candidates.
        for place in in_post:
            add(
                place,
                "archive_fts",
                "archive_fts CROSS JOIN archive ON archive.rowid = archive_fts.rowid",
                "archive_fts MATCH ? AND ",
                f"{_POST_COLUMNS[place]} : ({query})",
            )
    elif in_post:
        # A narrowed search includes every membership of its candidates: text and author
        # predicates may match different rows.
        source = (
            "structured_candidates CROSS JOIN archive INDEXED BY idx_archive_tweet_id "
            "ON archive.tweet_id = structured_candidates.tweet_id "
            "CROSS JOIN archive_fts ON archive_fts.rowid = archive.rowid"
            if narrowed
            else "archive_fts JOIN archive ON archive.rowid = archive_fts.rowid"
        )
        selects.append(
            Clause(
                f"SELECT archive.tweet_id AS tweet_id, 0.0 AS rank FROM {source} "
                f"WHERE archive_fts MATCH ? AND {membership.sql} GROUP BY archive.tweet_id",
                (query, *membership.params),
            )
        )
    if "media" in places:
        for table in MEDIA_TABLES:
            index = f"{table}_fts"
            add(
                "media",
                index,
                f"{index} CROSS JOIN {table} ON {table}.rowid = {index}.rowid "
                f"CROSS JOIN archive INDEXED BY idx_archive_tweet_id "
                f"ON archive.tweet_id = {table}.tweet_id",
                f"{index} MATCH ? AND ",
                query,
            )
    if "description" in places:
        add(
            "description",
            "found",
            f"{_DESCRIBED} CROSS JOIN archive INDEXED BY idx_archive_tweet_id "
            "ON archive.tweet_id = found.tweet_id",
            "",
            query,
            query,
        )
    if tweet_id is not None:
        # Part of the text relation, so the search stays led by FTS.
        rank = _POST_ID_RANK if ranked else "0.0"
        selects.append(
            Clause(
                f"SELECT archive.tweet_id AS tweet_id, {rank} AS rank FROM archive "
                f"WHERE archive.tweet_id = ? AND {membership.sql}",
                (tweet_id, *membership.params),
            )
        )
    if len(selects) == 1:
        return selects[0]
    union = " UNION ALL ".join(select.sql for select in selects)
    return Clause(
        f"SELECT tweet_id, MIN(rank) AS rank FROM ({union}) GROUP BY tweet_id",
        tuple(param for select in selects for param in select.params),
    )


def words_together(
    first: tuple[str, ...], second: tuple[str, ...], *, places: frozenset[str]
) -> Clause:
    """A SELECT of (tweet_id, score) for posts with two words together in one of ``places``.

    Each word is the prepared FTS5 terms that match it. A post can appear more than once.
    """
    pairs = [(left, right) for left in first for right in second]
    expressions = (
        (SIDE_BY_SIDE, " OR ".join(f"{left} + {right}" for left, right in pairs)),
        (NEARBY, " OR ".join(f"NEAR({left} {right}, {NEARBY_WORDS})" for left, right in pairs)),
    )
    in_post = [columns for place, columns in _POST_COLUMNS.items() if place in places]
    selects: list[Clause] = []
    for score, expression in expressions:
        if in_post:
            columns = "" if len(in_post) == len(_POST_COLUMNS) else f"{in_post[0]} : "
            selects.append(
                Clause(
                    f"SELECT archive.tweet_id AS tweet_id, {score} AS score FROM archive_fts "
                    "CROSS JOIN archive ON archive.rowid = archive_fts.rowid "
                    "WHERE archive_fts MATCH ?",
                    (f"{columns}({expression})",),
                )
            )
        if "media" in places:
            for table in MEDIA_TABLES:
                selects.append(
                    Clause(
                        f"SELECT {table}.tweet_id AS tweet_id, {score} AS score FROM {table}_fts "
                        f"CROSS JOIN {table} ON {table}.rowid = {table}_fts.rowid "
                        f"WHERE {table}_fts MATCH ?",
                        (expression,),
                    )
                )
        if "description" in places:
            selects.append(
                Clause(
                    f"SELECT found.tweet_id AS tweet_id, {score} AS score FROM {_DESCRIBED}",
                    (expression, expression),
                )
            )
    return join_clauses(" UNION ALL ", selects)


def closeness(first: list[tuple[int, int]], second: list[tuple[int, int]]) -> float:
    """words_together()'s score from where two words are in one text, as (start, word count)."""
    second_starts = {start for start, _ in second}
    if any(start + width in second_starts for start, width in first):
        return SIDE_BY_SIDE
    first_starts = {start for start, _ in first}
    near = any(
        other in starts
        for spans, starts in ((first, second_starts), (second, first_starts))
        for start, width in spans
        for other in range(start, start + width + NEARBY_WORDS + 1)
    )
    return NEARBY if near else 0.0
