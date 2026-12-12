"""FastAPI Web server for TweetNook."""

import gzip
import hashlib
import os
import re
import sys
import threading
from contextlib import ExitStack, asynccontextmanager, suppress
from pathlib import Path
from stat import S_ISREG
from typing import Annotated, Any

import uvicorn
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi import Path as PathParameter
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from rich.console import Console
from starlette.datastructures import Headers
from starlette.middleware.gzip import GZipMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send

from tweetnook.config import AppConfig, XDGPaths, upgrade_config
from tweetnook.jobs.activity_history import cleanup_runs, read_run
from tweetnook.jobs.outcome import Outcome
from tweetnook.jobs.reminders import (
    print_archive_migration_report,
    print_pending_archive_enrichment_reminder,
)
from tweetnook.jobs.scheduler import ScheduleManager
from tweetnook.jobs.supervisor import JobCompletion, JobSupervisor
from tweetnook.storage import open_archive_store
from tweetnook.web.address import normalize_listener_host
from tweetnook.web.avatar_cache import AvatarCacheManager
from tweetnook.web.chirp_font import start_chirp_download
from tweetnook.web.deps import (
    WebSessionMiddleware,
    server_state,
    verify_api_credentials,
    verify_credentials,
    watch_saved_password,
)
from tweetnook.web.errors import error_body, install_error_handlers
from tweetnook.web.notices import NoticeStore
from tweetnook.web.page import assemble_page, bundle_assets
from tweetnook.web.processes import forget_web_process, record_web_process
from tweetnook.web.routes.about import router as about_router
from tweetnook.web.routes.access import router as access_router
from tweetnook.web.routes.activity import internal_router as activity_internal_router
from tweetnook.web.routes.activity import router as activity_router
from tweetnook.web.routes.api_docs import API_DESCRIPTION, DOCS_PATH, OPENAPI_PATH, OPENAPI_TAGS
from tweetnook.web.routes.api_docs import router as api_docs_router
from tweetnook.web.routes.automated_tagging import router as automated_tagging_router
from tweetnook.web.routes.avatars import router as avatars_router
from tweetnook.web.routes.config import router as config_router
from tweetnook.web.routes.dev_replay import router as dev_replay_router
from tweetnook.web.routes.fonts import router as fonts_router
from tweetnook.web.routes.jobs import router as jobs_router
from tweetnook.web.routes.notices import router as notices_router
from tweetnook.web.routes.setup import router as setup_router
from tweetnook.web.routes.stats import router as stats_router
from tweetnook.web.routes.status import router as status_router
from tweetnook.web.routes.tags import internal_router as internal_tags_router
from tweetnook.web.routes.tags import router as tags_router
from tweetnook.web.routes.tweets import internal_router as internal_tweets_router
from tweetnook.web.routes.tweets import router as tweets_router
from tweetnook.web.runtime_config import lifecycle_lock as _lifecycle_lock
from tweetnook.web.schemas.common import errors
from tweetnook.web.setup_coordinator import SetupCoordinator
from tweetnook.web.stats_cache import DailyStatsRefresher, web_stats_cache
from tweetnook.web.warmup import ArchiveWarmer

_worker_timing_lock = threading.Lock()

_DETAIL_DOCUMENT_PATH = re.compile(r"^/post/\d+(?:/quotes)?$")
_AVATAR_PATH = re.compile(r"/api/v1/authors/[^/]+/avatar")
_RUN_STOP_PATH = re.compile(r"/api/activity/runs/[^/]+/stop")


def archive_is_ready() -> bool:
    return server_state.get("store") is not None


def attach_archive_store() -> bool:
    with _lifecycle_lock:
        if archive_is_ready():
            return True
        store = open_archive_store(
            server_state["paths"], create=False, config=server_state["config"]
        )
        if store is None:
            return False
        with ExitStack() as cleanup:
            cleanup.callback(_quiet_cleanup, store.close)
            console = Console(stderr=True)
            print_archive_migration_report(console, store)
            print_pending_archive_enrichment_reminder(console, store)
            warmer = ArchiveWarmer(store)
            cleanup.callback(_quiet_cleanup, warmer.stop)
            warmer.request()
            web_stats_cache.clear()
            refresher = DailyStatsRefresher(
                store, server_state["config"].web.analytics_refresh_time
            )
            cleanup.callback(_quiet_cleanup, refresher.stop)
            refresher.start()
            server_state.update(store=store, archive_warmer=warmer, stats_refresher=refresher)
            cleanup.pop_all()
        return True


def _quiet_cleanup(callback) -> None:
    with suppress(Exception):
        callback()


def start_scheduler_if_ready() -> None:
    with _lifecycle_lock:
        coordinator = server_state.get("setup_coordinator")
        if (
            server_state.get("shutting_down")
            or not archive_is_ready()
            or coordinator is None
            or not coordinator.state.completed
            or server_state.get("schedule_manager") is not None
        ):
            return
        scheduler = ScheduleManager(
            server_state["paths"],
            server_state["config"],
            server_state["job_supervisor"],
            on_job_conflict=_record_schedule_skip,
        )
        server_state["schedule_manager"] = scheduler
        scheduler.start()


def _record_schedule_skip(context: dict[str, Any]) -> None:
    notices = server_state.get("notices")
    if notices is None:
        return
    blocker = context.get("active_run_id")
    occurrence = int(float(context.get("scheduled_at") or 0))
    identity = str(blocker) if blocker else str(occurrence)
    notices.add(
        f"schedule-skipped-{identity}",
        "Scheduled sync skipped",
        "TweetNook could not start the scheduled sync because another task was still "
        "running. It will try again at the next scheduled time.",
        severity="warning",
        action="schedule",
    )


def stop_scheduler() -> None:
    if scheduler := server_state.pop("schedule_manager", None):
        scheduler.stop()


def stop_avatar_cache_manager() -> None:
    if manager := server_state.pop("avatar_cache_manager", None):
        manager.stop()


def request_archive_warmup() -> None:
    if warmer := server_state.get("archive_warmer"):
        warmer.request()


def detach_archive_store() -> None:
    with _lifecycle_lock, ExitStack() as cleanup:
        if store := server_state.pop("store", None):
            cleanup.callback(_quiet_cleanup, store.close)
            cleanup.callback(_quiet_cleanup, web_stats_cache.clear)
            cleanup.callback(_quiet_cleanup, web_stats_cache.wait_for_refreshes)
        if warmer := server_state.pop("archive_warmer", None):
            cleanup.callback(_quiet_cleanup, warmer.stop)
        if refresher := server_state.pop("stats_refresher", None):
            cleanup.callback(_quiet_cleanup, refresher.stop)
        cleanup.callback(_quiet_cleanup, stop_scheduler)


@asynccontextmanager
async def lifespan(app: FastAPI):
    server_state.pop("shutting_down", None)
    try:
        if "paths" in server_state:
            paths = server_state["paths"]
            config = server_state.get("config") or AppConfig()
            server_state["config"] = config
            notices = NoticeStore(paths.notices_file)
            server_state["notices"] = notices
            cleanup_runs(
                paths.data_dir,
                max_runs=config.activity.max_runs,
                retention_days=config.activity.retention_days,
            )
            avatar_cache_manager = AvatarCacheManager(paths, config)
            server_state["avatar_cache_manager"] = avatar_cache_manager
            avatar_cache_manager.start()
            # Most themes use it, including the default, from the first page load.
            start_chirp_download(paths)

            def on_job_start(run_id: str, _pid: int) -> None:
                import time

                with _worker_timing_lock:
                    if supervisor.active_run_id == run_id:
                        server_state["activity_worker_run_id"] = run_id
                        server_state["activity_worker_started_at"] = time.time()

            def on_job_complete(completion: JobCompletion) -> None:
                run_id = completion.run_id
                with _worker_timing_lock:
                    if server_state.get("activity_worker_run_id") == run_id:
                        server_state.pop("activity_worker_started_at", None)
                        server_state.pop("activity_worker_run_id", None)
                # Analytics keeps its daily report; Refresh collects one on demand.
                # Jobs change like-order inputs and churn the page cache.
                request_archive_warmup()
                coordinator = server_state.get("setup_coordinator")
                run = read_run(paths.data_dir, run_id) or {}
                setup_job = coordinator and run_id in {
                    coordinator.state.archive_init_run_id,
                    coordinator.state.auto_enrich_run_id,
                }
                if setup_job and (store := server_state.get("store")) is not None:
                    # A new archive should not show its pre-import report until tomorrow.
                    web_stats_cache.start_refresh(store)
                outcome = completion.outcome
                if (outcome is None or not outcome.ok) and (
                    outcome is not Outcome.STOPPED and not setup_job
                ):
                    action = (
                        "setup"
                        if coordinator and run_id == coordinator.state.archive_init_run_id
                        else "activity"
                    )
                    summary = str(run.get("summary") or "").strip()
                    notices.add(
                        f"job-{run_id}",
                        run.get("title") or "Background job failed",
                        f"The job did not finish successfully: {summary}"
                        if summary
                        else "The job did not finish successfully. Open its log for details.",
                        action=action,
                        run_id=run_id,
                    )
                if coordinator:
                    coordinator.job_completed(completion)

            def on_launch_failure(run_id: str, title: str, error: OSError) -> None:
                notices.add(
                    f"job-{run_id}",
                    title,
                    f"This queued job could not start: {error}",
                    run_id=run_id,
                )

            supervisor = JobSupervisor(
                paths,
                config,
                on_start=on_job_start,
                on_complete=on_job_complete,
                on_launch_failure=on_launch_failure,
            )
            server_state["job_supervisor"] = supervisor
            coordinator = SetupCoordinator(
                paths, server_state, attach_archive_store, start_scheduler_if_ready, notices
            )
            server_state["setup_coordinator"] = coordinator
            coordinator.reconcile()
        yield
    finally:
        server_state["shutting_down"] = True
        with ExitStack() as cleanup:
            cleanup.callback(_quiet_cleanup, detach_archive_store)
            if supervisor := server_state.pop("job_supervisor", None):
                cleanup.callback(_quiet_cleanup, supervisor.shutdown)
            cleanup.callback(_quiet_cleanup, stop_scheduler)
            cleanup.callback(_quiet_cleanup, stop_avatar_cache_manager)
            if stream := server_state.pop("event_stream", None):
                with suppress(Exception):
                    await stream.close()


app = FastAPI(
    title="TweetNook API",
    version="1",
    description=API_DESCRIPTION,
    openapi_tags=OPENAPI_TAGS,
    lifespan=lifespan,
    # FastAPI's own pages would list every internal route without a login; the reference
    # (routes/api_docs.py) documents the public API and needs the password.
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)
install_error_handlers(app)


def _open_before_setup(path: str) -> bool:
    return (
        path == "/"
        or _DETAIL_DOCUMENT_PATH.fullmatch(path) is not None
        or path.startswith(("/static/", "/fonts/"))
        or path in {"/api/about", DOCS_PATH, OPENAPI_PATH}
        or path == "/api/setup"
        or path.startswith("/api/setup/")
        or path == "/api/notices"
        or path.startswith("/api/notices/")
        or path in {"/api/v1/status", "/api/v1/events"}
        or _RUN_STOP_PATH.fullmatch(path) is not None
    )


def _setup_gate_response(path: str) -> JSONResponse | None:
    coordinator = server_state.get("setup_coordinator")
    if coordinator is None:
        return None
    if not coordinator.state.completed and not _open_before_setup(path):
        return JSONResponse(
            status_code=409,
            content=error_body("setup_required", "Complete Setup first."),
        )
    return None


_SETUP_REQUIRED = "Before Setup is complete, code `setup_required`."


def _document_setup_gate(app: FastAPI) -> None:
    """List the gate's 409 on each operation it refuses, which no route declares itself.

    A templated path such as ``/api/activity/runs/{run_id}/stop`` matches the gate's patterns as
    a real one would, since a placeholder holds no slash.
    """
    build = app.openapi

    def openapi() -> dict[str, Any]:
        if app.openapi_schema is None:
            document = build()
            for path, item in document.get("paths", {}).items():
                if _open_before_setup(path):
                    continue
                for operation in item.values():
                    responses = operation.setdefault("responses", {})
                    if "409" in responses:
                        responses["409"]["description"] += " " + _SETUP_REQUIRED
                    else:
                        responses["409"] = {
                            "description": "Setup isn't complete (code `setup_required`).",
                            "content": {
                                "application/json": {
                                    "schema": {"$ref": "#/components/schemas/ErrorResponse"}
                                }
                            },
                        }
        return app.openapi_schema

    app.openapi = openapi


_document_setup_gate(app)


class RequestGateMiddleware:
    """Check browser write origins and refuse archive routes until Setup completes.

    Pure ASGI: BaseHTTPMiddleware would relay every response body, including each
    media and video chunk, through an extra memory stream and task.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] in {"POST", "PUT", "DELETE", "PATCH"}:
            headers = Headers(scope=scope)
            # Even a passwordless local install should only accept browser writes from
            # its own origin. Native clients normally send neither browser header.
            origin = headers.get("origin")
            expected = f"{scope['scheme']}://{headers.get('host')}"
            if (origin is not None and origin != expected) or headers.get("sec-fetch-site") in {
                "cross-site",
                "same-site",
            }:
                refusal = JSONResponse(
                    status_code=403,
                    content=error_body("cross_origin", "Cross-origin writes are not allowed."),
                )
                await refusal(scope, receive, send)
                return
        if scope["type"] == "http" and (refusal := _setup_gate_response(scope["path"])):
            await refusal(scope, receive, send)
            return
        await self.app(scope, receive, send)


app.add_middleware(RequestGateMiddleware)


# Include route modules
app.include_router(tweets_router)
app.include_router(internal_tweets_router)
app.include_router(tags_router)
app.include_router(internal_tags_router)
app.include_router(config_router)
app.include_router(stats_router)
app.include_router(avatars_router)
app.include_router(status_router)
app.include_router(activity_router)
app.include_router(activity_internal_router)
app.include_router(jobs_router)
app.include_router(setup_router)
app.include_router(notices_router)
app.include_router(dev_replay_router)
app.include_router(fonts_router)
app.include_router(about_router)
app.include_router(access_router)
app.include_router(api_docs_router)

app.include_router(automated_tagging_router)


class TextGZipMiddleware:
    """Gzip JSON, documents, and scripts/styles; pass media and avatars through.

    Images and video are already compressed, and compressing their (possibly
    ranged) file responses would only cost CPU and break byte ranges.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.gzip = GZipMiddleware(app, minimum_size=1024, compresslevel=5)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and _compressible_path(scope.get("path", "")):
            await self.gzip(scope, receive, send)
        else:
            await self.app(scope, receive, send)


def _compressible_path(path: str) -> bool:
    if path == "/api/v1/events":
        return False
    if path.startswith(("/media/", "/fonts/")) or _AVATAR_PATH.fullmatch(path):
        return False
    if path.startswith("/api/dev/replay/x/") and ".twimg.com/" in path:
        return False
    if path.startswith("/static/"):
        # Served precompressed (VersionedStaticFiles).
        return False
    if path == "/" or path.startswith("/post/"):
        # The assembled page is compressed once per build (_serve_web_app).
        return False
    return True


_PRECOMPRESSED_SUFFIXES = (".js", ".css", ".html", ".json", ".svg", ".txt")
_gzip_lock = threading.Lock()
_gzip_cache: dict[tuple[str, int], bytes] = {}


def _accepts_gzip(scope: Scope) -> bool:
    for name, value in scope.get("headers", ()):
        if name == b"accept-encoding":
            return b"gzip" in value
    return False


def _gzipped(key: tuple[str, int], body: bytes) -> bytes:
    """Compress text once per file version at the highest level, off later requests."""
    with _gzip_lock:
        cached = _gzip_cache.get(key)
    if cached is None:
        cached = gzip.compress(body, compresslevel=9, mtime=0)
        with _gzip_lock:
            for stale in [k for k in _gzip_cache if k[0] == key[0]]:
                del _gzip_cache[stale]
            _gzip_cache[key] = cached
    return cached


app.add_middleware(TextGZipMiddleware)
app.add_middleware(WebSessionMiddleware)

WEB_ROOT = Path(__file__).parent
static_dir = WEB_ROOT / "static"
_STATIC_REFERENCE = re.compile(r'((?:href|src|content)="/static/([^"?]+))(")')
_IMMUTABLE = "public, max-age=31536000, immutable"
_index_lock = threading.Lock()
_index_cache: (
    tuple[tuple[tuple[Path, int], ...], bytes, str, dict[str, str], tuple[Path, Path]] | None
) = None


def _versioned_index() -> tuple[bytes, str, dict[str, str]]:
    """Return the assembled page with content-hashed asset URLs, its ETag, and asset versions.

    Rebuilt whenever the shell, a fragment or a referenced asset changes on disk,
    so an upgrade or edit never serves stale cached markup, scripts or styles.
    """
    global _index_cache
    with _index_lock:
        roots = (WEB_ROOT, static_dir)
        cached = _index_cache
        if cached is not None and cached[4] == roots and _unchanged(cached[0]):
            return cached[1], cached[2], cached[3]
        web_root, assets_dir = roots
        page, stamps = assemble_page(web_root)
        page = bundle_assets(page, web_root, stamps)
        versions: dict[str, str] = {}

        def version(match: re.Match[str]) -> str:
            asset = match.group(2)
            path = assets_dir / asset
            try:
                stamp = path.stat().st_mtime_ns
                digest = hashlib.sha256(path.read_bytes()).hexdigest()[:16]
            except OSError:
                return match.group(0)
            stamps.append((path, stamp))
            versions[asset] = digest
            return f"{match.group(1)}?v={digest}{match.group(3)}"

        body = _STATIC_REFERENCE.sub(version, page).encode()
        etag = f'"{hashlib.sha256(body).hexdigest()[:32]}"'
        _index_cache = (tuple(stamps), body, etag, versions, roots)
        return body, etag, versions


def _unchanged(stamps: tuple[tuple[Path, int], ...]) -> bool:
    try:
        return all(path.stat().st_mtime_ns == stamp for path, stamp in stamps)
    except OSError:
        return False


class VersionedStaticFiles(StaticFiles):
    """Cache content-hashed asset URLs for a year; revalidate all others."""

    async def get_response(self, path: str, scope: Scope) -> Response:
        response = await super().get_response(path, scope)
        if (
            response.status_code == 200
            and isinstance(response, FileResponse)
            and path.endswith(_PRECOMPRESSED_SUFFIXES)
            and _accepts_gzip(scope)
        ):
            file_path = Path(response.path)
            stat = file_path.stat()
            body = _gzipped((str(file_path), stat.st_mtime_ns), file_path.read_bytes())
            headers = {
                key: value
                for key, value in response.headers.items()
                if key.lower() not in {"content-length", "content-type"}
            }
            headers["Content-Encoding"] = "gzip"
            headers["Vary"] = "Accept-Encoding"
            response = Response(body, media_type=response.media_type, headers=headers)
        if response.status_code in {200, 304}:
            query = scope.get("query_string", b"").decode("latin-1")
            current = _index_cache[3].get(path) if _index_cache is not None else None
            versioned = current is not None and f"v={current}" in query.split("&")
            response.headers["Cache-Control"] = _IMMUTABLE if versioned else "no-cache"
        return response


# Mount static assets directory if available
if static_dir.exists():
    app.mount("/static", VersionedStaticFiles(directory=static_dir), name="static")


def _precompress_static() -> None:
    """Compress the page and its text assets at startup, before the first visit asks."""
    try:
        body, etag, _versions = _versioned_index()
        _gzipped(("index", hash(etag)), body)
        for path in static_dir.rglob("*"):
            if path.is_file() and path.name.endswith(_PRECOMPRESSED_SUFFIXES):
                _gzipped((str(path.resolve()), path.stat().st_mtime_ns), path.read_bytes())
    except OSError:
        pass  # Requests compress on demand.


threading.Thread(target=_precompress_static, name="tweetnook-precompress", daemon=True).start()


def _serve_web_app(request: Request) -> Response:
    body, etag, _versions = _versioned_index()
    headers = {"Cache-Control": "no-cache", "ETag": etag, "Vary": "Accept-Encoding"}
    if etag in request.headers.get("if-none-match", ""):
        return Response(status_code=304, headers=headers)
    if "gzip" in request.headers.get("accept-encoding", ""):
        headers["Content-Encoding"] = "gzip"
        return HTMLResponse(_gzipped(("index", hash(etag)), body), headers=headers)
    return HTMLResponse(body, headers=headers)


@app.get("/", response_class=HTMLResponse, include_in_schema=False)
def read_root(request: Request, _auth: Annotated[bool, Depends(verify_credentials)]):
    return _serve_web_app(request)


@app.get("/post/{tweet_id}", response_class=HTMLResponse, include_in_schema=False)
def read_post(
    request: Request,
    tweet_id: Annotated[str, PathParameter(pattern=r"^\d+$")],
    _auth: Annotated[bool, Depends(verify_credentials)],
):
    return _serve_web_app(request)


@app.get("/post/{tweet_id}/quotes", response_class=HTMLResponse, include_in_schema=False)
def read_post_quotes(
    request: Request,
    tweet_id: Annotated[str, PathParameter(pattern=r"^\d+$")],
    _auth: Annotated[bool, Depends(verify_credentials)],
):
    return _serve_web_app(request)


class MediaFileResponse(FileResponse):
    # Each chunk is read on a worker thread; 64 KB chunks cost a hop per chunk of video.
    chunk_size = 1024 * 1024


@app.get(
    "/media/{media_path:path}",
    response_class=FileResponse,
    operation_id="getMedia",
    summary="Get an archived media file",
    tags=["Media"],
    responses={
        200: {
            "content": {"*/*": {"schema": {"type": "string", "format": "binary"}}},
            "description": "The whole file.",
        },
        206: {
            "content": {
                "*/*": {"schema": {"type": "string", "format": "binary"}},
                "multipart/byteranges": {"schema": {"type": "string", "format": "binary"}},
            },
            "headers": {"Content-Range": {"schema": {"type": "string"}}},
            "description": "The byte range a `Range` header asked for, as video players do; "
            "several ranges come as multipart/byteranges.",
        },
        400: {
            "content": {"text/plain": {"schema": {"type": "string"}}},
            "description": "Malformed or unsupported `Range` header.",
        },
        416: {
            "content": {"text/plain": {"schema": {"type": "string"}}},
            "headers": {
                "Content-Range": {
                    "description": "`bytes */` and the file's size.",
                    "schema": {"type": "string"},
                }
            },
            "description": "The `Range` header asks for bytes outside the file.",
        },
        **errors(401, 404),
    },
)
async def read_media(
    media_path: Annotated[
        str, PathParameter(description="A media item's `download.path` without `/media/`.")
    ],
    _auth: Annotated[bool, Depends(verify_api_credentials)],
    _range: Annotated[
        str | None, Header(alias="Range", description="Byte ranges such as `bytes=0-1023`.")
    ] = None,
):
    """A file a payload names by `download.path` or a link card's `image`."""
    # Never follows a path outside the media directory.
    paths = server_state.get("paths")
    if paths is None:
        raise HTTPException(status_code=404, detail="Media file not found")

    root = _resolved_media_root(paths.media_dir)
    # realpath follows symlinks, so a link out of the media directory fails the check.
    target = os.path.realpath(os.path.join(root, media_path))
    if not target.startswith(root + os.sep):
        raise HTTPException(status_code=404, detail="Media file not found")
    try:
        stat = os.stat(target)
    except OSError:
        stat = None
    if stat is None or not S_ISREG(stat.st_mode):
        raise HTTPException(status_code=404, detail="Media file not found")
    # Downloaded media keeps its path for life. Without immutable, Safari and Firefox
    # revalidate every image on reload. Passing the stat saves FileResponse a second one.
    return MediaFileResponse(
        target, stat_result=stat, headers={"Cache-Control": "private, max-age=2592000, immutable"}
    )


_media_root: tuple[Path, str] | None = None


def _resolved_media_root(media_dir: Path) -> str:
    """Resolve the media directory once per configured path, not once per request."""
    global _media_root
    cached = _media_root
    if cached is None or cached[0] != media_dir:
        cached = _media_root = (media_dir, os.path.realpath(media_dir))
    return cached[1]


# Uvicorn's exit status when the server never started, such as a port already in use.
STARTUP_FAILURE = 3


class StreamClosingServer(uvicorn.Server):
    """Uvicorn's server, ending the event stream when shutdown begins.

    Uvicorn waits for open responses to finish before it runs the lifespan shutdown, and a
    browser's event stream never finishes on its own. Left open, it would hold every
    stop for the graceful-shutdown timeout, then be cancelled with a traceback logged as an
    error.
    """

    async def shutdown(self, sockets=None) -> None:
        if stream := server_state.get("event_stream"):
            with suppress(Exception):
                await stream.close()
        await super().shutdown(sockets)


def serve(app: ASGIApp, **options: Any) -> None:
    """``uvicorn.run`` for one process, with the stream-closing server."""
    server = StreamClosingServer(uvicorn.Config(app, **options))
    with suppress(KeyboardInterrupt):
        server.run()
    if not server.started:
        sys.exit(STARTUP_FAILURE)


def run_server(
    config: AppConfig | None,
    paths: XDGPaths,
    host: str,
    port: int,
    password_hash: str | None,
) -> None:
    from tweetnook.core.process_identity import process_identity
    from tweetnook.web.server_log import server_logging_config

    host = normalize_listener_host(host)
    upgrade_config(paths)
    server_state["config"] = config
    server_state["paths"] = paths
    server_state["password_hash"] = password_hash
    server_state["app_password_hash"] = config.web.app_password_hash if config else None
    server_state["read_only_app_password_hash"] = (
        config.web.read_only_app_password_hash if config else None
    )
    watch_saved_password(paths)
    identity = process_identity(os.getpid())
    if identity is None:
        raise RuntimeError("Cannot read the Web server's process identity.")
    record_web_process(paths.data_dir, identity, port)
    try:
        serve(
            app,
            host=host,
            port=port,
            log_level="info",
            log_config=server_logging_config(paths.server_log_file),
            # Any other response still open can't hold up the lifespan shutdown, which
            # then stops the worker (up to another 70 seconds).
            timeout_graceful_shutdown=5,
        )
    finally:
        with suppress(OSError):
            forget_web_process(paths.data_dir, identity)
