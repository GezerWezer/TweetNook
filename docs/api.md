# API

Your TweetNook server has an HTTP API for scripts and apps. It's the same API the web app uses, so a program can list and search your posts, open conversations, fetch media, edit tags and monitor jobs.

## The reference

Open `/api/docs` on your server, such as `http://localhost:8000/api/docs`, and log in. The page lists every endpoint with its parameters and the shape of its response, and **Try** sends a real request. The moon or sun button in its header switches it between Classic Light and Classic Dark.

The same description is machine-readable at `/api/v1/openapi.json`, in the OpenAPI format that client generators read. A copy for the current release is in this repository as [openapi-v1.json](openapi-v1.json).

## Logging in

In Settings > Access choose **Read only** to browse and monitor jobs or **Read and edit** to also change tags, descriptions and visibility on individual posts. Each has its own app password. Generate one and copy it while it's shown. On the server, run `tweetnook web app-password --read-only` for a reader or `tweetnook web app-password` for an editor.

Send that password as a bearer token.

```bash
curl -H "Authorization: Bearer tn_..." "http://localhost:8000/api/v1/tweets?limit=5"
```

Regenerate or revoke either password in Access. From the command line use `tweetnook web app-password --revoke` and add `--read-only` to revoke the reader instead. All programs using that password lose access. The other app password and browser sessions keep working. Changing the web password leaves both app passwords working.

A browser signs in with the web password and calls the API with its session cookie. The interactive reference uses the same session. **Without a web password, the server allows anyone who can reach it to read and change the archive.** App password permissions apply only when the web password is set. Keep credentials private and use a trusted connection.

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

A media item's `download.path`, such as `/media/1234/photo.jpg`, is the archived file on this server, as is a link card's `image`. Fetch it with the same login; these paths are part of the stable API. Videos support byte ranges, so players can seek. `url` is the original address on X, which may no longer work.

```bash
curl -H "Authorization: Bearer tn_..." -O "http://localhost:8000/media/1234/photo.jpg"
```

## Changing things

`PUT /api/v1/tweets/{id}/hidden` hides a post from ordinary searches, and `DELETE` on the same path shows it again. Both return the new `hidden` value. A hidden post is still accessible by ID.

`PUT /api/v1/tweets/{id}/tags` replaces the post's entire list of tags and returns the saved annotation. Send `{"tags":["travel"]}` to keep the existing description, or include `description` to change it. An empty string or null clears the description. The last write wins, so a stale list can overwrite another edit. `DELETE` on this path removes both tags and description and returns 204. An unknown post ID returns 404 for edits, history and notes.

## Following jobs

`GET /api/v1/status` reports the archive, the running job with its steps or the job that finished last, the queue and the next scheduled sync. To follow changes instead of polling, `GET /api/v1/events` streams server-sent events: a `status` event with the same JSON when you connect and after each change, and a `heartbeat` event after 15 quiet seconds. Ignore events with other names.

`GET /api/v1/runs` lists retained runs newest first. Filter by a run's `job` key or pass `next_cursor` as `cursor` for the next page. `GET /api/v1/runs/{run_id}` includes steps and issues. Queued runs are visible by ID while waiting, but removal, launch failure or a restart can leave no history. Start and manage jobs in the web app or CLI.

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
- `read_only` (403) means a write needs the editing credential. `cross_origin` (403) means a browser write came from a different origin.
- `invalid_request` (422) means a parameter or body doesn't match the reference. `detail.errors` lists each problem.
- `unauthorized` (401), `not_found` (404), `unavailable` (503), and `internal_error` (500) for an unexpected failure.

New codes may appear in later releases; treat one you don't know by its HTTP status.

## What stays the same

Endpoints under `/api/v1` change only by adding things: new endpoints, new optional parameters and new fields. A program that ignores fields it doesn't know keeps working across updates. Changes that would break it wait for a new version at `/api/v2`.

A parameter's list of accepted values can grow, such as a new sort order or job. Value lists in responses come in two kinds, and the reference says which each is. A list the reference gives as a fixed set (`enum`), such as a card's `type`, never grows: a card of a new type is left out instead. A list described as open, such as a collection's `name`, an availability `state` or an error `code`, can gain values, so handle one you don't know as the field's description says.

An Article's `content_state` and the `entities` in Community Note versions are X data and can change shape. A post's `display` block holds optional web layout hints outside the stability promise. Use `placeholder` to tell whether the archive holds a copy.

Other routes under `/api/` belong to the web app. App passwords cannot use them. This includes raw payloads, job controls, global tag changes, settings and logs.

## Calling it from a web page

Browser writes must come from the server's own origin. For integrations on other sites, make requests from your backend and keep app passwords out of browser code.
