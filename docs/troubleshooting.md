# Troubleshooting

Start with **Jobs** and **Settings → Logs**. A job's log shows which step failed, and the **Server** tab records server-level events such as skipped scheduled syncs or startup failures (also saved at `logs/server.log` in your data directory). Remove X cookies, passwords, and private post content before sharing any log output.

## Server won't open or exits on startup

Check whether TweetNook is running (`tweetnook web status`, `tweetnook service status`, or `docker compose logs`). If you started it with `tweetnook serve`, that terminal window must stay open.

- **Blank or unreachable right after an update:** The first startup after an upgrade may migrate `archive.db`, which can take several minutes on a large archive while the web app waits to open. Check the service log before restarting.
- **Works locally, unreachable from another device:** Open the server's LAN IP rather than `localhost`, check your firewall, and make sure **Settings → Access → Server address** listens on your network (restart TweetNook after changing host or port). For Docker networking or volume permissions, see [Docker troubleshooting](docker.md#if-it-doesnt-start).
- **Port already in use:** Stop the existing TweetNook process or change the port. Starting a second copy does not replace the first.

### Reading startup errors

A personal background server discards terminal output, so stop it and run in the foreground to see startup errors:

```bash
tweetnook web stop
tweetnook serve
```

For the installer's Linux service, check the journal log first (add `sudo` if permission is denied):

```bash
journalctl -u tweetnook.service -n 100 --no-pager
```

To test a Linux service install in the foreground, stop the service first so the port is free:

```bash
tweetnook service stop
tweetnook serve
```

Press `Ctrl+C` when finished and switch back with `tweetnook web start` or `tweetnook service start`.

### Forgotten web password

Reset the password from the terminal on the same installation:

```bash
tweetnook set-password
```

The running server accepts the new password on the next request without restarting.

## X connection errors

Sign in to x.com in a desktop browser, copy fresh `auth_token` and `ct0` cookies in full, and update **Settings → Access → X login** (verify your numeric user ID as well if Likes or Your tweets fail). Test the connection with:

```bash
tweetnook auth check
```

If syncs suddenly fail with unexpected X errors while your cookies are still valid, refresh X's web query IDs:

```bash
tweetnook auth refresh-ids
```

On direct Python installs, `TWEETNOOK_AUTH_TOKEN`, `TWEETNOOK_CT0`, and `TWEETNOOK_USER_ID` override values saved in `config.toml`; see [credentials](maintenance.md#credentials). Keep your archive and live connection on the same X account.

## Slow, stalled, or skipped syncs

Large first syncs take time, and follow-up stages (threads, Articles, media, OCR) continue after timelines finish. Check the active stage in **Jobs** and let rate-limit cooldowns complete.

- **Stopping and resuming:** Stopping a sync keeps every post already saved; the next sync picks up where it left off. From the terminal, use `--limit` or `--skip-*` flags for shorter runs (see [Syncing](syncing.md)).
- **Another job already running:** TweetNook runs archive-changing jobs one at a time. Wait for the active job to finish, or check **Settings → Logs → Server** if a scheduled sync was deferred or skipped.
- **Disk full:** Free space for both `archive.db` and `media/` before resuming.
- **Scheduled syncs not running:** Confirm the host stays awake and TweetNook stays running, **Sync automatically** is enabled with collections selected under **Settings → Sync**, and check your timezone and random delay window.

## Missing posts, media, or details

X does not always return your full history of older tweets and likes, so importing an [official X archive](importing.md) is the best way to bring in older history. After importing, connect X and run **Continue enrichment** (or `tweetnook import enrich`) to fill in missing details and catch up collections.

| Situation | What to do |
| --- | --- |
| Media or link previews stopped partway through | Re-run **Download media** or **Refresh link previews** in **Jobs** to continue. |
| Media or link previews marked failed | Fix the underlying error, then enable retry failures in **Jobs** or run `tweetnook media download --retry-failed` / `tweetnook unfurl --retry-failed` (normal syncs skip prior failures). |
| Media missing after an offline import | Run **Download media**; it fetches saved public media URLs without X cookies. |
| Imported posts missing account-only details | Connect X, then select **Continue enrichment** above the feed. |

Archived text, media, and Articles stay readable with a notice when a post is later deleted on X. A placeholder means no content was captured before the post became unavailable.

## Search and tags

If an expected post is missing from search results, switch to **All tweets**, clear extra filters, or search `is:hidden`. Plain keywords do not check tag names or saved descriptions; use `tag:` for tags and `in:description` for descriptions (see [Search](search.md)).

## AI agents (MCP)

- **`401 Unauthorized`:** The app password is missing, mistyped, or was regenerated. Copy the current password from **Settings → Add-ons** and update your client config.
- **`409` (`setup_required`):** Finish TweetNook's first-run Setup in the browser before connecting an agent.
- **Connection refused or timed out:** `localhost` and `127.0.0.1` work only on the computer running TweetNook. From another device, use the network address shown in **Settings → Add-ons** (or your host machine's IP and published port in Docker) and ensure **Settings → Access → Server address** listens on your network.
- **Tools do not show up after setup:** Start a new chat session or restart the client so it loads the new MCP server.
- **Claude Desktop / `mcp-proxy` fails to start:** Make sure `uv` is installed and the config uses the absolute path to `uvx` (`which uvx` on macOS/Linux, `where uvx` on Windows), then inspect Claude Desktop's MCP logs.

## Wrong archive or mismatched counts

The installer's global Linux command always targets the service archive (`/var/lib/tweetnook/`), whereas direct Python installs use your user directories or `XDG_*` variables. Check [file locations](maintenance.md#file-locations) if two commands appear to open different archives.

## Getting help

When opening an issue in the [issue tracker](https://github.com/gezerwezer/tweetnook/issues), include:

- Your TweetNook version (`tweetnook --version`)
- Operating system and install/startup method (installer service, personal install, Docker, or pip/uv)
- What you ran or clicked, plus the relevant lines from **Jobs** or `logs/server.log` with cookies, passwords, and private posts removed

For database checks, backups, and updates, see [Maintenance](maintenance.md).
