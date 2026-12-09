"""The persistent notice inbox. Internal: notices are the web UI's messages."""

from fastapi import APIRouter, Depends
from fastapi.responses import Response

from tweetnook.web.deps import server_state, verify_credentials
from tweetnook.web.responses import json_response

router = APIRouter(
    prefix="/api/notices", include_in_schema=False, dependencies=[Depends(verify_credentials)]
)


@router.get("")
def list_notices() -> Response:
    """Problems the server reported, such as a failed job, newest first.

    `version` matches the event stream's `notices` event, so the app refetches on a change.
    """
    notices = server_state.get("notices")
    if notices is None:
        return json_response({"notices": [], "version": 0})
    with notices.lock:
        return json_response({"notices": notices.list(), "version": notices.version})


@router.post("/dismiss-all")
def dismiss_all_notices() -> Response:
    notices = server_state.get("notices")
    return json_response({"dismissed": notices.dismiss_all() if notices else 0})


@router.delete("/dismissed")
def clear_dismissed_notices() -> Response:
    notices = server_state.get("notices")
    return json_response({"cleared": notices.clear_dismissed() if notices else 0})


@router.post("/{notice_id}/dismiss")
def dismiss_notice(notice_id: str) -> Response:
    if notices := server_state.get("notices"):
        notices.dismiss(notice_id)
    return json_response({"dismissed": True})
