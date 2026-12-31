# Modules

Start at the public operation you're changing, then follow its storage and presentation paths. The main ownership boundaries are below; small supporting modules keep shared policy out of command handlers.

## Layers

Each package belongs to one layer, and a module may only import from its own layer or a lower one:

| Layer | Packages and modules |
| --- | --- |
| Interface | `cli/`, `cli_service.py`, `web/`, `mcp/`, `export/`, `__main__.py`, `system_install.py` |
| Features | `sync/`, `importer/`, `enrichment/`, `tagging/`, `agent_tagging/`, `stats/` |
| Services | `client/`, `auth/`, `query_ids/`, `jobs/` |
| Storage | `storage/` |
| Core | `core/`, `config.py` |

CI enforces the rule with `scripts/check_structure.py --strict`. Features may import each other. Services are what every feature uses to talk to X and run as a job, so they never import a feature.

Some modules sit where their dependencies put them rather than where their name suggests:

- `config.py`, `cli_service.py` and `system_install.py` stay at the top level. `install.sh` imports them by name from whichever release it installed, older ones included, and installed launchers run `python -m tweetnook.system_install`.
- Process locks are in `core/locking.py`, not `jobs/`, because opening the archive takes the archive lock while it migrates the schema.
- Response parsing (`core/timeline_parsing.py`) and FxTwitter payload adaptation (`core/fxtwitter_payloads.py`) are in core, apart from the HTTP code in `client/`, because storage reparses saved captures.
- Like order and search query parsing are in `storage/` because archive reads depend on them and the search filters compile to SQL against the archive schema.
- `export/` is an interface, because it writes posts in the web API's post model.
- Pipeline reporting is in `jobs/`, not `sync/`, because every job reports through it.
- The LanceDB migration is in `importer/`, beside the archive import, because it loads its own configuration and reports progress like an import.

## Ownership

| Module or package | Owns |
| --- | --- |
| `__init__.py`, `__main__.py` | Package version and module entry point. |
| `cli/` | User commands, option definitions and terminal reports: one module per command group, with root commands registered in `cli/__init__.py`. |
| `cli/web.py`, `cli_service.py`, `system_install.py` | Personal server, systemd integration, managed installs and updates. |
| `config.py` | Pydantic config, defaults, sparse TOML writes, environment overrides and UI schema. |
| `core/` | Errors (`exceptions.py`), JSON compatibility (`fastjson.py`), process locks (`locking.py`), kernel process identities (`process_identity.py`), collection names (`collection_names.py`), redirected test requests and host isolation (`dev_replay.py`) and shared helpers (`utils.py`). |
| `core/extractor.py`, `core/media_metadata.py` | Canonical fields, relations, Article structures and media geometry. |
| `core/unavailability.py` | Reading X's placeholders and tombstones. |
| `core/timeline_parsing.py` | Timeline/detail parsing and focal-result classification. |
| `core/fxtwitter_payloads.py` | FxTwitter payload adaptation to the GraphQL tweet shape. |
| `core/tweet_presentations.py` | Pure embedded/legacy tweet and media adaptation for normalized presentation. |
| `storage/` | SQLite archive: `ArchiveStore` in `backend.py`, one module per storage concern (see [storage](storage.md#layout)), write modes and worker-owned fields (`ownership.py`), shared search query parsing (`search_query.py`), chronological keys (`ordering.py`), and rebuildable like order (`like_order.py`). |
| `auth/cookies.py` | Explicit session credentials and per-collection requirements. |
| `client/base.py`, `client/features.py` | HTTP setup, pacing, headers, feature flags and transport errors. |
| `client/timelines.py` | X operation variables and timeline/detail requests. |
| `client/detail.py` | Query-ID resolution and paced authenticated TweetDetail requests for enrichment passes. |
| `client/fxtwitter.py` | Cookie-free public lookup. |
| `query_ids/` | Operation defaults, cache and bundle discovery. |
| `sync/collection.py` | Collection preflight and resumable pages. |
| `sync/followups.py` | The follow-up plan and the work a sync runs after its collections. |
| `sync/steps.py` | The pipeline steps a collection sync shows, declared once for the plan and the runner. |
| `importer/archive.py` | Official export ingest: the coordinator of one import run, from reading the export to its follow-up and result. |
| `importer/archive_stages.py` | `ImportRun` and the stages it passes through: inspect, regenerate, load, preserve, write and copy. |
| `importer/archive_steps.py` | The pipeline steps an import shows, and the plan the CLI registers before it starts. |
| `importer/archive_input.py`, `importer/archive_rows.py`, `importer/archive_media.py` | Reading the export, adapting observations into storage ingestion batches, and copying media files. |
| `importer/archive_manifests.py` | Import manifests, their counts and warnings, and the files an import owns. |
| `importer/archive_enrich.py` | Live reconciliation and sparse completion, after an import or for one already saved. |
| `importer/archive_progress.py` | Status lines and progress shared by import and enrichment. |
| `importer/legacy_migration.py` | Explicit migration of a legacy LanceDB archive. |
| `enrichment/detail.py` | The detail executor: typed outcomes, the focal-absence tracker and status-target parsing. |
| `enrichment/availability.py` | Availability retry schedule and the writers of unavailable and transient results. |
| `enrichment/threads.py`, `enrichment/media.py`, `enrichment/unfurl.py` | Conversation expansion, file downloads and link previews. |
| `enrichment/author_links.py` | Authors of missing posts, named from the t.co links in their text; runs in the link-preview step. |
| `enrichment/short_links.py` | Following t.co links to where they lead. |
| `enrichment/articles.py` | Article body refresh. |
| `enrichment/avatars.py` | Profile-picture format checks, size variants and cache publication, shared by the avatar route. |
| `enrichment/resurrection.py`, `enrichment/check.py` | Authenticated retry policy and public availability checks. |
| `enrichment/captions.py`, `storage/captions.py`, `core/captions.py` | HLS subtitle downloads, without the notes X adds to automatic tracks; saved tracks and speech search; and time-aligned comparison with OCR. |
| `enrichment/ocr.py` | Reading text in images with the local OCR model and script packs, finding and reading lines for `ocr_video.py`, the rules for which lines to keep, and reading a list of files. |
| `enrichment/ocr_video.py` | Reading text in videos: when to look for new lines, following each line through the frames, and reading it once from its clearest ones. |
| `enrichment/ocr_lines.py` | Comparing lines read from video frames by place, time and letters, and merging one video's lines that are one line read more than once. |
| `enrichment/ocr_archive.py` | Reading the archive's unread media, for `tweetnook ocr run` and a sync's OCR follow-up. |
| `enrichment/ocr_models.py` | The OCR model and script packs: where they are saved, downloading them against RapidOCR's checksums, and removing packs. |
| `enrichment/prune.py`, `enrichment/prune_files.py` | Reachability policy and recoverable context/media cleanup; storage owns the row inventory and deletion. |
| `export/` | Exported posts (`posts.py`): the API's post model plus the saved details it leaves out. The JSON, JSON Lines and media ZIP files (`json_export.py`) and their default names. |
| `stats/` | Ordered data sections shared by CLI and web consumers; each surface owns its presentation. |
| `tagging/tagger.py` | Tagging entry points, the pending-post runner and Free requests. |
| `tagging/paid.py` | Paid attempts: budget preflight, Search reservations and one ledger settlement per attempt. |
| `tagging/preparation.py` | Loads posts and media into parts every request over them reuses. |
| `tagging/results.py`, `tagging/run.py`, `tagging/failures.py` | Result schemas and acceptance, the state stages share, and provider failure rules. |
| `tagging/prompts.py` | System prompts. |
| `tagging/sdk.py` | Optional dependency checks and model catalog. |
| `tagging/accounting.py`, `tagging/pricing.py`, `tagging/rpd.py` | Local spend, Search usage and request allowances. |
| `agent_tagging/passes.py` | Agent tagging's tag and audit batches, the results that come back, status, a first run's sample and the next pass, which for a sample ends in the owner's review. |
| `agent_tagging/picker.py` | The order the tag pass hands out posts in, how parallel workers share weeks, and random batches for a first run's sample. |
| `agent_tagging/vocabulary.py`, `agent_tagging/results.py` | Loose matching of an agent's tag names to existing tags and hints from a post's words; checking a result and the warnings it gets. |
| `agent_tagging/posts.py`, `agent_tagging/media.py` | Posts as an agent reads them, and the downscaled photos, contact sheets and video frame grids it looks at. |
| `agent_tagging/audit.py`, `agent_tagging/backfill.py`, `agent_tagging/cleanup.py` | The follow-up passes: posts to audit, existing tags to backfill, and cleanup of newly added tags, with the limits on what it may change, the aliases it leaves and its undo. |
| `jobs/context.py`, `jobs/resource_failure.py` | Locked job context and storage-failure handling. |
| `jobs/pipeline.py`, `jobs/outcome.py`, `jobs/activity_history.py`, `jobs/worker_logging.py` | Progress stages, the typed job outcome, durable run records and timestamped logs. |
| `jobs/steps.py` | Pipeline steps more than one job runs (follow-ups, archive auth and enrichment), each declared once. |
| `jobs/catalog.py` | Every runnable job: its command, run title and options, shared by the CLI, Web, scheduler and Setup. |
| `jobs/supervisor.py`, `jobs/scheduler.py` | Worker/queue ownership and scheduled submission. |
| `jobs/reminders.py`, `jobs/interactive.py` | Notices and terminal interaction. |
| `web/server.py`, `web/deps.py` | FastAPI lifecycle, shared state, sessions and archive readiness. |
| `web/media_preview.py` | A photo's `?preview=1`: a large progressive JPEG without its trailing refinement scans. |
| `web/errors.py` | The one JSON error shape, `{"detail": {"code", "message"}}`, for every route. |
| `web/server_log.py` | The Web server's rotating log file and reading it for Settings > Logs. |
| `web/processes.py` | Archive-scoped process records used by personal Web commands and server startup. |
| `web/runtime_config.py` | Apply saved settings to running services under the shared lifecycle lock. |
| `web/setup_coordinator.py`, `web/jobs.py` | Setup transitions and the Web jobs list's state, last and next runs. |
| `web/runs.py` | The API's Run model, mapped from saved run records and worker snapshots, and the API's time format. |
| `web/cursors.py` | The opaque cursors every public list pages by: the sort key of a page's last item. |
| `web/availability.py`, `web/cards.py`, `web/articles.py`, `web/history.py` | Read presentation and observed history. |
| `web/post_model.py`, `web/card_cache.py` | The post model every post payload carries, and the stored feed cards built from it. |
| `web/conversation.py`, `web/more_replies.py` | A post with its parents and reply tree, as `/thread` returns it, and loading more of its replies from FxTwitter for a reader. |
| `web/avatar_cache.py`, `web/stats_cache.py`, `web/warmup.py` | Background caches and archive preparation. |
| `web/agent_connections.py` | Which agent last reached each MCP server, saved in `agent-connections.json` with a fingerprint of the app password it used, so replacing the password disconnects it. `routes/mcp.py` records it and `/api/access` reports it. |
| `mcp/protocol.py` | Answering MCP's JSON-RPC without the MCP SDK: tools, and resources for MCP Apps views. `web/routes/mcp.py` carries it over HTTP. |
| `mcp/client.py` | The tools' requests to the server's own routes, made in-process with the agent's credentials. |
| `mcp/tagging.py`, `mcp/rules.py` | The tagging MCP's tools over `routes/agent_tagging.py`, and the rules agents read, with the owner's preferences after them. |
| `mcp/archive.py` | The archive MCP's tools over the public API, with posts written out as compact text. It only reads. |
| `mcp/setup.py`, `mcp/guides/` | Each MCP server's connection name, path and app password, and the setup guides `routes/mcp_setup.py` serves. |
| `mcp/cards.py`, `mcp/cards.js`, `mcp/pager.js`, `mcp/sample.js`, `mcp/cards.html` | `show_posts`'s MCP Apps view: the `ui://` page a client frames in its chat, carrying the web app's feed card renderers and video player (`cards.py` lists them), which `cards.js` draws posts with. A result carries up to 20 posts, which `pager.js` steps through one card at a time, with the first post's pictures inlined as data: URIs. Clients limit a result's size, so the page loads each other post's pictures through the app-only `post_pictures`, and calls `show_posts` again itself when a host has cut the posts out of the result it passes on. The page's URI carries a hash of its content, since clients cache it by URI. Saved videos come whole through the host from the app-only `play_video` tool, and a quoted post opens in place of the card that quotes it. Cards take the chat's background, text and border colors when the host sends them, and Classic Dark or Light otherwise. The tagging MCP's `show_sample` sends the same page a first run's sample, which `sample.js` steps through as cards with each post's description and tags below, or lists as short rows. The tags a user crosses out there and their note on each post go to the agent as one chat message (`ui/message`), unless the host says it takes none; the page never changes a tag itself. That result carries no pictures; they all load through `post_pictures`. |
| `web/chirp_font.py` | Downloads X's Chirp font into the cache on start as the themes' default font, since TweetNook can't ship it; `routes/fonts.py` serves it. |
| `web/status.py`, `web/event_stream.py`, `web/notices.py` | What `/status` reports, the shared watcher behind `/events`, and durable notifications. |
| `web/replay_source.py`, `web/replay_placeholders.py` | Source-side replay and placeholder media. |
| `web/routes/` | HTTP resource groups; see the [API guide](search-and-web-api.md). |
| `web/index.html`, `web/fragments/`, `web/page.py`, `web/api_docs_page.py` | The page shell, per-feature markup, and the stdlib-only RapiDoc HTML renderer shared with the static Pages build. |
| `web/static/js/app.js` | `tweetApp()`, the page's Alpine component: shared state and the merge of the feature method factories. See [architecture](architecture.md#browser-ui). |
| `web/static/js/core/alpine.js` | Ends what a nested `x-if` or `x-for` drew when the element around its template goes away, which Alpine 3.13 doesn't. |
| `web/static/js/core/html.js` | The escaping `html` template, `rawHTML` and `escapeHTML`. |
| `web/static/js/core/http.js` | `apiErrorMessage` and `apiErrorCode`, which read that error shape. |
| `web/static/js/core/runs.js` | Reading the API's runs: their ISO times as seconds, their duration and their steps. |
| `web/static/js/feed/` | The post list, evicting distant cards, routes and navigation, conversations and quotes; `render/` builds feed card markup. |
| `web/static/js/media/` | Feed video playback and players, the order feed images load in (`loading.js`), the media viewer, and the motion of the viewer and phone post layer. |
| `web/static/js/features/` | One file per feature: Jobs and activity, Stats, tags (`tags.js` in the app, `tag-dialog.js` Post details, `tag-popover.js` where it goes and what its arrow points at, `tag-dialog-media.js` its Text tab and what that marks on the post, `post-history.js` its History tab), Setup (`setup.js` in the app, `setup-dialog.js` the dialog, `setup-extras.js` its extras, which are the add-ons' setups, `setup-tagging-figure.js` the animation on agent tagging's second page there), what every Settings page shares (`settings-page.js`: info symbols, the Saved mark and Search settings), saving `config.toml`'s values (`config.js`), the schedules, Appearance, notices, automated tagging, Add-ons (`addons.js`, a dialog component whose rows open an add-on's setup until it's done, then its nested page; OCR's state is there too, and agent tagging's, in `agent-tagging.js`, joins the same component), connecting an AI client to an MCP server (`mcp-setup.js`, shown by `fragments/settings/mcp-connect.html` on Setup's two agent pages, with the app password in `mcp-password.html` on the two add-ons' pages), the tweet menu and the profile card. |
| `web/static/js/*.js` | The header, moving between Settings' pages and the Tags, Logs and Advanced pages' logic (`settings.js`), Analytics helpers, Articles, search autocomplete and the filters it knows (`search-filters.js`), themes and the setup completion icons. |
| `web/static/css/` | One stylesheet per feature, linked in cascade order. `tailwind.css` is generated by `web-tools/`. |
| `web/static/vendor/` | Alpine and its plugins, copied by the `web-tools/` build. |

`scripts/build_setup_help.py` generates the in-app cookie guide. `scripts/build_pages_demo.py` builds the public fixture demo and static `/api/docs/` reference, and `scripts/prepare_demo_content.py` prepares approved demonstration content. `web-tools/` holds the Node asset build and browser diagnostics.
