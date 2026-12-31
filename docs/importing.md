# Imports

An official X data export is the best way to bring in years of older tweets, likes, and media that syncing alone may not reach.

## What an X archive includes

- **Included:** Your authored tweets, deleted tweets (if present in the export), likes, and media bundled with your tweets.
- **Left out by X:** Bookmarks are not included in official exports, and exported likes only carry a post ID with partial text or a link.

## What an import does

Every import loads your tweets, deleted tweets, likes, and bundled media from the export onto disk, and anything saved so far stays in your archive if a run is interrupted. Unless you choose an offline import (**Jobs → Import X archive → Offline import** or `--offline`), TweetNook also looks up missing post details for incomplete likes and other partial entries through FxTwitter (for public posts) and your X account if connected.

What happens next depends on how you started the import:

- **During Setup:** TweetNook also downloads remaining media and video captions from the export. Once preparation succeeds and you finish Setup with X connected, it automatically starts **First sync** to finish any remaining details and sync your chosen collections (including bookmarks).
- **From Jobs or the command line:** If X is connected, the import reconciles tweets and likes represented in the export alongside filling in missing details, without syncing bookmarks or running a separate media download. Run **Sync** or **Download media** afterward to bring in bookmarks and remaining media, or pass `--defer-followup` on the command line to download media instead of reconciling.

## Download your archive

Request your archive from [X's download page](https://x.com/settings/download_your_data) (in X: **Settings and privacy → Your account → Download an archive of your data**). X prepares the file and notifies you when the `.zip` is ready. See the [X archive-download guide](https://help.x.com/en/managing-your-account/how-to-download-your-x-archive) for account-side steps. Keep the original `.zip` somewhere safe.

## Import in the browser

During **Setup**, upload the `.zip` file you downloaded from X and start the import. You can finish connecting your X account and choosing collections while it runs in the background. Once preparation succeeds and Setup finishes with X connected, TweetNook starts your first sync automatically.

If you have already finished Setup, you can import an archive anytime from **Jobs → Import X archive** (which also offers **Offline import** and **Replace the earlier import**), or reopen Setup from **Settings → Access → Run setup again**.

Watch progress in **Jobs**; full logs are kept under **Settings → Logs**. After importing through Setup, you can clear the uploaded `.zip` from the same step — removing that temporary upload keeps all imported posts and media.

## Import from the command line

Pass either the `.zip` file or an extracted archive folder:

```bash
tweetnook import x-archive /path/to/twitter-archive.zip
tweetnook import x-archive /path/to/extracted-archive
```

By default, a CLI import loads local files, reconciles tweets and likes represented in the export if X is connected, and fills in missing post details. Run `tweetnook media download` afterward to fetch media absent from the export, or pass `--defer-followup` to load, fill details, and download media without running a sync.

To import only from local files without making any network requests:

```bash
tweetnook import x-archive /path/to/twitter-archive.zip --offline
```

Without `--offline`, imports look up public post details through FxTwitter by default even when X is not connected (unless FxTwitter is turned off in **Settings → Advanced**).

## Importing multiple archives

If you have downloaded more than one X archive over the years, you can import all of them into the same TweetNook archive. Start with your newest export, then import older ones afterward from **Jobs → Import X archive**, by reopening Setup (**Settings → Access → Run setup again**), or from the command line.

Importing an older export does not discard data from newer imports or live syncing. Instead, it merges in posts, likes, and media that disappeared from X before your newer export was made. Leave **Replace the earlier import** (or `--regen`) off so previous imports are kept.

## Import options

| Option | What it does |
| --- | --- |
| `--offline` | Import only local data and bundled media, without contacting X or FxTwitter. |
| `--no-enrich` | Sync collections if connected, but postpone filling in individual incomplete posts. Use `--offline` to skip all network requests. |
| `--detail-lookups 100` | Fill in at most 100 incomplete posts during this import (works even with `--no-enrich`; `0` means no cap). |
| `--defer-followup` | Import, fill in details, and download media now without running a live collection sync (matches what Setup runs). |
| `--regen` | Remove posts and media from previous archive imports before reimporting. Back up first. Posts collected by live syncing are kept. |
| `--sample-limit 100` | Trial import capped at 100 items per category (still reads the full archive). Re-run without it for a full import. |
| `--debug` | Print detailed timing diagnostics for troubleshooting. |

## Resume an import

If an import stops partway through, everything saved so far stays in your archive:

- **Interrupted local import:** Re-run the same command (or upload the archive again). TweetNook recognizes already completed archives and avoids duplicating posts, while a newer export adds new content.
- **Incomplete post details:** If imported posts still need details, a banner at the top of the feed shows how many remain. Connect X and click **Continue enrichment** (or resume **First sync** in **Jobs** if it is waiting or needs a retry), or run:

  ```bash
  tweetnook import enrich
  ```

  This fills in remaining imported posts, then catches up your configured collections. Pass `--limit 100` to cap how many imported posts are completed before syncing collections. After a complete export, **First sync** stops walking Likes once it reaches your last sync or overlaps your imported likes; run `tweetnook sync likes --backfill` if you want to scan further back for gaps.
- **Pending or failed media:** Run **Download media** in **Jobs** (or `tweetnook media download`). Previously failed downloads are skipped unless you enable **Retry failed downloads** in **Jobs** or run:

  ```bash
  tweetnook media download --retry-failed
  ```

## After importing

Some older posts will remain deleted, protected, or unavailable on X. TweetNook keeps whatever the export contained, and can still fill in posts later if an account becomes available again.

Likes can be browsed in liked order as well as by post date. Older archive history has approximate ordering in X's export, so the oldest likes are not an exact timestamped log.

Next, see [syncing and post details](syncing.md#post-details) for threads, Articles, and media, or [maintenance](maintenance.md) for backups and moving an archive.
