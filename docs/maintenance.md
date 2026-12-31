# Maintenance

Back up your archive and media regularly, especially before moving an installation, upgrading, or pruning context posts. A JSON export is not a full backup.

## Starting and stopping

| Installation | Start | Stop or restart |
| --- | --- | --- |
| Foreground terminal | `tweetnook serve` | Press `Ctrl+C`; run `tweetnook serve` again to restart. |
| Personal background process | `tweetnook web start` | `tweetnook web stop` or `tweetnook web restart` |
| Linux service | `tweetnook service start` | `tweetnook service stop` or `tweetnook service restart` |
| [Docker](docker.md) | `docker compose up -d` | `docker compose stop` or `docker compose restart` |

## File locations

| Installation | Configuration | Archive and media | Cache |
| --- | --- | --- | --- |
| Personal Linux | `~/.config/tweetnook/` | `~/.local/share/tweetnook/` | `~/.cache/tweetnook/` |
| Personal macOS | `~/Library/Application Support/tweetnook/` | `~/Library/Application Support/tweetnook/` | `~/Library/Caches/tweetnook/` |
| Installer's Linux service | `/etc/tweetnook/` | `/var/lib/tweetnook/` | `/var/cache/tweetnook/` |
| Docker (inside container) | `/data/config/tweetnook/` | `/data/archive/tweetnook/` | `/data/cache/tweetnook/` |

Settings live in `config.toml`, and your archive lives in `archive.db` alongside the `media/` directory. Keep both directories together when backing up or moving TweetNook, and treat `config.toml` and session files as private.

Personal and direct Python installations honor `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, and `XDG_CACHE_HOME` (each points to a parent directory; TweetNook adds `tweetnook/`). The installer's global Linux command always runs as the `tweetnook` service user against the service paths above and ignores caller `XDG_*` variables.

## Backups and exports

### Full backups

1. Stop TweetNook and wait for any active job to finish (and make sure no CLI jobs are running).
2. Copy the entire archive/data directory (`archive.db`, `media/`, and any companion files) and configuration directory (`config.toml`) to your backup location.
3. Keep the backup private, since it contains account credentials and session files.
4. Start TweetNook again.

To restore, stop TweetNook, copy both directories back into place, verify the account running TweetNook owns and can write to them, then start TweetNook. Keep the backup until you have verified the restored archive opens normally.

### Exports

```bash
tweetnook export --out /path/to/posts.json
tweetnook export --collection bookmarks --query 'tag:architecture has:media' --out /path/to/posts.jsonl.gz
```

An export writes your saved posts as JSON for use in other tools. It can't be used to restore an archive, and can contain private post data, so keep it private.

- **`--collection`:** `all` (default), `bookmarks`, `likes`, or `tweets`.
- **`--query`:** Only the posts a [search](search.md) finds. Like search, this leaves out hidden posts; without a query, they are exported with `hidden` set to `true`.
- **`--related`:** Also export the saved posts around them, marked `"related": true`: their conversations, and the posts they quote, repost, or link to.
- **`--history`:** Add each post's availability history and Community Note versions.
- **`--raw`:** Add the X payload saved for each post, which makes a much larger file.
- **`--media`:** Bundle the downloaded media. This writes a ZIP holding `posts.json` and the photos and videos the posts name, so it can be as large as your media folder. The command warns about files that are missing or no longer match the checksum in `sha256`.
- **`--out`:** Where to write. End the name in `.jsonl` for one post per line, and add `.gz` to compress it. With `--media`, end it in `.zip` (or `.jsonl.zip`). Without this option, exports go to an `exports/` directory inside your data folder.

A `.json` file holds `schema_version`, details of the export, and a `posts` array. In a `.jsonl` file, each line is a post with its own `schema_version`. Posts have the fields the [API](api.md) returns, without `display`, and with these differences:

- `media` items have `file` and `thumbnail_file` in place of `download`. Each gives a `path` inside your data folder, which is also its place in a `--media` ZIP. Videos also carry the full text of their `captions`.
- A link `card` has the same file details in `image`.
- `ocr` holds the text read from the post's media.
- `links` have a `page` with the title and address found behind each link.
- `tags` say who wrote the description and, for generated tags, which agent and model made them.
- `source` says where the saved copy came from: `x`, `fxtwitter`, or `x_archive` (your official X export).

## Updates and add-ons

- **Linux background service:** Run `tweetnook update`. TweetNook stops the service, upgrades, and restarts it while keeping your archive, settings, and add-ons.
- **macOS or manual installer:** Stop TweetNook, then re-run the installer:

  ```bash
  bash -c "$(curl -fsSL https://github.com/gezerwezer/tweetnook/releases/latest/download/install.sh)"
  ```

  Pass `--reinstall` to reinstall the same version, or `--version VERSION` to install a specific published release (the installer refuses versions too old to open your archive).
- **Python package:** Run `uv tool upgrade tweetnook` or `python -m pip install --upgrade tweetnook` (keeping any optional extras you installed), then restart TweetNook.
- **Docker:** Follow [Docker updates](docker.md#updates).

> [!IMPORTANT]
> The first startup after an update may upgrade `archive.db`. On a large archive this can take several minutes while the web app waits to open. Do not stop TweetNook during an upgrade (on a Linux service, watch progress with `journalctl -u tweetnook`). Upgrading requires temporary free disk space (roughly 10% of `archive.db` from recent releases, or up to twice its size from older versions). If space is too low, TweetNook leaves the archive unchanged and shows how much space is needed in the web app.

## Settings and configuration

Most settings live in the web app (**Settings → Sync**, **Appearance**, **Access**, **Add-ons**, and **Advanced**) and save immediately as you change them. Active jobs keep the settings they started with, while new jobs pick up the updated values. **Restore defaults** under **Settings → Advanced** resets server settings while keeping your X login, web password, and app passwords (appearance settings belong to each browser). For the full list of settings, defaults, and environment overrides, see the [configuration reference](development/configuration-and-paths.md).

### Network access

The Python package defaults to port `8000` on all interfaces (`0.0.0.0`). The installer defaults to local-only (`127.0.0.1`) for personal installs and network access (`0.0.0.0`) for the Linux service. Change host and port under **Settings → Access** or in `config.toml`, then restart TweetNook:

```toml
[web]
host = "127.0.0.1"
port = 8000
```

In Docker, change the [published port](docker.md#settings) instead. Web password changes (in **Settings → Access** or with `tweetnook set-password`) take effect immediately without a restart.

### Editing `config.toml`

Stop TweetNook before editing `config.toml` by hand, then restart it. Only include settings you want to override:

```toml
[sync]
collections = ["bookmarks", "likes", "tweets"]

[schedule]
enabled = true
cadence = "daily"
time = "03:00"
timezone = "America/Detroit"
randomize_time = true
random_offset_min_hours = 0.0
random_offset_max_hours = 2.0

[check]
enabled = true
cadence = "weekly"
time = "04:00"
weekday = 0
```

Schedules accept `hours` (with `every_hours`), `daily`, `weekly` (`weekday` `0` = Monday through `6` = Sunday), or `monthly` (`day_of_month` `1`–`31`). Use `timezone = "local"` for the host timezone or an IANA name like `America/Detroit`.

### Credentials

Setup stores your X connection in `config.toml`. Direct Python installations also accept environment variables, which take priority over saved config values:

| Variable | Purpose |
| --- | --- |
| `TWEETNOOK_AUTH_TOKEN` | X session cookie. |
| `TWEETNOOK_CT0` | X CSRF cookie. |
| `TWEETNOOK_USER_ID` | Numeric X user ID (required for Likes and Your tweets). |

The installer's global Linux command runs as the `tweetnook` service account and discards caller environment variables. Save credentials for a Linux service through Setup or `/etc/tweetnook/config.toml`.

## Archive health and cleanup

```bash
tweetnook stats --detailed
tweetnook db check --full
tweetnook optimize
```

- **`tweetnook stats [--detailed]`:** Shows unique post counts, per-collection counts, backfill status, pending follow-up work, and storage totals.
- **`tweetnook db check [--full]`:** Checks SQLite database integrity (`--full` runs a deeper check). Checks report corruption without repairing it; if a check fails, back up the full data directory and work from a copy.
- **`tweetnook optimize`:** Reclaims unused SQLite space and optimizes the search index without deleting posts, media, exports, or logs. Needs temporary free disk space.
- **`tweetnook rehydrate`:** Rebuilds normalized fields from stored raw post JSON locally. It does not download missing media or repair damaged database files.

### Pruning out-of-scope context

`tweetnook prune` keeps all posts in your saved collections and removes conversation or linked-post context outside your current link-depth settings (including threads expanded manually that are not on a save path). Run it without flags first to preview what would be deleted, back up your archive, then pass `--apply` if the preview looks right:

```bash
tweetnook prune
tweetnook prune --apply
```

Pass `--max-linked-depth N` or `--reply-linked-depth 0|1` to preview or apply a different scope.

### Removing staged archive uploads

If you uploaded an official X archive `.zip` through the browser and want to delete the temporary uploaded copy afterward, open **Settings → Access → Run setup again** and clear the staged archive. Imported posts and media stay intact.

## Uninstalling the Linux service

`tweetnook service uninstall` stops and removes the managed Linux systemd service while keeping your archive data and configuration in place.

<a id="upgrade-or-migrate-an-older-archive"></a>

## Migration

To migrate an older TweetXVault (LanceDB) archive to TweetNook's SQLite format:

1. Stop the old app and make a full backup of `archive.lancedb/` and `media/`.
2. Install the `legacy-migration` add-on into your TweetNook environment. With the installer:

   ```bash
   bash -c "$(curl -fsSL https://github.com/gezerwezer/tweetnook/releases/latest/download/install.sh)" -- --legacy-migration
   ```

3. Place `archive.lancedb/` alongside `media/` in TweetNook's data directory (for a Linux service install, preserve `tweetnook` user ownership).
4. Start TweetNook and open Setup. When it detects `archive.lancedb/` with no SQLite archive yet, it offers **Migrate from TweetXVault**. Or run the migration from the terminal while TweetNook is stopped:

   ```bash
   tweetnook migrate
   tweetnook db check
   tweetnook stats
   ```

Review the migration summary (some older records may be skipped while the rest still migrate) and keep your backup until counts, search, and media look right in the new archive.
