"""Tag management endpoints."""

from enum import Enum
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field

from tweetnook.storage import ArchiveStore
from tweetnook.web.deps import API_V1, require_store, verify_credentials
from tweetnook.web.responses import json_response
from tweetnook.web.schemas.archive import TagList
from tweetnook.web.schemas.common import PostId, errors
from tweetnook.web.schemas.posts import SavedTags, Success

router = APIRouter(prefix=API_V1, responses=errors(401, 503))
POSTS: list[str | Enum] = ["Posts"]
TAGS: list[str | Enum] = ["Tags"]


class TagUpdateRequest(BaseModel):
    tags: list[str] = Field(description="Every tag the post should have; duplicates fold.")
    description: str | None = Field(None, description="Omit to keep the saved description.")


class TagMergeRequest(BaseModel):
    primary_tag: str = Field(description="The tag that remains.")
    merge_tags: list[str] = Field(description="Tags folded into it, on every post.")


@router.delete(
    "/tweets/{tweet_id}/tags",
    response_model=Success,
    operation_id="deleteTweetTags",
    summary="Remove a post's tags",
    tags=POSTS,
)
def api_delete_tag(
    tweet_id: PostId,
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_credentials),
) -> Response:
    """Remove the post's tags and description."""
    store.delete_media_tag(tweet_id)
    return json_response({"success": True})


@router.put(
    "/tweets/{tweet_id}/tags",
    response_model=SavedTags,
    operation_id="setTweetTags",
    summary="Set a post's tags",
    tags=POSTS,
)
def api_update_tag(
    req: TagUpdateRequest,
    tweet_id: PostId,
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_credentials),
) -> Response:
    """Replace the post's tags, and its description when one is given."""
    saved = store.update_media_tags(tweet_id, req.tags, description=req.description)
    return json_response({"success": True, "media_tags": saved})


@router.get(
    "/tags",
    response_model=TagList,
    operation_id="listTags",
    summary="List tags",
    tags=TAGS,
)
def api_tags(
    q: Annotated[str, Query(description="Words every listed tag contains, in any case.")] = "",
    limit: int = Query(50, ge=0, description="Most tags to return; 0 returns every tag."),
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_credentials),
) -> Response:
    """Tags in use, most-used first, with how many posts carry each."""
    # SQLite reads a negative LIMIT as no limit.
    results = store.get_tag_counts(query=q, limit=limit or -1)
    return json_response({"tags": results})


@router.delete(
    "/tags/{tag:path}",
    response_model=Success,
    operation_id="deleteTag",
    summary="Delete a tag from every post",
    tags=TAGS,
)
def api_delete_global_tag(
    tag: str = Path(description="The tag, encoded once; it may contain slashes."),
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_credentials),
) -> Response:
    store.delete_global_tag(tag)
    return json_response({"success": True})


@router.post(
    "/tags/merge",
    response_model=Success,
    operation_id="mergeTags",
    summary="Merge tags into one",
    tags=TAGS,
)
def api_merge_tags(
    req: TagMergeRequest,
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_credentials),
) -> Response:
    store.merge_global_tags(req.primary_tag, req.merge_tags)
    return json_response({"success": True})
