"""Tweet query, thread, and quote endpoints."""

import html
import json
import re
import unicodedata

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response

from tweetnook.core import fastjson
from tweetnook.core.collection_names import normalize_collection_name
from tweetnook.core.media_metadata import aspect_ratio_for_media
from tweetnook.storage.common import position_order
from tweetnook.storage.search_query import (
    SearchCursorExpiredError,
    SearchQueryError,
    count_posts,
    parse_search_query,
    search_posts,
)
from tweetnook.web.availability import annotate_web_tweets, media_payload, missing_web_tweet
from tweetnook.web.card_cache import feed_cards
from tweetnook.web.deps import API_V1, require_store, verify_credentials
from tweetnook.web.history import tweet_history, tweet_note_history
from tweetnook.web.post_model import post_model

router = APIRouter(prefix=API_V1)

# Direct replies that only @mention someone else move behind "Show other
# replies" unless they have at least this many likes.
OTHER_REPLY_LIKE_THRESHOLD = 5
_MENTION_RE = re.compile(r"(?<![\w@])@(\w{1,15})", re.ASCII)
_LEADING_MENTIONS_RE = re.compile(r"^(?:\s*@\w{1,15})+\s*", re.ASCII)


def _json(payload: dict) -> Response:
    """Serialize plain JSON data directly with orjson, skipping FastAPI's encoder.

    Tweet payloads are large nested trees of JSON-native values; the generic
    encoder costs several times the serialization itself.
    """
    return Response(fastjson.dumps(payload), media_type="application/json")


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


def _is_other_reply(child: dict, op_username: str | None) -> bool:
    """Hide a mention-only branch unless any tweet in it is saved to the archive."""
    branch = [child, *child.get("op_replies", [])]
    if any(tweet.get("collections") for tweet in branch):
        return False
    return _is_mention_only_reply(child, op_username)


def _conversation_author(main: dict, parents: list[dict], formatted: dict) -> str | None:
    raw = main.get("raw_json")
    legacy = raw.get("legacy") if isinstance(raw, dict) else None
    root_id = legacy.get("conversation_id_str") if isinstance(legacy, dict) else None
    root = formatted.get(root_id) if root_id else None
    root = root or (parents[0] if parents else main)
    return (root.get("author") or {}).get("username")


def _collection_param(collection: str) -> str:
    try:
        return normalize_collection_name(collection)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/tweets")
def api_tweets(
    q: str | None = None,
    collection: str = Query("all"),
    sort: str = Query("default"),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    random_seed: int | None = Query(None, ge=0, le=2_147_483_647),
    cursor: str | None = None,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_credentials),
):
    """Fetch tweets with pagination, collection filtering, and advanced search."""
    try:
        internal_col = _collection_param(collection)

        collections = {internal_col} if internal_col != "all" else None
        result = search_posts(
            store,
            q,
            collections=collections,
            sort=sort,
            page=page,
            limit=limit,
            random_seed=random_seed,
            cursor=cursor,
            hydrate=False,
        )
        scores = {row["tweet_id"]: row["match_score"] for row in result.rows}
        # Stored cards are joined into the response as bytes, never parsed.
        cards = []
        for tweet_id, card in feed_cards(store, list(scores), collections):
            if scores[tweet_id] is not None:
                card = card[:-1] + b',"match_score":' + fastjson.dumps(scores[tweet_id]) + b"}"
            cards.append(card)
        rest = fastjson.dumps(
            {
                "total": result.total,
                "page": result.page,
                "pages": result.pages,
                "has_more": result.has_more,
                "next_cursor": result.next_cursor,
                "truncated": result.truncated,
                "highlight_terms": parse_search_query(q).highlight_terms(),
            }
        )
        body = b'{"tweets":[' + b",".join(cards) + b"]," + rest[1:]
        return Response(body, media_type="application/json")
    except SearchCursorExpiredError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except SearchQueryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/tweets/count")
def api_tweets_count(
    q: str | None = None,
    collection: str = Query("all"),
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_credentials),
):
    """Count a search separately so the first page can render immediately."""
    try:
        internal_col = _collection_param(collection)
        total = count_posts(
            store.pooled_reader(),
            q,
            collections={internal_col} if internal_col != "all" else None,
        )
        return {"total": total}
    except SearchQueryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/tweets/{tweet_id}")
def api_tweet(
    tweet_id: str,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_credentials),
):
    """One post as the feed shows it: a saved post's stored card, else its stored object."""
    for _tweet_id, card in feed_cards(store, [tweet_id], None):
        return Response(card, media_type="application/json")
    # Posts outside every collection (quoted, replied to, in a conversation) have no stored
    # card; they are built on request, as quote pages build them.
    rows = store.fetch_tweets_by_ids(
        [tweet_id], include_objects=True, include_urls=False, parse_raw_json=False
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Tweet not found")
    rows[0]["type"] = "post"
    annotate_web_tweets(store, rows)
    return _json(post_model(rows[0], list_card=True))


@router.get("/tweets/{tweet_id}/thread")
def api_tweet_thread(
    tweet_id: str,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_credentials),
):
    ancestor_ids = store.ancestor_chain(tweet_id)
    related_ids = {tweet_id, *ancestor_ids}

    descendant_relations, reply_tree_truncated = store.reply_subtree(tweet_id)
    all_relations = descendant_relations
    for relation in descendant_relations:
        related_ids.add(relation["tweet_id"])
        related_ids.add(relation["target_tweet_id"])

    observations = store.thread_observations(related_ids)
    objs, media = observations.objects, observations.media
    col_rows, tag_rows = observations.memberships, observations.tags

    col_dict = {}
    membership_by_id = {}
    for c in col_rows:
        col_dict.setdefault(c["tweet_id"], []).append(c["collection_type"])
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
            "collections": col_dict.get(tid, []),
            "author": {
                "id": row.get("author_id"),
                "username": row.get("author_username"),
                "display_name": row.get("author_display_name"),
            },
            "created_at": row.get("created_at"),
            "synced_at": row.get("synced_at"),
            "media": tweet_media,
            "raw_json": row.get("raw_json") or None,
            "qt_media": [],
            "qt_media_tags": None,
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

    main_tweet["local_quote_count"] = store.quote_count(tweet_id)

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

    children_map = {}
    seen_reply_ids = {tweet_id}

    def append_descendants(parent_id: str, destination: list[dict]) -> None:
        for nested_id in child_ids_by_parent.get(parent_id, []):
            if nested_id in seen_reply_ids:
                continue
            seen_reply_ids.add(nested_id)
            nested_reply = formatted.get(nested_id)
            if nested_reply is None:
                continue
            nested_reply["thread_depth"] = depth_by_tweet_id.get(nested_id, 2)
            nested_reply["parent_tweet_id"] = parent_id
            # Despite the response key's name (op_replies, which the feed reads), each
            # destination holds its direct child's complete bounded descendant list in
            # depth-first order, not only the author's replies.
            destination.append(nested_reply)
            append_descendants(nested_id, destination)

    for child_id in child_ids_by_parent.get(tweet_id, []):
        child = formatted.get(child_id)
        if child is None or child_id in seen_reply_ids:
            continue
        seen_reply_ids.add(child_id)
        child["thread_depth"] = 1
        child["parent_tweet_id"] = tweet_id
        child["op_replies"] = []
        children_map[child_id] = child
        append_descendants(child_id, child["op_replies"])

    parents.sort(key=lambda x: x["created_at"] or "")
    children = list(children_map.values())

    def get_likes(t):
        raw = t.get("raw_json", {}) or {}
        return int(raw.get("legacy", {}).get("favorite_count", 0))

    children.sort(key=lambda x: (len(x.get("op_replies", [])) > 0, get_likes(x)), reverse=True)
    op_username = _conversation_author(main_tweet, parents, formatted)
    other_children = [child for child in children if _is_other_reply(child, op_username)]
    if other_children:
        other_ids = {child["tweet_id"] for child in other_children}
        children = [child for child in children if child["tweet_id"] not in other_ids]

    return _json(
        {
            "main": post_model(main_tweet),
            "parents": [post_model(tweet) for tweet in parents],
            "children": [post_model(tweet) for tweet in children],
            "other_children": [post_model(tweet) for tweet in other_children],
            "reply_tree_truncated": reply_tree_truncated,
        }
    )


@router.get("/tweets/{tweet_id}/quotes")
def api_tweet_quotes(
    tweet_id: str,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_credentials),
):
    """Fetch quotes of a specific tweet."""
    start = (page - 1) * limit

    total = store.quote_count(tweet_id)
    paginated_ids = store.quote_page(tweet_id, offset=start, limit=limit)
    # Quotes by other people are usually stored only as tweet objects, outside
    # every collection; a source with no stored tweet keeps its place as a
    # placeholder so the page matches the total.
    fetched = {
        tweet["tweet_id"]: tweet
        for tweet in store.fetch_tweets_by_ids(
            paginated_ids, include_objects=True, include_urls=False, parse_raw_json=False
        )
    }
    paginated_tweets = [fetched.get(tid) or missing_web_tweet(tid) for tid in paginated_ids]
    annotate_web_tweets(store, paginated_tweets)
    tweets = [post_model(tweet, list_card=True) for tweet in paginated_tweets]
    return _json({"tweets": tweets, "total": total, "page": page, "limit": limit})


@router.get("/tweets/{tweet_id}/raw")
def api_tweet_raw(
    tweet_id: str,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_credentials),
):
    """Return the complete stored tweet JSON that list and thread views abbreviate.

    A collection tweet returns the same canonical document the list shows; other
    archived tweets return their stored object.
    """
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
    return _json({"tweet_id": tweet_id, "raw_json": raw_json})


@router.get("/tweets/{tweet_id}/history")
def api_tweet_history(
    tweet_id: str,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_credentials),
):
    """Availability checks, lookups, copies, and community-note versions for one tweet."""
    if not tweet_id.isdigit():
        raise HTTPException(status_code=404, detail="Unknown tweet")
    return _json(tweet_history(store, tweet_id))


@router.get("/tweets/{tweet_id}/notes")
def api_tweet_notes(
    tweet_id: str,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_credentials),
):
    """Every recorded version of one tweet's community note."""
    if not tweet_id.isdigit():
        raise HTTPException(status_code=404, detail="Unknown tweet")
    return _json(tweet_note_history(store, tweet_id))


@router.put("/tweets/{tweet_id}/hidden")
def api_hide_tweet(
    tweet_id: str,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_credentials),
) -> dict[str, bool]:
    """Hide a tweet from lists and searches; `is:hidden` still finds it."""
    store.set_tweet_hidden(tweet_id, True)
    return {"hidden": True}


@router.delete("/tweets/{tweet_id}/hidden")
def api_unhide_tweet(
    tweet_id: str,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_credentials),
) -> dict[str, bool]:
    """Show a hidden tweet in lists and searches again."""
    store.set_tweet_hidden(tweet_id, False)
    return {"hidden": False}


@router.get("/authors")
def search_authors_api(
    q: str = Query(""),
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_credentials),
):
    """Search for authors by username or display name."""
    authors = store.search_authors(q, limit=10)
    return {"authors": authors}


@router.get("/authors/profile")
def author_profile_api(
    author_id: str = Query("", description="Author user ID; takes precedence over username."),
    username: str = Query("", description="Handle to resolve through saved tweets."),
    limit: int = Query(50, ge=1, le=100, description="Most snapshots to return."),
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_credentials),
):
    """Return an author's captured profile snapshots, most recently fetched first."""
    resolved = author_id.strip() or (
        store.resolve_author_id(username.strip()) if username.strip() else None
    )
    snapshots = store.author_profile_snapshots(resolved, limit=limit) if resolved else []
    return {"author_id": resolved, "snapshots": snapshots}
