"""Settings > Access: the login password and the app passwords programs use instead of it.

Each app password belongs to one MCP server's setup, on its Add-ons page: the read-only one to
the archive's (Agent search via MCP), and the read-and-edit one to agent tagging's. Both pages, and
Setup's agent page, manage theirs through these routes.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict

from tweetnook.config import config_error_message, config_lock, load_config
from tweetnook.core.passwords import app_password_created, generate_app_password, hash_password
from tweetnook.mcp.setup import CONNECTIONS, MCP_PROXY_VERSION
from tweetnook.web.address import network_web_url
from tweetnook.web.deps import (
    remember_web_session,
    rotate_session_key,
    server_state,
    verify_credentials,
)
from tweetnook.web.runs import iso_time
from tweetnook.web.runtime_config import save_server_config

router = APIRouter(prefix="/api/access", include_in_schema=False)


def _credential(field: str) -> dict[str, str | None] | None:
    saved = server_state.get(field)
    return {"created_at": iso_time(app_password_created(saved))} if saved else None


def _access() -> dict[str, object]:
    config, _ = load_config()
    return {
        "password_set": bool(server_state.get("password_hash")),
        "app_password": _credential("app_password_hash"),
        "read_only_app_password": _credential("read_only_app_password_hash"),
        "host": config.web.host,
        "port": config.web.port,
        # What a page can't learn from its own address: where other devices reach the
        # server, for a page opened as localhost.
        "network_url": network_web_url(config.web.host, config.web.port),
        "mcp": {
            "proxy_version": MCP_PROXY_VERSION,
            **{kind: connection.public() for kind, connection in CONNECTIONS.items()},
        },
    }


def _paths():
    paths = server_state.get("paths")
    if paths is None:
        raise HTTPException(status_code=503, detail="The server is still starting.")
    return paths


@router.get("")
def get_access(_auth: Annotated[bool, Depends(verify_credentials)]):
    return _access()


def _save_app_password(read_only: bool, saved: str | None) -> None:
    field = "read_only_app_password_hash" if read_only else "app_password_hash"
    with config_lock:
        try:
            save_server_config(_paths(), {f"web.{field}": saved})
        except (OSError, ValueError) as exc:
            raise HTTPException(status_code=400, detail=config_error_message(exc)) from exc
        server_state[field] = saved


@router.post("/app-password")
def create_app_password(
    _auth: Annotated[bool, Depends(verify_credentials)], read_only: bool = False
):
    """Replace just the chosen app password and return it once."""
    password, saved = generate_app_password()
    _save_app_password(read_only, saved)
    return {**_access(), "new_app_password": password}


@router.delete("/app-password")
def revoke_app_password(_auth: Annotated[bool, Depends(verify_credentials)], read_only: bool):
    _save_app_password(read_only, None)
    return _access()


class PasswordChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: str
    confirm_password: str


@router.post("/password")
def change_password(
    change: PasswordChange, request: Request, _auth: Annotated[bool, Depends(verify_credentials)]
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
    return _access()


@router.post("/sign-out-others")
def sign_out_other_browsers(request: Request, _auth: Annotated[bool, Depends(verify_credentials)]):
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
    return _access()
