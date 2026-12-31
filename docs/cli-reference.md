# CLI reference

Run `tweetnook --help` to list all command groups, or add `--help` after any command for its arguments and flags. Use `python -m tweetnook` instead of `tweetnook` when invoking a specific Python environment.

```bash
tweetnook --version
tweetnook sync --help
tweetnook import x-archive --help
```

## Common commands

| Task | Command |
| --- | --- |
| Sync selected collections and follow-up work | `tweetnook sync` (or `tweetnook sync all`) |
| Sync one collection | `tweetnook sync bookmarks`, `likes`, or `tweets` |
| Import an official X archive | `tweetnook import x-archive PATH` |
| Finish imported post details, then sync | `tweetnook import enrich` |
| Expand saved conversations | `tweetnook threads expand` |
| Refresh saved X Articles | `tweetnook articles refresh` |
| Download media and avatars | `tweetnook media download` |
| Fetch link previews | `tweetnook unfurl` |
| Read text in images and videos (OCR) | `tweetnook ocr run` |
| Check whether saved posts are still on X | `tweetnook check` |
| Search locally | `tweetnook search QUERY` |
| Show archive totals and storage stats | `tweetnook stats` |

Many commands accept `--limit N`, with the unit matching the job: timeline pages per collection for `sync`, posts for `import enrich`, items for `media download`, and files for `ocr run`. A limit on one stage does not bound later stages.

## Sync options

These options apply to `tweetnook sync`, `tweetnook sync all`, and the collection subcommands (`bookmarks`, `likes`, `tweets`). When using a subcommand, place options after its name (for example, `tweetnook sync bookmarks --limit 5`).

| Option | Effect |
| --- | --- |
| `--full` | Reset saved sync progress for the targeted collections and start from the top, keeping archived posts. |
| `--backfill` | Continue past already-archived posts to fetch older history and fill gaps. |
| `--catch-up` | Catch up Likes to where the last finished sync started (or after two consecutive pages of likes from a complete export), and backfill other collections normally. Cannot be combined with other sync modes. |
| `--head-only` | Fetch recent posts only and clear any saved backfill position. Cannot be combined with `--full` or `--backfill`. |
| `--limit N` | Fetch at most `N` timeline pages per collection. |
| `--skip-threads` | Skip conversation expansion. |
| `--skip-resurrection` | Skip rechecking unavailable posts. |
| `--skip-articles` | Skip fetching full X Article bodies. |
| `--skip-media` | Skip downloading media and avatars. |
| `--skip-unfurl` | Skip resolving links and link previews. |
| `--skip-ocr` | Skip local OCR (when OCR is set up). |

`--max-linked-depth N` and `--reply-linked-depth 0|1` are also available on `sync`, `sync all`, and `threads expand` (not on individual collection subcommands). See [Syncing](syncing.md) for automatic schedules and [post details](syncing.md#post-details).

## Import options

- `tweetnook import x-archive PATH` accepts a `.zip` export or extracted directory. Supported flags: `--offline`, `--defer-followup`, `--regen`, `--enrich` / `--no-enrich`, `--detail-lookups N`, `--sample-limit N`, and `--debug`. See [Importing](importing.md#import-options) for what each option does and which modes contact X.
- `tweetnook import enrich [--limit N]` processes eligible imported posts to fill in missing details, then catches up Likes and backfills other selected collections. `--limit` bounds enriched posts (not timeline pages); omit it to process all eligible posts.

## Post details and checks

| Command | Arguments and options |
| --- | --- |
| `articles refresh [TARGETS...]` | Optional post IDs or URLs; `--all` revisits already-complete Articles; `--limit N` caps automatic selection (ignored when targets are passed). |
| `threads expand [TARGETS...]` | Optional post IDs or URLs; `--refresh` revisits explicit targets; `--limit N`, `--max-linked-depth N`, `--reply-linked-depth 0|1`. |
| `media download` | `--limit N`, `--photos-only`, `--retry-failed`. |
| `unfurl` | `--limit N`, `--retry-failed`. |
| `check` | `--skip-saves`, `--skip-context`, `--skip-unavailable`, `--detail-budget N`. |
| `tag [TARGET]` | Legacy Gemini tagging (`--test`, `--limit N`, `--batch N`, `--model MODEL`). Use [AI agents](ai-agents.md#tagging-with-an-agent) for new setups. |

## Local OCR

| Command | Arguments and options |
| --- | --- |
| `ocr run` | `--limit N` (files: images, posters, videos); `--no-frames` skips video frames; `--retry-failed` retries errors; `--new-languages` re-reads files scanned before newly added script packs; `--new-model` re-reads files scanned by another model; `--force` re-reads everything. |
| `ocr models` | List detector sizes, available script packs, and what is downloaded. |
| `ocr model [DETECTOR]` | Select the text detector size (`tiny`, `small`, or `medium`), downloading it if needed. |
| `ocr download [PACKS...]` | Download the active OCR model (if missing) and named script packs (such as `korean` or `cyrillic`). |
| `ocr remove [PACKS...]` | Remove downloaded script packs, or add `--unused-models` to delete unused detector sizes. Saved OCR text is kept. |

Local OCR runs on CPU against downloaded media for saved, quoted, and linked posts. Once a model is downloaded (via `ocr download`, `ocr model`, Setup, or **Settings → Add-ons → OCR**), normal syncs also scan new media automatically. The default `tiny` detector handles most images quickly; `small` and `medium` improve dense or CJK text at higher CPU cost. The base model reads English, Chinese, Japanese, and Latin-script languages; script packs add Korean, Cyrillic, Devanagari, Thai, Greek, Tamil, and Telugu. You can stop a run anytime and resume where it left off.

## Browsing and exports

```bash
tweetnook view all --limit 20 --sort newest
tweetnook search 'from:alice has:video' --sort oldest
tweetnook export --collection bookmarks --query 'has:media' --out /path/to/posts.json
```

- **`view all|bookmarks|likes|tweets`:** Render posts in the terminal. Accepts `--limit N` (default `20`) and `--sort newest|oldest`.
- **`search QUERY`:** Search with the same [search syntax](search.md) as the web app. Accepts `--limit N` (default `20`), `--sort relevance|newest|oldest`, `--type post|article|post,article`, and `--collection bookmark|like|tweet` (comma-separated). Collection and sort apply before the limit.
- **`export`:** Export posts as JSON. Accepts `--collection all|bookmarks|likes|tweets`, `--query QUERY`, `--related`, `--history`, `--raw`, `--media`, and `--out PATH`. See [Exports](maintenance.md#exports) for what each adds and the file format.

## Server and service

| Command | Purpose |
| --- | --- |
| `serve` | Run the web server in the foreground. |
| `web start`, `stop`, `restart`, `status` | Manage a personal background web server. |
| `set-password` | Set or change the web sign-in password (takes effect on the next request). |
| `web app-password` | Print a new read-and-edit [app password](api.md#logging-in). Add `--read-only` for the reader password, `--revoke` to disable it, and `-y`/`--yes` to skip confirmation. |
| `service install` | Install and enable a Linux systemd service (requires root/`sudo`). Accepts `--user`, `--data-home`, `--config-home`, and `--cache-home` (absolute parent paths). |
| `service start`, `stop`, `restart`, `status` | Control the installed Linux systemd service. |
| `service uninstall` | Stop and remove the systemd unit while keeping archive data and config. |
| `update` | Upgrade a managed Linux service install and restart it. |

`serve`, `web start`, and `web restart` accept `--dev-tools` for the [developer replay workflow](development/web-and-jobs.md#developer-replay).

## Maintenance

| Command | Purpose |
| --- | --- |
| `stats [--detailed]` | Show collection counts, sync timestamps, pending work, and storage totals. |
| `db check [--full]` | Run an SQLite integrity check. |
| `optimize` | Reclaim unused SQLite space and optimize the search index. |
| `prune` | Preview context posts and media outside your current depth settings. Pass `--apply` to delete them (back up first); accepts `--max-linked-depth N` and `--reply-linked-depth 0|1`. |
| `rehydrate` | Rebuild normalized database fields from stored raw post JSON. |
| `migrate` | Migrate an older LanceDB archive to SQLite (requires the `legacy-migration` extra). |
| `auth check` | Test your configured X session cookies and API readiness. |
| `auth refresh-ids` | Refresh X GraphQL query IDs from X's web bundles. |

Read [Maintenance](maintenance.md) before running `prune --apply`, `rehydrate`, or `migrate`.

## Environment variables

Environment variables override values in `config.toml`:

| Variable | Purpose |
| --- | --- |
| `XDG_DATA_HOME`, `XDG_CONFIG_HOME`, `XDG_CACHE_HOME` | Override parent directories for archive data, configuration, and cache (`tweetnook/` is placed inside each). |
| `TWEETNOOK_AUTH_TOKEN`, `TWEETNOOK_CT0`, `TWEETNOOK_USER_ID` | Supply X session credentials without storing them in `config.toml`. |
| `TWEETNOOK_WEB_HOST`, `TWEETNOOK_WEB_PORT` | Override the web server bind address and port (locks the address in Settings). |
| `TWEETNOOK_DEV_TOOLS` | Set to `1` to enable developer replay tools (same as `--dev-tools`). |

Sync pacing and thread-depth settings (`TWEETNOOK_PAGE_DELAY`, `TWEETNOOK_DETAIL_DELAY`, `TWEETNOOK_TIMEOUT`, `TWEETNOOK_MAX_RETRIES`, `TWEETNOOK_MAX_LINKED_DEPTH`, `TWEETNOOK_REPLY_LINKED_DEPTH`, and related backoff/cooldown settings) can also be set via environment variables.

## Exit codes and shell completion

Most commands exit `1` on a local configuration or archive error, `2` on a remote or job failure, and `130` when an enrichment run is interrupted. A nonzero exit does not mean nothing was saved; completed pages and items remain in your archive.

Run `tweetnook --install-completion` to add tab completion for your shell, or `tweetnook --show-completion` to inspect or customize the completion script.
