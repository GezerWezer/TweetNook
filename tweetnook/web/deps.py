"""Shared dependencies and server state for the TweetNook Web server."""

import functools
import hashlib
import hmac
import logging
import os
import re
import secrets
import threading
import time
import tomllib
from typing import Annotated, Any

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import (
    HTTPAuthorizationCredentials,
    HTTPBasic,
    HTTPBasicCredentials,
    HTTPBearer,
)
from starlette.concurrency import run_in_threadpool
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from tweetnook.config import XDGPaths, config_lock, load_config_at
from tweetnook.core.fileio import atomic_write_bytes
from tweetnook.core.passwords import (
    RecentPasswordCheck,
    hash_password,
    password_needs_rehash,
    verify_app_password,
)

logger = logging.getLogger(__name__)

# The versioned public API. It changes only additively; internal routes (Setup,
# configuration, automated tagging) stay under /api/ and may change in any release.
API_V1 = "/api/v1"

server_state: dict[str, Any] = {}
security = HTTPBasic(auto_error=False)
# Programs authenticate only on routes using verify_api_credentials.
app_password_scheme = HTTPBearer(
    auto_error=False,
    scheme_name="AppPassword",
    bearerFormat="tn_...",
    description=(
        "Bearer token from Settings > Add-ons (Agent search via MCP for read access, Agent "
        "tagging for read and edit) or `tweetnook web app-password` (`--read-only` for read "
        "access). Leave blank on this page to use your browser session with Try."
    ),
)
_password_check = RecentPasswordCheck()

# A successful password login is remembered in a signed cookie. Home Screen web
# apps on iOS keep cookies between launches, but not HTTP Basic credentials, so
# without it they ask for the password every time they open.
SESSION_COOKIE = "tweetnook_session"
SESSION_MAX_AGE = 400 * 24 * 60 * 60  # Browsers cap cookie lifetimes at 400 days.
SESSION_RENEW_AGE = 7 * 24 * 60 * 60
# Stands in for a saved secret in API responses. Every route that gets it back keeps the
# saved value, so a form can resubmit a secret it was never shown.
# web/fragments/setup.html compares against the same literal.
MASKED_SECRET = "********"
# Config fields no response returns in clear text, by config section.
SECRET_FIELDS: dict[str, tuple[str, ...]] = {
    "auth": ("auth_token", "ct0"),
    "web": ("password_hash", "app_password_hash", "read_only_app_password_hash"),
    "tagging": ("api_key",),
    "replay": ("password",),
}
SECRET_PATHS = frozenset(
    f"{section}.{field}" for section, fields in SECRET_FIELDS.items() for field in fields
)


def mask_secrets(section: str, values: dict[str, Any]) -> dict[str, Any]:
    """``values`` (one config section's fields) with each saved secret masked, in place."""
    for field in SECRET_FIELDS[section]:
        if values.get(field):
            values[field] = MASKED_SECRET
    return values


def without_masked(changes: dict[str, Any]) -> dict[str, Any]:
    """Dotted config ``changes`` minus secrets that came back masked, which stay as saved."""
    return {
        path: value
        for path, value in changes.items()
        if not (path in SECRET_PATHS and value == MASKED_SECRET)
    }


def unmask(value: Any, saved: Any) -> Any:
    """The submitted value, or the saved one when the mask came back."""
    return saved if value == MASKED_SECRET else value


_ISSUE_SESSION = "issue_web_session"
_PASSWORD_FILE_STAMP = "password_file_stamp"
_PASSWORD_WARNED_STAMP = "password_warned_stamp"
_session_key_lock = threading.Lock()


def _session_key() -> bytes:
    """Return the cookie signing key, kept beside the archive so sessions survive restarts."""
    with _session_key_lock:
        if key := server_state.get("session_key"):
            return key
        key = secrets.token_bytes(32)
        paths = server_state.get("paths")
        if paths is not None:
            path = paths.web_session_key_file
            try:
                stored = path.read_bytes()
                if len(stored) >= 32:
                    key = stored
                else:
                    path.write_bytes(key)
            except FileNotFoundError:
                try:
                    path.parent.mkdir(parents=True, exist_ok=True)
                    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                    with os.fdopen(descriptor, "wb") as handle:
                        handle.write(key)
                except OSError:
                    pass  # Sessions then last until the server restarts.
            except OSError:
                pass
        server_state["session_key"] = key
        return key


def rotate_session_key() -> None:
    """Sign out every browser session by replacing the cookie signing key.

    The new key is saved first: if saving fails, the old key stays in use rather than
    coming back, with its sessions, at the next restart.
    """
    key = secrets.token_bytes(32)
    with _session_key_lock:
        if (paths := server_state.get("paths")) is not None:
            atomic_write_bytes(paths.web_session_key_file, key)  # Private, like the first key.
        server_state["session_key"] = key


def _session_signature(issued: int, password_hash: str) -> str:
    # Signing the password hash too signs every session out when it changes.
    message = f"{issued}:{password_hash}".encode()
    return hmac.new(_session_key(), message, hashlib.sha256).hexdigest()


def create_session_token(password_hash: str) -> str:
    issued = int(time.time())
    return f"{issued}.{_session_signature(issued, password_hash)}"


def session_age(token: str | None, password_hash: str) -> int | None:
    """Return a valid session token's age in seconds, or None."""
    # Cookies are untrusted: Unicode digits and non-ASCII signatures can raise before
    # password authentication gets its chance to recover the request.
    if not token or re.fullmatch(r"[0-9]{1,20}\.[0-9a-f]{64}", token) is None:
        return None
    issued_text, _, signature = token.partition(".")
    issued = int(issued_text)
    age = int(time.time()) - issued
    if not 0 <= age < SESSION_MAX_AGE:
        return None
    if not hmac.compare_digest(signature, _session_signature(issued, password_hash)):
        return None
    return age


def _rehash_saved_password(paths: XDGPaths, expected_hash: str, password: str) -> None:
    from tweetnook.web.runtime_config import save_server_config

    try:
        current, _ = load_config_at(paths)
        if current.web.password_hash == expected_hash:
            upgraded = save_server_config(paths, {"web.password_hash": hash_password(password)})
            server_state["password_hash"] = upgraded.web.password_hash
    except (OSError, ValueError) as error:
        # The password was correct. A read-only or full disk only delays the upgrade to a later
        # login; it must not lock the owner out of their archive.
        logger.warning("Could not upgrade the saved password hash: %s", error.__class__.__name__)


def _config_stamp(paths: XDGPaths) -> tuple[int, int, int] | None:
    try:
        saved = paths.config_file.stat()
    except OSError:
        return None
    # Config writes replace the file, so the inode changes even within one mtime tick.
    return (saved.st_ino, saved.st_mtime_ns, saved.st_size)


def watch_saved_password(paths: XDGPaths) -> None:
    """Apply password changes another process saves to ``paths``' config.toml."""
    # The startup hash was read before this point, so a save in between would match a stamp
    # taken now. A stamp no file has makes the first request re-read the password.
    server_state[_PASSWORD_FILE_STAMP] = ()


def _saved_web_credentials(paths: XDGPaths) -> dict[str, str | None]:
    """Read the browser and program credentials from one config snapshot."""
    # Read directly rather than through load_config_at, which treats a missing file as an
    # empty configuration and so as "no password".
    with paths.config_file.open("rb") as handle:
        web = tomllib.load(handle).get("web", {})
    if not isinstance(web, dict):
        raise ValueError("web is not a table")
    values = {field: web.get(field) for field in SECRET_FIELDS["web"]}
    for field, value in values.items():
        if value is not None and not isinstance(value, str):
            raise ValueError(f"web.{field} is not a string")
    return values


def _changed_config_stamp() -> tuple[int, int, int] | None:
    """config.toml's stamp, if the file changed since the password was last read from it."""
    if _PASSWORD_FILE_STAMP not in server_state or not (paths := server_state.get("paths")):
        return None
    stamp = _config_stamp(paths)
    if stamp is None or stamp == server_state[_PASSWORD_FILE_STAMP]:
        return None
    return stamp


def _follow_saved_password() -> None:
    # `tweetnook set-password` and `tweetnook web app-password` save from their own
    # process, and the server only learns of it here. A missing or unreadable file keeps
    # the current passwords: failing to read the config must never turn authentication off.
    if (stamp := _changed_config_stamp()) is None:
        return
    paths = server_state["paths"]
    with config_lock:
        if stamp == server_state[_PASSWORD_FILE_STAMP]:
            return
        try:
            credentials = _saved_web_credentials(paths)
        except (OSError, ValueError) as error:
            # Retried on every request: fixing a permission leaves the stamp unchanged.
            # The warning is once per version of the file.
            if server_state.get(_PASSWORD_WARNED_STAMP) != stamp:
                server_state[_PASSWORD_WARNED_STAMP] = stamp
                logger.warning(
                    "Kept the current web password; config.toml could not be read: %s",
                    error.__class__.__name__,
                )
            return
        server_state.update(credentials)
        server_state[_PASSWORD_FILE_STAMP] = stamp


def _bearer_token(request: Request) -> str | None:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    return token.strip() if scheme.lower() == "bearer" else None


def _app_password_is_read_only(token: str) -> bool:
    """Whether ``token`` is the read-only app password rather than the read-and-edit one;
    401 for neither."""
    if verify_app_password(token, server_state.get("read_only_app_password_hash")):
        return True
    if verify_app_password(token, server_state.get("app_password_hash")):
        return False
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Incorrect app password",
        headers={"WWW-Authenticate": "Bearer"},
    )


def _check_app_password(request: Request, token: str, *, api: bool) -> bool:
    # A bearer token is only ever the app password, so a wrong one fails even beside a valid
    # session cookie. It never issues a cookie: programs send it on every request.
    read_only = _app_password_is_read_only(token)
    if not api:
        raise HTTPException(
            403, detail={"code": "login_required", "message": "Sign in with the web password."}
        )
    if read_only and request.method not in {"GET", "HEAD"}:
        raise HTTPException(
            403, detail={"code": "read_only", "message": "This app password only permits reading."}
        )
    return True


_API_LOGIN_REQUIRED = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Send the app password as a bearer token.",
    # Not Basic: a browser would answer with a password prompt for each failed request.
    headers={"WWW-Authenticate": "Bearer"},
)


def check_credentials(
    request: Request,
    credentials: HTTPBasicCredentials | None,
    *,
    api: bool = False,
) -> bool:
    """The whole login check, which may wait on ``config_lock`` and the password hash.

    Routes depend on verify_credentials or verify_api_credentials, which call this in the
    threadpool when a request needs it; synchronous callers call it directly. The API
    accepts sessions and app passwords. Internal routes accept sessions and the login.
    """
    _follow_saved_password()
    expected_hash = server_state.get("password_hash")
    if not expected_hash:
        return True
    if (token := _bearer_token(request)) is not None:
        return _check_app_password(request, token, api=api)

    age = session_age(request.cookies.get(SESSION_COOKIE), expected_hash)
    if age is not None:
        if age >= SESSION_RENEW_AGE:
            setattr(request.state, _ISSUE_SESSION, expected_hash)
        return True

    if api:
        raise _API_LOGIN_REQUIRED
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password",
            headers={"WWW-Authenticate": "Basic"},
        )

    is_password_correct = _password_check.verify(credentials.password, expected_hash)

    if not is_password_correct:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password",
            headers={"WWW-Authenticate": "Basic"},
        )
    with config_lock:
        # A password change during the slow check must not authenticate the old password,
        # including one saved by another process that no request has picked up yet.
        _follow_saved_password()
        if server_state.get("password_hash") != expected_hash:
            raise HTTPException(status_code=401, detail="Incorrect password")
        if password_needs_rehash(expected_hash) and (paths := server_state.get("paths")):
            _rehash_saved_password(paths, expected_hash, credentials.password)
        setattr(request.state, _ISSUE_SESSION, server_state.get("password_hash"))
    return True


def _decided_on_the_loop(request: Request, *, api: bool) -> bool:
    """True for a request that needs neither the threadpool nor the lock to accept.

    The common request, with a session cookie that needs no renewal or the app password,
    and an unchanged config.toml, is decided on the event loop: a synchronous dependency
    would cost each request a threadpool hop. Anything else may wait on ``config_lock`` or
    on the password hash, which is slow by design, so it runs in the threadpool.
    """
    if _changed_config_stamp() is not None:
        return False
    expected_hash = server_state.get("password_hash")
    if not expected_hash:
        return True
    if (token := _bearer_token(request)) is not None:
        return _check_app_password(request, token, api=api)
    age = session_age(request.cookies.get(SESSION_COOKIE), expected_hash)
    return age is not None and age < SESSION_RENEW_AGE


async def verify_credentials(
    request: Request,
    credentials: Annotated[HTTPBasicCredentials | None, Depends(security)],
) -> bool:
    """The browser's login or the session cookie it issued."""
    if _decided_on_the_loop(request, api=False):
        return True
    return await run_in_threadpool(check_credentials, request, credentials)


async def verify_api_credentials(
    request: Request,
    _app_password: Annotated[
        HTTPAuthorizationCredentials | None, Depends(app_password_scheme)
    ] = None,
) -> bool:
    """The public API's login check: the app password, or the session cookie the browser got
    when it opened the page. Programs never send the web password, so a leaked script
    exposes only the credential that can be regenerated without changing the login."""
    if _decided_on_the_loop(request, api=True):
        return True
    return await run_in_threadpool(functools.partial(check_credentials, request, None, api=True))


def check_mcp_credentials(request: Request, *, edit: bool) -> bool:
    """The MCP endpoints' login check: the app password, and nothing else.

    Unlike the API, it never accepts a session cookie, and it asks for the app password even
    when no web password is set, so a server left open to the browser isn't open to agents.
    The archive server takes either app password. Tagging, ``edit``, takes only the
    read-and-edit one: every MCP message is a POST, so the method can't tell its reads from
    its writes, and a read-only connection has no business there.
    """
    _follow_saved_password()
    token = _bearer_token(request)
    if not token:
        raise _API_LOGIN_REQUIRED
    if _app_password_is_read_only(token) and edit:
        raise HTTPException(
            403,
            detail={
                "code": "read_only",
                "message": "Agent tagging needs the read-and-edit app password.",
            },
        )
    return True


def _mcp_credentials(edit: bool):
    async def verify(
        request: Request,
        _app_password: Annotated[
            HTTPAuthorizationCredentials | None, Depends(app_password_scheme)
        ] = None,
    ) -> bool:
        # Checking an app password is a hash, cheap enough for the event loop; only a
        # changed config.toml needs the lock, and so the threadpool.
        if _changed_config_stamp() is None:
            return check_mcp_credentials(request, edit=edit)
        return await run_in_threadpool(functools.partial(check_mcp_credentials, request, edit=edit))

    return verify


verify_archive_mcp_credentials = _mcp_credentials(edit=False)
verify_tagging_mcp_credentials = _mcp_credentials(edit=True)


def remember_web_session(request: Request) -> None:
    """Issue a login cookie after an authenticated password change or initial setup."""
    with config_lock:
        setattr(request.state, _ISSUE_SESSION, server_state.get("password_hash"))


def _session_cookie(password_hash: str, scheme: str | None) -> bytes:
    cookie = (
        f"{SESSION_COOKIE}={create_session_token(password_hash)}; Max-Age={SESSION_MAX_AGE}; "
        "Path=/; HttpOnly; SameSite=Lax"
    )
    return (cookie + ("; Secure" if scheme == "https" else "")).encode("latin-1")


class WebSessionMiddleware:
    """Set the session cookie on responses to requests that logged in with the password."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        # Request.state reads and writes this dict, so create it before any handler does.
        state = scope.setdefault("state", {})

        async def send_with_session(message: Message) -> None:
            if message["type"] == "http.response.start":
                # A pending response may outlive password rotation. Only the request that
                # committed the change may issue a cookie for the new generation.
                with config_lock:
                    password_hash = state.get(_ISSUE_SESSION)
                    current = server_state.get("password_hash")
                    if password_hash and password_hash == current:
                        cookie = _session_cookie(password_hash, scope.get("scheme"))
                        headers = [*message.get("headers", []), (b"set-cookie", cookie)]
                        message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_session)


# The store dependencies only read server state, so they are async: FastAPI runs a
# synchronous dependency in the threadpool, a hop per dependency on every request.
async def get_store():
    return server_state.get("store")


async def require_store(store: Annotated[Any, Depends(get_store)]):
    if store is None:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "archive_not_ready",
                "message": "The archive is still being initialized.",
            },
        )
    return store


def require_known_tweet(store: Any, tweet_id: str) -> None:
    """404 unless the archive holds the post or a relation naming it, so a mistyped ID
    reads nothing and saves nothing."""
    if not store.knows_tweet(tweet_id):
        raise HTTPException(status_code=404, detail="Tweet not found")
