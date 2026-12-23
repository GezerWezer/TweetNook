"""Internal routes the agent tagging MCP calls, and the Add-ons page's cleanup review.

They aren't part of the public API: their shape follows the MCP's tools and may change with
it. The MCP runs as a separate program, so these routes accept the app password as well as
the browser session; a read-only app password can read but not tag. Applying or dismissing
a cleanup plan takes the browser session, so an agent holding the app password can't
approve its own plan.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from tweetnook.agent_tagging import backfill, cleanup
from tweetnook.agent_tagging.media import (
    SHEET_TILES,
    MediaError,
    contact_sheet,
    photo_jpeg,
    saved_media_file,
    video_frames,
)
from tweetnook.agent_tagging.passes import AgentTagging
from tweetnook.agent_tagging.picker import Order
from tweetnook.agent_tagging.posts import media_rows
from tweetnook.config import MAX_AGENT_INSTRUCTIONS, XDGPaths, load_config_at
from tweetnook.mcp.rules import RULES
from tweetnook.storage import ArchiveStore
from tweetnook.storage.agent_tagging import AUDIT_PASS, TAG_PASS
from tweetnook.web.deps import (
    require_known_tweet,
    require_store,
    server_state,
    verify_api_credentials,
    verify_credentials,
)
from tweetnook.web.responses import json_response
from tweetnook.web.runtime_config import save_server_config
from tweetnook.web.schemas.common import PostId

router = APIRouter(
    prefix="/api/agent-tagging",
    include_in_schema=False,
    dependencies=[Depends(verify_api_credentials)],
)
# Changes only the owner decides, behind the browser login.
owner_router = APIRouter(
    prefix="/api/agent-tagging",
    include_in_schema=False,
    dependencies=[Depends(verify_credentials)],
)
Store = Annotated[ArchiveStore, Depends(require_store)]
Pass = Literal["tag", "audit"]
# Every agent request sends this; a long one is someone else's string.
Client = Annotated[str, Field(max_length=200)]


class BatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    pass_name: Pass = Field("tag", alias="pass")
    count: int = Field(5, ge=1, le=20)
    # For the tag pass; an audit always goes oldest first.
    order: Order = "default"


class ResultsRequest(BaseModel):
    """Results as the agent wrote them. Each is checked on its own, so one bad post doesn't
    cost the batch."""

    model_config = ConfigDict(extra="forbid")
    pass_name: Pass = Field("tag", alias="pass")
    client: Client = ""
    posts: list[Any] = Field(min_length=1, max_length=50)


class PreferencesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    instructions: (
        Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_AGENT_INSTRUCTIONS)]
        | None
    )


class PlanRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    client: Client = ""
    changes: list[Any] = Field(max_length=1000)


class ApplyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    skip: list[int] = Field(default_factory=list, max_length=1000)


class AddTagsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    posts: list[Any] = Field(min_length=1, max_length=100)


def _paths() -> XDGPaths:
    paths = server_state.get("paths")
    if paths is None:
        raise HTTPException(status_code=503, detail="The data folder isn't ready.")
    return paths


def _tagging(store: ArchiveStore) -> AgentTagging:
    return AgentTagging(store, _paths())


def _preferences() -> str | None:
    return load_config_at(_paths())[0].agent_tagging.instructions


@router.get("/status")
def agent_status(store: Store) -> Response:
    return json_response({**_tagging(store).status(), "has_preferences": bool(_preferences())})


@router.get("/preferences")
def agent_preferences() -> Response:
    """The owner's tagging preferences, and the built-in rules they add to."""
    return json_response({"instructions": _preferences(), "default_rules": RULES})


@router.put("/preferences")
def agent_save_preferences(req: PreferencesRequest) -> Response:
    """Replace the preferences; none or blank clears them. The app password may, unlike a
    cleanup plan's approval, so they can be tuned in the chat where the tags are discussed:
    they steer later results, and Settings always shows them."""
    config = save_server_config(_paths(), {"agent_tagging.instructions": req.instructions or None})
    return json_response({"instructions": config.agent_tagging.instructions})


@router.post("/batches")
def agent_batch(req: BatchRequest, store: Store) -> Response:
    """Claim the next posts of a pass for one worker."""
    tagging = _tagging(store)
    if req.pass_name == AUDIT_PASS:
        return json_response(tagging.audit_batch(req.count))
    return json_response(tagging.tag_batch(req.count, req.order))


@router.post("/results")
def agent_results(req: ResultsRequest, store: Store) -> Response:
    tagging = _tagging(store)
    if req.pass_name == TAG_PASS:
        return json_response(tagging.save_results(req.posts, req.client))
    return json_response(tagging.save_audits(req.posts, req.client))


@router.get("/vocabulary")
def agent_vocabulary(store: Store, page: Annotated[int, Query(ge=1)] = 1) -> Response:
    """The tag table a cleanup reads, by name, a page at a time."""
    tagging = _tagging(store)
    try:
        return json_response(cleanup.tag_table(store, tagging.vocabulary, page))
    except cleanup.PlanError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/cleanup-plans")
def agent_plans(store: Store) -> Response:
    return json_response({"plans": cleanup.plans(store, _tagging(store).vocabulary)})


@router.post("/cleanup-plans", status_code=status.HTTP_201_CREATED)
def agent_propose(req: PlanRequest, store: Store) -> Response:
    try:
        plan = cleanup.propose(store, _tagging(store).vocabulary, req.changes, req.client)
    except cleanup.PlanError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return json_response(plan, status_code=status.HTTP_201_CREATED)


@owner_router.post("/cleanup-plans/{plan_id}/apply")
def agent_apply_plan(plan_id: int, req: ApplyRequest, store: Store) -> Response:
    try:
        done = cleanup.apply(store, _tagging(store).vocabulary, plan_id, set(req.skip))
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except cleanup.PlanError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return json_response({"outcome": done})


@owner_router.post("/cleanup-plans/{plan_id}/dismiss", status_code=204)
def agent_dismiss_plan(plan_id: int, store: Store) -> Response:
    try:
        cleanup.dismiss(store, _tagging(store).vocabulary, plan_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except cleanup.PlanError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return Response(status_code=204)


@router.get("/backfill")
def agent_backfill(
    store: Store,
    after: Annotated[int, Query(ge=0, description="next_cursor from the last page")] = 0,
) -> Response:
    """Tagged posts whose words name an existing tag they don't carry. A page has no side
    effects: suggestions are settled by answering them with POST."""
    posts, cursor = backfill.backfill_page(store, _tagging(store).vocabulary, after)
    return json_response({"posts": posts, "next_cursor": cursor})


@router.post("/backfill")
def agent_add_tags(req: AddTagsRequest, store: Store) -> Response:
    return json_response(_tagging(store).add_tags(req.posts))


# Images ----------------------------------------------------------------------------------

_JPEG = {"Cache-Control": "private, no-cache"}


def _media_item(store: ArchiveStore, tweet_id: str, number: int) -> dict[str, Any]:
    require_known_tweet(store, tweet_id)
    rows = media_rows(store, tweet_id)
    if not 1 <= number <= len(rows):
        raise HTTPException(status_code=404, detail=f"The post has no media number {number}.")
    return rows[number - 1]


def _file(relative: str | None, what: str):
    path = saved_media_file(_paths(), relative)
    if path is None:
        raise HTTPException(status_code=404, detail=f"The {what} isn't saved.")
    return path


@router.get("/posts/{tweet_id}/media/{number}/image")
def agent_image(
    tweet_id: PostId,
    number: int,
    store: Store,
    size: Annotated[int, Query(ge=128, le=1536)] = 768,
) -> Response:
    """A photo, or a video's poster, downscaled to ``size`` pixels on its longer side."""
    item = _media_item(store, tweet_id, number)
    photo = (item.get("media_type") or "photo") == "photo"
    path = _file(item.get("local_path" if photo else "thumbnail_local_path"), "image")
    try:
        return Response(photo_jpeg(path, size), media_type="image/jpeg", headers=_JPEG)
    except MediaError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/posts/{tweet_id}/sheet")
def agent_sheet(
    tweet_id: PostId,
    store: Store,
    numbers: Annotated[str, Query(pattern=r"^\d+(,\d+)*$", description="1,2,3")],
) -> Response:
    """Several of a post's photos in one numbered grid."""
    require_known_tweet(store, tweet_id)
    rows = media_rows(store, tweet_id)
    wanted = list(dict.fromkeys(int(number) for number in numbers.split(",")))
    if len(wanted) > SHEET_TILES:
        raise HTTPException(status_code=422, detail=f"A sheet holds {SHEET_TILES} images.")
    tiles = []
    for number in wanted:
        if not 1 <= number <= len(rows) or (rows[number - 1].get("media_type") or "photo") != (
            "photo"
        ):
            raise HTTPException(status_code=404, detail=f"Media {number} isn't a photo.")
        path = saved_media_file(_paths(), rows[number - 1].get("local_path"))
        if path is not None:
            tiles.append((str(number), path))
    try:
        jpeg = contact_sheet(tiles)
    except MediaError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return Response(jpeg, media_type="image/jpeg", headers=_JPEG)


@router.get("/posts/{tweet_id}/media/{number}/file")
def agent_video_file(tweet_id: PostId, number: int, store: Store) -> FileResponse:
    """A saved video or GIF's file, for an agent that can watch video. Addressed by the
    number the post's view gives it, as the frames are."""
    item = _media_item(store, tweet_id, number)
    if (item.get("media_type") or "photo") == "photo":
        raise HTTPException(status_code=422, detail="That media is a photo.")
    return FileResponse(_file(item.get("local_path"), "video"), media_type="video/mp4")


@router.get("/posts/{tweet_id}/media/{number}/frames")
def agent_frames(tweet_id: PostId, number: int, store: Store) -> Response:
    """Six frames of a saved video or GIF in one grid; X-Frame-Seconds says where each
    frame was taken."""
    item = _media_item(store, tweet_id, number)
    if (item.get("media_type") or "photo") == "photo":
        raise HTTPException(status_code=422, detail="That media is a photo.")
    path = _file(item.get("local_path"), "video")
    try:
        frames = video_frames(path)
    except MediaError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    seconds = ",".join(f"{at:g}" for at in frames.seconds)
    return Response(
        frames.jpeg, media_type="image/jpeg", headers={**_JPEG, "X-Frame-Seconds": seconds}
    )
