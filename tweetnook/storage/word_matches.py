"""The posts one searched word finds, and the rank relevance gives each.

A word is looked for in a post's own text, its author's name and the text read from its
media. Relevance ranks a post by where the word was found, in that order. BM25 can't decide
between them: each index scores a word by how rare it is there, so a word common in posts and
rare in images would put every image ahead of the posts written about it.
"""

from __future__ import annotations

from .common import Clause

# BM25 only orders posts whose word was found in the same place. Squeezed below 1, it can't
# lift a post past the next place, 10 away, until a search has more words than anyone types.
_PLACE_SCORE = {"text": 30, "author": 20, "media": 10}
# A pasted link or ID puts its post first, whatever else matches.
_POST_ID_RANK = "-1000000.0"

_POST_COLUMNS = {
    "text": "{text note_tweet_text}",
    "author": "{author_username author_display_name}",
}


def place_score(place: str, score: float) -> float:
    """What a match in one place adds to a post's relevance; ``score`` orders that place's own."""
    return _PLACE_SCORE[place] + score / (1 + score)


def _rank(index: str, place: str) -> str:
    # Rank is a BM25 score negated, so the lowest comes first; this is -place_score().
    return f"MIN({index}.rank / (1.0 - {index}.rank)) - {_PLACE_SCORE[place]}.0"


def word_matches(
    query: str,
    *,
    membership: Clause,
    ranked: bool,
    media: bool,
    narrowed: bool = False,
    tweet_id: str | None = None,
) -> Clause:
    """A SELECT of (tweet_id, rank), one row per post whose ``membership`` rows match.

    ``query`` is a prepared FTS5 expression. ``media`` looks in the text read from media too.
    ``narrowed`` keeps to the posts in the ``structured_candidates`` CTE. ``tweet_id`` is a
    post the word names, which matches as well. Without ``ranked`` every rank is 0.
    """
    candidates = (
        " AND archive.tweet_id IN (SELECT tweet_id FROM structured_candidates)" if narrowed else ""
    )
    selects: list[Clause] = []
    if ranked:
        # BM25 initialization per row is costly for common terms, so even a narrowed search
        # scans FTS and ranks only the rows of its candidates.
        selects.extend(
            Clause(
                f"SELECT archive.tweet_id AS tweet_id, {_rank('archive_fts', place)} AS rank "
                "FROM archive_fts CROSS JOIN archive ON archive.rowid = archive_fts.rowid "
                f"WHERE archive_fts MATCH ? AND {membership.sql}{candidates} "
                "GROUP BY archive.tweet_id",
                (f"{columns} : ({query})", *membership.params),
            )
            for place, columns in _POST_COLUMNS.items()
        )
    else:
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
    if media:
        rank = _rank("ocr_text_fts", "media") if ranked else "0.0"
        selects.append(
            Clause(
                f"SELECT archive.tweet_id AS tweet_id, {rank} AS rank FROM ocr_text_fts "
                "CROSS JOIN ocr_text ON ocr_text.rowid = ocr_text_fts.rowid "
                "CROSS JOIN archive INDEXED BY idx_archive_tweet_id "
                "ON archive.tweet_id = ocr_text.tweet_id "
                f"WHERE ocr_text_fts MATCH ? AND {membership.sql}{candidates} "
                "GROUP BY archive.tweet_id",
                (query, *membership.params),
            )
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
