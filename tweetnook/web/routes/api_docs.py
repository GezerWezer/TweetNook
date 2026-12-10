"""The public API's OpenAPI document and its reference page, both behind the login."""

from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse, Response

from tweetnook.web.deps import API_V1, verify_credentials
from tweetnook.web.responses import json_response

OPENAPI_PATH = f"{API_V1}/openapi.json"
DOCS_PATH = "/api/docs"

API_DESCRIPTION = """\
The archive's own API: the web app uses these same endpoints.

**Authentication.** Send the web password with HTTP Basic authentication (any user name),
or the session cookie the web app sets once you log in. A server without a password needs
neither.

**Stability.** `/api/v1` changes only by adding endpoints, optional parameters and response
fields, so ignore fields you don't know. Anything else waits for `/api/v2`. Three things are
X's own data, passed on as captured and outside that promise: `raw_json` from `/raw`, an
Article's `content_state`, and the `entities` of Community Note versions.

**Errors** carry `{"detail": {"code", "message"}}`. A request that doesn't match this
reference answers 422 with code `invalid_request` and lists each problem in `errors`. Until
Setup is complete, archive endpoints answer 409 with code `setup_required`; while the archive
opens, 503 with code `archive_not_ready`. An unexpected server failure answers 500 with code
`internal_error`.

**Media.** A media item's `download.local_path` (`media/...`) is fetched at `/` plus that
path.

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
    {"name": "Activity", "description": "Job runs: their results and logs, and stopping one."},
]

router = APIRouter(include_in_schema=False, dependencies=[Depends(verify_credentials)])

_PAGE = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>TweetNook API</title>
    <link rel="icon" type="image/svg+xml" href="/static/favicon.svg">
    <link rel="stylesheet" href="/static/vendor/swagger-ui/swagger-ui.css">
</head>
<body>
    <div id="swagger-ui"></div>
    <script src="/static/vendor/swagger-ui/swagger-ui-bundle.js"></script>
    <script>
        SwaggerUIBundle({{
            url: '{OPENAPI_PATH}',
            dom_id: '#swagger-ui',
            deepLinking: true,
            defaultModelsExpandDepth: 0,
        }});
    </script>
</body>
</html>
"""


@router.get(OPENAPI_PATH)
def openapi_document(request: Request) -> Response:
    """The OpenAPI document of ``/api/v1`` and ``/media``; FastAPI caches it once built."""
    return json_response(request.app.openapi())


@router.get(DOCS_PATH, response_class=HTMLResponse)
def api_reference() -> HTMLResponse:
    # Swagger UI's requests are same-origin, so its "Try it out" carries the session cookie.
    return HTMLResponse(_PAGE, headers={"Cache-Control": "no-cache"})
