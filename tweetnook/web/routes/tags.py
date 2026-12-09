"""Tag management endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from tweetnook.storage import ArchiveStore
from tweetnook.web.deps import API_V1, require_store, verify_credentials

router = APIRouter(prefix=API_V1)


class TagUpdateRequest(BaseModel):
    tags: list[str]
    description: str | None = None


class TagMergeRequest(BaseModel):
    primary_tag: str
    merge_tags: list[str]


@router.delete("/tweets/{tweet_id}/tags")
def api_delete_tag(
    tweet_id: str,
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_credentials),
) -> dict[str, bool]:
    store.delete_media_tag(tweet_id)
    return {"success": True}


@router.put("/tweets/{tweet_id}/tags")
def api_update_tag(
    tweet_id: str,
    req: TagUpdateRequest,
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_credentials),
) -> dict[str, Any]:
    saved = store.update_media_tags(tweet_id, req.tags, description=req.description)
    return {"success": True, "media_tags": saved}


@router.get("/tags")
def api_tags(
    q: str = "",
    limit: int = Query(50, ge=0, description="Most tags to return; 0 returns every tag."),
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_credentials),
) -> dict[str, list[dict]]:
    # SQLite reads a negative LIMIT as no limit.
    results = store.get_tag_counts(query=q, limit=limit or -1)
    return {"tags": results}


@router.delete("/tags/{tag:path}")
def api_delete_global_tag(
    tag: str,
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_credentials),
) -> dict[str, bool]:
    store.delete_global_tag(tag)
    return {"success": True}


@router.post("/tags/merge")
def api_merge_tags(
    req: TagMergeRequest,
    store: ArchiveStore = Depends(require_store),  # noqa: B008 - FastAPI dependency
    _auth: bool = Depends(verify_credentials),
) -> dict[str, bool]:
    store.merge_global_tags(req.primary_tag, req.merge_tags)
    return {"success": True}
