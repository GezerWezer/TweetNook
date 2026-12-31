"""Internal routes the agent tagging MCP calls, and the Add-ons page's cleanup log.

They aren't part of the public API: their shape follows the MCP's tools and may change with
it. The MCP calls them as a client with its own sign-in, so they accept the app password as
well as the browser session; a read-only app password can read but not tag. Undoing a cleanup takes
the browser session: no cleanup changes an undone tag again, and only the owner settles a
tag that way. So does queueing Gemini's posts for retagging, which replaces their tags for good.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from tweetnook.agent_tagging import backfill, cleanup
from tweetnook.agent_tagging.media import (
    FRAME_COUNT,
    IMAGE_SIZE,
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
from tweetnook.mcp.rules import BATCH_RULES, rules_version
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
# Tells one client's runs apart: the random part of its MCP session ID.
Session = Annotated[str, Field(max_length=64)]
Model = Annotated[str, Field(min_length=1, max_length=100)]
Effort = Annotated[str, Field(min_length=1, max_length=40)]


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
    session: Session = ""
    # Sent when the client itself says what the agent runs on.
    model: Model | None = None
    effort: Effort | None = None
    posts: list[Any] = Field(min_length=1, max_length=50)


class RunRequest(BaseModel):
    """What a lead agent says its run's results are made with."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    client: Client = ""
    session: Session = ""
    model: Model
    effort: Effort | None = None


class PreferencesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    instructions: (
        Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_AGENT_INSTRUCTIONS)]
        | None
    )


class CleanupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    client: Client = ""
    changes: list[Any] = Field(max_length=1000)


class UndoRequest(BaseModel):
    """The change to undo, by its number in the cleanup; every one of them without it."""

    model_config = ConfigDict(extra="forbid")
    number: int | None = None


class RetagRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    queued: bool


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
def agent_status(store: Store, client: Client = "", session: Session = "") -> Response:
    return json_response(
        {
            **_tagging(store).status(),
            "has_preferences": bool(_preferences()),
            "run": store.agent_run(client, session),
        }
    )


@router.put("/run")
def agent_report_run(req: RunRequest, store: Store) -> Response:
    """Save the model and effort later results from this client's run are recorded with."""
    store.agent_report_run(req.client, req.session, req.model, req.effort)
    return json_response({"run": store.agent_run(req.client, req.session)})


@router.get("/progress")
def agent_progress(store: Store) -> Response:
    """How many posts are tagged and being tagged, and how many carry Gemini's tags, for the
    Add-ons page."""
    return json_response(_tagging(store).progress())


@owner_router.put("/gemini-posts")
def agent_retag_gemini_posts(req: RetagRequest, store: Store) -> Response:
    """Queue the posts that carry Gemini's tags for agents to tag again, or keep the tags of
    those no agent has got to."""
    if req.queued:
        store.agent_queue_gemini_posts()
    else:
        store.agent_unqueue_gemini_posts()
    return json_response(_tagging(store).progress())


@router.get("/sample")
def agent_sample(store: Store) -> Response:
    """The posts a first run's sample has tagged, while the run is still at it."""
    return json_response(_tagging(store).sample())


@router.get("/preferences")
def agent_preferences() -> Response:
    """The owner's tagging preferences, and the built-in tagging rules they add to."""
    return json_response({"instructions": _preferences(), "built_in_rules": BATCH_RULES})


@router.put("/preferences")
def agent_save_preferences(req: PreferencesRequest) -> Response:
    """Replace the preferences; none or blank clears them. The app password may, unlike
    undoing a cleanup, so they can be tuned in the chat where the tags are discussed: they
    steer later results, and Settings always shows them."""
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
    save = tagging.save_results if req.pass_name == TAG_PASS else tagging.save_audits
    # Workers aren't asked what they run on: their client says it, or their lead did for the
    # whole run. The two aren't mixed, since a lead's effort may not be this model's.
    if req.model:
        run = {"model": req.model, "effort": req.effort}
    else:
        run = store.agent_run(req.client, req.session)
    version = rules_version(_preferences())
    return json_response(save(req.posts, req.client, run=run, rules_version=version))


@router.get("/vocabulary")
def agent_vocabulary(store: Store, page: Annotated[int, Query(ge=1)] = 1) -> Response:
    """The tag table a cleanup reads, by name, a page at a time."""
    tagging = _tagging(store)
    try:
        return json_response(cleanup.tag_table(store, tagging.vocabulary, page))
    except cleanup.PlanError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/tags")
def agent_tags(
    store: Store, q: str = "", limit: Annotated[int, Query(ge=1, le=100)] = 20
) -> Response:
    """The tags an agent may reuse whose names contain every word of ``q``, most used first."""
    return json_response({"tags": store.get_tag_counts(q, limit, skip_queued=True)})


@router.get("/cleanups")
def agent_cleanups(store: Store) -> Response:
    return json_response({"cleanups": cleanup.recent_cleanups(store)})


@router.post("/cleanups", status_code=status.HTTP_201_CREATED)
def agent_clean_up(req: CleanupRequest, store: Store) -> Response:
    try:
        done = _tagging(store).apply_cleanup(req.changes, req.client)
    except cleanup.PlanError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return json_response(done, status_code=status.HTTP_201_CREATED)


@owner_router.post("/cleanups/{cleanup_id}/undo")
def agent_undo_cleanup(cleanup_id: int, req: UndoRequest, store: Store) -> Response:
    try:
        return json_response(cleanup.undo(store, cleanup_id, req.number))
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except cleanup.PlanError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get("/backfill")
def agent_backfill(
    store: Store,
    after: Annotated[
        str, Query(pattern=r"^\d+$", description="next_cursor from the last page")
    ] = "0",
) -> Response:
    """Tagged posts whose words name an existing tag they don't carry. A page has no side
    effects: suggestions are settled by answering them with POST."""
    tagging = _tagging(store)
    posts, cursor = backfill.backfill_page(store, tagging.vocabulary, after)
    result: dict[str, Any] = {"posts": posts, "next_cursor": cursor}
    if not posts:
        next_pass = tagging.next_pass(after_audit=True)
        if next_pass is None or next_pass["pass"] != "backfill":
            result["next_pass"] = next_pass
    return json_response(result)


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
def agent_frames(
    tweet_id: PostId,
    number: int,
    store: Store,
    count: Annotated[int, Query(ge=1, le=12)] = FRAME_COUNT,
    cell: Annotated[int, Query(ge=128, le=768)] = IMAGE_SIZE // 2,
) -> Response:
    """Frames of a saved video or GIF in one grid; X-Frame-Seconds says where each frame was
    taken."""
    item = _media_item(store, tweet_id, number)
    if (item.get("media_type") or "photo") == "photo":
        raise HTTPException(status_code=422, detail="That media is a photo.")
    path = _file(item.get("local_path"), "video")
    try:
        frames = video_frames(path, frame_count=count, cell=cell)
    except MediaError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    seconds = ",".join(f"{at:g}" for at in frames.seconds)
    return Response(
        frames.jpeg, media_type="image/jpeg", headers={**_JPEG, "X-Frame-Seconds": seconds}
    )
