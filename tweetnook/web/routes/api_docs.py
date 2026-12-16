"""The public API's OpenAPI document and its reference page, both behind the login."""

import html

from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse, Response

from tweetnook.web.deps import API_V1, verify_api_credentials, verify_credentials
from tweetnook.web.responses import json_response

OPENAPI_PATH = f"{API_V1}/openapi.json"
DOCS_PATH = "/api/docs"

API_DESCRIPTION = """\
HTTP API for reading, searching, and annotating your TweetNook archive.

## Authentication

Create an app password in **Settings > Add-ons**: the read-only one in Agent search via MCP, the
read-and-edit one in Agent tagging. Or create one from the server CLI:

```bash
tweetnook web app-password --read-only   # Browse posts, media, authors, tags, and jobs
tweetnook web app-password               # Also hide posts and edit per-post tags
```

Send the token as a bearer credential on every request:

```bash
curl -H "Authorization: Bearer tn_..." "http://localhost:8000/api/v1/tweets?limit=5"
```

Browser requests, including the **Try** button on this page, authenticate with your session cookie.
You do not need to enter a token below unless you want to test an app password. If no web password
is configured, the server allows unauthenticated access to anyone who can reach it.

## Pagination and timestamps

List endpoints (posts, quotes, tags, and job runs) use cursor pagination. Omit `cursor` on the
first request, then pass each response's `next_cursor` until it is `null`. Keep query, collection,
sort order, random seed, and filters unchanged between pages; `limit` may vary from page to page.

Reads reflect the live archive, so counts and page boundaries can shift while a job runs. Page
while the archive is idle for a consistent export. When paging in like order (`liked_latest` or
`liked_earliest`), a `409` with code `cursor_expired` means the order changed mid-traversal and you
should restart from the first page.

To sync newly archived posts incrementally, track the newest `added_at` across each post's
`collections` and request `GET /api/v1/tweets?q=added_since:<time>&sort=added_earliest`. Because
`added_since:` is inclusive to the second, expect the boundary post to reappear.

All timestamps use ISO 8601 UTC (`2026-05-01T12:30:00Z`). Job run and step timestamps include
milliseconds.

## Media and avatars

Archived photos, videos, video posters, and link-card images are served from paths returned on each
post (`media[].download.path`, `media[].download.thumbnail_path`, and `card.image`) in the form
`/api/v1/tweets/{tweet_id}/media/{media_key}`. Fetch them with the same credentials.

Media endpoints support HTTP `Range` requests (`206 Partial Content`) for video seeking. Malformed
(`400`) and unsatisfiable (`416`) range errors return `text/plain` instead of JSON.

## Errors

Except for plain-text media range errors (`400` and `416`), every error uses this JSON envelope:

```json
{"detail": {"code": "not_found", "message": "Tweet not found"}}
```

Match errors on `detail.code`; `detail.message` is for human display and may change wording.
Validation failures (`422`, code `invalid_request`) also include `detail.errors` listing each
invalid parameter or body field.

| Status | Codes | Meaning |
| --- | --- | --- |
| `400` | `invalid_query`, `invalid_cursor`, `invalid_sort` | Bad query, cursor, or sort |
| `401` | `unauthorized` | Missing or invalid app password or browser session cookie |
| `403` | `read_only`, `cross_origin` | Write on read-only token, or cross-origin browser write |
| `404` | `not_found` | Unknown post, author, job, run, or undownloaded media file |
| `409` | `setup_required`, `cursor_expired` | Setup incomplete, or Likes order changed mid-page |
| `422` | `invalid_request` | Request parameters or body failed validation (`detail.errors`) |
| `500` | `internal_error` | Unexpected server failure (check the server log) |
| `503` | `archive_not_ready` | Archive is still opening or initializing; retry shortly |

New error codes may be added in later releases. Handle unrecognized codes using their HTTP status.

## Versioning and compatibility

`/api/v1` changes only by adding endpoints, optional parameters, and response fields, so ignore
unknown fields in responses. Breaking changes wait for `/api/v2`.

Parameters may accept additional values over time. Response enums are fixed, including card types
(unsupported cards leave `card` as `null`). Open string fields such as history event types or error
codes may gain new values; treat unknown values as unspecified unless a field documents a fallback.

Three fields are outside the stability contract and may change shape between releases: `display`
(web layout hints on posts), `article.content_state`, and `entities` on Community Note versions.

Routes outside `/api/v1` belong to the web app (Setup, settings, job controls, raw payloads, and
logs) and reject app passwords.

## Browser access

Browser writes must come from the same origin as the TweetNook server, and CORS is not enabled for
cross-origin browser reads. Call the API from a backend server, script, or native app, and keep app
passwords out of browser code.
"""

OPENAPI_TAGS = [
    {
        "name": "Posts",
        "description": "Search, list, count, and look up archived posts, inspect conversations, "
        "quotes, availability history, Community Notes, and text read from media, and edit "
        "per-post visibility or tags.",
    },
    {
        "name": "Tags",
        "description": "Browse and filter tags currently assigned across the archive.",
    },
    {
        "name": "Authors",
        "description": "Search archived authors, inspect captured profile history, and fetch "
        "cached avatars.",
    },
    {
        "name": "Media",
        "description": "Download archived photos, videos, video posters, and link-card images "
        "with HTTP byte-range support.",
    },
    {
        "name": "Status",
        "description": "Check archive readiness, active or recent jobs, the job queue, and sync "
        "schedule by polling or over Server-Sent Events.",
    },
    {
        "name": "Runs",
        "description": "Inspect retained job run history, step-by-step progress, and reported "
        "issues. Start and manage jobs from the web app or CLI.",
    },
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
