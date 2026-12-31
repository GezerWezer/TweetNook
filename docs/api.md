# API

Your TweetNook server has an HTTP API for scripts and apps. It's the same API the web app uses, so a program can list and search your posts, open conversations, fetch media, edit tags and monitor jobs.

## The reference

Open `/api/docs` on your server, such as `http://localhost:8000/api/docs`, and log in. The page lists every endpoint with its parameters and the shape of its response, and **Try** sends a real request. The moon or sun button in its header switches it between Classic Light and Classic Dark.

The same description is machine-readable at `/api/v1/openapi.json`, in the OpenAPI format that client generators read. A copy for the current release is in this repository as [openapi-v1.json](openapi-v1.json).

## Logging in

There are two app passwords: **read only** to browse and monitor jobs, and **read and edit** to also change tags, descriptions and visibility on individual posts. Each is set up with the AI agent connection that uses it, under Settings > Add-ons: the read-only one in **Agent search** and the read-and-edit one in **Agent tagging**. Setting up either one makes its password, and from then on its page has a button to copy it. On the server, run `tweetnook web app-password --read-only` for a reader or `tweetnook web app-password` for an editor.

Send that password as a bearer token.

```bash
curl -H "Authorization: Bearer tn_..." "http://localhost:8000/api/v1/tweets?limit=5"
```

Regenerate either password on the same Add-ons page. To turn one off, run `tweetnook web app-password --revoke`, adding `--read-only` for the reader; opening that add-on again makes a new one. All programs using that password lose access. The other app password and browser sessions keep working. Changing the web password leaves both app passwords working.

A browser signs in with the web password and calls the API with its session cookie. The interactive reference uses the same session. **Without a web password, the server allows anyone who can reach it to read and change the archive.** App password permissions apply only when the web password is set. Keep credentials private and use a trusted connection.

## Reading posts

`GET /api/v1/tweets` lists posts, newest first. `q` takes a search in the same language as the search box (see [Search](search.md)), and `collection` narrows it to `likes`, `bookmarks` or `tweets`.

```bash
curl -H "Authorization: Bearer tn_..." "http://localhost:8000/api/v1/tweets?collection=likes&q=coffee%20has:image&limit=20"
```

Every list pages the same way: posts, quotes, tags and runs. `limit` sets the page size. To read every page, leave `cursor` out of the first request, then pass each response's `next_cursor`, keeping the search and order the same. You can change `limit` between pages. Stop when `next_cursor` is null. Cursors are specific to their list. Keep the same query, collection, order and random seed for posts (`sort=random` without a seed picks a new order for each first page, and its cursor keeps it), target post for quotes, `q` for tags and job filter for runs. Changing lists or filters returns 400. These are live reads. Counts can differ and items can move across pages while the archive changes. For a complete export, page while the archive is idle. On a list in like order, `cursor_expired` (409) means the order changed while you paged, so start again from the first page. The first page of posts or quotes counts the whole list in `total`. On later pages `total` is null, and so is it for a text search, where `GET /api/v1/tweets/count` with the same `q` and `collection` counts the matches.

To keep a copy up to date, remember the newest `added_at` among the posts' `collections` you've stored. Next time, ask for `q=added_since:<that time>` with `sort=added_earliest` and page to the end. The filter includes that second, so expect to see the last post again. `since:` and `until:` filter by when a post was published, so an old post you liked today isn't in them.

| Endpoint | Returns |
| --- | --- |
| `GET /api/v1/tweets/{id}` | One post, as it appears in a list. |
| `GET /api/v1/tweets/lookup?ids=` | Up to 100 posts by ID, comma-separated, in the order asked, with the IDs the archive doesn't have in `missing`. |
| `GET /api/v1/tweets/{id}/thread` | The post with the posts above it and the replies below it. |
| `GET /api/v1/tweets/{id}/quotes` | Saved posts that quote it. |
| `GET /api/v1/tweets/{id}/ocr` | Text read from the post's images and videos by `tweetnook ocr run`, with each line's box in its image, where each word lies along it, and, for a video, the frame it was read in and when each line is on screen. |
| `GET /api/v1/tweets/{id}/history` | Recorded checks and events. Status is `unknown` without a conclusive check or recorded loss. Read each event's `type` and `via`; `event` and `source` are the same in words. |
| `GET /api/v1/tags` | Tags in use, most-used first; `q` narrows them. |
| `GET /api/v1/authors?q=` | Authors of saved posts whose handle or name contains `q`. With `username=` instead, the author with exactly that handle. |
| `GET /api/v1/authors/{user_id}` | An author and up to 100 distinct profile snapshots, newest first. `snapshots_truncated` flags older states beyond the limit. |

Posts include the same saved copy across collection filters. `collections` lists each membership and its own capture time. An empty list means the post is outside every collection. For nested quotes and reposts, `collections` and `hidden` can be null because they were not loaded. Keep known values when combining copies of the same ID. A post's `synced_at` describes its capture and can stay unchanged when tags, notes or visibility change.

`reply_to` lists the handles a reply addresses. Conversations include up to 50 parents and every saved reply. Pass `reply_limit` for only the replies nearest the post. Check `parents_truncated` and `reply_tree_truncated` for omitted posts. All direct replies appear in `replies`, including branches the web app initially folds. Lists and individual cards show Article excerpts. A conversation includes the entire saved copy, which can itself be `preview_only`. Check the Article's `status` for what the archive has.

Times are ISO 8601 in UTC to the second, such as `2026-05-01T12:30:00Z`. Run and step times also carry milliseconds.

## Counting

`GET /api/v1/tweets/facets` counts the posts a search matches, grouped by `by`: `year`, `month`, `day` or `hour` (when posted, in UTC), `author`, `tag`, `hashtag`, `mention`, `domain` (the hosts of links), `lang` or `media_type`. It takes the same `q` and `collection` as `/tweets`, so `by=author&q=since:2025-01-01 until:2026-01-01&collection=likes` is the accounts you liked most from 2025. Time buckets come complete and oldest first. The others come most posts first, up to `limit` (1,000 at most), with `truncated` set when some were left out. A post with several tags or hashtags counts once under each. Each bucket's `key` goes back into a search to list its posts. For an author, the bucket's `author.username` goes in `from:`.

```bash
curl -H "Authorization: Bearer tn_..." "http://localhost:8000/api/v1/tweets/facets?by=month&q=tag:recipes"
```

## Media

A media item's `download.path`, such as `/api/v1/tweets/1234/media/3_5678`, is its archived file on this server: the post's ID and the item's `media_key`. A video's poster is at `download.thumbnail_path`, the same path followed by `/poster`, and a link card's `image` takes the same form. Each is null until the file is downloaded. Fetch them with the same login; the response's `Content-Type` says what the file is. Videos support byte ranges, so players can seek. `url` is the original address on X, which may no longer work.

```bash
curl -H "Authorization: Bearer tn_..." -o photo.jpg "http://localhost:8000/api/v1/tweets/1234/media/3_5678"
```

Use the supplied media path as a URL, preserving slashes between path segments. A `Range` request can return 206 with a single range or `multipart/byteranges`. A malformed range (400) or an unsatisfiable range (416) returns plain text. The 416 response includes the file size in `Content-Range`.

`GET /api/v1/authors/{user_id}/avatar` can fetch an avatar if downloads are enabled. A transparent fallback carries `X-Avatar-Placeholder: true`.

## Changing things

`PUT /api/v1/tweets/{id}/hidden` hides a post from ordinary searches, and `DELETE` on the same path shows it again. Both return the new `hidden` value. A hidden post is still accessible by ID.

`PUT /api/v1/tweets/{id}/tags` replaces the post's entire list of tags and returns the saved annotation. Send `{"tags":["travel"]}` to keep the existing description, or include `description` to change it. An empty string or null clears the description. The last write wins. A stale list or an automated tagging result already in progress can replace another edit. `DELETE` on this path removes both tags and description and returns 204. An unknown post ID returns 404 for edits, history and notes.

## Following jobs

`GET /api/v1/status` reports the archive, the running job with its steps or the job that finished last, the queue and the next scheduled sync. To follow changes instead of polling, `GET /api/v1/events` streams server-sent events: a `status` event on connection and when the sampled snapshot changes, and a `heartbeat` after 15 quiet seconds. Brief runs can fall between samples. Reconnecting gives the latest snapshot without replay. Ignore other event names.

`GET /api/v1/runs` lists retained runs newest first. Filter by a run's `job` key or pass `next_cursor` as `cursor` for the next page. `GET /api/v1/runs/{run_id}` includes steps and issues. Queued runs are visible by ID while waiting, but removal, launch failure or a restart can leave no history. Start and manage jobs in the web app or CLI.

Check `outcome` on a run or its summary to see what finished. A `succeeded` state includes the outcomes `succeeded`, `no_work` (nothing due) and `paused` (a limit stopped the work until it can resume). A `failed` state includes `partial` (some work completed) and `failed`. A user stop gives `stopped`. Queued, running and interrupted runs have a null outcome. A nonzero worker exit overrides a reported success.

```bash
curl -N -H "Authorization: Bearer tn_..." "http://localhost:8000/api/v1/events"
```

## Errors

Except for the [file range errors](#media), API errors use this JSON shape.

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

A parameter can accept more values in the future. Response enums are fixed, including the card types. Unsupported cards leave `card` null. Other response strings, such as a job origin or an error code, can gain values. Treat unknown values as unspecified unless the reference gives a fallback. Display text such as a run's `summary` or a history event's `source` can be absent and can change wording.

An Article's `content_state` and the `entities` in Community Note versions are X data and can change shape. A post's `display` block holds optional web layout hints outside the stability promise. Use `placeholder` to tell whether the archive holds a copy.

Other routes under `/api/` belong to the web app, and app passwords cannot use them: raw payloads, job controls, global tag changes, settings and logs. The exception is agent tagging's routes, which the [tagging MCP server](agents.md) uses.

## Calling it from a web page

Browser writes must come from the server's own origin. For integrations on other sites, make requests from your backend and keep app passwords out of browser code.
