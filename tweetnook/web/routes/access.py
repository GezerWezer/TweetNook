"""Settings > Access: the login password and the app password programs use instead of it."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict

from tweetnook.config import config_error_message, config_lock, load_config
from tweetnook.core.passwords import app_password_created, generate_app_password, hash_password
from tweetnook.web.deps import (
    remember_web_session,
    require_login,
    rotate_session_key,
    server_state,
    used_app_password,
    verify_credentials,
)
from tweetnook.web.runs import iso_time
from tweetnook.web.runtime_config import save_server_config

router = APIRouter(prefix="/api/access", include_in_schema=False)


def _access(request: Request) -> dict[str, object]:
    config, _ = load_config()
    return {
        "password_set": bool(server_state.get("password_hash")),
        "app_password": {
            "created_at": iso_time(app_password_created(server_state.get("app_password_hash")))
        }
        if server_state.get("app_password_hash")
        else None,
        "host": config.web.host,
        "port": config.web.port,
        # The page offers changes only to a browser signed in with the login.
        "via_app_password": used_app_password(request),
    }


def _paths():
    paths = server_state.get("paths")
    if paths is None:
        raise HTTPException(status_code=503, detail="The server is still starting.")
    return paths


@router.get("")
def get_access(request: Request, _auth: Annotated[bool, Depends(verify_credentials)]):
    return _access(request)


@router.post("/app-password")
def create_app_password(request: Request, _auth: Annotated[bool, Depends(require_login)]):
    """Make a new app password, replacing any earlier one, and return it this once."""
    password, saved = generate_app_password()
    with config_lock:
        try:
            save_server_config(_paths(), {"web.app_password_hash": saved})
        except (OSError, ValueError) as exc:
            raise HTTPException(status_code=400, detail=config_error_message(exc)) from exc
        # Saved means current, without waiting for the next request to notice the file.
        server_state["app_password_hash"] = saved
    return {**_access(request), "new_app_password": password}


class PasswordChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: str
    confirm_password: str


@router.post("/password")
def change_password(
    change: PasswordChange, request: Request, _auth: Annotated[bool, Depends(require_login)]
):
    """Set a new login password. Other browsers are signed out; this one stays signed in."""
    if not change.password or change.password != change.confirm_password:
        raise HTTPException(status_code=422, detail="Enter matching, nonempty passwords.")
    password_hash = hash_password(change.password)
    with config_lock:
        try:
            save_server_config(_paths(), {"web.password_hash": password_hash})
        except (OSError, ValueError) as exc:
            raise HTTPException(status_code=400, detail=config_error_message(exc)) from exc
        server_state["password_hash"] = password_hash
        remember_web_session(request)
    return _access(request)


@router.post("/sign-out-others")
def sign_out_other_browsers(request: Request, _auth: Annotated[bool, Depends(require_login)]):
    """End every browser session but this one. Programs using the app password are unaffected."""
    if not server_state.get("password_hash"):
        raise HTTPException(status_code=409, detail="Without a web password there are no sessions.")
    try:
        rotate_session_key()
    except OSError as exc:
        raise HTTPException(
            status_code=503, detail="The new session key could not be saved. Check storage."
        ) from exc
    remember_web_session(request)
    return _access(request)
