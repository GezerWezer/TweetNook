"""The posts one searched word finds, and the rank relevance gives each.

A word is looked for in a post's own text, its author's name and the text read from its
media, unless ``in:`` says otherwise; descriptions are only looked in when it names them.
Relevance ranks a post by where the word was found, in that order. BM25 can't decide between
them: each index scores a word by how rare it is there, so a word common in posts and rare in
images would put every image ahead of the posts written about it.
"""

from __future__ import annotations

from .common import Clause
from .record_types import RecordType

# A description is written about a post rather than part of it, and the card doesn't show it,
# so a match there would look like a mistake to someone who didn't ask for it.
DEFAULT_PLACES = frozenset({"text", "author", "media"})

# BM25 only orders posts whose word was found in the same place. Squeezed below 1, it can't
# lift a post past the next place, 10 away, until a search has more words than anyone types.
_PLACE_SCORE = {"text": 30, "author": 20, "media": 10, "description": 0}
# A pasted link or ID puts its post first, whatever else matches.
_POST_ID_RANK = "-1000000.0"

_POST_COLUMNS = {
    "text": "{text note_tweet_text}",
    "author": "{author_username author_display_name}",
}

# A post is found by its description or by that of a post it quotes, as with description:.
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


def place_score(place: str, score: float) -> float:
    """What a match in one place adds to a post's relevance; ``score`` orders that place's own."""
    return _PLACE_SCORE[place] + score / (1 + score)


def word_matches(
    query: str,
    *,
    places: frozenset[str],
    membership: Clause,
    ranked: bool,
    narrowed: bool = False,
    tweet_id: str | None = None,
) -> Clause:
    """A SELECT of (tweet_id, rank), one row per post whose ``membership`` rows match.

    ``query`` is a prepared FTS5 expression and ``places`` where to look for it. ``narrowed``
    keeps to the posts in the ``structured_candidates`` CTE. ``tweet_id`` is a post the word
    names, which matches as well. Without ``ranked`` every rank is 0.
    """
    candidates = (
        " AND archive.tweet_id IN (SELECT tweet_id FROM structured_candidates)" if narrowed else ""
    )
    selects: list[Clause] = []

    def add(place: str, index: str, source: str, where: str, *queries: str) -> None:
        # Rank is a BM25 score negated, so the lowest comes first; this is -place_score().
        rank = f"MIN({index}.rank / (1.0 - {index}.rank)) - {_PLACE_SCORE[place]}.0"
        selects.append(
            Clause(
                f"SELECT archive.tweet_id AS tweet_id, {rank if ranked else '0.0'} AS rank "
                f"FROM {source} WHERE {where}{membership.sql}{candidates} "
                "GROUP BY archive.tweet_id",
                (*queries, *membership.params),
            )
        )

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
        add(
            "media",
            "ocr_text_fts",
            "ocr_text_fts CROSS JOIN ocr_text ON ocr_text.rowid = ocr_text_fts.rowid "
            "CROSS JOIN archive INDEXED BY idx_archive_tweet_id "
            "ON archive.tweet_id = ocr_text.tweet_id",
            "ocr_text_fts MATCH ? AND ",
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
