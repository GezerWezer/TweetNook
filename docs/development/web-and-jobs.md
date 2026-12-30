# Web and jobs

`web/server.py` owns FastAPI startup and teardown. The browser can load before an archive exists, which keeps installation and Setup in the same application as ordinary browsing.

## Startup

The lifespan creates the job supervisor, notices, Setup coordinator, and other shared services. An existing archive can attach immediately. A fresh installation exposes Setup while archive-dependent routes use `require_store` to return a clear not-ready response.

Database creation and schema migration establish the indexes. After attaching a store, the server warms existing archive data in the background and schedules cached-stat refreshes. Warmup does not repair missing indexes. The scheduler starts only after storage is ready and Setup is complete. Counters and Setup polling run separately from the first feed request.

## Setup state

`SetupCoordinator` persists `setup/state.json` with initialization mode, run identities, completion state, verified/skipped auth, and deferred-enrichment intent. A file's mere existence doesn't prove initialization or Setup finished successfully.

Initialization can import a staged ZIP, migrate a legacy archive, or create an empty archive. Import/migration work runs as a supervised worker. A Setup import saves local data, enriches through FxTwitter (with optional account fallback), then downloads media within the same job. It does not reconcile live collections yet.

After a successful import, completed Setup, verified auth and confirmed collections allow `import enrich` to run once as the first sync, including normal media follow-up. Failed/stopped import follow-up retains committed local data and the failed result, and cancels automatic first-sync intent until the user resumes sync or enrichment.

Completion requires an initialization choice, a verified or explicitly skipped connection, and either an existing/new password or an explicit no-password choice. Reopening Setup should keep prior archive work and credentials unless the user asks to change them.

Step 4's Continue leads to an uncounted extras page (`static/js/features/setup-extras.js`) before the completion page. It offers the same features as Settings' Add-ons, except automated tagging: OCR, and connecting an AI agent to the archive's MCP server or to agent tagging's. Each is a short page of its own that returns to the list when done. Agent tagging first shows two pages that only explain it, what it does and how its runs start and split between subagents, before its connection; Back steps back through them. The second page's animation (`setup-tagging-figure.js`, drawn each frame with Nook's rig) shows only while Nook may move, so it's left out when Nook motion is kept still or matches a device that reduces motion. The agent pages show the same connection block, which makes the server's app password when it opens; the password's own row, with Regenerate, is on the add-on's page. On a desktop the dialog never scrolls: OCR's languages, an agent page's manual setup and that animation take the height the rest leaves (`.setup-modal-inner.is-fitted` and the `setup-fit` classes), manual setup taking the prompt's place, and only their list or configuration scrolls. While that block is open it asks `/api/access` every few seconds whether an agent has got through, and names the one that has (`watchMcpConnection` in `mcp-setup.js`). An agent may get through only later, in a new session, so Done on the last page also records that its setup was finished (`POST /api/setup/addons/{addon}/done`, `addons` in Setup's state). Either makes its row show as set up. OCR's page asks whether to set it up, explains when it reads, and asks only for languages, with the model beside the button. The button gets them with the model in use (the tiny detector unless changed). It says Turn on when RapidOCR ships every file, and Download, with the size beside it, when some have to be fetched. It counts the whole download while Nook spins, and the page returns to the list once everything is in. The next sync does the reading. The first time through, the extras page is the walkthrough's last step: Setup's state records it as pending (`extras_pending`) from step 4 until Finish setup (`POST /api/setup/extras/done`), so it has no close button and a reload returns to it. A later Setup rerun shows it as an ordinary page. An install that finished Setup before add-ons existed gets the same list once, as a popup headed What's new (`setupUpdate` in `features/setup.js`): `GET /api/setup` reports `introduce_addons` until any way of closing it posts to the same route, which sets `addons_introduced` in Setup's state. Only a desktop shows it (`setupUpdateFits`); a phone leaves it unseen for the next visit from one. Someone whose syncs still tag with Gemini (`automated_tagging.active`) also sees there that automated tagging is being retired, with a button to agent tagging's setup in place of its row. The server raises the same message as a notification at startup, once (`announce_tagging_retirement`), and withdraws it when Gemini tagging is turned off. Finishing agent tagging's setup turns it off (`POST /api/setup/addons/agent-tagging/done`): agents skip a post that has tags, so syncs that still tagged with Gemini would leave them no new posts.

Add-ons have no page of their own until they're set up. Choosing one in Settings > Add-ons opens its extra over Settings instead (`openAddonSetup`, with `setupAddon` naming it), and finishing that opens the add-on's page; closing it returns to the list, or to the page when it was opened again from there. Automated tagging appears only where its package is installed (`automatedTaggingInstalled`; `jobs_payload` leaves its job out too), and its setup exists only there: it saves the Gemini key and turns tagging on. What counts as set up is what each add-on needs to work (`setUp` in `addons.js`): OCR its downloaded model, automated tagging a saved key, and an agent the record above or a connection (`web/agent_connections.py`), or for agent tagging any post an agent has tagged or claimed. These setups also work on phones, where the rest of Setup asks for a computer; there their pages scroll.

## Authentication

`web/deps.py` checks the password through HTTP Basic, ignores the username, and issues a signed session cookie for subsequent browser requests. The signing key lives beside the archive; sessions bind to the current password hash, so changing the password invalidates old sessions. HTTPS responses add the Secure cookie attribute. Completing Setup issues the signed session in the completion response and refreshes status/resources in place, so the extras and completion pages do not require navigation. Password changes renew the current browser session and invalidate previous sessions.

Programs send `Authorization: Bearer tn_...`. The independently rotated editing and read-only app passwords are random and saved as is in `config.toml`, which only its owner can read and which already holds the X session, so Settings can show them again and every setup prompt carries one. App passwords work only on public API and media routes and never issue a browser session. An explicit bearer takes precedence over a cookie. The server rechecks stream credentials before each event or heartbeat.

Each app password belongs to the Add-ons page that uses it: Agent search for the read-only one, Agent tagging for the read-and-edit one. Opening its setup or its page (`POST /api/access/app-password`) makes its password if there is none, and Regenerate replaces it (`replace=true`); `tweetnook web app-password --revoke` is the only way to remove one. Signing out other browsers replaces the saved and cached cookie signing key and issues a new cookie to the requesting browser. A browser with cached HTTP Basic credentials can sign back in.

The page and internal routes depend on `verify_credentials`; `/api/v1` depends on `verify_api_credentials`, which accepts only the session cookie and the app password and answers a failure with `WWW-Authenticate: Bearer`, so a browser never prompts for a failed fetch. The web password is the browser's login: opening the page with it issues the cookie the API then accepts, and programs never hold it. Both are async so that most requests skip a threadpool hop: a session that needs no renewal, or a bearer token, is checked on the event loop while `config.toml` is unchanged. A password login, a renewal, or a changed config file runs `check_credentials` in the threadpool, because the password hash is slow by design and rereading the config takes `config_lock`.

An unset password permits access. This is a deliberate local-use option, so the UI must require an explicit choice instead of treating an empty password field as consent. Apply authentication consistently to reads, writes, logs, media and developer replay endpoints.

## Applying settings

All web-save routes use `save_server_config` to serialize publication and application, then `reload_server_config` to update the running services from one validated snapshot. The shared lifecycle lock prevents a reload from overlapping archive attachment or teardown. Avatar-limit changes wake cleanup, and Analytics time changes reschedule the existing refresher thread. The active worker and listener stay in place.

Listener startup and address display normalize surrounding host whitespace and IPv6 URL brackets. Wildcard hosts remain wildcard listeners; device-address discovery only chooses the displayed URL. The installer applies the same normalization for its local readiness probe. Normalization does not rewrite the saved configuration.

Wildcard discovery skips IPv6 link-local candidates, including scoped socket results: their interface zones belong to the server and are not portable to another device. If no usable candidate remains, display falls back to loopback. Explicitly configured scoped hosts retain their URL formatting.

## Workers

`JobSupervisor` launches commands with the installed Python, explicit run identity/origin, and durable logs. It owns one active worker, records exit status, and assigns a run ID when it accepts a job. Waiting jobs exist only in memory until launch reserves their run files. A separate process lock prevents a CLI writer from racing a web worker.

`jobs/context.py` owns archive-job preparation, lock acquisition, open, migration reporting, body and close. Storage exhaustion anywhere in that scope is classified as `StorageExhaustedError`; maintenance callers supply recovery text for work that may already be committed. A primary body error survives a failed store close.

`jobs/catalog.py` defines each job's name, command and option types; a run's title is its command, and run history matches runs to jobs by that title. Validate values before building arguments and reject unsupported options. A test checks every job's command and flags against the CLI. Queue removal matches the job and run ID under the supervisor lock. A deferred check is skipped only if its scheduled retry time still matches the displayed occurrence. A job that can't launch when requested fails that request. One that can't launch from the queue is dropped with a notice and the next entry starts, so an idle queue always has a job running or a retry timer set. Manual queues live in memory and are cleared at shutdown; run history and Setup's first-sync intent are persisted separately. Avoid a second implementation of an operation in a route handler.

## Logs

`PipelineReporter` publishes stages and one final `Outcome` (`jobs/outcome.py`): `succeeded`, `no_work`, `paused`, `partial`, `failed` or `stopped`. Its `finish` is the only terminal transition, and no step stays open after it. `JobSupervisor` settles the reported outcome against the exit status, which wins when nonzero, and passes both to its completion callback as a `JobCompletion`. A run with no outcome was never verified, such as a worker that vanished, and shows as `interrupted`. `jobs/activity_history.py` keeps per-run records and logs under `activity/runs/`; retention is configurable. Worker logs receive timestamps. Notifications identify events that require attention and can link to a run.

Run files keep the worker's format, and `web/runs.py` maps them to the API's Run, the one shape `/status`, `/runs`, `/runs/{run_id}` and each job's `last_run` share. Runs and summaries expose the recorded `outcome`, or null while queued or running or when interrupted. `state` groups the results for the UI. `paused` and `no_work` succeeded, `partial` failed, and a run with none was interrupted. Run times are ISO 8601 to the millisecond, because the web app times a step's items from `progress_at`. Steps and issues carry only their documented fields, with defaults for runs saved before a field existed. The command line, PID, exit code and process identity stay in the files. `/api/v1/runs` pages newest first by an opaque cursor over the start time and run ID, so a run that starts meanwhile doesn't shift the next page.

`web/status.py` builds `/api/v1/status`: the archive's state and counts, the running job or else the last finished one, the queue and the schedule. It reads memory and a few file stats rather than the archive or every run: `read_run` keeps finished runs, checked against their directory's mtime, and the activity status file is parsed again only when it is replaced. The archive's counts are queried again when a job starts or ends, and every 30 seconds while one runs. `empty_filters`, the search filters the search box and the archive MCP leave out because nothing can match them, is queried on every read, since tagging or hiding a post changes it without a job; each of its checks reads one index entry. The browser takes the list from the status it already loads, and offers every filter until it has one.

`/api/v1/events` sends `status` events from one watcher (`web/event_stream.py`) shared by every subscriber, which exists only while one is connected. It reads status four times a second while a job runs and once a second otherwise, or at once when the supervisor's run or queue, the notices or the archive changes. The stream sends changed snapshots. Transitions between samples can be missed, and reconnecting starts with the latest snapshot. The `notices` event carries the notice list's version, so the web app fetches notices only when they change.

The web app gets status from the stream, with polling as a fallback, and fetches Setup's state while Setup is open or the archive isn't ready, and otherwise when a job starts or ends. `/api/jobs` includes the form controls, staged import and each job's latest steps. Jobs follows active work, then shows an unsuccessful run or the most recent result. Saved results remain available after reconnecting or restarting the server.

## Shutdown

Stop requests cooperatively interrupt the owned worker. Shutdown stops scheduling new work, asks the worker to finish, waits within the supervisor's grace period, then tears down background readers and closes the store. The personal-web and system-service timeouts allow that sequence to complete.

`core/process_identity.py` identifies a process by its kernel birth time, including the boot ID on Linux. Personal, foreground and service servers publish archive-scoped `.web-process-PID.json` records; `.web.pid` keeps its plain PID format for service tooling. Personal commands verify the recorded lifetime before signalling and retain the records if stopping fails. A port listener or legacy PID alone cannot authorize a stop: use the original terminal or service manager to stop an unverified server, then start this version.

Activity snapshots carry the worker's kernel identity for fallback Stop requests after a server restart. A legacy snapshot remains readable but cannot authorize signalling. Group interrupts additionally require the verified worker to lead that group. Linux single-process signals use a PID descriptor when the kernel supports it; other signals recheck the lifetime immediately before signalling.

## Developer replay

1. On the source server, set a web password and enable `web.dev_replay_source`. The source needs an existing archive and refuses replay requests without a password.
2. Give the test install its own XDG directories, as in the [development setup](README.md#setup). Start it with `tweetnook serve --dev-tools` or `TWEETNOOK_DEV_TOOLS=1`.
3. In the test install's Setup, enter the source URL and web password, then connect.
4. To simulate a connected X account, enter nonblank `auth_token` and `ct0` values. A user ID is optional for this connection check.

X requests use the replay source. Other requests using the replay transport are blocked; Gemini and OpenRouter requests can still reach their live services. The test install can use placeholder media and skip linked quote expansion or link previews to focus a test.

With a connected replay source, Setup skips the live credential probe. Clearing either cookie or entering only whitespace disconnects the simulated account. Developer tools without a replay source keep the normal probe.

To simulate job failures, put `fail`, `ratelimit`, or `offline` in `auth_token` for a request failure, rate limit, or network error. Keep `ct0` nonblank when testing a connected account.

The source and test archives remain separate. This is different from the static public demo, which uses a packaged fixture and no server database.

Use distinct XDG roots for the test install and keep replay tests away from production write paths. The [testing guide](testing.md) lists the lifecycle and replay checks.

## Caching

The archive warmer prepares like order and reads common archive pages through a private read-only connection. Requests during warmup coalesce into one follow-up pass. Shutdown interrupts its reads, and managed job completion requests another warmup.

Statistics use private readers so a long query doesn't stall the shared connection. The previous snapshot remains available during refresh and after a failed refresh. `web.analytics_refresh_time` controls daily refreshes; manual refresh also replaces the report, and reading an old report does not start a refresh. A caller with uncommitted writes collects on its own connection.

Avatar fetching uses a separate executor so remote image waits don't occupy feed-request threads. Cached pictures remain available when downloading is disabled; failed or transparent responses aren't saved. The route serves a core avatar from `media/avatars/core/` before the on-demand cache; sync's media step saves those ([enrichment](enrichment.md#media)). Periodic size cleanup uses last-use timestamps and persisted run state, independently of sync scheduling. It scans only the top level of `media/avatars/`, so core avatars neither count toward the limit nor get evicted, and the route doesn't record their access.

`load_avatar` returns owned bytes, media type and an optional cache path for the HTTP route and demo preparation. Responses remain usable if cleanup evicts the file. If cache publication fails, the route serves the downloaded image without browser caching and logs the local failure instead of retrying other remote variants. Access touches are best-effort and do not wait for the cleanup lock.

Browser caches and prefetch reuse feed and conversation results during navigation. Every history entry records the list it shows, or that lies beneath its post, and recently left lists keep their loaded pages and scroll position for Back and Forward until the archive changes. Search suggestions discard stale responses. Activity updates preserve the visible feed and playback.

Feed images load through `media/loading.js` rather than the browser's lazy loading. A browser opens at most six HTTP/1.1 connections to the server and the event stream holds one, so images left to the browser could fill the rest during a fast scroll and make the next feed page wait for seconds. The loader starts a few images at a time, nearest the viewport first, so a connection stays free for API requests. An image coming into view takes over the connection of a load far away, and images of cards already passed, including cards in the reuse pool, keep loading while nothing nearer waits.

Autoplay compares visible picture areas after viewport, sticky-header and container
clipping. Candidates enter at 25% visibility; the current owner can stay down to
10%, but a candidate with a ten-percentage-point area lead takes over sooner.
The margin uses the smaller picture's viewport-limited area. This applies to
vertical scrolling and carousels in both directions. Explicit playback keeps its
tile selected until the reader scrolls again; automatic pauses do not create a
manual hold, but seeking a video to a search match does. The split panel (`data-autoplay-region`) and the feed beside it scroll
independently, so they never compete: opening a post gives autoplay to the panel,
and a pointer, wheel or touch on either side, or playing a video there, moves it.
Clips on the other side are not warmed up.

Video preparation follows the scroll direction within the 1,600px media window,
including the direction of a swipe through the active carousel.
The two closest upcoming clips aim for two seconds of buffered playback,
with a four-second timeout. Preparation starts muted, pauses after decoding the
first frame, restores the original position, and yields immediately to a selected
player. Hidden tabs, blocking overlays, click-to-play mode and the browser's data
saving preference stop this preparation. Transfer sizes remain browser-controlled.
On phones, an Unmute tap also primes up to two silent spare decoders in that
gesture. Nearby preparation reuses those decoders so Safari can start the buffered
clip audibly without reloading its source at selection. Permission denial still
falls back to the current authorized element before trying muted playback.
Data saving disables spare preparation. Videos and GIFs outside the preparation
window release their media resource and restore their source and progress on
return. Scroll events immediately stop offscreen audio and coalesce selection
into one animation frame using current geometry. A running-player frame guard
also checks visibility before paint: Safari can move content before delivering
its scroll event. Late offscreen play events cannot take ownership. Playback and
bounded preparation remain active during continuous scrolling; neither waits
for a scroll-idle timer. A fast touch swipe stops the outgoing owner once in the
input task, before compositor scrolling can outrun JavaScript. New playback
waits only for the next scroll position, with a 120ms recovery if a boundary
swipe produces no scroll event. Slow drags keep playing. Warmup callbacks are
scoped to their own preparation, so a canceled play promise cannot finish or
unmute a newer warmup on a reused decoder.

Mobile video taps open the post's downloaded media list at the tapped index.
The viewer retains each live inline video in its own slide, pauses inactive
players before starting the selected one within the swipe gesture, and restores
all players to their feed placeholders on close. The persistent opening slot
is positioned synchronously before motion measurement and playback, including
when reopening a later attachment before Alpine updates its slide transform.
The returned tile is brought into view horizontally. Portrait footage defaults to cover with a fit toggle;
viewport-fit=cover is requested only while the video viewer is open, with the
exact prior viewport setting restored on close. Safe-area controls remain inset;
Safari browser chrome can still limit the area available to web content.

## HTTP caching and files

Text/API responses use gzip when appropriate, while media/avatar paths bypass it to preserve compressed bytes and range behavior. Document routes add static content hashes, ETags and no-cache revalidation. Matching versioned static assets can be immutable; unversioned/stale-hash assets revalidate. Saved media is private-cacheable. Failed-fetch fallbacks use `no-store`; fallbacks when downloading is disabled use `private, max-age=300`.

The media routes (`routes/media.py`) resolve the media folder and the saved file and reject traversal, symlink escape and non-files. With `?preview=1`, a photo saved as a progressive JPEG of 200 KB or more is served without its trailing AC refinement scans (`web/media_preview.py`): the same picture at full size, usually in a little over half the bytes, cut from the file without decoding it or storing a copy. Any other file is served whole. Feed cards ask for the preview; the media viewer opens on it, since the browser already has it, and swaps in the original once that has loaded and decoded. Other filesystem boundaries and public endpoints are covered under [trust and security](architecture.md#trust-and-security).

## Run files and timeouts

A run directory can contain `metadata.json`, `events.jsonl`, `output.log`, worker `console.log`, and `final.json`. The log opens with the TweetNook and Python versions, the platform, the origin and PID, and the command line with secret arguments redacted. The run log samples a repeated issue (occurrences 1, 2, 3, 10 and every 25th). `events.jsonl` also keeps lines marked `full` that the run log leaves out: every occurrence of each issue up to `FULL_LOG_ISSUE_LIMIT` (then one line saying later ones are only counted), and the traceback, causes included, of an error that ends the command or a collection's sync. `/api/activity/runs/{run_id}/log?full=1` merges those lines into the run log by timestamp, keeping unstamped lines such as a stack dump with the line before them. The Logs view's Download always saves it, and its Verbose switch, remembered per browser, shows it in place of the run log; a running log is reread whole every six seconds in that mode, since its merged lines can't be followed by byte offset, and only its last 20,000 lines are shown. An X API error keeps its GraphQL operation and the first 500 characters of X's answer, and the run log shows them as an `X response` detail line, because X's error body names the missing feature flags or the reason for a refusal. When a managed worker exits without writing `final.json`, the supervisor appends a last line to the run's log: the exit status or signal name, whether it was a requested stop, the step and activity that were active, and how long before the end the worker last updated its snapshot. A signal on a run that wasn't being stopped came from outside TweetNook, because the supervisor marks every signal it sends as a stop. A worker that disappears with no supervisor to see it exit, such as a CLI run or one whose server died too, gets a similar line when its run is next read, with the exit status unknown. Managed workers enable `faulthandler`, so a crash or a SIGTERM (which the supervisor sends only after SIGINT went unanswered) writes every thread's stack to `console.log`, and `kill -USR1 <pid>` writes one without stopping the worker. The current `activity-status.json` snapshot uses atomic replacement. Log retrieval prefers worker console output and bounds it to the last 2,000,000 bytes, seeking to the tail before reading the full-log response. Retention skips active runs. Latest matching outcomes, catalog job results and the weekly run count use all retained history, independently of Activity pagination. The weekly count includes retained starts within the last seven days.

`web/server_log.py` gives the Web server its own log, `logs/server.log` in the data directory, rotated at 5 MB with two backups. The logging configuration is passed to Uvicorn, because Uvicorn applies its own on start and that removes handlers from the loggers it names. The file gets Uvicorn's server messages and every `tweetnook.*` logger at INFO and above: job launches, queueing and exits from the supervisor, skipped or waiting scheduled runs, and handled errors with their tracebacks. The per-request access log stays out, since it is mostly the page's own polling and request URLs carry search terms. Lines use the run log's timestamp and `WARNING:`/`ERROR:` prefixes, so the Logs view colors and counts them the same way. `/api/activity/server-log` returns the last 1,000,000 bytes of the current file, starting at a whole line, and `?full=1` returns the backups and the current file in order. Settings > Logs shows it under its Server tab, reread every five seconds while that tab is showing, and Download saves the full version. Workers are separate processes and keep logging to their runs.

Stop sends SIGINT to owned process groups, or the PID of discovered CLI activity. Shutdown waits for cooperative interruption, then escalates to SIGTERM and SIGKILL if needed. Timeout constants in `jobs/supervisor.py` leave the personal server and systemd enough time to finish worker shutdown.

Candidate X credentials are tested through an isolated temporary config with inherited credential overrides removed before real persistence. Upload staging streams to a unique temporary path, enforces raw bytes/nonempty ZIP, then replaces the fixed stage. Setup uses `--defer-followup` to enrich and download media without reconciling live collections; the first sync waits for the Setup gates described above.

Resource acquisition is guarded before startup completes. Reporter entry failure finalizes its history best-effort and releases its context and command lock. Worker launch failure closes its console, finalizes the failed attempt and boundedly stops/reaps only the newly spawned child. Shutdown joins outstanding monitors, including an earlier callback, within its overall monitor deadline. Callback timing belongs to the matching run identity. Archive attachment publishes readiness only after initialization succeeds; rollback and teardown attempt each remaining owner independently.
