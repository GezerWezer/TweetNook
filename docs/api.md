# API

TweetNook exposes a versioned HTTP API at `/api/v1` for scripts and apps to search and read posts, conversations, media, captions, OCR text, authors, tags, and job status, and to hide posts or edit per-post tags and descriptions.

## Interactive reference

Open `/api/docs` on your server (for example, `http://localhost:8000/api/docs`) and sign in for the full reference: every endpoint, parameter, response schema, pagination rule, and error code, plus a **Try** button to send live requests using your browser session. You can also browse the [hosted API reference](https://gezerwezer.github.io/TweetNook/api/docs/) for the latest release.

The machine-readable OpenAPI 3.1 schema is served at `/api/v1/openapi.json`, and a snapshot for the current release is in this repository at [openapi-v1.json](openapi-v1.json).

## Logging in

API clients authenticate with an **app password** sent as a bearer token:

- **Read-only:** Browse posts, media, captions, authors, tags, and job status. Created under **Settings → Add-ons → Agent search**, or on the server with `tweetnook web app-password --read-only`.
- **Read-and-edit:** Everything above, plus hiding posts and editing per-post tags and descriptions. Created under **Settings → Add-ons → Agent tagging**, or on the server with `tweetnook web app-password`.

Regenerate either password on its **Settings → Add-ons** page, or revoke one from the server with `tweetnook web app-password --revoke` (add `--read-only` for the reader). Regenerating or revoking disconnects clients using that password without affecting the other app password or browser sessions. Changing your web password leaves both app passwords working.

> [!WARNING]
> If no web password is set, the server allows unauthenticated read and write access to anyone who can reach it. App-password permissions apply only when browser sign-in is turned on under **Settings → Access**. Keep credentials private and use HTTPS or a trusted network.

## Examples

Search posts with TweetNook's [search syntax](search.md):

```bash
curl -H "Authorization: Bearer tn_..." \
  "http://localhost:8000/api/v1/tweets?collection=likes&q=coffee%20has:image&limit=20"
```

Download an archived media file (using the `download.path` returned on a post):

```bash
curl -H "Authorization: Bearer tn_..." \
  -o photo.jpg "http://localhost:8000/api/v1/tweets/1234/media/3_5678"
```

Replace a post's tags (requires the read-and-edit app password):

```bash
curl -X PUT -H "Authorization: Bearer tn_..." -H "Content-Type: application/json" \
  -d '{"tags": ["travel", "coffee"]}' \
  "http://localhost:8000/api/v1/tweets/1234/tags"
```

Stream live job and archive status over Server-Sent Events:

```bash
curl -N -H "Authorization: Bearer tn_..." "http://localhost:8000/api/v1/events"
```

## Stability and scope

- **Additive versioning:** `/api/v1` only adds endpoints, optional parameters, and response fields, so ignore unknown fields in responses. Breaking changes wait for `/api/v2`. Full compatibility notes and error codes are documented in `/api/docs`.
- **Internal routes:** Routes outside `/api/v1` belong to the web app (setup, settings, job controls, raw payloads, logs) and reject app passwords, aside from the internal routes used by the [tagging MCP server](ai-agents.md).
- **Browser access:** Browser writes must come from the TweetNook server's own origin, and CORS is not enabled for cross-origin reads. Call the API from a backend, script, or native app, and keep app passwords out of frontend browser code.
