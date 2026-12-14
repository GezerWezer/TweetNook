"""The archive's and jobs' current state, and the event stream that follows it."""

from __future__ import annotations

from contextlib import aclosing
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response, StreamingResponse

from tweetnook.web.deps import API_V1, server_state, verify_api_credentials
from tweetnook.web.event_stream import EventStream
from tweetnook.web.responses import json_response
from tweetnook.web.schemas.archive import Status
from tweetnook.web.schemas.common import errors
from tweetnook.web.status import status_payload, stream_events_reader, wake_key

router = APIRouter(prefix=API_V1, tags=["Status"], responses=errors(401))


@router.get(
    "/status",
    response_model=Status,
    response_description="Current archive state, active or last finished job, queue, and schedule.",
    operation_id="getStatus",
    summary="Get archive status",
)
def get_status(
    _auth: Annotated[bool, Depends(verify_api_credentials)],
) -> Response:
    """Return a snapshot of archive readiness, the currently running job (or the last finished
    job when idle), queued jobs, and the scheduled sync state. Available before initial Setup
    finishes."""
    return json_response(status_payload())


@router.get(
    "/events",
    operation_id="streamEvents",
    summary="Stream status events",
    response_class=StreamingResponse,
    responses={
        200: {
            "content": {"text/event-stream": {"schema": {"type": "string"}}},
            "description": "Server-Sent Events stream emitting `status` snapshots (same JSON "
            "shape as `GET /api/v1/status`) and periodic `heartbeat` events.",
        }
    },
)
async def stream_events(
    request: Request,
    _auth: Annotated[bool, Depends(verify_api_credentials)],
) -> StreamingResponse:
    """Subscribe to live status updates over Server-Sent Events (`text/event-stream`).

    Immediately emits a `status` event carrying the same JSON payload as `GET /api/v1/status`,
    followed by a new `status` event whenever the sampled snapshot changes, and a `heartbeat`
    event after 15 seconds of inactivity.

    Updates are sampled rather than buffered, so very brief runs can fall between samples and
    reconnecting delivers the latest snapshot without replay. Ignore unrecognized event names.
    Available before initial Setup finishes.
    """
    stream = server_state.get("event_stream")
    if stream is None:
        stream = EventStream(stream_events_reader(), wake_key=wake_key)
        server_state["event_stream"] = stream
    return StreamingResponse(
        _authorized_events(stream, request),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


async def _authorized_events(stream: EventStream, request: Request):
    # A stream can outlive the credential that opened it. Recheck before sending
    # each snapshot or heartbeat so rotation also ends otherwise idle streams.
    async with aclosing(stream.events()) as events:
        async for event in events:
            try:
                await verify_api_credentials(request)
            except HTTPException:
                return
            yield event
