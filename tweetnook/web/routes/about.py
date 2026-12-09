"""Version, Python and archiving date for Settings → About."""

import platform
from importlib.metadata import PackageNotFoundError, version
from typing import Any

from fastapi import APIRouter, Depends

from tweetnook.web.deps import API_V1, get_store, server_state, verify_credentials

router = APIRouter(
    prefix=f"{API_V1}/about", tags=["about"], dependencies=[Depends(verify_credentials)]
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
        return coordinator.state.completed_at
    return store.first_archived_at() if store is not None else None


@router.get("")
def get_about(store: Any = Depends(get_store)) -> dict[str, str | None]:  # noqa: B008 - FastAPI dependency
    return {
        "version": _installed_version(),
        "python": platform.python_version(),
        "archiving_since": _archiving_since(store),
    }
