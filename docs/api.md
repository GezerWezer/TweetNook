# API

Your TweetNook server has an HTTP API for scripts and apps. It's the same API the web app uses, so a program can list and search your posts, open conversations, fetch media, edit tags and start jobs.

## The reference

Open `/api/docs` on your server, such as `http://localhost:8000/api/docs`, and log in. The page lists every endpoint with its parameters and the shape of its response, and **Try** sends a real request. The moon or sun button in its header switches it between Classic Light and Classic Dark.

The same description is machine-readable at `/api/v1/openapi.json`, in the OpenAPI format that client generators read. A copy for the current release is in this repository as [openapi-v1.json](openapi-v1.json).

## Logging in

Programs log in with the app password, not your web password. Make one in Settings > Access, or run `tweetnook web app-password` on the server. It starts with `tn_` and is shown once; if you lose it, make a new one, which disconnects every program using the old one. Send it as a bearer token:

```bash
curl -H "Authorization: Bearer tn_..." "http://localhost:8000/api/v1/tweets?limit=5"
```

Making a new app password leaves your web password and your browsers signed in, and changing the web password leaves the app password working. A server without a web password needs nothing, and doesn't check the app password either.

Your web password doesn't work here: it's the browser's login. A browser that has opened TweetNook carries its session cookie, so the API answers it too, which is how the web app and the reference's **Try** work.

Keep both passwords out of scripts you share. Anyone with either can read and change your archive. The app password can't change the web password, make a new app password or sign browsers out; those need the web password.

## Reading posts

`GET /api/v1/tweets` lists posts, newest first. `q` takes a search in the same language as the search box (see [Search](search.md)), and `collection` narrows it to `likes`, `bookmarks` or `tweets`.

```bash
curl -H "Authorization: Bearer tn_..." "http://localhost:8000/api/v1/tweets?collection=likes&q=coffee%20has:image&limit=20"
```

Every list pages the same way: posts, quotes, tags and runs. `limit` sets the page size. To read every page, leave `cursor` out of the first request, then pass each response's `next_cursor`, keeping the search and order the same. You can change `limit` between pages. Stop when `next_cursor` is null. A cursor from the post list belongs to its search: sent with a different `q`, `collection`, `sort` or `random_seed`, it answers 400. On a list in like order, `cursor_expired` (409) means the order changed while you paged, so start again from the first page. The first page of posts or quotes counts the whole list in `total`. On later pages `total` is null, and so is it for a text search, where `GET /api/v1/tweets/count` with the same `q` and `collection` counts the matches.

| Endpoint | Returns |
| --- | --- |
| `GET /api/v1/tweets/{id}` | One post, as it appears in a list. |
| `GET /api/v1/tweets/{id}/thread` | The post with the posts above it and the replies below it. |
| `GET /api/v1/tweets/{id}/quotes` | Saved posts that quote it. |
| `GET /api/v1/tweets/{id}/history` | Whether it's still on X, when that was checked, and what was recorded about it. Read each event's `type` and `via`; `event` and `source` are the same in words. |
| `GET /api/v1/tags` | Tags in use, most-used first; `q` narrows them. |
| `GET /api/v1/authors?q=` | Authors of saved posts whose handle or name contains `q`. With `username=` instead, the author with exactly that handle. |
| `GET /api/v1/authors/{user_id}` | An author, with each version of their profile (bio, follower counts) your archive captured. |

Every post has the same fields wherever it appears: its text, author, links, media, counts, the post it quotes, its tags and every collection it's saved in, whichever list it came from. The reference describes each field.

Times are ISO 8601 in UTC to the second, such as `2026-05-01T12:30:00Z`. Run and step times also carry milliseconds.

## Media

A media item's `download.path`, such as `/api/v1/tweets/1234/media/3_5678`, is its archived file on this server: the post's ID and the item's `media_key`. A video's poster is at `download.thumbnail_path`, the same path followed by `/poster`, and a link card's `image` takes the same form. Each is null until the file is downloaded. Fetch them with the same login; the response's `Content-Type` says what the file is. Videos support byte ranges, so players can seek. `url` is the original address on X, which may no longer work.

```bash
curl -H "Authorization: Bearer tn_..." -o photo.jpg "http://localhost:8000/api/v1/tweets/1234/media/3_5678"
```

## Changing things

Some endpoints change your archive: hiding a post (`PUT /api/v1/tweets/{id}/hidden`), setting its tags (`PUT /api/v1/tweets/{id}/tags`), deleting or merging tags, and starting jobs (`POST /api/v1/jobs/{key}/run`). They do the same as the matching buttons in the web app. A post ID the archive holds nothing about (no saved copy, and no saved post quoting or replying to it) answers 404 here and from its `/history` and `/notes`.

A change answers with what it changed: hiding returns `{"hidden": true}`, setting tags returns the post's saved `tags`, and merging returns the remaining tag with its new count. Deleting a post's tags or a tag, or removing a queued job, answers 204 with no body; un-hiding a post (`DELETE /api/v1/tweets/{id}/hidden`) returns `{"hidden": false}`.

## Following jobs

`GET /api/v1/status` reports the archive, the running job with its steps or the job that finished last, the queue and the next scheduled sync. To follow changes instead of polling, `GET /api/v1/events` streams server-sent events: a `status` event with the same JSON when you connect and after each change, and a `heartbeat` event after 15 quiet seconds. Ignore events with other names.

Each time a job runs is a run. A run's `state` is `queued`, `running`, `succeeded`, `failed`, `stopped` or `interrupted` (the job ended without saying how it went, such as when its process was killed), and its times are ISO 8601 in UTC. `POST /api/v1/jobs/{key}/run` starts a job and answers `{"run": ..., "queue": null}`, or `{"run": null, "queue": ...}` with its place in the queue when another job is running. A waiting job has one shape everywhere it appears (a job's `queue`, the status `queue`, a run request's answer): its `run_id` (null until submitted), `job`, `origin`, `position` in line, `queued_at`, `retry_at` for a deferred run, and whether it is `removable`. `GET /api/v1/jobs` lists jobs that can run without a staged upload, with each one's last run summary and the options it accepts (each option's `kind` says what value it takes, and `defaults` what it is when left out), and `GET /api/v1/runs` lists past runs, newest first: pass each response's `next_cursor` as `cursor` for the next page. `GET /api/v1/runs/{run_id}` works as soon as the job is queued and returns its steps once it starts. Removing a queued job leaves no history. `POST /api/v1/runs/{run_id}/stop` asks a running job to stop. A run's `summary` and its steps' titles and text are for people to read; their wording can change.

```bash
curl -N -H "Authorization: Bearer tn_..." "http://localhost:8000/api/v1/events"
```

## Errors

Every error the API reports has the same shape:

```json
{"detail": {"code": "not_found", "message": "Tweet not found"}}
```

`code` is stable, and `message` is for people: branch on the code, never the message. The reference lists the codes each response can carry. The ones a client most often needs:

- `setup_required` (409): Setup isn't complete. `archive_not_ready` (503): the server is still opening the archive, so try again shortly.
- `invalid_query`, `invalid_cursor` and `invalid_sort` (400): a search with a mistake in it, a cursor this list didn't issue, or like order outside Likes.
- `cursor_expired` (409): like order changed while you paged, so start the list again.
- `already_running`, `already_queued` and `server_stopping` (409) when starting a job; `not_queued` when removing one from the queue; `not_running`, `not_stoppable` and `stop_failed` when stopping a run.
- `invalid_request` (422): a parameter or body doesn't match the reference, and `detail.errors` lists each problem. `invalid_options` (422): a job refused its options, and `detail.errors` names each one at `body.options.<name>`.
- `unauthorized` (401), `not_found` (404), `unavailable` and `start_failed` (503), and `internal_error` (500) for an unexpected failure.

New codes may appear in later releases; treat one you don't know by its HTTP status.

## What stays the same

Endpoints under `/api/v1` change only by adding things: new endpoints, new optional parameters and new fields. A program that ignores fields it doesn't know keeps working across updates. Changes that would break it wait for a new version at `/api/v2`.

A parameter's list of accepted values can grow, such as a new sort order or job. Value lists in responses come in two kinds, and the reference says which each is. A list the reference gives as a fixed set (`enum`), such as a card's `type`, never grows: a card of a new type is left out instead. A list described as open, such as a collection's `name`, an availability `state` or an error `code`, can gain values, so handle one you don't know as the field's description says.

Three things are X's own data, passed on as TweetNook saved them, and can change shape: the `raw_json` from `/raw`, an Article's `content_state`, and the `entities` in Community Note versions. A post's `display` block is how the web app lays the post out, and its keys can change in any release; use `placeholder` to tell whether the archive holds a copy of the post.

Other routes under `/api/` belong to the web app's Setup, Jobs and Settings screens. They aren't in the reference and may change in any release.

## Calling it from a web page

The server answers only its own pages' scripts, so a script on another website can't call it from a visitor's browser. Call the API from a server, a script or an app instead.
