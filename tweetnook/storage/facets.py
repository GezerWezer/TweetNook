"""Counts of a search's matching posts, grouped by a facet such as author, month or tag."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
from typing import Any

from .common import listed_tweet_sql
from .record_types import RecordType
from .search import SearchMixin

# Each is bucketed by when the post was published, in UTC.
TIME_FACETS = {"year": "%Y", "month": "%Y-%m", "day": "%Y-%m-%d", "hour": "%H"}
VALUE_FACETS = frozenset({"author", "tag", "hashtag", "mention", "domain", "lang", "media_type"})
FACETS = frozenset(TIME_FACETS) | VALUE_FACETS

# Every membership row of a matching post: its author, language and list facts are the
# same post's, so any row will do, and collection scope was already applied in matches.
_MEMBERS = (
    "JOIN archive AS member INDEXED BY idx_archive_membership "
    f"ON member.tweet_id = matches.tweet_id AND member.record_type = '{RecordType.TWEET}'"
)
_ATTACHMENTS = (
    "LEFT JOIN archive AS attached INDEXED BY idx_archive_search_attachment "
    "ON attached.tweet_id = matches.tweet_id "
    f"AND attached.record_type IN ('{RecordType.MEDIA}', '{RecordType.URL_REF}') "
)

_VALUE_SQL = {
    "author": (
        "member.author_id, member.author_username, member.author_display_name",
        _MEMBERS,
    ),
    "lang": ("member.lang", _MEMBERS),
    "hashtag": (
        "facts.hashtags",
        f"{_MEMBERS} LEFT JOIN archive_tweet_facts AS facts ON facts.row_key = member.row_key",
    ),
    "mention": (
        "facts.mentions",
        f"{_MEMBERS} LEFT JOIN archive_tweet_facts AS facts ON facts.row_key = member.row_key",
    ),
    # The tag list counts only finished annotations, so these counts agree with it.
    "tag": (
        "tags.tag_key, tags.tag",
        "LEFT JOIN tweetnook_tags AS tags ON tags.tweet_id = matches.tweet_id AND tags.counted = 1",
    ),
    "domain": (
        "attached.url_host",
        f"{_ATTACHMENTS} AND attached.record_type = '{RecordType.URL_REF}'",
    ),
    # A link card's image is the link's, not attached media, as in has:media.
    "media_type": (
        "attached.media_type",
        f"{_ATTACHMENTS} AND attached.record_type = '{RecordType.MEDIA}' "
        "AND COALESCE(attached.source, '') != 'link_card'",
    ),
}


@dataclass(slots=True)
class FacetBucket:
    key: str
    count: int
    author: dict[str, Any] | None = None


@dataclass(slots=True)
class FacetCounts:
    total: int
    buckets: list[FacetBucket] = field(default_factory=list)
    truncated: bool = False


def _list_values(stored: str | None) -> list[str]:
    # Fact lists are values wrapped in char(31), lowercased when stored.
    return [value for value in (stored or "").split("\x1f") if value]


class FacetsMixin(SearchMixin):
    def facet_counts(
        self,
        query_groups: tuple[tuple[dict[str, Any], ...], ...],
        *,
        collections: set[str] | None,
        by: str,
        limit: int,
        exclude_hidden: bool,
        exclude_uncaptured: bool,
    ) -> FacetCounts:
        """How many of the posts a search matches fall in each bucket of ``by``.

        Time buckets come complete and in order. Value buckets are most posts first and
        cut to ``limit``; a post with several values (tags, hashtags) counts in each.
        """
        if by not in FACETS:
            raise ValueError(f"Unsupported facet: {by}")
        excluded_expr = listed_tweet_sql(
            "archive.tweet_id",
            exclude_hidden=exclude_hidden,
            exclude_uncaptured=exclude_uncaptured,
        )
        matches = self._search_matches(
            query_groups, collections=collections, sort="newest", excluded_expr=excluded_expr
        )
        if matches is None:
            return FacetCounts(total=0)
        with_sql, params = matches

        if by in TIME_FACETS:
            rows = self.conn.execute(
                f"{with_sql} SELECT strftime(?, matches.created_at_ts, 'unixepoch') AS key, "
                "COUNT(*) FROM matches GROUP BY key",
                [*params, TIME_FACETS[by]],
            ).fetchall()
            total = sum(row[1] for row in rows)
            return FacetCounts(
                total=total,
                buckets=sorted(
                    (FacetBucket(row[0], row[1]) for row in rows if row[0] is not None),
                    key=lambda bucket: bucket.key,
                ),
            )

        columns, joins = _VALUE_SQL[by]
        posts: set[str] = set()
        values: dict[str, set[str]] = {}
        details: dict[str, dict[str, Any]] = {}
        for row in self.conn.execute(
            f"{with_sql} SELECT matches.tweet_id, {columns} FROM matches {joins}", params
        ):
            tweet_id = row[0]
            posts.add(tweet_id)
            if by == "author":
                if row[1]:
                    values.setdefault(row[1], set()).add(tweet_id)
                    known = details.setdefault(row[1], {"id": row[1]})
                    known.setdefault("username", row[2])
                    known.setdefault("display_name", row[3])
            elif by == "tag":
                if row[1]:
                    values.setdefault(row[1], set()).add(tweet_id)
                    # The tag list shows the least spelling of a key; match it.
                    shown = details.setdefault(row[1], {"tag": row[2]})
                    shown["tag"] = min(shown["tag"], row[2])
            elif by in {"hashtag", "mention"}:
                for value in _list_values(row[1]):
                    values.setdefault(value, set()).add(tweet_id)
            elif row[1]:
                values.setdefault(str(row[1]), set()).add(tweet_id)

        counted = Counter({key: len(ids) for key, ids in values.items()})
        ranked = sorted(counted.items(), key=lambda item: (-item[1], item[0]))
        buckets = []
        for key, count in ranked[:limit]:
            if by == "author":
                buckets.append(FacetBucket(key, count, author=details[key]))
            elif by == "tag":
                buckets.append(FacetBucket(details[key]["tag"], count))
            else:
                buckets.append(FacetBucket(key, count))
        return FacetCounts(total=len(posts), buckets=buckets, truncated=len(ranked) > limit)
