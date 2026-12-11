"""Archived media files, addressed by the post and media item they belong to.

The URL names the item, not where its file sits on disk, so the storage layout can change
without breaking a path a client saved.
"""

import os
import re
from pathlib import Path
from stat import S_ISREG
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi import Path as PathParameter
from fastapi.responses import FileResponse

from tweetnook.config import XDGPaths
from tweetnook.web.deps import API_V1, require_store, server_state, verify_api_credentials
from tweetnook.web.schemas.common import PostId, errors

router = APIRouter(prefix=API_V1, tags=["Media"], responses=errors(401, 503))

# Files are already compressed, and compressing ranged responses would break them.
MEDIA_FILE_PATH = re.compile(r"/api/v1/tweets/[^/]+/media/[^/]+(?:/poster)?")

MediaKey = Annotated[
    str, PathParameter(description="The media item's `media_key`, as the post model gives it.")
]
# Starlette's FileResponse reads it; declared so the reference documents it.
ByteRange = Annotated[
    str | None, Header(alias="Range", description="Byte ranges such as `bytes=0-1023`.")
]

_FILE_RESPONSES: dict[int | str, dict[str, Any]] = {
    200: {
        "content": {"*/*": {"schema": {"type": "string", "format": "binary"}}},
        "description": "The whole file.",
    },
    206: {
        "content": {
            "*/*": {"schema": {"type": "string", "format": "binary"}},
            "multipart/byteranges": {"schema": {"type": "string", "format": "binary"}},
        },
        "headers": {"Content-Range": {"schema": {"type": "string"}}},
        "description": "The byte range a `Range` header asked for, as video players do; "
        "several ranges come as multipart/byteranges.",
    },
    400: {
        "content": {"text/plain": {"schema": {"type": "string"}}},
        "description": "Malformed or unsupported `Range` header.",
    },
    416: {
        "content": {"text/plain": {"schema": {"type": "string"}}},
        "headers": {
            "Content-Range": {
                "description": "`bytes */` and the file's size.",
                "schema": {"type": "string"},
            }
        },
        "description": "The `Range` header asks for bytes outside the file.",
    },
    **errors(404),
}


class MediaFileResponse(FileResponse):
    # Each chunk is read on a worker thread; 64 KB chunks cost a hop per chunk of video.
    chunk_size = 1024 * 1024


@router.get(
    "/tweets/{tweet_id}/media/{media_key}",
    response_class=FileResponse,
    operation_id="getMediaFile",
    summary="Get an archived media file",
    responses=_FILE_RESPONSES,
)
def get_media_file(
    tweet_id: PostId,
    media_key: MediaKey,
    store: Annotated[Any, Depends(require_store)],
    _auth: Annotated[bool, Depends(verify_api_credentials)],
    _range: ByteRange = None,
):
    """The file a post model names by a media item's `download.path` or a link card's
    `image`. 404 until the file is downloaded."""
    return _saved_file(store, tweet_id, media_key, "local_path")


@router.get(
    "/tweets/{tweet_id}/media/{media_key}/poster",
    response_class=FileResponse,
    operation_id="getMediaPoster",
    summary="Get a video's archived poster",
    responses=_FILE_RESPONSES,
)
def get_media_poster(
    tweet_id: PostId,
    media_key: MediaKey,
    store: Annotated[Any, Depends(require_store)],
    _auth: Annotated[bool, Depends(verify_api_credentials)],
    _range: ByteRange = None,
):
    """The still a post model names by a media item's `download.thumbnail_path`."""
    return _saved_file(store, tweet_id, media_key, "thumbnail_local_path")


def _saved_file(store: Any, tweet_id: str, media_key: str, field: str) -> MediaFileResponse:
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
    # revalidate every image on reload. Passing the stat saves FileResponse a second one.
    return MediaFileResponse(
        target, stat_result=stat, headers={"Cache-Control": "private, max-age=2592000, immutable"}
    )


_media_root: tuple[Path, str] | None = None


def _resolved_media_root(media_dir: Path) -> str:
    """Resolve the media directory once per configured path, not once per request."""
    global _media_root
    cached = _media_root
    if cached is None or cached[0] != media_dir:
        cached = _media_root = (media_dir, os.path.realpath(media_dir))
    return cached[1]
