"""Posts drawn as the web app's feed cards inside an MCP client's chat (MCP Apps).

A client that supports MCP Apps shows a tool's `ui://` resource in a sandboxed frame beside
the tool's result. The page carries the app's own card renderers, and `cards.js` draws the
posts a result carries with them. That frame can't reach TweetNook, which may sit on a home
network behind a login, so every picture a card shows arrives in the result too, inlined as
a downscaled data: URI, and a video arrives whole when the view asks for it.
"""

from __future__ import annotations

import asyncio
import base64
import io
from importlib.resources import files
from typing import Any

from .client import ArchiveClient
from .protocol import Resource, ToolError

RESOURCE_URI = "ui://tweetnook/cards"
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
# A sample card's thumbnail is about 130px wide and shows up to four pictures.
THUMBNAIL_SIZE = 320
THUMBNAIL_PICTURES = 4
_FETCHES = 6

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


async def page() -> str:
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
    return await _inlined(archive, wanted)


async def thumbnails(archive: ArchiveClient, posts: list[dict[str, Any]]) -> dict[str, str]:
    """The pictures the posts' sample cards show, by archive path, as small data: URIs. A
    sample is a couple of dozen posts in one result, so what its thumbnails leave out stays
    behind."""
    wanted: dict[str, int] = {}
    for post in posts:
        pictures: dict[str, int] = {}
        # A post's own pictures come before those it quotes, as the thumbnail takes them.
        _collect(post, pictures)
        paths = [path for path in pictures if not path.endswith("/avatar")]
        wanted.update(dict.fromkeys(paths[:THUMBNAIL_PICTURES], THUMBNAIL_SIZE))
    return await _inlined(archive, wanted)


async def _inlined(archive: ArchiveClient, wanted: dict[str, int]) -> dict[str, str]:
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
    article = post.get("article") if isinstance(post.get("article"), dict) else {}
    covers = [m for m in article.get("media") or [] if m.get("source") == "article_cover"]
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


# Last, since it names the page's function.
RESOURCE = Resource(RESOURCE_URI, "Post cards", MIME_TYPE, page)
