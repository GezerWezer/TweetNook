"""Authenticated access to the persistent global notice inbox."""

from fastapi import APIRouter, Depends
from fastapi.responses import Response

from tweetnook.web.deps import API_V1, server_state, verify_credentials
from tweetnook.web.responses import json_response
from tweetnook.web.schemas.archive import ClearedCount, Dismissed, DismissedCount, NoticeList
from tweetnook.web.schemas.common import errors

router = APIRouter(
    prefix=f"{API_V1}/notices",
    tags=["Notices"],
    dependencies=[Depends(verify_credentials)],
    responses=errors(401),
)


@router.get("", response_model=NoticeList, operation_id="listNotices", summary="List notices")
def list_notices() -> Response:
    """Problems the server reported, such as a failed job, newest first."""
    notices = server_state.get("notices")
    return json_response({"notices": notices.list() if notices else []})


@router.post(
    "/dismiss-all",
    response_model=DismissedCount,
    operation_id="dismissAllNotices",
    summary="Dismiss every notice",
)
def dismiss_all_notices() -> Response:
    notices = server_state.get("notices")
    return json_response({"dismissed": notices.dismiss_all() if notices else 0})


@router.delete(
    "/dismissed",
    response_model=ClearedCount,
    operation_id="clearDismissedNotices",
    summary="Delete dismissed notices",
)
def clear_dismissed_notices() -> Response:
    notices = server_state.get("notices")
    return json_response({"cleared": notices.clear_dismissed() if notices else 0})


@router.post(
    "/{notice_id}/dismiss",
    response_model=Dismissed,
    operation_id="dismissNotice",
    summary="Dismiss a notice",
)
def dismiss_notice(notice_id: str) -> Response:
    if notices := server_state.get("notices"):
        notices.dismiss(notice_id)
    return json_response({"dismissed": True})
