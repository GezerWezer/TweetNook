"""The archive MCP's tools, served at /mcp/archive: searching and reading the archive
through the public API.

It only reads. Agents change tags through tagging's server, whose passes TweetNook directs
and checks; the owner changes them in the web UI. Posts are written out as compact text
rather than the API's JSON, which spends most of an agent's reading on fields it rarely
needs.
"""

from __future__ import annotations

import asyncio
import io
from datetime import datetime
from typing import Any, cast

from tweetnook import __version__

from . import cards
from .client import ArchiveClient
from .protocol import Content, Resource, Result, Server, Tool, ToolError, image, text

API = "/api/v1"
LIST_TEXT_CHARS = 500
# Text read from a post's images: nine in ten posts have under 300 characters of it, and a
# screenshot of a long thread can run to thousands. Search shows only the lines that matched.
IMAGE_TEXT_CHARS = 1000
MATCHED_TEXT_CHARS = 200
_FETCHES = 6
DEFAULT_LIMIT = 20
MAX_LIMIT = 50
IMAGE_SIZE = 1024

INSTRUCTIONS = """\
TweetNook is a personal archive of saved Twitter/X posts: the owner's likes, bookmarks and
own posts. Use these tools to find and read posts in it.

Show the posts your answer is about with show_posts, which the user sees as cards in the chat,
one call per post. Skip it when the answer is a count, summary or analysis rather than
particular posts.

search_posts' query describes TweetNook's search syntax. Results come a page at a time;
pass next_cursor back as cursor for the next page. Use facets to count posts by year,
month, author, tag, domain and more before paging through many results.

Each post lists its media with a media_key; call view_media to look at a photo or a video's
poster. get_posts includes the text read from a post's images, search the lines of it that
matched, and media_text all of it. Posts can have tags and a description the owner or a
tagger wrote; list_tags shows the tags in use. The date beside a collection is when
TweetNook first recorded the post there, so an import or first sync dates many at once.

Link a post as https://x.com/{handle}/status/{id}, or as {base}/post/{id} to open it in
TweetNook.
"""

_STRINGS = {"type": "array", "items": {"type": "string"}}
# Every operator the search parser accepts except the legacy filter: forms, which has: and
# is: cover; tests hold the two in step. Kept terse: the model reads it on every request.
_QUERY = {
    "type": "string",
    "description": (
        'Omit to list all posts. Words all must match; also matches text read from images. "exact '
        'phrase"; word* prefix. -x or NOT x excludes. a OR b: either; OR joins only the two '
        "clauses beside it, no parentheses (a OR b c = (a or b) and c). AND optional. "
        "OR/AND/NOT uppercase. A post ID or link finds that post. "
        "from:/to:/mentions:handle. #x or hashtag:x. tag:x (owner's tags). description:x "
        '(saved descriptions; * ok). Quote values with spaces: tag:"a b". '
        "since:/until:YYYY-MM-DD (posted, UTC, until exclusive); "
        "since_time:/until_time:unix; added_since:/added_until: date or UTC time (when "
        "saved). url:domain lang:en source:client card_name:type conversation_id:ID "
        "quoted_tweet_id:ID (its quotes) since_id:/max_id:ID "
        "min_faves:/min_retweets:/min_replies:N. has:image|video|media|links|article|note "
        "(Community Note). is:reply|quote|retweet|thread (self-reply)|verified|missing "
        "(gone from X)|resurrected (back on X)|hidden|uncaptured (no content); hidden and "
        "uncaptured are left out unless named."
    ),
}
_COLLECTION = {
    "type": "string",
    "enum": ["all", "likes", "bookmarks", "tweets"],
    "description": "Which saved posts to search: all (default), likes, bookmarks or the "
    "owner's own tweets.",
}
_LIMIT = {"type": "integer", "minimum": 1, "maximum": MAX_LIMIT, "description": "Default 20."}
_CURSOR = {"type": "string", "description": "next_cursor from the previous page."}


class ArchiveTools:
    def __init__(self, archive: ArchiveClient | None):
        """``archive`` is None only to list the tools, as the setup guide does."""
        # Listing calls no tool, so the tools can count on having a client.
        self.archive = cast(ArchiveClient, archive)
        # The address the client reached this server at, so the links it gives work.
        base = str(archive.http.base_url).rstrip("/") if archive else ""
        self.server = Server(
            name="tweetnook-archive",
            version=__version__,
            instructions=INSTRUCTIONS.replace("{base}", base, 1),
            tools=self._tools(),
            resources=self._resources(),
        )

    def _tools(self) -> list[Tool]:
        def schema(properties: dict[str, Any], *required: str) -> dict[str, Any]:
            return {"type": "object", "properties": properties, "required": list(required)}

        post_id = {"type": "string", "description": "A post's numeric ID."}
        return [
            *self._card_tools(),
            Tool(
                "search_posts",
                "Search or list saved posts, newest first unless sorted otherwise. To show the "
                "user posts your answer is about, call show_posts once per post.",
                schema(
                    {
                        "query": _QUERY,
                        "collection": _COLLECTION,
                        "sort": {
                            "type": "string",
                            "enum": [
                                "default",
                                "newest",
                                "oldest",
                                "relevance",
                                "most_likes",
                                "added_latest",
                                "added_earliest",
                                "liked_latest",
                                "liked_earliest",
                                "random",
                            ],
                            "description": "default: relevance with search words, else "
                            "newest. added_*: when it was saved; liked_*: X like order, "
                            "likes only.",
                        },
                        "limit": _LIMIT,
                        "cursor": _CURSOR,
                    }
                ),
                self.search_posts,
            ),
            Tool(
                "get_posts",
                "Read posts in full by ID, up to 100: text, links, media, quoted post, image "
                "text, tags and where they were saved.",
                schema({"ids": _STRINGS}, "ids"),
                self.get_posts,
            ),
            Tool(
                "get_thread",
                "A post's conversation: the posts it replies to and the replies saved under it.",
                schema({"post_id": post_id}, "post_id"),
                self.get_thread,
            ),
            Tool(
                "get_quotes",
                # TweetNook never fetches a post's quotes from X: it finds only the quoting
                # posts it already holds, so most quoted posts have one.
                "Archived posts that quote a post: ones the owner liked, bookmarked or posted, "
                "or that were saved as context for them. Not all its quotes on X; usually none "
                "or one.",
                schema({"post_id": post_id, "cursor": _CURSOR}, "post_id"),
                self.get_quotes,
            ),
            Tool(
                "facets",
                "Count matching posts grouped by year, month, day, hour, author, tag, hashtag, "
                "mention, domain, lang or media_type. Time buckets are UTC, all returned; "
                "others largest first. Search a bucket with from:, tag:, #, mentions:, url:, "
                "lang:, has:image|video or since:/until:.",
                schema(
                    {
                        "by": {
                            "type": "string",
                            "enum": [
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
                        },
                        "query": {"type": "string", "description": "As search_posts'."},
                        "collection": _COLLECTION,
                        "limit": {
                            "type": "integer",
                            "minimum": 1,
                            "maximum": 200,
                            "description": "Buckets for non-time facets; default 20.",
                        },
                    },
                    "by",
                ),
                self.facets,
            ),
            Tool(
                "find_authors",
                "Find authors in the archive by handle or display name, to use as "
                "from:handle in a search.",
                schema(
                    {"query": {"type": "string", "description": "Part of a handle or name."}},
                    "query",
                ),
                self.find_authors,
            ),
            Tool(
                "list_tags",
                "Tags in use, most used first, 200 a page.",
                schema(
                    {
                        "query": {"type": "string", "description": "Words a tag must all contain."},
                        "cursor": _CURSOR,
                    }
                ),
                self.list_tags,
            ),
            Tool(
                "view_media",
                "Look at a post's photo, or a video's poster frame, by the media_key in its "
                "Media line.",
                schema(
                    {"post_id": post_id, "media_key": {"type": "string"}}, "post_id", "media_key"
                ),
                self.view_media,
            ),
            Tool(
                "media_text",
                "All the text read from a post's images and video frames; get_posts cuts it "
                f"at {IMAGE_TEXT_CHARS:,} characters.",
                schema({"post_id": post_id}, "post_id"),
                self.media_text,
            ),
            Tool(
                "archive_status",
                "Whether the archive is syncing, and when it last did.",
                schema({}),
                self.archive_status,
            ),
        ]

    def _card_tools(self) -> list[Tool]:
        return [
            Tool(
                "show_posts",
                "Show a post to the user as TweetNook's card in the chat, with its pictures, "
                "where the client can show it. Use it when the user wants to see posts, once "
                "per post; you get the post's text back.",
                {
                    "type": "object",
                    "properties": {
                        "post_id": {"type": "string", "description": "A post's numeric ID."},
                    },
                    "required": ["post_id"],
                },
                self.show_posts,
                meta={"ui": {"resourceUri": cards.RESOURCE_URI}},
            ),
            Tool(
                "play_video",
                "Used by the post cards to play a saved video when the user clicks it. "
                "Returns no information about the post.",
                {
                    "type": "object",
                    "properties": {
                        "post_id": {"type": "string"},
                        "media_key": {"type": "string"},
                    },
                    "required": ["post_id", "media_key"],
                },
                self.play_video,
                # Only the cards call it; the model has nothing to learn from a video's bytes.
                meta={"ui": {"visibility": ["app"]}},
            ),
        ]

    def _resources(self) -> list[Resource]:
        return [Resource(cards.RESOURCE_URI, "Post cards", cards.MIME_TYPE, cards.page)]

    async def search_posts(self, args: dict[str, Any]) -> Content:
        page = await self.archive.get(
            f"{API}/tweets",
            q=args.get("query"),
            collection=args.get("collection") or "all",
            sort=args.get("sort"),
            limit=_limit(args.get("limit")),
            cursor=args.get("cursor"),
        )
        lines = []
        if page.get("total") is not None:
            lines.append(f"{page['total']} posts match.")
        if not page["tweets"]:
            lines.append("No posts.")
        matched = page.get("ocr_matches") or {}
        lines += [
            post_text(post, brief=True, image_text=_matched_lines(matched, post))
            for post in page["tweets"]
        ]
        if page.get("next_cursor"):
            lines.append(f"More: cursor={page['next_cursor']}")
        return text("\n\n".join(lines))

    async def get_posts(self, args: dict[str, Any]) -> Content:
        found = await self.archive.get(f"{API}/tweets/lookup", ids=",".join(_ids(args)[:100]))
        read = await self._image_texts(found["tweets"])
        blocks = [post_text(post, image_text=read.get(_own_id(post))) for post in found["tweets"]]
        if found.get("missing"):
            blocks.append("Not in the archive: " + ", ".join(found["missing"]))
        return text("\n\n".join(blocks))

    async def show_posts(self, args: dict[str, Any]) -> Result:
        tweet_id = _post_id(args)
        posts = (await self.archive.get(f"{API}/tweets/lookup", ids=tweet_id))["tweets"]
        if not posts:
            raise ToolError(f"post {tweet_id} isn't in the archive")
        base = str(self.archive.http.base_url).rstrip("/")
        meta = {
            cards.META_KEY: {
                "posts": posts,
                "images": await cards.images(self.archive, posts),
                "post_url": base + "/post/{id}",
            }
        }
        return Result(
            text("Shown to the user as a card:\n\n" + post_text(posts[0], brief=True)), meta
        )

    async def play_video(self, args: dict[str, Any]) -> Result:
        tweet_id = _post_id(args)
        key = str(args.get("media_key") or "").strip()
        found = (await self.archive.get(f"{API}/tweets/lookup", ids=tweet_id))["tweets"]
        media = (
            next((item for item in _all_media(found[0]) if item.get("media_key") == key), None)
            if found
            else None
        )
        if media is None or media.get("type") not in ("video", "animated_gif"):
            raise ToolError(f"post {tweet_id} has no video {key!r}")
        path = (media.get("download") or {}).get("path")
        if not path:
            raise ToolError("that video isn't saved in the archive")
        return Result(
            text("The video is playing in the user's card."),
            {cards.VIDEO_META_KEY: await cards.video(self.archive, path)},
        )

    async def get_thread(self, args: dict[str, Any]) -> Content:
        thread = await self.archive.get(f"{API}/tweets/{_post_id(args)}/thread")
        blocks = []
        if thread.get("parents_truncated"):
            blocks.append("(earlier posts in the conversation aren't saved)")
        blocks += [f"In reply chain:\n{post_text(post, brief=True)}" for post in thread["parents"]]
        blocks.append(f"Main post:\n{post_text(thread['main'])}")
        for reply in thread["replies"]:
            blocks.append(f"Reply:\n{post_text(reply['tweet'], brief=True)}")
            for nested in reply.get("descendants") or []:
                indent = "  " * (nested["depth"] - 1)
                blocks.append(
                    indent + post_text(nested["tweet"], brief=True).replace("\n", "\n" + indent)
                )
        if thread.get("reply_tree_truncated"):
            blocks.append("(more replies are saved than shown)")
        return text("\n\n".join(blocks))

    async def get_quotes(self, args: dict[str, Any]) -> Content:
        page = await self.archive.get(
            f"{API}/tweets/{_post_id(args)}/quotes", cursor=args.get("cursor")
        )
        lines = [f"{page['total']} saved posts quote it."] if page.get("total") is not None else []
        lines += [post_text(post, brief=True) for post in page["tweets"]]
        if page.get("next_cursor"):
            lines.append(f"More: cursor={page['next_cursor']}")
        return text("\n\n".join(lines) or "No saved posts quote it.")

    async def facets(self, args: dict[str, Any]) -> Content:
        result = await self.archive.get(
            f"{API}/tweets/facets",
            by=args.get("by"),
            q=args.get("query"),
            collection=args.get("collection") or "all",
            limit=args.get("limit"),
        )
        lines = [f"{result['total']} posts match."]
        for bucket in result["buckets"]:
            author = bucket.get("author")
            key = f"@{author['username']}" if author else bucket["key"]
            lines.append(f"{key}: {bucket['count']}")
        if result.get("truncated"):
            lines.append("(more buckets left out; raise limit)")
        return text("\n".join(lines))

    async def find_authors(self, args: dict[str, Any]) -> Content:
        query = str(args.get("query") or "").strip()
        if not query:
            raise ToolError("query must name a handle or display name")
        found = (await self.archive.get(f"{API}/authors", q=query, limit=20))["authors"]
        # No tool takes an author's ID, so the handle is all the model needs.
        lines = [f"@{author['username']} ({author['display_name']})" for author in found]
        return text("\n".join(lines) or "No authors match.")

    async def list_tags(self, args: dict[str, Any]) -> Content:
        page = await self.archive.get(
            f"{API}/tags", q=args.get("query"), limit=200, cursor=args.get("cursor")
        )
        lines = [", ".join(f"{tag['tag']} ({tag['count']})" for tag in page["tags"]) or "No tags."]
        if page.get("next_cursor"):
            lines.append(f"More: cursor={page['next_cursor']}")
        return text("\n".join(lines))

    async def view_media(self, args: dict[str, Any]) -> Content:
        tweet_id = _post_id(args)
        key = str(args.get("media_key") or "").strip()
        found = (await self.archive.get(f"{API}/tweets/lookup", ids=tweet_id))["tweets"]
        media = (
            next((item for item in _all_media(found[0]) if item.get("media_key") == key), None)
            if found
            else None
        )
        if media is None:
            raise ToolError(f"post {tweet_id} has no media {key!r}")
        download = media.get("download") or {}
        path = download.get("path") if media["type"] == "photo" else download.get("thumbnail_path")
        if not path:
            raise ToolError("that media isn't saved in the archive")
        response = await self.archive.request("GET", path)
        return [image(_downscaled(response.content))]

    async def _image_texts(self, posts: list[dict[str, Any]]) -> dict[str, str]:
        """Each post's text read from its images, keyed by the ID of the post that owns them."""
        limit = asyncio.Semaphore(_FETCHES)

        async def read(tweet_id: str) -> tuple[str, str]:
            async with limit:
                found = await self.archive.get(f"{API}/tweets/{tweet_id}/ocr")
            return tweet_id, found.get("text") or ""

        ids = {_own_id(post) for post in posts if _all_media(post)}
        return dict(await asyncio.gather(*map(read, ids)))

    async def media_text(self, args: dict[str, Any]) -> Content:
        reading = await self.archive.get(f"{API}/tweets/{_post_id(args)}/ocr")
        return text(reading.get("text") or "No text read from this post's media.")

    async def archive_status(self, _args: dict[str, Any]) -> Content:
        status = await self.archive.get(f"{API}/status")
        archive = status.get("archive") or {}
        lines = [f"Archive: {archive.get('state')}"]
        if archive.get("last_synced_at"):
            lines.append(f"Last synced: {archive['last_synced_at']}")
        run = status.get("run")
        if run:
            lines.append(f"Running now: {run.get('job')}")
        return text("\n".join(lines))


def post_text(post: dict[str, Any], *, brief: bool = False, image_text: str | None = None) -> str:
    """A post as compact text; ``brief`` caps long text, for lists of posts. ``image_text`` is
    the text read from its images: all of it, or with ``brief`` the lines a search matched."""
    if post.get("retweeted_tweet"):
        reposter = _handle(post.get("author") or {})
        reposted = post_text(post["retweeted_tweet"], brief=brief, image_text=image_text)
        return f"Repost by {reposter} of:\n{reposted}"
    author = post.get("author") or {}
    head = [f"Post {post['tweet_id']}", _date(post.get("created_at")), _handle(author)]
    if author.get("display_name"):
        head[-1] += f" ({author['display_name']})"
    if post.get("in_reply_to"):
        head.append(f"replying to @{post['in_reply_to'].get('username') or '?'}")
    likes = (post.get("metrics") or {}).get("likes")
    if brief and likes:
        head.append(f"{likes} likes")
    collections = [
        f"{entry['name']} {entry['added_at'][:10]}" if entry.get("added_at") else entry["name"]
        for entry in post.get("collections") or []
    ]
    if collections:
        head.append("saved in " + ", ".join(collections))
    lines = [" · ".join(part for part in head if part)]
    availability = post.get("availability") or {}
    if availability.get("state") not in (None, "available"):
        lines.append(f"({availability['state']}: {availability.get('reason') or 'unknown'})")
    body = _expanded(post.get("text") or "", post.get("links") or [])
    if brief and len(body) > LIST_TEXT_CHARS:
        body = body[:LIST_TEXT_CHARS] + "…"
    if body:
        lines.append(body)
    media = [_media(item) for item in post.get("media") or []]
    if media:
        lines.append("Media: " + "; ".join(media))
    if image_text:
        label = "Matched in image text" if brief else "Image text"
        lines.append(f"{label}: {_clipped(image_text, IMAGE_TEXT_CHARS)}")
    card = post.get("card") or {}
    if card.get("type") == "poll":
        choices = ", ".join(
            f"{c.get('label')} ({c.get('count')})" for c in card.get("choices") or []
        )
        lines.append(f"Poll: {choices}")
    elif card.get("title"):
        lines.append(f"Link card: {card['title']} ({card.get('domain') or card.get('url')})")
    article = post.get("article") or {}
    if article.get("title"):
        summary = (
            ""
            if brief
            else f": {article.get('summary_text') or article.get('content_preview') or ''}"
        )
        lines.append(f"Article: {article['title']}{summary}".rstrip(": "))
    quoted = post.get("quoted_tweet")
    if quoted:
        quote = post_text(quoted, brief=True)
        lines.append("Quoting: " + quote.replace("\n", "\n  "))
    tags = post.get("tags") or {}
    if tags.get("tags"):
        lines.append("Tags: " + ", ".join(tags["tags"]))
    if tags.get("description") and not brief:
        lines.append(f"Description: {tags['description']}")
    note = post.get("note") or {}
    if note.get("text") and not brief:
        lines.append(f"Community Note: {note['text']}")
    if not brief:
        metrics = post.get("metrics") or {}
        counts = [
            f"{metrics[name]} {name}"
            for name in ("likes", "reposts", "replies", "quotes", "views")
            if metrics.get(name)
        ]
        if counts:
            lines.append(", ".join(counts))
    return "\n".join(lines)


def _clipped(value: str, limit: int) -> str:
    """Text read line by line from an image, on one line and capped."""
    joined = " / ".join(line.strip() for line in value.splitlines() if line.strip())
    return joined if len(joined) <= limit else joined[:limit] + "…"


def _own_id(post: dict[str, Any]) -> str:
    """The ID of the post whose media this is: a repost shows the reposted post's."""
    return (post.get("retweeted_tweet") or post)["tweet_id"]


def _matched_lines(matched: dict[str, list[dict[str, Any]]], post: dict[str, Any]) -> str:
    """The lines of a post's image text a search matched, from the page's ocr_matches."""
    readings = matched.get(post["tweet_id"]) or matched.get(_own_id(post)) or []
    lines = dict.fromkeys(line["text"] for reading in readings for line in reading["lines"])
    return _clipped("\n".join(lines), MATCHED_TEXT_CHARS)


def _media(item: dict[str, Any]) -> str:
    kind = {"animated_gif": "GIF"}.get(item.get("type") or "", item.get("type") or "media")
    parts = [kind]
    # The archive keeps the duration as X's text, such as "4000".
    duration = _number(item.get("duration_millis"))
    if duration:
        parts.append(f"{round(duration / 1000)}s")
    if not (item.get("download") or {}).get("path"):
        parts.append("not saved")
    described = f" ({item['alt_text']})" if item.get("alt_text") else ""
    return f"{' '.join(parts)} [media_key {item.get('media_key')}]{described}"


def _all_media(post: dict[str, Any]) -> list[dict[str, Any]]:
    """Media of the post, then of the post it reposts or quotes, since a reposted photo is
    addressed through the repost too."""
    found = list(post.get("media") or [])
    for nested in ("retweeted_tweet", "quoted_tweet"):
        if post.get(nested):
            found += _all_media(post[nested])
    return found


def _expanded(body: str, links: list[dict[str, Any]]) -> str:
    for link in links:
        if link.get("url") and link.get("expanded_url"):
            body = body.replace(link["url"], link["expanded_url"])
    return body.strip()


def _handle(author: dict[str, Any]) -> str:
    return f"@{author['username']}" if author.get("username") else "unknown author"


def _date(value: str | None) -> str:
    if not value:
        return "undated"
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).strftime("%Y-%m-%d %H:%M UTC")
    except ValueError:
        return value


def _downscaled(content: bytes) -> bytes:
    from PIL import Image, UnidentifiedImageError

    try:
        with Image.open(io.BytesIO(content)) as source:
            source.thumbnail((IMAGE_SIZE, IMAGE_SIZE))
            buffer = io.BytesIO()
            source.convert("RGB").save(buffer, "JPEG", quality=82)
    except (UnidentifiedImageError, OSError) as exc:
        raise ToolError("that media file can't be read as an image") from exc
    return buffer.getvalue()


def _number(value: Any) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _limit(value: Any) -> int:
    try:
        return max(1, min(MAX_LIMIT, int(value)))
    except (TypeError, ValueError):
        return DEFAULT_LIMIT


def _ids(args: dict[str, Any]) -> list[str]:
    ids = args.get("ids")
    if isinstance(ids, str):
        ids = ids.replace(",", " ").split()
    if not isinstance(ids, list) or not ids:
        raise ToolError("ids must be a list of post IDs")
    return [str(i) for i in ids]


def _post_id(args: dict[str, Any]) -> str:
    tweet_id = str(args.get("post_id") or "").strip()
    if not tweet_id.isdigit():
        raise ToolError("post_id must be a post's numeric ID")
    return tweet_id
