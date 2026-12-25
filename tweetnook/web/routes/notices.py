"""The persistent notice inbox. Internal: notices are the web UI's messages."""

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import BaseModel

from tweetnook.web.deps import server_state, verify_credentials
from tweetnook.web.notices import NoticeStore
from tweetnook.web.responses import json_response

router = APIRouter(
    prefix="/api/notices", include_in_schema=False, dependencies=[Depends(verify_credentials)]
)


def _inbox(notices: NoticeStore | None) -> Response:
    """The inbox as it stands. Every route answers with it, writes included, so the app takes
    the version of its own change and doesn't refetch on the `notices` event that follows."""
    if notices is None:
        return json_response({"notices": [], "version": 0})
    with notices.lock:
        return json_response({"notices": notices.list(), "version": notices.version})


@router.get("")
def list_notices() -> Response:
    """Problems the server reported, such as a failed job, newest first.

    `version` matches the event stream's `notices` event, so the app refetches on a change.
    """
    return _inbox(server_state.get("notices"))


@router.post("/dismiss-all")
def dismiss_all_notices() -> Response:
    if notices := server_state.get("notices"):
        notices.dismiss_all()
    return _inbox(notices)


@router.delete("/dismissed")
def clear_dismissed_notices() -> Response:
    if notices := server_state.get("notices"):
        notices.clear_dismissed()
    return _inbox(notices)


class DismissRequest(BaseModel):
    ids: list[str]


@router.post("/dismiss")
def dismiss_notices(request: DismissRequest) -> Response:
    """Dismiss these notices as one change: the app shows repeats of a problem as one entry."""
    if notices := server_state.get("notices"):
        notices.dismiss(*request.ids)
    return _inbox(notices)
