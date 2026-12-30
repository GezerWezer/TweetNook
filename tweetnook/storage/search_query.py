"""Shared archive tweet search used by the CLI and Web API."""

from __future__ import annotations

import base64
import hashlib
import json
import math
import re
import secrets
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

from tweetnook.core.collection_names import normalize_collection_name
from tweetnook.storage.common import (
    COMMUNITY_NOTE_TWEET_IDS_SQL,
    HIDDEN_TWEET_IDS_SQL,
    UNCAPTURED_TWEET_IDS_SQL,
    Clause,
    tag_key,
)
from tweetnook.storage.facets import FacetCounts
from tweetnook.storage.like_order import LIKE_SORTS
from tweetnook.storage.ordering import ADDED_SORTS
from tweetnook.storage.spellings import other_spellings
from tweetnook.storage.word_matches import DEFAULT_PLACES

from .record_types import RecordType

_FILTER_KEYS = frozenset(
    {
        "from",
        "to",
        "mentions",
        "added_since",
        "added_until",
        "since",
        "until",
        "since_time",
        "until_time",
        "since_id",
        "max_id",
        "has",
        "is",
        "filter",
        "min_retweets",
        "min_faves",
        "min_replies",
        "conversation_id",
        "quoted_tweet_id",
        "url",
        "source",
        "card_name",
        "tag",
        "hashtag",
        "lang",
        "in",
    }
)
_FILTER_VALUES = {
    # Not a filter on posts: it says where the search's words are looked for.
    "in": frozenset({"text", "media", "description"}),
    "has": frozenset({"article", "media", "image", "video", "links", "note"}),
    "is": frozenset(
        {
            "hidden",
            "missing",
            "quote",
            "reply",
            "resurrected",
            "retweet",
            "thread",
            "uncaptured",
            "verified",
        }
    ),
    "filter": frozenset(
        {
            "articles",
            "images",
            "links",
            "media",
            "native_video",
            "nativeretweets",
            "quote",
            "replies",
            "self_threads",
            "threads",
            "verified",
            "videos",
        }
    ),
}
# Filters that take several values joined by commas, any of which can match. Repeating the
# filter needs every value instead: has:image has:video.
_LIST_FILTERS = frozenset(
    {
        "from",
        "to",
        "mentions",
        "has",
        "is",
        "in",
        "filter",
        "conversation_id",
        "quoted_tweet_id",
        "url",
        "source",
        "card_name",
        "tag",
        "hashtag",
        "lang",
    }
)
_NUMERIC_FILTERS = frozenset(
    {
        "since_time",
        "until_time",
        "since_id",
        "max_id",
        "min_retweets",
        "min_faves",
        "min_replies",
    }
)
_TOKEN_PATTERN = re.compile(r'-?[\w_]+:(?:"[^"]*"|[^\s]+)|-?"[^"]*"|[^\s]+')
# A pasted post link: x.com and twitter.com (with any subdomain) and the FxTwitter
# mirrors, with or without a scheme, query string or trailing /photo/1.
_POST_URL_PATTERN = re.compile(
    r"(?:https?://)?(?:[\w-]+\.)*(?:x|twitter|fxtwitter|vxtwitter|fixupx|fixvx)\.com"
    r"/(?:[^/\s]+|i/web)/status(?:es)?/(\d+)(?:[/?#]\S*)?",
    re.IGNORECASE,
)


class SearchQueryError(ValueError):
    """Raised when a shared search query is malformed."""


class SearchCursorError(SearchQueryError):
    """The cursor wasn't issued for this search, or isn't a cursor at all."""


class SearchCursorExpiredError(SearchQueryError):
    """The derived ordering changed while the caller was paging through it."""


class SearchSortError(SearchQueryError):
    """The sort order doesn't apply to the collections searched."""


@dataclass(frozen=True, slots=True)
class SearchClause:
    kind: Literal["text", "filter"]
    value: str
    key: str | None = None
    negated: bool = False
    numeric_value: int | float | None = None
    # A text clause that is a post ID or post link also matches that post.
    tweet_id: str | None = None
    # A filter's values: more than one when they were joined by commas.
    values: tuple[str, ...] = ()

    @property
    def spellings(self) -> tuple[str, ...]:
        """A text clause's term as written, then the others that match it."""
        return (self.value, *other_spellings(self.value))


@dataclass(frozen=True, slots=True)
class ParsedSearchQuery:
    groups: tuple[tuple[SearchClause, ...], ...]
    # Where the words are looked for, as in: chooses; the filters don't depend on it.
    places: frozenset[str] = DEFAULT_PLACES

    @property
    def has_or(self) -> bool:
        return any(len(group) > 1 for group in self.groups)

    @property
    def has_text(self) -> bool:
        return any(clause.kind == "text" for group in self.groups for clause in group)

    @property
    def has_positive_text(self) -> bool:
        return any(
            clause.kind == "text" and not clause.negated
            for group in self.groups
            for clause in group
        )

    def _positive(self) -> Iterator[SearchClause]:
        return (clause for group in self.groups for clause in group if not clause.negated)

    def _words_in(self, place: str) -> list[str]:
        """The words looked for in one place, each spelling, keeping phrases and prefixes."""
        if place not in self.places:
            return []
        return [
            term
            for clause in self._positive()
            if clause.kind == "text"
            for term in clause.spellings
        ]

    def positive_text_terms(self) -> list[str]:
        """The single words to mark in a post's text."""
        return list(
            dict.fromkeys(
                part for term in self._words_in("text") for part in _strip_quotes(term).split()
            )
        )

    def highlight_terms(self) -> list[str]:
        """Words and hashtags to mark in a post's text, preserving phrase and prefix syntax."""
        words = "text" in self.places
        return list(
            dict.fromkeys(
                term
                for clause in self._positive()
                if clause.key == "hashtag" or (words and clause.kind == "text")
                for term in (
                    clause.spellings
                    if clause.kind == "text"
                    else [f"#{value}" for value in clause.values]
                )
            )
        )

    def media_terms(self) -> list[str]:
        """Words to mark in the text read from a post's media."""
        return list(dict.fromkeys(self._words_in("media")))

    def description_terms(self) -> list[str]:
        """Words to mark in a post's description."""
        return list(dict.fromkeys(self._words_in("description")))


@dataclass(slots=True)
class SearchPage:
    rows: list[dict[str, Any]]
    total: int | None
    page: int
    pages: int | None
    has_more: bool
    truncated: bool = False
    next_cursor: str | None = None


def _read_page_cursor(token: str, context: str, mode: str) -> dict[str, Any]:
    try:
        if len(token) > 4096:
            raise ValueError
        value = json.loads(
            base64.b64decode(token + "=" * (-len(token) % 4), altchars=b"-_", validate=True)
        )
        if not isinstance(value, dict) or value.get("v") != 1:
            raise ValueError
        if value.get("context") != context or value.get("mode") != mode:
            raise ValueError
        for key in ("page", "offset"):
            if type(value.get(key)) is not int or not 0 <= value[key] < 2**31:
                raise ValueError
        if value["page"] < 1:
            raise ValueError
        after = value.get("after")
        if not isinstance(after, dict):
            raise ValueError
        if mode == "feed":
            if not isinstance(after.get("tweet_id"), str) or not 0 < len(after["tweet_id"]) <= 256:
                raise ValueError
            for key in ("created_at_ts", "sort_index"):
                number = after[key]
                if number is not None and (
                    type(number) is not int or not -(2**63) <= number < 2**63
                ):
                    raise ValueError
        if mode == "like":
            for key in ("like_position", "revision"):
                if type(after.get(key)) is not int or not 0 <= after[key] < 2**63:
                    raise ValueError
        if "seed" in value and (type(value["seed"]) is not int or not 0 <= value["seed"] < 2**31):
            raise ValueError
        return value
    except (ValueError, TypeError, KeyError, UnicodeError, RecursionError) as exc:
        raise SearchCursorError("Invalid pagination cursor for this search.") from exc


def _strip_quotes(value: str) -> str:
    if value.startswith('"') and value.endswith('"'):
        return value[1:-1]
    return value


def _filter_values(key: str, value: str) -> tuple[str, ...]:
    """The values a filter names. A comma with nothing on one side of it separates nothing."""
    if key not in _LIST_FILTERS:
        return (value,)
    parts = (part.strip() for part in value.split(","))
    return tuple(dict.fromkeys(part for part in parts if part)) or (value,)


def _validate_filter(key: str, value: str) -> int | float | None:
    if key not in _FILTER_KEYS:
        raise SearchQueryError(f"Unsupported search filter: {key}:")
    if not value:
        raise SearchQueryError(f"Search filter {key}: requires a value.")
    allowed = _FILTER_VALUES.get(key)
    if allowed is not None and value not in allowed:
        choices = ", ".join(sorted(allowed))
        raise SearchQueryError(f"Unsupported {key}: value {value!r}. Expected one of: {choices}.")
    if key in {"since", "until"} and _parse_twitter_date(value) is None:
        raise SearchQueryError(f"Search filter {key}: expects YYYY-MM-DD.")
    if key in {"added_since", "added_until"}:
        added = _parse_added_time(value)
        if added is None:
            raise SearchQueryError(
                f"Search filter {key}: expects YYYY-MM-DD or a UTC time such as "
                "2026-05-01T12:30:00Z."
            )
        return added
    if key in _NUMERIC_FILTERS:
        try:
            number = float(value) if key.endswith("_time") else int(value)
        except ValueError as exc:
            raise SearchQueryError(f"Search filter {key}: expects a number.") from exc
        if isinstance(number, float):
            if not math.isfinite(number):
                raise SearchQueryError(f"Search filter {key}: expects a finite timestamp.")
        elif not -(2**63) <= number < 2**63:
            raise SearchQueryError(f"Search filter {key}: expects a signed 64-bit integer.")
        return number
    return None


_PLACE_IN_OR = "in: applies to every word of a search, so it can't be an OR alternative."


def parse_search_query(query: str | None) -> ParsedSearchQuery:
    """Parse implicit-AND search text with adjacent-clause OR groups."""
    groups: list[list[SearchClause]] = []
    chosen_places: set[str] = set()
    excluded_places: set[str] = set()
    after_place = False
    join_with_or = False
    negate_next = False
    expecting_clause = False

    for token in _TOKEN_PATTERN.findall(query or ""):
        if token == "OR":
            if after_place:
                raise SearchQueryError(_PLACE_IN_OR)
            if not groups or join_with_or or expecting_clause:
                raise SearchQueryError("OR must appear between two search clauses.")
            join_with_or = True
            expecting_clause = True
            continue
        if token == "AND":
            if not (groups or after_place) or join_with_or or expecting_clause:
                raise SearchQueryError("AND must appear between two search clauses.")
            expecting_clause = True
            continue
        if token == "NOT":
            if negate_next:
                raise SearchQueryError("NOT must be followed by a search clause.")
            negate_next = True
            expecting_clause = True
            continue

        negated = token.startswith("-")
        if negated:
            token = token[1:]
        negated = negated ^ negate_next
        negate_next = False

        # Checked before filters: a link's scheme would otherwise read as a filter key.
        post_url = _POST_URL_PATTERN.fullmatch(token)
        filter_match = None if post_url else re.fullmatch(r'([\w_]+):("[^"]*"|[^\s]+)', token)
        if post_url:
            clause = SearchClause("text", post_url[1], negated=negated, tweet_id=post_url[1])
        elif token.isascii() and token.isdigit():
            clause = SearchClause("text", token, negated=negated, tweet_id=token)
        elif filter_match:
            key, raw_value = filter_match.groups()
            key = key.lower()
            value = _strip_quotes(raw_value).lower()
            values = _filter_values(key, value)
            for each in values:
                numeric_value = _validate_filter(key, each)
            if key == "in":
                if join_with_or:
                    raise SearchQueryError(_PLACE_IN_OR)
                (excluded_places if negated else chosen_places).update(values)
                after_place = True
                expecting_clause = False
                continue
            clause = SearchClause(
                "filter",
                value,
                key=key,
                negated=negated,
                numeric_value=numeric_value,
                values=values,
            )
        elif token.startswith("#") and len(token) > 1:
            value = token[1:].lower()
            clause = SearchClause("filter", value, key="hashtag", negated=negated, values=(value,))
        else:
            if not _strip_quotes(token).strip():
                raise SearchQueryError("Search terms cannot be empty.")
            clause = SearchClause("text", token, negated=negated)

        if join_with_or:
            groups[-1].append(clause)
        else:
            groups.append([clause])
        join_with_or = False
        expecting_clause = False
        after_place = False

    if join_with_or or negate_next or expecting_clause:
        raise SearchQueryError("Search query cannot end with an operator.")
    places = frozenset(chosen_places or DEFAULT_PLACES) - excluded_places
    if not places:
        raise SearchQueryError("These in: filters leave nowhere to look.")
    return ParsedSearchQuery(tuple(tuple(group) for group in groups), places)


def _parse_twitter_date(date_str: str) -> float | None:
    if not date_str:
        return None
    try:
        if "_" in date_str:
            parts = date_str.split("_")
            dt = datetime.strptime(f"{parts[0]} {parts[1]}", "%Y-%m-%d %H:%M:%S").replace(
                tzinfo=UTC
            )
            return dt.timestamp()
        return datetime.strptime(date_str, "%Y-%m-%d").replace(tzinfo=UTC).timestamp()
    except (ValueError, IndexError):
        return None


def _parse_added_time(value: str) -> float | None:
    """A date, or an ISO 8601 time as the API sends it, as a UTC timestamp."""
    date = _parse_twitter_date(value)
    if date is not None:
        return date
    try:
        # The parser lowercases filter values; fromisoformat wants an uppercase T and Z.
        parsed = datetime.fromisoformat(value.upper())
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.timestamp()


def _added_boundary(timestamp: float) -> str:
    """The stored form of a membership's added_at, for comparing as text.

    added_at is datetime.isoformat() in UTC, which omits a zero fraction. A boundary
    without one sorts before every time in its second ('+' < '.'), so it stays inclusive.
    """
    return datetime.fromtimestamp(math.floor(timestamp), UTC).isoformat()


def _fact(column: str) -> str:
    """Read a derived search value of the membership row being filtered.

    archive_tweet_facts holds values extracted from raw_json by triggers, so
    filters never parse each tweet's JSON during a search.
    """
    # The search joins archive_tweet_facts once as `facts` whenever a filter reads it.
    return f"facts.{column}"


def _fact_list_contains(column: str, value: str, *, fold_stored: bool = False) -> Clause:
    # Lists are values wrapped in char(31); no stored value contains one.
    if "\x1f" in value:
        return Clause("0")
    stored = f"tweetnook_casefold({_fact(column)})" if fold_stored else _fact(column)
    return Clause(f"instr({stored}, char(31) || ? || char(31)) > 0", (value,))


def _hashtag_match(value: str) -> Clause:
    # The fact trigger's LOWER folds only ASCII, and hashtags aren't limited to ASCII.
    return _fact_list_contains("hashtags", value.replace("#", "").casefold(), fold_stored=True)


def _with_quoting_posts(matching_tweet_ids: str, params: tuple[Any, ...] = ()) -> Clause:
    """Match selected tweets and their direct quoting posts, like tag searches."""
    sql = (
        "archive.tweet_id IN ("
        f"WITH matching_tags(tweet_id) AS MATERIALIZED ({matching_tweet_ids}) "
        "SELECT tweet_id FROM matching_tags "
        "UNION SELECT relation.tweet_id FROM matching_tags "
        "CROSS JOIN archive relation INDEXED BY idx_archive_target_tweet_id "
        "WHERE relation.target_tweet_id = matching_tags.tweet_id "
        f"AND relation.record_type = '{RecordType.TWEET_RELATION}' "
        "AND relation.relation_type = 'quote_of' "
        ")"
    )
    return Clause(sql, params)


def _negate(clause: Clause) -> Clause:
    return Clause(f"NOT (COALESCE(({clause.sql}), 0))", clause.params)


def _clause_filter_expr(clause: SearchClause) -> Clause | None:
    key = str(clause.key)
    if len(clause.values) == 1:
        return _normalized_filter_expr(
            key, clause.values[0], negated=clause.negated, numeric_value=clause.numeric_value
        )
    expressions = [_normalized_filter_expr(key, value) for value in clause.values]
    known = [each for each in expressions if each is not None]
    if len(known) != len(expressions):
        return None
    listed = Clause(
        "(" + " OR ".join(f"({each.sql})" for each in known) + ")",
        tuple(param for each in known for param in each.params),
    )
    if key == "tag":
        # A tag whose own name has a comma in it is that tag, not a list.
        whole = _tag_match(clause.value)
        listed = Clause(
            f"({whole.sql} OR (NOT EXISTS (SELECT 1 FROM post_tags WHERE tag_key = ?) "
            f"AND {listed.sql}))",
            (*whole.params, tag_key(clause.value), *listed.params),
        )
    return _negate(listed) if clause.negated else listed


def _tag_match(value: str) -> Clause:
    return _with_quoting_posts(
        "SELECT tweet_id FROM post_tags WHERE tag_key = ?", (tag_key(value),)
    )


def _normalized_filter_expr(
    key: str, value: str, *, negated: bool = False, numeric_value: int | float | None = None
) -> Clause | None:
    """Translate filters backed by archive columns or JSON into SQLite predicates."""
    condition = None
    related_index = "idx_archive_tweet_record"
    if (key, value) in {("has", "media"), ("filter", "media")}:
        condition = f"related.record_type = '{RecordType.MEDIA}'"
    elif (key, value) in {("has", "image"), ("filter", "images")}:
        condition = f"related.record_type = '{RecordType.MEDIA}' AND related.media_type = 'photo'"
    elif (key, value) in {
        ("has", "video"),
        ("filter", "videos"),
        ("filter", "native_video"),
    }:
        condition = (
            f"related.record_type = '{RecordType.MEDIA}' "
            "AND related.media_type IN ('video', 'animated_gif')"
        )
    elif (key, value) in {("has", "links"), ("filter", "links")}:
        condition = f"related.record_type = '{RecordType.URL_REF}'"
    elif (key, value) in {("has", "article"), ("filter", "articles")}:
        condition = f"related.record_type = '{RecordType.ARTICLE}'"
    elif (key, value) == ("is", "resurrected"):
        condition = (
            f"related.record_type = '{RecordType.TWEET_OBJECT}' "
            "AND related.enrichment_state = 'resurrected'"
        )
    elif (key, value) == ("is", "missing"):
        # Archived tweets that are no longer on X, as the check or a lookup found.
        condition = (
            f"related.record_type = '{RecordType.TWEET_OBJECT}' "
            "AND related.enrichment_state = 'terminal_unavailable'"
        )
    if condition is not None:
        if key in {"has", "filter"} and value in {"media", "image", "images"}:
            condition += " AND COALESCE(related.source, '') != 'link_card'"
        if (key, value) in {
            ("has", "media"),
            ("filter", "media"),
            ("has", "image"),
            ("filter", "images"),
            ("has", "video"),
            ("filter", "videos"),
            ("filter", "native_video"),
            ("has", "links"),
            ("filter", "links"),
        }:
            related_index = "idx_archive_search_attachment"
            condition += (
                f" AND related.record_type IN ('{RecordType.MEDIA}', '{RecordType.URL_REF}')"
            )
        related = Clause(
            f"EXISTS (SELECT 1 FROM archive AS related INDEXED BY {related_index} "
            "WHERE related.tweet_id = archive.tweet_id "
            f"AND {condition})"
        )
        return _negate(related) if negated else related

    expression = None
    if key == "from":
        expression = Clause("LOWER(COALESCE(author_username, '')) = ?", (value.replace("@", ""),))
    elif key == "to":
        expression = Clause(f"COALESCE({_fact('reply_to')}, '') = ?", (value.replace("@", ""),))
    elif key == "mentions":
        expression = _fact_list_contains("mentions", value.replace("@", ""))
    elif key in {"since", "since_time", "until", "until_time"}:
        boundary = _parse_twitter_date(value) if key in {"since", "until"} else numeric_value
        comparison = ">=" if key in {"since", "since_time"} else "<"
        expression = Clause(f"created_at_ts {comparison} ?", (boundary,))
    elif key in {"added_since", "added_until"}:
        # Each membership row is tested on its own, so with several collections a post
        # matches when it was added to any of them in the range.
        comparison = ">=" if key == "added_since" else "<"
        assert numeric_value is not None
        expression = Clause(
            f"archive.added_at {comparison} ?", (_added_boundary(float(numeric_value)),)
        )
    elif key == "since_id":
        expression = Clause("CAST(archive.tweet_id AS INTEGER) > ?", (numeric_value,))
    elif key == "max_id":
        expression = Clause("CAST(archive.tweet_id AS INTEGER) <= ?", (numeric_value,))
    elif (key, value) in {("is", "reply"), ("filter", "replies")}:
        expression = Clause(_fact("is_reply"))
    elif (key, value) in {("is", "quote"), ("filter", "quote")}:
        expression = Clause(_fact("is_quote"))
    elif (key, value) in {("is", "retweet"), ("filter", "nativeretweets")}:
        expression = Clause(_fact("is_retweet"))
    elif (key, value) in {
        ("is", "thread"),
        ("filter", "self_threads"),
        ("filter", "threads"),
    }:
        reply_to = _fact("reply_to")
        expression = Clause(
            f"NULLIF({reply_to}, '') IS NOT NULL AND "
            f"{reply_to} = LOWER(COALESCE(author_username, ''))"
        )
    elif (key, value) in {("is", "verified"), ("filter", "verified")}:
        expression = Clause(_fact("is_verified"))
    elif (key, value) == ("is", "hidden"):
        expression = Clause(f"archive.tweet_id IN ({HIDDEN_TWEET_IDS_SQL})")
    elif (key, value) == ("is", "uncaptured"):
        expression = Clause(f"archive.tweet_id IN ({UNCAPTURED_TWEET_IDS_SQL})")
    elif (key, value) == ("has", "note"):
        expression = _with_quoting_posts(COMMUNITY_NOTE_TWEET_IDS_SQL)
    elif key in {"min_retweets", "min_faves", "min_replies"}:
        count_field = {
            "min_retweets": "retweet_count",
            "min_faves": "favorite_count",
            "min_replies": "reply_count",
        }[key]
        expression = Clause(f"{_fact(count_field)} >= ?", (numeric_value,))
    elif key == "conversation_id":
        expression = Clause("conversation_id = ?", (value,))
    elif key == "quoted_tweet_id":
        expression = Clause(f"{_fact('quoted_status_id')} = ?", (value,))
    elif key == "url":
        pattern = f"%{value}%"
        expression = Clause(
            "EXISTS (SELECT 1 FROM archive AS related INDEXED BY idx_archive_search_attachment "
            "WHERE related.tweet_id = archive.tweet_id AND related.record_type = "
            f"'{RecordType.URL_REF}' "
            f"AND related.record_type IN ('{RecordType.MEDIA}', '{RecordType.URL_REF}') "
            "AND (LOWER(COALESCE(related.expanded_url, '')) LIKE ? "
            "OR LOWER(COALESCE(related.display_url, '')) LIKE ?))",
            (pattern, pattern),
        )
    elif key == "source":
        expression = Clause(f"{_fact('source')} LIKE ?", (f"%{value.replace('_', ' ')}%",))
    elif key == "card_name":
        expression = Clause(f"{_fact('card_name')} = ?", (value,))
    elif key == "tag":
        expression = _tag_match(value)
    elif key == "hashtag":
        expression = _hashtag_match(value)
    elif key == "lang":
        expression = Clause("archive.lang = ?", (value,))

    if expression is None:
        return None
    return _negate(expression) if negated else expression


def _effective_sort(sort: str, *, has_positive_text: bool) -> str:
    if sort in LIKE_SORTS:
        return sort
    if sort == "oldest":
        return "oldest"
    if sort in {"random", "most_likes", *ADDED_SORTS}:
        return sort
    if sort == "relevance" and has_positive_text:
        return "relevance"
    if sort == "default":
        return "relevance" if has_positive_text else "newest"
    return "newest"


def _hydrate_metadata(
    rows: list[dict[str, Any]], hits: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    hit_by_id = {hit.get("tweet_id"): hit for hit in hits}
    for row in rows:
        hit = hit_by_id.get(row.get("tweet_id"), {})
        row["type"] = "post"
        if hit.get("match_score") is not None:
            row["match_score"] = hit["match_score"]
    return rows


def _compile_tweet_query(parsed: ParsedSearchQuery) -> tuple[tuple, bool, bool]:
    # Hidden tweets stay out of results unless the query mentions is:hidden.
    exclude_hidden = not any(
        clause.key == "is" and "hidden" in clause.values
        for group in parsed.groups
        for clause in group
    )
    exclude_uncaptured = not any(
        clause.key == "is" and "uncaptured" in clause.values
        for group in parsed.groups
        for clause in group
    )
    query_groups: list[tuple[dict[str, Any], ...]] = []
    for group in parsed.groups:
        compiled_group: list[dict[str, Any]] = []
        for clause in group:
            if clause.kind == "text":
                compiled_text = {
                    "kind": "text",
                    "spellings": clause.spellings,
                    "negated": clause.negated,
                }
                if clause.tweet_id is not None:
                    compiled_text["tweet_id"] = clause.tweet_id
                if parsed.places != DEFAULT_PLACES:
                    compiled_text["places"] = sorted(parsed.places)
                compiled_group.append(compiled_text)
                continue
            expression = _clause_filter_expr(clause)
            if expression is None:
                raise SearchQueryError(f"Unsupported search filter: {clause.key}:")
            compiled_group.append(
                {
                    "kind": "filter",
                    "expression": expression.sql,
                    "params": list(expression.params),
                    "index_driver": clause.key == "from" and not clause.negated,
                }
            )
        query_groups.append(tuple(compiled_group))

    return tuple(query_groups), exclude_hidden, exclude_uncaptured


def count_posts(store, query: str | None, *, collections: set[str] | None = None) -> int:
    """Count the same logical matches as search_posts, without sorting or hydration."""
    if collections:
        collections = {normalize_collection_name(value) for value in collections} - {"all"}
    query_groups, exclude_hidden, exclude_uncaptured = _compile_tweet_query(
        parse_search_query(query)
    )
    _, total = store.search_tweet_ids(
        query_groups,
        collections=collections or None,
        sort="newest",
        limit=1,
        offset=0,
        count_only=True,
        exclude_hidden=exclude_hidden,
        exclude_uncaptured=exclude_uncaptured,
    )
    return total


def facet_posts(
    store: Any,
    query: str | None,
    *,
    by: str,
    limit: int = 20,
    collections: set[str] | None = None,
) -> FacetCounts:
    """Count the posts search_posts would list for the query, grouped by ``by``."""
    if collections:
        collections = {normalize_collection_name(value) for value in collections} - {"all"}
    query_groups, exclude_hidden, exclude_uncaptured = _compile_tweet_query(
        parse_search_query(query)
    )
    return store.facet_counts(
        query_groups,
        collections=collections or None,
        by=by,
        limit=limit,
        exclude_hidden=exclude_hidden,
        exclude_uncaptured=exclude_uncaptured,
    )


def search_posts(
    store: Any,
    query: str | None,
    *,
    collections: set[str] | None = None,
    sort: str = "default",
    page: int = 1,
    limit: int = 20,
    random_seed: int | None = None,
    cursor: str | None = None,
    include_urls: bool = True,
    hydrate: bool = True,
) -> SearchPage:
    """Search the complete logical archive and hydrate only the requested page.

    Without ``hydrate``, rows hold only each hit's ``tweet_id`` and ``match_score``,
    for a caller that builds the posts itself.
    """
    if page < 1:
        raise ValueError("page must be at least 1")
    if limit < 1:
        raise ValueError("limit must be at least 1")
    if collections:
        collections = {normalize_collection_name(value) for value in collections}
        collections.discard("all")
        collections = collections or None
    if sort in LIKE_SORTS and collections != {"like"}:
        raise SearchSortError("Like order is available only for the Likes collection.")

    parsed = parse_search_query(query)
    query_groups, exclude_hidden, exclude_uncaptured = _compile_tweet_query(parsed)

    effective_sort = _effective_sort(sort, has_positive_text=parsed.has_positive_text)
    mode = "offset"
    if effective_sort in LIKE_SORTS:
        mode = "like"
    elif (
        not query_groups
        and (not collections or len(collections) == 1)
        and effective_sort in {"newest", "oldest"}
    ):
        mode = "feed"
    context = hashlib.sha256(
        json.dumps(
            [query_groups, sorted(collections or []), effective_sort, random_seed],
            sort_keys=True,
            separators=(",", ":"),
        ).encode()
    ).hexdigest()[:24]
    offset = (page - 1) * limit
    after = None
    continuation = None
    if cursor is not None:
        page, offset = 1, 0
        if cursor:
            continuation = _read_page_cursor(cursor, context, mode)
            page = continuation["page"]
            offset = continuation["offset"] if mode == "offset" else 0
            after = continuation["after"] if mode != "offset" else None
    if effective_sort == "random" and random_seed is None:
        # A fixed default would list the same order on every request. The cursor carries
        # the seed picked here, so later pages continue the same order.
        random_seed = continuation.get("seed", 0) if continuation else secrets.randbelow(2**31)
    revision = store.cache_revision("like_order") if cursor is not None and mode == "like" else None
    if after and mode == "like" and after["revision"] != revision:
        raise SearchCursorExpiredError("Like order changed. Reload the list to continue.")
    cursor_options = {"after": after} if after is not None else {}
    hits, total = store.search_tweet_ids(
        tuple(query_groups),
        collections=collections,
        sort=effective_sort,
        limit=limit,
        offset=offset,
        random_seed=random_seed,
        # A continuation page leaves the total to the first page, which already counted it.
        include_total=not parsed.has_text and not cursor,
        exclude_hidden=exclude_hidden,
        exclude_uncaptured=exclude_uncaptured,
        **cursor_options,
    )
    if revision is not None and revision != store.cache_revision("like_order"):
        raise SearchCursorExpiredError("Like order changed. Reload the list to continue.")
    has_more = len(hits) > limit
    page_hits = hits[:limit]
    ids = [str(hit["tweet_id"]) for hit in page_hits if hit.get("tweet_id")]
    if hydrate:
        hydrated_by_id = {
            row.get("tweet_id"): row
            for row in store.fetch_tweets_by_ids(
                ids, collections=collections, include_urls=include_urls
            )
            if row.get("tweet_id")
        }
        hydrated = [hydrated_by_id[tweet_id] for tweet_id in ids if tweet_id in hydrated_by_id]
        hydrated = _hydrate_metadata(hydrated, page_hits)
    else:
        hydrated = [
            {"tweet_id": str(hit["tweet_id"]), "match_score": hit.get("match_score")}
            for hit in page_hits
            if hit.get("tweet_id")
        ]
    next_cursor = None
    if cursor is not None and has_more and page_hits:
        last = page_hits[-1]
        boundary = {}
        if mode == "feed":
            boundary = {key: last[key] for key in ("created_at_ts", "sort_index", "tweet_id")}
        elif mode == "like":
            boundary = {"like_position": last["like_position"], "revision": revision}
        payload = {
            "v": 1,
            "context": context,
            "mode": mode,
            "after": boundary,
            "offset": offset + limit,
            "page": page + 1,
        }
        if effective_sort == "random":
            payload["seed"] = random_seed
        next_cursor = (
            base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode())
            .decode()
            .rstrip("=")
        )
    return SearchPage(
        rows=hydrated,
        total=total,
        page=page,
        pages=(math.ceil(total / limit) if total else 1) if total is not None else None,
        has_more=has_more,
        next_cursor=next_cursor,
    )
