"""Tweet query, thread, and quote endpoints."""

import html
import json
import re
import unicodedata
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from fastapi.responses import Response

from tweetnook.core import fastjson
from tweetnook.core.collection_names import normalize_collection_name
from tweetnook.core.media_metadata import aspect_ratio_for_media
from tweetnook.storage.common import position_order
from tweetnook.storage.ocr import ocr_matching_lines
from tweetnook.storage.search_query import (
    SearchQueryError,
    count_posts,
    facet_posts,
    parse_search_query,
    search_posts,
)
from tweetnook.web.availability import annotate_web_tweets, media_payload, missing_web_tweet
from tweetnook.web.card_cache import feed_cards
from tweetnook.web.cursors import decode_cursor, encode_cursor
from tweetnook.web.deps import (
    API_V1,
    require_known_tweet,
    require_store,
    verify_api_credentials,
    verify_credentials,
)
from tweetnook.web.errors import invalid_cursor, search_error
from tweetnook.web.history import tweet_history, tweet_note_history
from tweetnook.web.post_model import post_model
from tweetnook.web.responses import json_response
from tweetnook.web.runs import iso_time
from tweetnook.web.schemas.archive import AuthorList, AuthorProfile
from tweetnook.web.schemas.common import PostId, errors
from tweetnook.web.schemas.posts import (
    HiddenState,
    NoteHistory,
    Post,
    QuotePage,
    Thread,
    TweetCount,
    TweetFacets,
    TweetHistory,
    TweetLookup,
    TweetPage,
)

router = APIRouter(prefix=API_V1, responses=errors(401, 503))
internal_router = APIRouter(
    prefix="/api", include_in_schema=False, dependencies=[Depends(verify_credentials)]
)
POSTS = ["Posts"]
AUTHORS = ["Authors"]
SearchText = Annotated[
    str | None,
    Query(
        description='Search query using the web search syntax: words, quoted "phrases", '
        "`from:`, `to:`, `mentions:`, `tag:`, `description:`, `has:`, `is:`, "
        "`since:`/`until:`, `added_since:`/`added_until:`, `lang:`, `url:`, and `OR`/`NOT`. "
        "Omit to list all posts in the selected collection."
    ),
]
Collection = Annotated[
    Literal["all", "likes", "bookmarks", "tweets"],
    Query(
        description="Collection to filter by: `all` (every saved collection), `likes`, "
        "`bookmarks`, or `tweets`."
    ),
]
Sort = Annotated[
    Literal[
        "default",
        "newest",
        "oldest",
        "relevance",
        "random",
        "most_likes",
        "liked_latest",
        "liked_earliest",
        "added_latest",
        "added_earliest",
    ],
    Query(
        description="Sort order. `default` sorts by relevance when `q` contains search text and "
        "newest first otherwise. `relevance` falls back to newest first without search text. "
        "`liked_latest` and `liked_earliest` follow your X like order and require "
        "`collection=likes`. `added_latest` and `added_earliest` sort by when the archive first "
        "saved each post in the collection (`added_at`)."
    ),
]

# Direct replies that only @mention someone else move behind "Show other
# replies" unless they have at least this many likes.
OTHER_REPLY_LIKE_THRESHOLD = 5
_MENTION_RE = re.compile(r"(?<![\w@])@(\w{1,15})", re.ASCII)
_LEADING_MENTIONS_RE = re.compile(r"^(?:\s*@\w{1,15})+\s*", re.ASCII)


def _reply_body(legacy: dict) -> str:
    """The text a reply shows, without the automatic leading @mentions."""
    text = legacy.get("full_text")
    if not isinstance(text, str):
        return ""
    bounds = legacy.get("display_text_range")
    if (
        isinstance(bounds, list)
        and len(bounds) == 2
        and all(isinstance(value, int) for value in bounds)
        and 0 <= bounds[0] <= bounds[1] <= len(text)
    ):
        body = text[bounds[0] : bounds[1]]
    else:
        body = _LEADING_MENTIONS_RE.sub("", text)
    return html.unescape(body)


def _is_mention_only_reply(tweet: dict, op_username: str | None) -> bool:
    """True for a low-like reply whose text only @mentions accounts other than OP."""
    raw = tweet.get("raw_json")
    raw = raw if isinstance(raw, dict) else {}
    legacy = raw.get("legacy")
    if not isinstance(legacy, dict) or tweet.get("media"):
        return False
    try:
        likes = int(legacy.get("favorite_count") or 0)
    except (TypeError, ValueError):
        likes = 0
    if likes >= OTHER_REPLY_LIKE_THRESHOLD:
        return False
    entities = legacy.get("entities") or {}
    if (
        any(entities.get(key) for key in ("media", "urls", "hashtags", "symbols"))
        or (legacy.get("extended_entities") or {}).get("media")
        or legacy.get("is_quote_status")
        or legacy.get("quoted_status_id_str")
        or legacy.get("retweeted_status_id_str")
        or any(raw.get(key) for key in ("quoted_status_result", "card", "note_tweet", "article"))
    ):
        return False
    body = _reply_body(legacy)
    mentions = {name.lower() for name in _MENTION_RE.findall(body)}
    remainder = _MENTION_RE.sub("", body)
    if not mentions or any(
        not ch.isspace() and unicodedata.category(ch)[0] not in "PZ" for ch in remainder
    ):
        return False
    ignored = {(tweet.get("author") or {}).get("username") or "", op_username or ""}
    return bool(mentions - {name.lower() for name in ignored})


def _is_other_reply(child: dict, descendants: list, op_username: str | None) -> bool:
    """Hide a mention-only branch unless any tweet in it is saved to the archive."""
    if child.get("memberships") or any(reply.get("memberships") for reply, _, _ in descendants):
        return False
    return _is_mention_only_reply(child, op_username)


def _conversation_author(main: dict, parents: list[dict], formatted: dict) -> str | None:
    raw = main.get("raw_json")
    legacy = raw.get("legacy") if isinstance(raw, dict) else None
    root_id = legacy.get("conversation_id_str") if isinstance(legacy, dict) else None
    root = formatted.get(root_id) if root_id else None
    root = root or (parents[0] if parents else main)
    return (root.get("author") or {}).get("username")


@router.get(
    "/tweets",
    response_model=TweetPage,
    response_description="Page of matching posts with pagination cursor and highlight terms.",
    operation_id="listTweets",
    summary="List or search posts",
    tags=POSTS,
    responses=errors(
        400,
        409,
        descriptions={
            400: "Invalid search query (`invalid_query`), invalid or mismatched cursor "
            "(`invalid_cursor`), or like-order sort used outside `collection=likes` "
            "(`invalid_sort`).",
            409: "Like order changed while paging (code `cursor_expired`); restart from the "
            "first page.",
        },
    ),
)
def api_tweets(
    q: SearchText = None,
    collection: Collection = "all",
    sort: Sort = "default",
    limit: int = Query(
        20, ge=1, le=100, description="Maximum number of posts to return per page (1 to 100)."
    ),
    random_seed: int | None = Query(
        None,
        ge=0,
        le=2_147_483_647,
        description="Integer seed for `sort=random`. Without one, each first page starts a "
        "new order and its `next_cursor` keeps that order; pass the same seed to repeat it.",
    ),
    cursor: Annotated[
        str | None,
        Query(
            description="Opaque `next_cursor` from the previous page, keeping `q`, `collection`, "
            "`sort`, and `random_seed` unchanged. Omit or leave empty for the first page."
        ),
    ] = None,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
):
    """List saved posts or search across the archive.

    Returns posts newest first, or by relevance when `q` contains search text. Hidden and
    uncaptured posts are excluded unless explicitly matched with `is:hidden` or `is:uncaptured`.

    For text searches and continuation pages, `total` is `null`; call `GET /api/v1/tweets/count`
    with the same `q` and `collection` to get the exact match count. Cursors stay bound to their
    `q`, `collection`, `sort`, and `random_seed`, while `limit` may change between pages. When
    paging in like order, a `409` (`cursor_expired`) means the order changed and you should start
    again from the first page.
    """
    try:
        internal_col = normalize_collection_name(collection)
        result = search_posts(
            store,
            q,
            collections={internal_col} if internal_col != "all" else None,
            sort=sort,
            limit=limit,
            random_seed=random_seed,
            cursor=cursor or "",
            hydrate=False,
        )
        tweet_ids = [row["tweet_id"] for row in result.rows]
        # Stored cards are joined into the response as bytes, never parsed.
        cards = [card for _, card in feed_cards(store, tweet_ids)]
        highlight_terms = parse_search_query(q).highlight_terms()
        rest = fastjson.dumps(
            {
                "next_cursor": result.next_cursor,
                "total": result.total,
                "highlight_terms": highlight_terms,
                "ocr_matches": ocr_matching_lines(store.db_path, tweet_ids, highlight_terms),
            }
        )
        body = b'{"tweets":[' + b",".join(cards) + b"]," + rest[1:]
        return Response(body, media_type="application/json")
    except SearchQueryError as exc:
        raise search_error(exc) from exc


@router.get(
    "/tweets/count",
    response_model=TweetCount,
    response_description="Exact number of matching posts.",
    operation_id="countTweets",
    summary="Count matching posts",
    tags=POSTS,
    responses=errors(400, descriptions={400: "Invalid search query (code `invalid_query`)."}),
)
def api_tweets_count(
    q: SearchText = None,
    collection: Collection = "all",
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
):
    """Return the exact number of posts `GET /api/v1/tweets` would match for the same `q` and
    `collection`. Useful for text searches, where `/tweets` omits `total`."""
    try:
        internal_col = normalize_collection_name(collection)
        total = count_posts(
            store.pooled_reader(),
            q,
            collections={internal_col} if internal_col != "all" else None,
        )
        return json_response({"total": total})
    except SearchQueryError as exc:
        raise search_error(exc) from exc


@router.get(
    "/tweets/facets",
    response_model=TweetFacets,
    response_description="Total matches and grouped bucket counts.",
    operation_id="facetTweets",
    summary="Count posts by facet",
    tags=POSTS,
    responses=errors(400, descriptions={400: "Invalid search query (code `invalid_query`)."}),
)
def api_tweets_facets(
    by: Annotated[
        Literal[
            "year",
            "month",
            "day",
            "hour",
            "author",
            "tag",
            "hashtag",
            "mention",
            "domain",
            "lang",
            "media_type",
        ],
        Query(
            description="Facet to group matching posts by. `year`, `month`, `day`, and `hour` "
            "use UTC publication time. `mention` groups mentioned handles, `domain` groups "
            "linked hostnames, `lang` groups X's detected language code, and `media_type` groups "
            "attached media types."
        ),
    ],
    q: SearchText = None,
    collection: Collection = "all",
    limit: int = Query(
        20,
        ge=1,
        le=1000,
        description="Maximum number of buckets to return for non-time facets (1 to 1,000). "
        "Ignored for time facets.",
    ),
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
):
    """Group posts matching `q` and `collection` by a facet and count each bucket.

    Time facets (`year`, `month`, `day`, `hour`) return every bucket in UTC chronological order,
    ignoring `limit`. Value facets return the largest buckets first, up to `limit`, with
    `truncated: true` if more buckets exist. Posts with multiple values (such as several tags or
    hashtags) count once in each bucket.

    Feed a bucket back into `GET /api/v1/tweets` via `q`: use `from:<author.username>` for
    `author`, `tag:<key>` for `tag`, `#<key>` for `hashtag`, `mentions:<key>` for `mention`,
    `url:<key>` for `domain`, `lang:<key>` for `lang`, `has:image` or `has:video` for
    `media_type`, and `since:`/`until:` for date ranges.
    """
    try:
        internal_col = normalize_collection_name(collection)
        counts = facet_posts(
            store.pooled_reader(),
            q,
            by=by,
            limit=limit,
            collections={internal_col} if internal_col != "all" else None,
        )
    except SearchQueryError as exc:
        raise search_error(exc) from exc
    return json_response(
        {
            "by": by,
            "total": counts.total,
            "buckets": [
                {"key": bucket.key, "count": bucket.count, "author": bucket.author}
                for bucket in counts.buckets
            ],
            "truncated": counts.truncated,
        }
    )


LOOKUP_LIMIT = 100


def _lookup_ids(ids: str) -> list[str]:
    """The listed post IDs, once each in the order given, or a 422 naming the problem."""
    values = list(dict.fromkeys(value.strip() for value in ids.split(",") if value.strip()))
    problem = None
    if not values:
        problem = "List at least one post ID."
    elif len(values) > LOOKUP_LIMIT:
        problem = f"List at most {LOOKUP_LIMIT} post IDs."
    elif not all(value.isascii() and value.isdigit() and len(value) <= 20 for value in values):
        problem = "Post IDs are numbers, separated by commas."
    if problem:
        raise HTTPException(
            422,
            {
                "code": "invalid_request",
                "message": problem,
                "errors": [{"loc": ["query", "ids"], "msg": problem, "type": "value_error"}],
            },
        )
    return values


@router.get(
    "/tweets/lookup",
    response_model=TweetLookup,
    response_description="Found posts in requested order, plus any missing IDs.",
    operation_id="lookupTweets",
    summary="Look up posts by ID",
    tags=POSTS,
    responses=errors(422),
)
def api_tweets_lookup(
    ids: Annotated[
        str,
        Query(description=f"Comma-separated list of 1 to {LOOKUP_LIMIT} numeric post IDs."),
    ],
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
):
    """Fetch up to 100 posts in a single request by comma-separated ID. Found posts are returned
    in the same card shape as `GET /api/v1/tweets/{tweet_id}`, in the order requested, with
    duplicate IDs deduplicated. Any IDs not found in the archive are listed in `missing`."""
    tweet_ids = _lookup_ids(ids)
    cards = dict(feed_cards(store, tweet_ids))
    # As for one post: those outside every collection have no stored card.
    others = [tweet_id for tweet_id in tweet_ids if tweet_id not in cards]
    if others:
        rows = store.fetch_tweets_by_ids(
            others,
            include_objects=True,
            include_urls=False,
            parse_raw_json=False,
            include_memberships=True,
        )
        annotate_web_tweets(store, rows)
        for row in rows:
            cards[row["tweet_id"]] = fastjson.dumps(post_model(row, list_card=True))
    found = [cards[tweet_id] for tweet_id in tweet_ids if tweet_id in cards]
    missing = fastjson.dumps([tweet_id for tweet_id in tweet_ids if tweet_id not in cards])
    body = b'{"tweets":[' + b",".join(found) + b'],"missing":' + missing + b"}"
    return Response(body, media_type="application/json")


@router.get(
    "/tweets/{tweet_id}",
    response_model=Post,
    response_description="The requested post.",
    operation_id="getTweet",
    summary="Get a post",
    tags=POSTS,
    responses=errors(404, descriptions={404: "Post not found in the archive (code `not_found`)."}),
)
def api_tweet(
    tweet_id: PostId,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
):
    """Fetch a single post by ID in the same card shape used by `GET /api/v1/tweets`.

    Returns posts saved in your collections as well as context posts stored outside collections
    (such as quoted posts, replies, and thread parents) and hidden posts. Articles are returned
    as excerpts here; call `GET /api/v1/tweets/{tweet_id}/thread` for the full saved Article body.
    """
    for _tweet_id, card in feed_cards(store, [tweet_id]):
        return Response(card, media_type="application/json")
    # Posts outside every collection (quoted, replied to, in a conversation) have no stored
    # card; they are built on request, as quote pages build them.
    rows = store.fetch_tweets_by_ids(
        [tweet_id],
        include_objects=True,
        include_urls=False,
        parse_raw_json=False,
        include_memberships=True,
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Tweet not found")
    annotate_web_tweets(store, rows)
    return json_response(post_model(rows[0], list_card=True))


@router.get(
    "/tweets/{tweet_id}/thread",
    response_model=Thread,
    response_description="The post, its archived parent chain, and its reply tree.",
    operation_id="getThread",
    summary="Get a conversation",
    tags=POSTS,
    responses=errors(404, descriptions={404: "Post not found in the archive (code `not_found`)."}),
)
def api_tweet_thread(
    tweet_id: PostId,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
):
    """Fetch a post together with its archived ancestor chain (`parents`) and reply tree
    (`replies`).

    Includes up to 50 parent posts (oldest first) and up to 250 replies across all branches;
    check `parents_truncated` and `reply_tree_truncated` to see whether more archived posts were
    omitted. Each direct reply lists its nested replies depth-first in `descendants` with `depth`
    and `parent_tweet_id`.

    Unlike list endpoints, Articles include the full saved body when available (check
    `article.status` for `body_present` or `preview_only`).
    """
    parent_limit = 50
    ancestor_ids = store.ancestor_chain(tweet_id, limit=parent_limit + 1)
    parents_truncated = len(ancestor_ids) > parent_limit
    ancestor_ids = ancestor_ids[:parent_limit]
    related_ids = {tweet_id, *ancestor_ids}

    descendant_relations, reply_tree_truncated = store.reply_subtree(tweet_id)
    all_relations = descendant_relations
    for relation in descendant_relations:
        related_ids.add(relation["tweet_id"])
        related_ids.add(relation["target_tweet_id"])

    observations = store.thread_observations(related_ids)
    objs, media = observations.objects, observations.media
    col_rows, tag_rows = observations.memberships, observations.tags

    memberships_by_id: dict[str, list[dict]] = {}
    membership_by_id = {}
    for c in col_rows:
        memberships_by_id.setdefault(c["tweet_id"], []).append(
            {
                "type": c["collection_type"],
                "folder_id": c.get("folder_id") or None,
                "added_at": c.get("added_at"),
                "synced_at": c.get("synced_at"),
            }
        )
        membership_by_id.setdefault(c["tweet_id"], c)

    tags_dict = {}
    for row in tag_rows:
        if not row.get("tweet_id") or not row.get("raw_json"):
            continue
        try:
            tags_dict[row["tweet_id"]] = fastjson.loads(row["raw_json"])
        except (TypeError, json.JSONDecodeError):
            continue

    media_by_tweet_id = {}
    for row in sorted(media, key=position_order):
        if row.get("tweet_id"):
            media_by_tweet_id.setdefault(row["tweet_id"], []).append(row)

    # Payloads stay text until annotation, which parses only the copy each post shows.
    # Video and GIF geometry is read from that parse afterwards.
    playable: list[tuple[str, dict, dict]] = []

    def thread_tweet(tid: str, row: dict) -> dict:
        tweet_media = []
        for item in media_by_tweet_id.get(tid, []):
            tweet_media.append(media_payload(item))
            if item.get("media_type") in {"video", "animated_gif"}:
                playable.append((tid, tweet_media[-1], item))
        return {
            "tweet_id": tid,
            "text": row.get("text") or "",
            "memberships": memberships_by_id.get(tid, []),
            "author": {
                "id": row.get("author_id"),
                "username": row.get("author_username"),
                "display_name": row.get("author_display_name"),
            },
            "created_at": row.get("created_at"),
            "synced_at": row.get("synced_at"),
            "media": tweet_media,
            "raw_json": row.get("raw_json") or None,
            "media_tags": tags_dict.get(tid),
        }

    formatted = {}
    for obj in objs:
        tid = obj["tweet_id"]
        formatted[tid] = thread_tweet(tid, obj)
    for tid, membership in membership_by_id.items():
        if tid in formatted:
            continue
        formatted[tid] = thread_tweet(tid, membership)

    known_relation_ids = set(ancestor_ids) | {
        value
        for relation in all_relations
        for value in (relation.get("tweet_id"), relation.get("target_tweet_id"))
        if value
    }
    if ancestor_ids:
        known_relation_ids.add(tweet_id)
    for tid in related_ids:
        if tid not in formatted and tid in known_relation_ids:
            formatted[tid] = missing_web_tweet(tid)

    if tweet_id not in formatted:
        raise HTTPException(status_code=404, detail="Tweet not found")

    annotate_web_tweets(store, list(formatted.values()))
    for tid, payload, item in playable:
        aspect_ratio = aspect_ratio_for_media(
            formatted[tid].get("raw_json"), item.get("position"), item.get("media_type")
        )
        if aspect_ratio is not None:
            payload["aspect_ratio"] = aspect_ratio

    main_tweet = formatted[tweet_id]
    parents = [formatted[parent_id] for parent_id in ancestor_ids if parent_id in formatted]

    child_ids_by_parent: dict[str, list[str]] = {}
    depth_by_tweet_id: dict[str, int] = {}
    for relation in descendant_relations:
        child_id = relation["tweet_id"]
        parent_id = relation["target_tweet_id"]
        children_for_parent = child_ids_by_parent.setdefault(parent_id, [])
        if child_id not in children_for_parent:
            children_for_parent.append(child_id)
        depth_by_tweet_id[child_id] = min(
            relation["depth"], depth_by_tweet_id.get(child_id, relation["depth"])
        )

    # Each direct reply, with its bounded descendants in depth-first order as
    # (post, depth, parent id).
    replies: list[tuple[dict, list[tuple[dict, int, str]]]] = []
    seen_reply_ids = {tweet_id}

    def append_descendants(parent_id: str, destination: list[tuple[dict, int, str]]) -> None:
        for nested_id in child_ids_by_parent.get(parent_id, []):
            if nested_id in seen_reply_ids:
                continue
            seen_reply_ids.add(nested_id)
            nested_reply = formatted.get(nested_id)
            if nested_reply is None:
                continue
            destination.append((nested_reply, depth_by_tweet_id.get(nested_id, 2), parent_id))
            append_descendants(nested_id, destination)

    for child_id in child_ids_by_parent.get(tweet_id, []):
        child = formatted.get(child_id)
        if child is None or child_id in seen_reply_ids:
            continue
        seen_reply_ids.add(child_id)
        descendants: list[tuple[dict, int, str]] = []
        replies.append((child, descendants))
        append_descendants(child_id, descendants)

    parents.sort(key=lambda x: x["created_at"] or "")

    def get_likes(t):
        raw = t.get("raw_json", {}) or {}
        return int(raw.get("legacy", {}).get("favorite_count", 0))

    replies.sort(key=lambda reply: (len(reply[1]) > 0, get_likes(reply[0])), reverse=True)
    op_username = _conversation_author(main_tweet, parents, formatted)

    def reply_payload(child: dict, descendants: list[tuple[dict, int, str]]) -> dict:
        return {
            "tweet": post_model(child),
            "collapsed": _is_other_reply(child, descendants, op_username),
            "descendants": [
                {"tweet": post_model(reply), "depth": depth, "parent_tweet_id": parent_id}
                for reply, depth, parent_id in descendants
            ],
        }

    return json_response(
        {
            "main": post_model(main_tweet),
            "saved_quote_count": store.quote_count(tweet_id),
            "parents": [post_model(tweet) for tweet in parents],
            "replies": [reply_payload(*reply) for reply in replies],
            "parents_truncated": parents_truncated,
            "reply_tree_truncated": reply_tree_truncated,
        }
    )


@router.get(
    "/tweets/{tweet_id}/quotes",
    response_model=QuotePage,
    response_description="Page of posts quoting the target post.",
    operation_id="listQuotes",
    summary="List quoting posts",
    tags=POSTS,
    responses=errors(
        400,
        descriptions={
            400: "Cursor is malformed or belongs to a different post or endpoint "
            "(code `invalid_cursor`)."
        },
    ),
)
def api_tweet_quotes(
    tweet_id: PostId,
    limit: int = Query(
        20,
        ge=1,
        le=100,
        description="Maximum number of quoting posts to return per page (1 to 100).",
    ),
    cursor: Annotated[
        str | None,
        Query(
            description="Opaque `next_cursor` from the previous page for the same `tweet_id`. "
            "Omit or leave empty for the first page."
        ),
    ] = None,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
):
    """List archived posts that quote `tweet_id`, newest first. If a quoting post's content was
    never captured, it keeps its place as a placeholder so paginated items match `total`."""
    before = None
    if cursor:  # an empty cursor asks for the first page, as on the post list
        try:
            (before,) = decode_cursor(cursor, "quotes", tweet_id, 1)
            if not isinstance(before, str):
                raise ValueError("Invalid cursor.")
        except ValueError as exc:
            raise invalid_cursor(exc) from exc
    page_ids = store.quote_page(tweet_id, before=before, limit=limit + 1)
    next_cursor = (
        encode_cursor("quotes", tweet_id, [page_ids[limit - 1]]) if len(page_ids) > limit else None
    )
    page_ids = page_ids[:limit]
    # Quotes by other people are usually stored only as tweet objects, outside
    # every collection; a source with no stored tweet keeps its place as a
    # placeholder so the pages match the total.
    fetched = {
        tweet["tweet_id"]: tweet
        for tweet in store.fetch_tweets_by_ids(
            page_ids,
            include_objects=True,
            include_urls=False,
            parse_raw_json=False,
            include_memberships=True,
        )
    }
    page_tweets = [fetched.get(tid) or missing_web_tweet(tid) for tid in page_ids]
    annotate_web_tweets(store, page_tweets)
    return json_response(
        {
            "tweets": [post_model(tweet, list_card=True) for tweet in page_tweets],
            "next_cursor": next_cursor,
            "total": None if before is not None else store.quote_count(tweet_id),
        }
    )


@internal_router.get("/tweets/{tweet_id}/raw")
def api_tweet_raw(
    tweet_id: PostId,
    store=Depends(require_store),  # noqa: B008
):
    """The stored payload used for rendering, which can combine several observations."""
    tweets = store.fetch_tweets_by_ids([tweet_id], parse_raw_json=False)
    if tweets:
        annotate_web_tweets(store, tweets)
        raw_json = tweets[0].get("raw_json")
    else:
        saved_json = store.stored_tweet_json(tweet_id)
        raw_json = None
        if saved_json:
            try:
                raw_json = fastjson.loads(saved_json)
            except (TypeError, json.JSONDecodeError):
                raw_json = None
    if not isinstance(raw_json, dict):
        raise HTTPException(status_code=404, detail="No stored JSON for this tweet")
    return json_response({"tweet_id": tweet_id, "raw_json": raw_json})


@router.get(
    "/tweets/{tweet_id}/history",
    response_model=TweetHistory,
    response_description="Current availability status and chronological history events.",
    operation_id="getTweetHistory",
    summary="Get availability history",
    tags=POSTS,
    responses=errors(404, descriptions={404: "Post not found in the archive (code `not_found`)."}),
)
def api_tweet_history(
    tweet_id: PostId,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
):
    """Return a post's current availability status on X and its recorded history of archive
    captures, availability checks, login lookups, FxTwitter copies, and Community Note changes."""
    require_known_tweet(store, tweet_id)
    return json_response(tweet_history(store, tweet_id))


@router.get(
    "/tweets/{tweet_id}/notes",
    response_model=NoteHistory,
    response_description="All recorded Community Note versions for the post.",
    operation_id="getTweetNotes",
    summary="Get Community Notes",
    tags=POSTS,
    responses=errors(404, descriptions={404: "Post not found in the archive (code `not_found`)."}),
)
def api_tweet_notes(
    tweet_id: PostId,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
):
    """Return every Community Note version recorded for a post, newest first, including notes
    that were later edited or removed on X."""
    require_known_tweet(store, tweet_id)
    return json_response(tweet_note_history(store, tweet_id))


@router.put(
    "/tweets/{tweet_id}/hidden",
    response_model=HiddenState,
    response_description="Updated hidden state (`hidden: true`).",
    operation_id="hideTweet",
    summary="Hide a post",
    tags=POSTS,
    responses=errors(
        403,
        404,
        descriptions={404: "Post not found in the archive (code `not_found`)."},
    ),
)
def api_hide_tweet(
    tweet_id: PostId,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
) -> Response:
    """Hide a post from default feeds, searches, counts, and facets. The post remains accessible
    by ID and can still be found with `is:hidden`. Requires a Read and edit app password or
    browser session."""
    require_known_tweet(store, tweet_id)
    store.set_tweet_hidden(tweet_id, True)
    return json_response({"hidden": True})


@router.delete(
    "/tweets/{tweet_id}/hidden",
    response_model=HiddenState,
    response_description="Updated hidden state (`hidden: false`).",
    operation_id="unhideTweet",
    summary="Unhide a post",
    tags=POSTS,
    responses=errors(
        403,
        404,
        descriptions={404: "Post not found in the archive (code `not_found`)."},
    ),
)
def api_unhide_tweet(
    tweet_id: PostId,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
) -> Response:
    """Restore a hidden post to normal feeds, searches, counts, and facets. Requires a Read and
    edit app password or browser session."""
    require_known_tweet(store, tweet_id)
    store.set_tweet_hidden(tweet_id, False)
    return json_response({"hidden": False})


@router.get(
    "/authors",
    response_model=AuthorList,
    response_description="Matching archived authors.",
    operation_id="searchAuthors",
    summary="Search authors",
    tags=AUTHORS,
)
def search_authors_api(
    q: str = Query(
        "",
        description="Case-insensitive substring matched against handle or display name "
        "(leading `@` optional).",
    ),
    username: str = Query(
        "",
        description="Case-insensitive exact handle lookup (leading `@` optional).",
    ),
    limit: int = Query(
        10, ge=1, le=50, description="Maximum number of authors to return (1 to 50)."
    ),
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
):
    """Search authors of saved posts by partial handle or display name (`q`), or look up a
    single author by exact handle (`username`). Leading `@` is optional on both parameters. If
    both are given, both must match; if neither is given, returns an empty list."""
    authors = store.search_authors(q, limit=limit, username=username)
    return json_response({"authors": authors})


@router.get(
    "/authors/{user_id}",
    response_model=AuthorProfile,
    response_description="Author identity and captured profile snapshots.",
    operation_id="getAuthor",
    summary="Get an author",
    tags=AUTHORS,
    responses=errors(
        404, descriptions={404: "Author not found in the archive (code `not_found`)."}
    ),
)
def author_api(
    user_id: Annotated[str, Path(description="Numeric X user ID of the author.")],
    limit: int = Query(
        50,
        ge=1,
        le=100,
        description="Maximum number of distinct profile snapshots to return (1 to 100).",
    ),
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
):
    """Return an archived author's identity along with each distinct profile state captured over
    time, newest first. Resolve a handle to a `user_id` with
    `GET /api/v1/authors?username=<handle>`."""
    author = store.author_identity(user_id)
    if author is None:
        raise HTTPException(status_code=404, detail="No archived post is by this author.")
    captures = store.author_profile_snapshots(user_id, limit=limit + 1)
    snapshots = captures[:limit]
    for snapshot in snapshots:
        snapshot["fetched_at"] = iso_time(snapshot["fetched_at"])
    return json_response(
        {**author, "snapshots": snapshots, "snapshots_truncated": len(captures) > limit}
    )
