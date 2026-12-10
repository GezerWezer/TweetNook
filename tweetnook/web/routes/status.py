"""The archive's and jobs' current state, and the event stream that follows it."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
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
            "JSON, and another follows each change, at most about four a second while a job "
            "runs. A `heartbeat` event comes after 15 seconds without one. Ignore other events.",
        }
    },
)
async def stream_events(
    _auth: Annotated[bool, Depends(verify_api_credentials)],
) -> StreamingResponse:
    stream = server_state.get("event_stream")
    if stream is None:
        stream = EventStream(stream_events_reader(), wake_key=wake_key)
        server_state["event_stream"] = stream
    return StreamingResponse(
        stream.events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )
