"""Posts drawn as the web app's feed cards inside an MCP client's chat (MCP Apps).

A client that supports MCP Apps shows a tool's `ui://` resource in a sandboxed frame beside
the tool's result. That frame can't reach TweetNook, which may sit on a home network behind
a login, so the cards arrive finished: `cards.cjs` renders them with the app's own
renderers, and every picture they show is inlined as a downscaled data: URI. The frame only
places the markup and passes clicks on to the host.
"""

from __future__ import annotations

import asyncio
import base64
import io
import json
import logging
import shutil
from importlib.resources import files
from typing import Any

from .client import ArchiveClient
from .protocol import ToolError

logger = logging.getLogger(__name__)

RESOURCE_URI = "ui://tweetnook/cards"
MIME_TYPE = "text/html;profile=mcp-app"
# The key in a tool result's _meta that carries the cards. _meta is for the client, not the
# model, which reads the result's text instead of megabytes of inlined pictures.
META_KEY = "tweetnook/cards"
# The key in play_video's _meta that carries the video, as a data: URI.
VIDEO_META_KEY = "tweetnook/video"
MAX_POSTS = 10
# A video travels whole through the host's messages, a third larger as base64. Nearly all
# saved videos are a few megabytes; the card opens a larger one in TweetNook instead.
MAX_VIDEO_BYTES = 20 * 1024 * 1024
MEDIA_SIZE = 640
AVATAR_SIZE = 96
_FETCHES = 6
_RENDER_TIMEOUT = 30

_WEB = files("tweetnook.web")
_SCRIPT = files("tweetnook.mcp") / "cards.cjs"
# The stylesheets a feed card is drawn with, in the page's cascade order.
_STYLESHEETS = (
    "tailwind.css",
    "styles.css",
    "controls.css",
    "media-viewer.css",
    "quotes.css",
    "media-layout.css",
    "feed.css",
    "articles.css",
)


def node() -> str | None:
    return shutil.which("node")


async def render(archive: ArchiveClient, posts: list[dict[str, Any]]) -> dict[str, Any]:
    """Each post's card markup, with its pictures inlined, as `cards`, and `quotes`: the card
    of each post they quote, by ID, which the view opens in place of the quoting card."""
    images = await _inline_images(archive, posts)
    return await _run({"posts": posts, "images": images})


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
    themes = json.dumps(await _run({"themes": True}))
    player = (_WEB / "static" / "js" / "media" / "player.js").read_text(encoding="utf-8")
    shell = (files("tweetnook.mcp") / "cards.html").read_text(encoding="utf-8")
    # The stylesheets' fonts load from the server, which the frame can't reach; cards fall
    # back to the system font, as the app does until its font arrives.
    return (
        shell.replace("/*STYLES*/", css)
        .replace("/*THEMES*/", themes.replace("</", "<\\/"))
        .replace("/*PLAYER*/", player.replace("</script", "<\\/script"))
    )


async def _run(request: dict[str, Any]) -> Any:
    """cards.cjs's answer to one request."""
    executable = node()
    if executable is None:
        raise ToolError("showing cards needs Node.js on the TweetNook server")
    process = await asyncio.create_subprocess_exec(
        executable,
        str(_SCRIPT),
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout, stderr = await asyncio.wait_for(
            process.communicate(json.dumps(request).encode()), _RENDER_TIMEOUT
        )
    except TimeoutError:
        process.kill()
        raise ToolError("drawing the cards took too long") from None
    if process.returncode != 0:
        logger.error("cards.cjs failed: %s", stderr.decode(errors="replace")[-2000:])
        raise ToolError("the cards couldn't be drawn")
    return json.loads(stdout)


async def _inline_images(archive: ArchiveClient, posts: list[dict[str, Any]]) -> dict[str, str]:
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
    photos and video posters, its link card picture, and those of what it reposts or quotes."""
    if not isinstance(post, dict):
        return
    author = post.get("author") or {}
    if author.get("id"):
        wanted[f"/api/v1/authors/{author['id']}/avatar"] = AVATAR_SIZE
    for item in post.get("media") or []:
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
