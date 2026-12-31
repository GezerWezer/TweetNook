# Testing

Use offline fixtures and temporary archives for normal development. Live X or Gemini requests need explicit intent and private credentials; they aren't part of the ordinary test suite.

## Python checks

```bash
uv sync --group dev
uv run pytest
uv run ruff check .
uv run ruff format --check .
```

`.github/workflows/ci.yml` runs these on every branch push and pull request, on Python 3.12 and 3.14, along with every `tests/js/` harness. It fails on imports that point from a lower layer to a higher one and on files over the 1,200-line limit (`uv run python scripts/check_structure.py --strict`; the layers are listed in the [module reference](module-reference.md#layers)), lists files over the 800-line budget, and fails on pyright errors (`uv run --with pyright==1.1.403 pyright tweetnook`, with the `automated-tagging` extra installed so the tagging modules' SDK imports resolve). A file that can't be brought under the limit by moving code goes in the script's `SIZE_EXEMPT` with a ceiling at its current size, so it can't grow. The script also lists, without failing, underscore names that one module imports from another, which often mark a split that cut through a single concern.

Optional tagging tests need `uv sync --group dev --extra automated-tagging`; migration tests may need `--extra legacy-migration`. Keep a minimal-install test path too, so ordinary imports, browsing and manual tags continue working without optional SDKs.

Existing failures should be recorded with their command and scope. Targeted tests are useful while iterating; broaden validation when the change crosses a boundary or leaves a concern unresolved.

## Test suites

| Change | Starting tests |
| --- | --- |
| CLI/help and selected collections | `tests/cli/`, `tests/test_cli_web.py`, `tests/test_cli_service.py` |
| Config and paths | `tests/test_config.py`, `tests/test_config_ownership.py`, `tests/test_passwords.py`, web configuration routes |
| Client and sync | Client, query-ID, auth, pagination and sync suites |
| Import and deferred Setup work | Archive-import, Setup routes and server-first suites |
| Storage and search | SQLite storage, search, pagination, like order and database-performance suites |
| Availability and note history | FxTwitter, check, resurrection and web availability suites |
| Load more replies | `tests/storage/test_fx_replies.py` (what a page of replies may add), `tests/web/test_more_replies.py` (when it's offered and how far one press goes, with a stand-in FxTwitter), `tests/web/test_replies_routes.py`, `tests/test_media.py` (a few posts' files), `tests/storage/test_connection.py` (waiting for the write lock beside a job), `tests/js/test_web_more_replies.cjs` (the button and the replies it adds) |
| Enrichment and local assets | `tests/threads/`, `tests/test_articles.py`, `tests/test_media.py`, `tests/test_core_avatars.py`, `tests/test_unfurl.py`, `tests/test_note_links.py`, `tests/test_author_links.py`, `tests/test_resource_failure.py` |
| Captions and alt text | `tests/test_captions.py`, `tests/test_media.py`, `tests/agent_tagging/test_results.py` and archive MCP tests |
| OCR | `tests/test_ocr.py` (saved text, line rules, run and command, with a stand-in model), `tests/test_ocr_media_files.py` (image and video decoding, frame times, and script packs), `tests/test_ocr_video.py` (when a video is looked at for new text, following lines, and which are kept), `tests/test_ocr_lines.py` (comparing and merging a video's lines), `tests/test_ocr_models.py` (downloads, with a stand-in server), `tests/collection_sync/test_runs_and_followups.py` (OCR as a sync's last follow-up), `tests/search/test_media_text.py`, `tests/web/test_ocr_routes.py`, `tests/web/test_ocr_settings_routes.py`, `tests/js/test_web_tag_dialog.cjs` (Post details: where its popover goes, the quoted post inside it, and the text listed for the post's media) |
| Gemini | Optional tagging, SDK, prompts, media tags, RPD and web tagging suites |
| Settings | `tests/js/test_web_settings.cjs` (saving each change, the schedules, Search settings, the Advanced page), `tests/js/test_web_auto_tagging.cjs`, `tests/js/test_web_access.cjs`, `tests/test_config.py` (the Advanced page's schema) |
| Add-ons | `tests/js/test_web_addons.cjs` (each one's state, and whether it opens its setup or its page), `tests/js/test_web_setup_extras.cjs` (the setups, from Setup and from Settings, and the one-time update popup) |
| Agent tagging and MCP | `tests/js/test_web_agent_tagging.cjs` (its page), `tests/mcp/` (both MCP servers over HTTP through the real routes, their app passwords, and the transport), `tests/web/test_mcp_setup_routes.py` (the setup guides), `tests/js/test_web_mcp_setup.cjs` (the connections' setup and app passwords), `tests/js/test_mcp_cards.cjs` (cards drawn in an MCP client's chat), `tests/agent_tagging/`: the picker, results and warnings, retagging Gemini's posts, cleanups and undo, audit and backfill, and the internal routes with real image and video files; `tests/test_post_tags.py` for the tag tables |
| Jobs and schedules | Supervisor, pipeline, activity-history, scheduler and jobs-route suites; `tests/web/test_status_routes.py` and `tests/web/test_event_stream.py` (`/status`, `/events`); `tests/test_job_resource_ownership.py` |
| Browser presentation | Python asset assertions and `tests/js/` harnesses |
| Post model and feed cards | `tests/web/test_post_model.py`, `tests/web/test_tweet_availability.py`, `tests/web/test_card_cache.py` (stored cards and what retires them), `tests/js/test_web_feed_render.cjs`. A change meant to alter cards updates the `model` or `markup` recorded in `tests/fixtures/web_raw_tweets.json` in the same commit |
| Public API (`/api/v1`) | `tests/web/test_api_contract.py`: the OpenAPI contract, and responses checked against the models in `web/schemas/`. A change to a public response updates its model and `docs/openapi-v1.json`. `tests/web/test_errors.py`: the error shape |
| Replay and server lifecycle | `tests/test_dev_replay.py`, `tests/web/test_dev_replay_routes.py`, `tests/web/test_server_first.py`, `tests/web/test_setup_coordinator.py` (the jobs Setup starts), `tests/web/test_deps_server.py` |
| Chirp font download and route | `tests/web/test_chirp_font.py` |
| Docker image | `scripts/check_docker_image.sh IMAGE`, after `docker build -t IMAGE .`. It starts the image twice with `compose.yaml`, on one volume and a free port, and checks the user, libraries, published port, health check, saved settings and shutdown. CI runs it on both architectures |
| Installer or release | Installer/system-install/service, package and demo tests |

Use the actual filenames under `tests/` when selecting a command. The [module reference](module-reference.md) maps operations to their owners.

For storage changes, cover repeated opens, rollback, source precedence, raw-capture retention, skipped migration rows and derived-index refresh. Upgrades start from `tests/fixtures/schemas/`, the schema each release created, and must end identical to a fresh archive. A change that raises `SCHEMA_VERSION` adds the fixture for the schema the latest release ships (`uv run python scripts/dump_release_schema.py <tag>`) and lists it in `RELEASED_SCHEMAS`. Availability tests need public-provider failures, ambiguous results, protected fallback, quote scope and observed note changes. Enrichment checks should exercise explicit targets, retry state, quoted content and file boundaries.

For job and server changes, cover startup without storage, Setup completion, manual queues, saved results, event-stream reconnection, shutdown and session authentication. Scheduler tests inject clocks and offsets for save/restart behavior, conflicts, month ends and timezone transitions. Tagging tests mock the provider while exercising reservations, retries, incomplete usage and previews that spend allowance without changing tags.

## Browser assets

```bash
for harness in tests/js/test_*.cjs; do node "$harness"; done
```

The `test_web_*.cjs` files cover one feature each (Setup, Jobs, the media viewer, navigation, and so on) and share `web_harness.cjs`: a fake browser context, script loading, Alpine scope merging, a small HTML parser and the test runner. Run the one for the feature you changed while iterating.

`test_html.cjs` loads `core/html.js` on its own and checks its escaping. `test_alpine.cjs` checks `core/alpine.js` against a stand-in for Alpine's teardown. `test_http_errors.cjs` does the same for `core/http.js`, which reads API errors. `test_themes.cjs` checks every theme's text contrast against the surfaces it is drawn on, and what a seed's shape, edge and font options produce. `test_api_docs.cjs` loads `themes.js` and `api-docs.js` as the API reference page does and checks which classic theme it paints, what its toggle saves, and that a jump to a section stops below the glass header. `test_media_playback.cjs` runs each playback case twice: in the whole app, and against `media/player.js`, `media/text-match.js` and `media/video.js` alone with a bare host, so the video module stays loadable without `app.js` (cases that drive the media viewer run only in the app). `test_nook_golden.cjs` renders every Nook animation, the player and the pages-pile controller frame by frame and compares the frames' hashes with `tests/fixtures/nook_golden.json`; after an intended drawing change, rerecord it with `node tests/js/nook_golden.cjs --write` and say what changed in the commit. `test_nook_svg.cjs` checks that the vector renderer in `nook/svg.js` draws each frame as `rig.composeSvg` does. `test_nook_pixel.cjs` checks the Windows 95 and Steam Green sprites, their expressions and props, and switching back to the vector artwork. `test_nook_choreo.cjs` checks what `nook/choreo.js` compiles beats, loops, gestures, eye morphs and layers into, that `idle-snappy-blink`'s rows rebuilt as beats draw byte-identical frames, and that its clips play in NookPlayer and draw in NookSvg; both harnesses share the NookSvg frame check in `nook_svg_check.cjs`. `test_nook_packs.cjs` checks that `nook/packs.json` lists every Nook file once, loads each family file before its members and gives each host every animation its code names, and that the pack bundles leave out the studio labels and draw every animation as the golden recording does. `test_nook_drag.cjs` throws `nook/pilot.js` around a stub window (it gets home from everywhere, never jumps or leaves the window, and can be caught out of every way home), checks when `features/nook-drag.js` swaps the page's Nook for the canvas and back, and checks the desktop themes' layer over the canvas (its sprites match the page's, are never cut off, and go when Nook is home). `test_template_names.cjs` fails when an Alpine expression in the assembled page (`index.html` and `fragments/`) reads a name that its scope (x-for aliases, x-data objects and components, page-script and browser globals) doesn't define.

The harnesses load the browser scripts in the order the assembled page lists them, through `tests/js/page_scripts.cjs` (whose `pageHtml()` assembles the page like `web/page.py`), so a new script needs only its `<script>` tag. Scripts up to `app.js` are always loaded; later ones are added per test with `appScriptsWith()`.

These are Node harnesses, not a substitute for opening the UI. For layout, navigation, fullscreen media, keyboard focus and touch gestures, verify the interaction in a browser and capture the relevant viewport/state.

After changing bundled dependencies or Tailwind input, run the [asset build](../../web-tools/README.md) and review generated changes. Ordinary JS/CSS source edits don't all require reinstalling Node dependencies.

## Documentation checks

```bash
uv run python scripts/build_setup_help.py
uv run pytest tests/test_setup_help.py tests/test_web_assets.py
```

Validate local links and heading fragments, parse fenced TOML/JSON, and run `bash -n` over shell examples. Walk visible CLI `--help` pages in isolated XDG roots. Compare the configuration reference against `AppConfig` defaults and flags against the command tree. `tests/web/test_api_contract.py` compares the API index with the registered routes and the OpenAPI document with `docs/openapi-v1.json`. Update those references when their source definitions change. Help should not create a config just by being viewed.

Preserve the browser section/step structure consumed by the Setup-help builder, including slash-separated browser aliases used for tab labels. Cookie names need to appear as individual code blocks for each supported browser, and the generated caution needs to explain password-level sensitivity.

## Performance checks

Use query-plan assertions for indexed ID, relation and filter access. Verify count/index cache invalidation after writes and rollback. Page through data large enough to reveal work proportional to the full archive, and check deep-feed detail navigation separately from the first page.

Tests should establish user-visible behavior or a meaningful safety/performance property. Avoid tests that only reproduce the implementation's internal shape without testing its result.

File-publication regressions inject failures after real writes, on close and on replacement (`tests/test_export.py`, `tests/test_file_publication.py`). Resource-ownership tests use event barriers for cancelled FxTwitter requests, late uploads and outstanding worker callbacks; configuration tests interleave saves and delayed application against temporary files. `tests/test_cache_recovery.py` checks corrupt derived pricing content.
