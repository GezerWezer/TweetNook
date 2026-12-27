"""Posts drawn as the web app's feed cards inside an MCP client's chat (MCP Apps).

A client that supports MCP Apps shows a tool's `ui://` resource in a sandboxed frame beside
the tool's result. The page carries the app's own card renderers, and `cards.js` draws the
posts a result carries with them. That frame can't reach TweetNook, which may sit on a home
network behind a login, so pictures arrive through the host as downscaled data: URIs, and a
video arrives whole when the view asks for it. A show_posts result carries its first post's
pictures; clients limit a result's size, so the view asks for the other posts', and for all of
a tagging sample's.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import io
import json
from collections.abc import Awaitable, Callable
from importlib.resources import files
from typing import Any

from .client import ArchiveClient
from .protocol import Resource, Result, Tool, ToolError, text

MIME_TYPE = "text/html;profile=mcp-app"
# The key in a tool result's _meta that carries the posts and their pictures. _meta is for the
# client, not the model, which reads the result's text instead of megabytes of pictures.
META_KEY = "tweetnook/cards"
# The key in play_video's _meta that carries the video, as a data: URI.
VIDEO_META_KEY = "tweetnook/video"
# A video travels whole through the host's messages, a third larger as base64. Nearly all
# saved videos are a few megabytes; the card opens a larger one in TweetNook instead.
MAX_VIDEO_BYTES = 20 * 1024 * 1024
MEDIA_SIZE = 640
AVATAR_SIZE = 96
_FETCHES = 6
# Longer than the few lines of an X Article a card shows.
_EXCERPT_CHARS = 600
# A tool only the view calls, which the client keeps from the model: there is nothing for it
# to learn from a picture's or a video's bytes.
_APP_ONLY = {"ui": {"visibility": ["app"]}}

Listed = Callable[[], Awaitable[bool]]

_WEB = files("tweetnook.web")
# The stylesheets a feed card is drawn with, in the page's cascade order. settings.css styles
# the mark on a post gone from X, beside its History dialog.
_STYLESHEETS = (
    "tailwind.css",
    "styles.css",
    "controls.css",
    "media-viewer.css",
    "quotes.css",
    "media-layout.css",
    "feed.css",
    "articles.css",
    "settings.css",
)
# The card renderers and what they call, the feed's video player, and the themes, from the
# app; then the chat's own glue. None of them touches the page as it loads.
_SCRIPTS = (
    _WEB / "static" / "js" / "core" / "html.js",
    _WEB / "static" / "js" / "media" / "player.js",
    _WEB / "static" / "js" / "feed" / "render" / "cards.js",
    _WEB / "static" / "js" / "feed" / "render" / "text.js",
    _WEB / "static" / "js" / "feed" / "render" / "media.js",
    _WEB / "static" / "js" / "feed" / "render" / "meta.js",
    _WEB / "static" / "js" / "articles.js",
    _WEB / "static" / "js" / "themes.js",
    files("tweetnook.mcp") / "cards.js",
    files("tweetnook.mcp") / "pager.js",
    files("tweetnook.mcp") / "sample.js",
)


async def video(archive: ArchiveClient, path: str) -> str:
    """A saved video as a data: URI, for the card to play."""
    # One ranged request fetches a video within the limit whole, and reads no more of one
    # past it than the limit.
    response = await archive.request("GET", path, headers={"Range": f"bytes=0-{MAX_VIDEO_BYTES}"})
    if len(response.content) > MAX_VIDEO_BYTES:
        raise ToolError("the video is too large to play in the chat")
    kind = response.headers.get("content-type", "video/mp4").split(";")[0].strip()
    return f"data:{kind};base64," + base64.b64encode(response.content).decode("ascii")


def video_tool(archive: ArchiveClient, listed: Listed | None = None) -> Tool:
    async def play_video(args: dict[str, Any]) -> Result:
        post = await _post(archive, args)
        key = str(args.get("media_key") or "").strip()
        media = next((item for item in all_media(post) if item.get("media_key") == key), None)
        if media is None or media.get("type") not in ("video", "animated_gif"):
            raise ToolError(f"post {post['tweet_id']} has no video {key!r}")
        path = (media.get("download") or {}).get("path")
        if not path:
            raise ToolError("that video isn't saved in the archive")
        return Result(
            text("The video is playing in the user's card."),
            {VIDEO_META_KEY: await video(archive, path)},
        )

    return Tool(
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
        play_video,
        meta=_APP_ONLY,
        listed=listed,
    )


def pictures_tool(archive: ArchiveClient, listed: Listed | None = None) -> Tool:
    async def post_pictures(args: dict[str, Any]) -> Result:
        post = await _post(archive, args)
        return Result(
            text("The pictures are in the user's card."),
            {META_KEY: {"images": await images(archive, [post])}},
        )

    return Tool(
        "post_pictures",
        "Used by the post cards to load a post's pictures. Returns no information about the post.",
        {
            "type": "object",
            "properties": {"post_id": {"type": "string"}},
            "required": ["post_id"],
        },
        post_pictures,
        meta=_APP_ONLY,
        listed=listed,
    )


async def _post(archive: ArchiveClient, args: dict[str, Any]) -> dict[str, Any]:
    tweet_id = str(args.get("post_id") or "").strip()
    if not tweet_id.isdigit():
        raise ToolError("post_id must be a post's numeric ID")
    found = (await archive.get("/api/v1/tweets/lookup", ids=tweet_id))["tweets"]
    if not found:
        raise ToolError(f"post {tweet_id} isn't in the archive")
    return found[0]


def all_media(post: dict[str, Any]) -> list[dict[str, Any]]:
    """Media of the post, then of the post it reposts or quotes, since a reposted photo is
    addressed through the repost too."""
    found = list(post.get("media") or [])
    for nested in ("retweeted_tweet", "quoted_tweet"):
        if post.get(nested):
            found += all_media(post[nested])
    return found


def without_article_body(post: Any) -> Any:
    """The post as a card needs it: an X Article shows as its title and first lines, and its
    body can outweigh the rest of a sample."""
    if not isinstance(post, dict):
        return post
    article = post.get("article")
    if isinstance(article, dict):
        article = {**article, "content_text": (article.get("content_text") or "")[:_EXCERPT_CHARS]}
        article.pop("content_state", None)
    return {
        **post,
        "article": article,
        "retweeted_tweet": without_article_body(post.get("retweeted_tweet")),
        "quoted_tweet": without_article_body(post.get("quoted_tweet")),
    }


def _page() -> str:
    """The ui:// resource: the frame the host shows, before any cards arrive."""
    css = "\n".join(
        (_WEB / "static" / "css" / name).read_text(encoding="utf-8") for name in _STYLESHEETS
    )
    # Inline, a script ends at the first "</script", which the app's scripts never write; an
    # escape for every "</" would break a regular expression that ends with "<".
    scripts = "\n".join(f"<script>\n{_script(script)}\n</script>" for script in _SCRIPTS)
    shell = (files("tweetnook.mcp") / "cards.html").read_text(encoding="utf-8")
    # The stylesheets' fonts load from the server, which the frame can't reach; cards fall
    # back to the system font, as the app does until its font arrives.
    return shell.replace("/*STYLES*/", css).replace("<!--SCRIPTS-->", scripts)


def _script(script: Any) -> str:
    source = script.read_text(encoding="utf-8")
    if "</script" in source.lower():
        raise ValueError(f"{script.name} can't be inlined: it writes </script")
    return source


async def images(archive: ArchiveClient, posts: list[dict[str, Any]]) -> dict[str, str]:
    """The pictures the posts' cards show, by archive path, as downscaled data: URIs."""
    wanted: dict[str, int] = {}
    for post in posts:
        _collect(post, wanted)
    limit = asyncio.Semaphore(_FETCHES)

    async def fetch(path: str, size: int) -> tuple[str, str | None]:
        async with limit:
            try:
                response = await archive.request("GET", path)
            except ToolError:
                return path, None
        # The avatar route answers a transparent pixel for an author it has no picture of.
        if response.headers.get("x-avatar-placeholder") == "true":
            return path, None
        jpeg = await asyncio.to_thread(_downscaled, response.content, size)
        if jpeg is None:
            return path, None
        return path, "data:image/jpeg;base64," + base64.b64encode(jpeg).decode("ascii")

    found = await asyncio.gather(*(fetch(path, size) for path, size in wanted.items()))
    return {path: uri for path, uri in found if uri}


def _collect(post: Any, wanted: dict[str, int]) -> None:
    """The archive paths of the pictures a post's card shows: its author's avatar, its
    photos and video posters, its link card picture, its X Article's cover, and those of what
    it reposts or quotes."""
    if not isinstance(post, dict):
        return
    author = post.get("author") or {}
    if author.get("id"):
        wanted[f"/api/v1/authors/{author['id']}/avatar"] = AVATAR_SIZE
    article = post.get("article")
    article_media = article.get("media") if isinstance(article, dict) else None
    covers = [m for m in article_media or [] if m.get("source") == "article_cover"]
    for item in [*(post.get("media") or []), *covers]:
        download = item.get("download") or {}
        path = download.get("path") if item.get("type") == "photo" else None
        path = path or download.get("thumbnail_path")
        if path:
            wanted[path] = MEDIA_SIZE
    image = (post.get("card") or {}).get("image")
    if isinstance(image, str) and image.startswith("/api/v1/tweets/"):
        wanted[image] = MEDIA_SIZE
    _collect(post.get("retweeted_tweet"), wanted)
    _collect(post.get("quoted_tweet"), wanted)


def _downscaled(content: bytes, size: int) -> bytes | None:
    from PIL import Image, UnidentifiedImageError

    try:
        with Image.open(io.BytesIO(content)) as source:
            source.thumbnail((size, size))
            buffer = io.BytesIO()
            source.convert("RGB").save(buffer, "JPEG", quality=78)
    except (UnidentifiedImageError, OSError):
        return None
    return buffer.getvalue()


_PAGE = _page()


async def page() -> str:
    return _PAGE


_CLIENT_SETTINGS = {
    # Antigravity otherwise stops a card at 800px and scrolls the rest inside it.
    "com.google.antigravity/ui": {"scrollable": False},
    # Codex and ChatGPT let a frame show inline pictures, but play inline video only for a page
    # that asks to. Their own key, since other clients play it unasked and may not expect a
    # scheme among the standard key's origins.
    "openai/widgetCSP": {"resource_domains": ["data:"], "connect_domains": []},
}
# Clients cache the page and its settings by its URI, so each version of them has its own. One
# saved in an older chat still names the version of its day, and gets the current page.
_URI_BASE = "ui://tweetnook/cards"
_VERSION = hashlib.sha256((_PAGE + json.dumps(_CLIENT_SETTINGS)).encode()).hexdigest()[:12]
RESOURCE_URI = f"{_URI_BASE}/{_VERSION}"
RESOURCE = Resource(
    RESOURCE_URI, "Post cards", MIME_TYPE, page, older=_URI_BASE, meta=_CLIENT_SETTINGS
)
