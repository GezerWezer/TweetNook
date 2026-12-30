"""Archived media files, addressed by the post and media item they belong to.

The URL names the item, not where its file sits on disk, so the storage layout can change
without breaking a path a client saved.
"""

import os
import re
from pathlib import Path
from stat import S_ISREG
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response
from fastapi import Path as PathParameter
from fastapi.responses import FileResponse

from tweetnook.config import XDGPaths
from tweetnook.core.captions import webvtt
from tweetnook.web.deps import (
    API_V1,
    require_known_tweet,
    require_store,
    server_state,
    verify_api_credentials,
)
from tweetnook.web.media_preview import PREVIEW_MIN_BYTES, read_preview
from tweetnook.web.schemas.captions import PostCaptions
from tweetnook.web.schemas.common import PostId, errors

router = APIRouter(prefix=API_V1, tags=["Media"], responses=errors(401, 503))

# Files are already compressed, and compressing ranged responses would break them.
MEDIA_FILE_PATH = re.compile(r"/api/v1/tweets/[^/]+/media/[^/]+(?:/poster)?")

MediaKey = Annotated[
    str,
    PathParameter(
        description="Media item's `media_key` from the post response (for example, `3_5678`)."
    ),
]
# Starlette's FileResponse reads it; declared so the reference documents it.
ByteRange = Annotated[
    str | None,
    Header(alias="Range", description="Optional HTTP byte range (for example, `bytes=0-1023`)."),
]

_FILE_RESPONSES: dict[int | str, dict[str, Any]] = {
    200: {
        "content": {"*/*": {"schema": {"type": "string", "format": "binary"}}},
        "description": "Complete media file. `Content-Type` matches the stored file format.",
    },
    206: {
        "content": {
            "*/*": {"schema": {"type": "string", "format": "binary"}},
            "multipart/byteranges": {"schema": {"type": "string", "format": "binary"}},
        },
        "headers": {
            "Content-Range": {
                "description": "Byte range served and total file size (for example, "
                "`bytes 0-1023/4096`).",
                "schema": {"type": "string"},
            }
        },
        "description": "Requested byte range for a `Range` header, used for video seeking. "
        "Multiple ranges are returned as `multipart/byteranges`.",
    },
    400: {
        "content": {"text/plain": {"schema": {"type": "string"}}},
        "description": "Malformed or unsupported `Range` header (plain text).",
    },
    416: {
        "content": {"text/plain": {"schema": {"type": "string"}}},
        "headers": {
            "Content-Range": {
                "description": "Total file size in the form `bytes */<size>`.",
                "schema": {"type": "string"},
            }
        },
        "description": "Requested byte range lies outside the file (plain text).",
    },
    **errors(
        404,
        descriptions={
            404: "Post, media key, or downloaded local file not found (code `not_found`)."
        },
    ),
}


@router.get(
    "/tweets/{tweet_id}/captions",
    response_model=PostCaptions,
    operation_id="getTweetCaptions",
    responses=errors(404),
)
def tweet_captions(
    tweet_id: PostId,
    store: Annotated[Any, Depends(require_store)],
    _auth: Annotated[bool, Depends(verify_api_credentials)],
):
    """Return subtitle tracks, transcript and on-screen text with repeated speech removed."""
    require_known_tweet(store, tweet_id)
    return {
        "tweet_id": tweet_id,
        "tracks": store.caption_tracks([tweet_id]).get(tweet_id, []),
        "text": store.caption_texts([tweet_id]).get(tweet_id, ""),
        "image_text": store.deduped_ocr_texts([tweet_id]).get(tweet_id, ""),
    }


@router.get(
    "/tweets/{tweet_id}/media/{media_key}/captions",
    operation_id="getMediaCaptions",
    response_class=Response,
    responses={200: {"content": {"text/vtt": {}}}, **errors(404)},
)
def media_captions(
    tweet_id: PostId,
    media_key: MediaKey,
    store: Annotated[Any, Depends(require_store)],
    _auth: Annotated[bool, Depends(verify_api_credentials)],
    track: int = Query(0, ge=0),
):
    """Download WebVTT by zero-based track index, defaulting to the preferred track."""
    for item in store.caption_tracks([tweet_id]).get(tweet_id, []):
        if item["media_key"] == media_key and item["index"] == track:
            return Response(webvtt(item["cues"]), media_type="text/vtt")
    raise HTTPException(404, "Caption track not found")


class MediaFileResponse(FileResponse):
    # Each chunk is read on a worker thread; 64 KB chunks cost a hop per chunk of video.
    chunk_size = 1024 * 1024


@router.get(
    "/tweets/{tweet_id}/media/{media_key}",
    response_class=FileResponse,
    operation_id="getMediaFile",
    summary="Get media file",
    responses=_FILE_RESPONSES,
)
def get_media_file(
    tweet_id: PostId,
    media_key: MediaKey,
    store: Annotated[Any, Depends(require_store)],
    _auth: Annotated[bool, Depends(verify_api_credentials)],
    preview: Annotated[
        bool,
        Query(
            description="Send a large progressive JPEG without its last refinement scans: the "
            "same picture at full size in about half the bytes, for showing it small. Other "
            "files are sent whole."
        ),
    ] = False,
    _range: ByteRange = None,
):
    """Download an archived photo, video, GIF, or link-card image referenced by a post's
    `media[].download.path` or `card.image`. Supports HTTP `Range` requests for video seeking.
    Returns `404` until the file has been downloaded locally."""
    return _saved_file(store, tweet_id, media_key, "local_path", preview=preview)


@router.get(
    "/tweets/{tweet_id}/media/{media_key}/poster",
    response_class=FileResponse,
    operation_id="getMediaPoster",
    summary="Get video poster",
    responses=_FILE_RESPONSES,
)
def get_media_poster(
    tweet_id: PostId,
    media_key: MediaKey,
    store: Annotated[Any, Depends(require_store)],
    _auth: Annotated[bool, Depends(verify_api_credentials)],
    _range: ByteRange = None,
):
    """Download a video's archived poster image referenced by a post's
    `media[].download.thumbnail_path`. Supports HTTP `Range` requests. Returns `404` until the
    poster has been downloaded locally."""
    return _saved_file(store, tweet_id, media_key, "thumbnail_local_path")


def _saved_file(
    store: Any, tweet_id: str, media_key: str, field: str, *, preview: bool = False
) -> Response:
    files = store.pooled_reader().media_files(tweet_id, media_key)
    relative = files.get(field) if files else None
    paths: XDGPaths | None = server_state.get("paths")
    if not relative or paths is None:
        raise HTTPException(status_code=404, detail="Media file not found")
    root = _resolved_media_root(paths.media_dir)
    # Saved paths are relative to the data folder. realpath follows symlinks, so neither a
    # stray `..` nor a link can serve a file from outside the media directory.
    target = os.path.realpath(os.path.join(paths.data_dir, relative))
    if not target.startswith(root + os.sep):
        raise HTTPException(status_code=404, detail="Media file not found")
    try:
        stat = os.stat(target)
    except OSError:
        stat = None
    if stat is None or not S_ISREG(stat.st_mode):
        raise HTTPException(status_code=404, detail="Media file not found")
    # A media item's file never changes once downloaded. Without immutable, Safari and Firefox
    # revalidate every image on reload.
    headers = {"Cache-Control": "private, max-age=2592000, immutable"}
    if (
        preview
        and stat.st_size >= PREVIEW_MIN_BYTES
        and target.lower().endswith((".jpg", ".jpeg"))
        and (body := read_preview(target)) is not None
    ):
        return Response(body, media_type="image/jpeg", headers=headers)
    # Passing the stat saves FileResponse a second one.
    return MediaFileResponse(target, stat_result=stat, headers=headers)


_media_root: tuple[Path, str] | None = None


def _resolved_media_root(media_dir: Path) -> str:
    """Resolve the media directory once per configured path, not once per request."""
    global _media_root
    cached = _media_root
    if cached is None or cached[0] != media_dir:
        cached = _media_root = (media_dir, os.path.realpath(media_dir))
    return cached[1]
