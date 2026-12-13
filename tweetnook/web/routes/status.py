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
    operation_id="getStatus",
    summary="Get the archive's and jobs' current state",
)
def get_status(
    _auth: Annotated[bool, Depends(verify_api_credentials)],
) -> Response:
    """The archive, the running job or else the last finished one, the queue and the schedule."""
    return json_response(status_payload())


@router.get(
    "/events",
    operation_id="streamEvents",
    summary="Follow status changes",
    response_class=StreamingResponse,
    responses={
        200: {
            "content": {"text/event-stream": {"schema": {"type": "string"}}},
            "description": "Server-sent events. The first `status` event carries `/status`'s "
            "JSON. Updates are sampled and can skip transitions. Reconnect for the latest "
            "snapshot without replay. A `heartbeat` follows 15 quiet seconds. Ignore other events.",
        }
    },
)
async def stream_events(
    request: Request,
    _auth: Annotated[bool, Depends(verify_api_credentials)],
) -> StreamingResponse:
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
