"""The public API's OpenAPI document and its reference page, both behind the login."""

import html

from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse, Response

from tweetnook.web.deps import API_V1, verify_api_credentials, verify_credentials
from tweetnook.web.responses import json_response

OPENAPI_PATH = f"{API_V1}/openapi.json"
DOCS_PATH = "/api/docs"

API_DESCRIPTION = """\
The archive's own API: the web app uses these same endpoints.

**Authentication.** Programs send the app password, made in Settings > Access or with
`tweetnook web app-password`, as `Authorization: Bearer tn_...`. The web password is the
browser's login and isn't accepted here; the session cookie the web app gets when it opens
is. A server without a web password needs neither.

**Stability.** `/api/v1` changes only by adding endpoints, optional parameters and response
fields, so ignore fields you don't know. Anything else waits for `/api/v2`. A parameter may
accept new values. A response value given as an `enum` never gains one; a value described as
open (a collection `name`, an availability `state`, an error `code`) can, and its description
says how to treat an unknown one. Outside the promise are a post's `display` hints and three
things that are X's own data, passed on as captured: `raw_json` from `/raw`, an Article's
`content_state`, and the `entities` of Community Note versions.

**Errors** carry `{"detail": {"code", "message"}}`. A request that doesn't match this
reference answers 422 with code `invalid_request` and lists each problem in `errors`. Until
Setup is complete, archive endpoints answer 409 with code `setup_required`; while the archive
opens, 503 with code `archive_not_ready`. An unexpected server failure answers 500 with code
`internal_error`.

**Media.** A media item's `download.path` and a link card's `image` are `/media/...` paths
on this server; fetch them with the same credentials.

**From a browser** the API serves only its own pages: another site's scripts can't call it.
Call it from a server, a script or an app.
"""

OPENAPI_TAGS = [
    {"name": "Posts", "description": "Saved posts and the posts around them."},
    {"name": "Tags", "description": "The archive's tags."},
    {"name": "Authors", "description": "Authors of saved posts."},
    {"name": "Media", "description": "Archived images and videos."},
    {"name": "Archive", "description": "The server's version and when archiving began."},
    {
        "name": "Status",
        "description": "The archive, the running job, the queue and the schedule, polled or "
        "followed as events.",
    },
    {"name": "Jobs", "description": "Sync, enrichment and the other jobs the CLI can run."},
    {"name": "Runs", "description": "Job runs: their results and logs, and stopping one."},
]

router = APIRouter(include_in_schema=False)

# favicon.svg as ASCII art, under the reference's title. Braces mark the arch, the icon's
# accent-coloured path.
_LOGO = r'''
   .88888
 d88888888b.
d88888888888888888888.
8888    "88888888888888.
8888      """""""""88888
8888                8888
8888    {88888888}    8888
8888  {.8888888888.}  8888
8888  {d888P}  {88888}  8888
8888  {8888}    {8888}  8888
8888   {""}      {""}  d888P
8888       888....88888
8888      88888888888P
Y88P       "88888888"
'''.strip("\n")

_LOGO_HTML = html.escape(_LOGO).replace("{", '<span class="is-accent">').replace("}", "</span>")

_LOGO_BLOCK = (
    '<pre slot="overview" class="api-docs-logo" role="img" aria-label="TweetNook">'
    f"{_LOGO_HTML}</pre>"
)

# The app's XDS icons: arrow-left for Back, and the sun and moon from archive-icons.js.
_BACK_ICON = '<path d="m12.41 6-5 5H20v2H7.41l5 5L11 19.41 3.59 12 11 4.59z" />'
_SUN_ICON = (
    '<path d="M13 23h-2v-3h2zm-5.95-4.64L4.93 20.5 3.5 19.07l2.13-2.12zm13.44.71-1.42 1.42-2.12'
    '-2.13 1.41-1.41z"/><path d="M12 6a6 6 0 1 1 0 12 6 6 0 0 1 0-12m0 2a4 4 0 1 0 0 8 4 4 0 0 0 '
    '0-8"/><path d="M4 13H1v-2h3zm19 0h-3v-2h3zM7.05 5.64 5.64 7.05 3.5 4.93 4.93 3.5zm13.44-.71'
    '-2.13 2.12-1.41-1.41 2.12-2.13zM13 4h-2V1h2z"/>'
)
_MOON_ICON = (
    '<path d="M3 12a10 10 0 0 0 19.17 4H22a10 10 0 0 1-9.17-14A10 10 0 0 0 3 12m7-6q0-.73.09'
    '-1.45a8 8 0 1 0 8.66 13A12 12 0 0 1 10 6"/>'
)


def _icon(paths: str, extra_class: str = "") -> str:
    class_attr = f' class="{extra_class}"' if extra_class else ""
    return (
        f'<svg{class_attr} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" '
        f'height="24" fill="currentColor" aria-hidden="true" focusable="false">{paths}</svg>'
    )


_BACK = (
    '<a class="nook-icon-button is-lg" href="/" aria-label="Back to archive" '
    f'title="Back to archive">{_icon(_BACK_ICON)}</a>'
)
# api-docs.js labels it once the page knows which classic theme it shows.
_SCHEME_TOGGLE = (
    '<button type="button" class="nook-icon-button is-lg api-docs-scheme">'
    f"{_icon(_MOON_ICON, 'api-docs-moon')}{_icon(_SUN_ICON, 'api-docs-sun')}</button>"
)

# RapiDoc's own header would offer loading another spec; the page's header has the app's
# look instead. color-scheme="auto" follows the color-scheme themes.js sets on <html>, and
# css-file copies the XDS icon overrides into RapiDoc's shadow root. The spec lists no
# servers, so the server picker would only show this page's origin, which Try uses anyway.
_PAGE = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>TweetNook API</title>
    <link rel="icon" type="image/svg+xml" href="/static/favicon.svg">
    <link rel="stylesheet" href="/static/css/styles.css">
    <link rel="stylesheet" href="/static/css/controls.css">
    <link rel="stylesheet" href="/static/css/api-docs.css">
    <link rel="stylesheet" href="/static/css/api-docs-rapidoc.css">
    <script src="/static/js/themes.js"></script>
    <script src="/static/js/api-docs.js"></script>
    <script type="module" src="/static/vendor/rapidoc/rapidoc-min.js"></script>
</head>
<body class="api-docs">
    <header class="api-docs-header">
        {_BACK}
        <h1>API reference</h1>
        {_SCHEME_TOGGLE}
    </header>
    <rapi-doc
        spec-url="{OPENAPI_PATH}"
        render-style="read"
        color-scheme="auto"
        show-header="false"
        css-file="api-docs-rapidoc.css"
        allow-server-selection="false"
        allow-spec-url-load="false"
        allow-spec-file-load="false"
        allow-spec-file-download="true"
    >
        {_LOGO_BLOCK}
    </rapi-doc>
</body>
</html>
"""


@router.get(OPENAPI_PATH, dependencies=[Depends(verify_api_credentials)])
def openapi_document(request: Request) -> Response:
    """The OpenAPI document of ``/api/v1`` and ``/media``; FastAPI caches it once built."""
    return json_response(request.app.openapi())


# A page, so the browser's login applies: opening it logs in and issues the session cookie.
@router.get(DOCS_PATH, response_class=HTMLResponse, dependencies=[Depends(verify_credentials)])
def api_reference() -> HTMLResponse:
    # RapiDoc's requests are same-origin, so its "Try" carries the session cookie.
    return HTMLResponse(_PAGE, headers={"Cache-Control": "no-cache"})
