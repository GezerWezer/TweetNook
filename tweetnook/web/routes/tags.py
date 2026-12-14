"""Tag management endpoints."""

from enum import Enum
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from tweetnook.storage import ArchiveStore
from tweetnook.storage.common import tag_key
from tweetnook.web.cursors import decode_cursor, encode_cursor
from tweetnook.web.deps import (
    API_V1,
    require_known_tweet,
    require_store,
    verify_api_credentials,
    verify_credentials,
)
from tweetnook.web.errors import invalid_cursor
from tweetnook.web.responses import json_response
from tweetnook.web.schemas.archive import TagCount, TagList
from tweetnook.web.schemas.common import PostId, errors
from tweetnook.web.schemas.posts import SavedTags

router = APIRouter(prefix=API_V1, responses=errors(401, 503))
internal_router = APIRouter(
    prefix="/api", include_in_schema=False, dependencies=[Depends(verify_credentials)]
)
POSTS: list[str | Enum] = ["Posts"]
TAGS: list[str | Enum] = ["Tags"]


class TagUpdateRequest(BaseModel):
    """Tags and optional description to save on a post."""

    model_config = ConfigDict(extra="forbid")
    tags: list[str] = Field(
        description="Complete list of tags to assign to the post. Case-insensitive duplicates "
        "are folded."
    )
    description: str | None = Field(
        None,
        description="Local description for the post. Omit to keep the existing description; "
        "pass `null` or an empty string to clear it.",
    )


TagName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class TagMergeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    primary_tag: TagName
    merge_tags: list[TagName] = Field(min_length=1)

    @field_validator("merge_tags")
    @classmethod
    def distinct_sources(cls, tags, info):
        keys = {tag_key(tag) for tag in tags}
        if len(keys) != len(tags) or tag_key(info.data.get("primary_tag", "")) in keys:
            raise ValueError("Choose distinct tags to merge.")
        return tags


@router.delete(
    "/tweets/{tweet_id}/tags",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    response_description="Tags and description removed.",
    operation_id="deleteTweetTags",
    summary="Remove post tags",
    tags=POSTS,
    responses=errors(
        403,
        404,
        descriptions={404: "Post not found in the archive (code `not_found`)."},
    ),
)
def api_delete_tag(
    tweet_id: PostId,
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_api_credentials),
) -> Response:
    """Remove all tags and the local description from a post. Requires a Read and edit app
    password or browser session."""
    require_known_tweet(store, tweet_id)
    store.delete_media_tag(tweet_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put(
    "/tweets/{tweet_id}/tags",
    response_model=SavedTags,
    response_description="Saved tags and description for the post.",
    operation_id="setTweetTags",
    summary="Set post tags",
    tags=POSTS,
    responses=errors(
        403,
        404,
        descriptions={404: "Post not found in the archive (code `not_found`)."},
    ),
)
def api_update_tag(
    req: TagUpdateRequest,
    tweet_id: PostId,
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_api_credentials),
) -> Response:
    """Replace all tags on a post and optionally update its description.

    Omit `description` to keep the saved description unchanged; pass `null` or `""` to clear it.
    Writes are last-write-wins and can overwrite concurrent edits or in-progress automated
    tagging results. Requires a Read and edit app password or browser session.
    """
    require_known_tweet(store, tweet_id)
    # The store keeps the description for None, so an explicit null clears it as "" does.
    description = req.description
    if description is None and "description" in req.model_fields_set:
        description = ""
    saved = store.update_media_tags(tweet_id, req.tags, description=description)
    return json_response({"tags": saved})


@router.get(
    "/tags",
    response_model=TagList,
    response_description="Page of tags ordered by usage count.",
    operation_id="listTags",
    summary="List tags",
    tags=TAGS,
    responses=errors(
        400,
        descriptions={400: "Cursor is malformed or does not match `q` (code `invalid_cursor`)."},
    ),
)
def api_tags(
    q: Annotated[
        str,
        Query(
            description="Case-insensitive filter; returns only tags containing every "
            "space-separated word in `q`."
        ),
    ] = "",
    limit: Annotated[
        int,
        Query(ge=1, le=1000, description="Maximum number of tags to return per page (1 to 1,000)."),
    ] = 50,
    cursor: Annotated[
        str | None,
        Query(
            description="Opaque `next_cursor` from the previous page, using the same `q`. "
            "Omit or leave empty for the first page."
        ),
    ] = None,
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_api_credentials),
) -> Response:
    """List tags currently assigned across the archive, ordered from most used to least used,
    with post counts for each."""
    after = None
    if cursor:  # an empty cursor asks for the first page, as on the post list
        try:
            count, key = decode_cursor(cursor, "tags", q, 2)
            if type(count) is not int or not 0 < count < 2**63 or not isinstance(key, str):
                raise ValueError("Invalid cursor.")
        except ValueError as exc:
            raise invalid_cursor(exc) from exc
        after = (count, key)
    rows = store.get_tag_counts(query=q, limit=limit + 1, after=after)
    page = rows[:limit]
    next_cursor = None
    if len(rows) > limit:
        last = page[-1]
        next_cursor = encode_cursor("tags", q, [last["count"], tag_key(last["tag"])])
    return json_response({"tags": page, "next_cursor": next_cursor})


@internal_router.delete(
    "/tags/{tag:path}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
def api_delete_global_tag(
    tag: str = Path(description="The tag, encoded once; it may contain slashes."),
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
) -> Response:
    """Remove the tag, in any case, from every post that carries it."""
    store.delete_global_tag(tag)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@internal_router.post("/tags/merge", response_model=TagCount)
def api_merge_tags(
    req: TagMergeRequest,
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
) -> Response:
    """Replace the merged tags with the primary one on every post. The response is the
    primary tag with its new count."""
    store.merge_global_tags(req.primary_tag, req.merge_tags)
    return json_response(store.tag_count(req.primary_tag))
