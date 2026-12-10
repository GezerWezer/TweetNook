"""Version, Python and archiving date for Settings → About."""

import platform
from importlib.metadata import PackageNotFoundError, version
from typing import Any

from fastapi import APIRouter, Depends
from fastapi.responses import Response

from tweetnook.web.deps import API_V1, get_store, server_state, verify_api_credentials
from tweetnook.web.responses import json_response
from tweetnook.web.runs import iso_time
from tweetnook.web.schemas.archive import About
from tweetnook.web.schemas.common import errors

router = APIRouter(
    prefix=f"{API_V1}/about",
    tags=["Archive"],
    dependencies=[Depends(verify_api_credentials)],
    responses=errors(401),
)


def _installed_version() -> str:
    try:
        return version("tweetnook")
    except PackageNotFoundError:
        # A source checkout run without installing has no package metadata.
        return "unknown"


def _archiving_since(store: Any) -> str | None:
    """When Setup finished, or when the archive first saved anything if Setup predates that."""
    coordinator = server_state.get("setup_coordinator")
    if coordinator is not None and coordinator.state.completed_at:
        return iso_time(coordinator.state.completed_at)
    return iso_time(store.first_archived_at()) if store is not None else None


@router.get("", response_model=About, operation_id="getAbout", summary="Get the server's version")
def get_about(store: Any = Depends(get_store)) -> Response:  # noqa: B008 - FastAPI dependency
    """The installed version, its Python, and when this archive started saving."""
    return json_response(
        {
            "version": _installed_version(),
            "python": platform.python_version(),
            "archiving_since": _archiving_since(store),
        }
    )
