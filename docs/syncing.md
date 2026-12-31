# Syncing

Syncing pulls new bookmarks, likes, and tweets from X and then completes their surrounding details in the background. Configure what syncs and when in **Settings → Sync**, or start a sync or individual task anytime from **Jobs**.

## What a sync does

1. **Fetches your collections:** Pulls new posts from your selected collections (**Bookmarks**, **Likes**, **Your tweets**) and continues working back through older history if an earlier sync stopped partway.
2. **Completes post details:** Expands conversation threads and quoted or linked posts, refreshes X Article previews to full text, downloads photos, videos, GIFs, posters, avatars, and X video captions, fetches link previews, and runs local OCR on newly saved images and videos if OCR is enabled.

Each follow-up step can also be run on its own from **Jobs** or skipped on the command line.

## Collections and manual syncs

In **Settings → Sync → What to sync**, choose **Bookmarks**, **Likes**, **Your tweets**, or any combination (**Bookmarks** and **Likes** are enabled by default). Likes and Your tweets require your numeric User ID; [Connect X](getting-started.md#connect-x) shows where to find it.

To start a sync now, open **Jobs** and choose **Sync**, or run:

```bash
tweetnook sync
```

To sync a single collection once:

```bash
tweetnook sync bookmarks
tweetnook sync likes
tweetnook sync tweets
```

## Automatic syncing

Turn on **Sync automatically** in **Settings → Sync**. Choose an hourly interval, a daily time, a weekday, or a day of the month (monthly syncs fall back to the last day of shorter months).

For daily, weekly, and monthly syncs, you can pick a **Time zone** and add a **Random delay** after the chosen time. For example, a `03:00` sync with a `0` to `2` hour delay runs sometime between `03:00` and `05:00`. Hourly intervals count from when you save and from each automatic attempt; manual syncs do not reset the timer.

Automatic syncing runs while TweetNook is running and the computer is awake. Closing your browser tab does not stop it, though stopping a foreground `tweetnook serve` process or shutting down the machine will. Use Docker or the Linux background service for unattended syncing.

## First sync and resuming

A large collection can take several syncs to catch up. X does not always return your full history of older tweets and likes (and older posts may already be gone), so an [official archive import](importing.md) helps fill in older history.

If you stop a sync or hit X rate limits, everything already saved stays in your archive and the next sync picks up where it left off. TweetNook runs archive-changing jobs one at a time, and an overdue automatic sync can run once after a server restart before returning to its normal interval.

### Sync options

For a shorter terminal sync, cap the number of timeline pages fetched per collection (follow-up tasks still run afterward):

```bash
tweetnook sync --limit 10
```

Other modes are available from **Jobs → Sync** options or the command line:

- **`--head-only`:** Fetch only new posts and clear any saved position in older history.
- **`--backfill`:** Walk past already-known posts to look for older gaps.
- **`--full`:** Reset saved sync progress and re-walk the collection while keeping archived posts.
- **Skip follow-ups:** Pass `--skip-threads`, `--skip-articles`, `--skip-media` (also skips video caption checks), `--skip-unfurl`, `--skip-ocr`, or `--skip-resurrection` to leave a step for later.

See [CLI reference](cli-reference.md#sync-options) for all flag combinations.

### Sync status

Check **Settings → Logs** whenever a sync finishes with warnings or stops early:

- **Completed:** The sync reached the end. A follow-up task (media, Articles, conversations, link previews, or OCR) can still have had errors; the log marks them, and you can re-run that task separately.
- **Failed:** A connection, storage, or worker error stopped the sync before completion.
- **Stopped:** The sync stopped because you cancelled it.
- **Interrupted:** The process exited unexpectedly before recording a final status.

## Post details

Normally TweetNook completes threads, Articles, media, and link previews automatically during a sync. You can also run any of them on their own from **Jobs** or the terminal; **Jobs** and **Analytics** show how many items are still waiting.

### Conversations and quotes

**Expand conversations** fetches replies, the author's thread, and quoted or linked posts up to your configured link depth (default `50` hops from saved posts and their authors' threads; set to `0` to disable linked discovery). Following links inside other people's replies is off by default and can be enabled (up to `1` hop) under **Settings → Advanced → Linked posts**.

```bash
tweetnook threads expand --limit 50
tweetnook threads expand https://x.com/example/status/123456789 --refresh
tweetnook threads expand --max-linked-depth 10 --reply-linked-depth 1
```

Explicit targets can be tweet IDs or post URLs. `--refresh` requires explicit targets and re-fetches them even if already expanded. `--max-linked-depth` and `--reply-linked-depth` also work on `tweetnook sync` and `tweetnook sync all`.

### Articles

**Refresh articles** fetches full X Article text and embedded media where only a preview was saved:

```bash
tweetnook articles refresh --limit 20
tweetnook articles refresh --all
tweetnook articles refresh 123456789
```

`--all` refreshes every archived Article and cannot be combined with explicit targets; `--limit` caps automatic selection. If an older capture missed Article metadata altogether, run `tweetnook sync --backfill` first.

### Media and captions

**Download media** saves photos, videos, GIFs, video posters, avatars, and X link-card preview images locally on disk, and checks X video playlists for subtitles and captions (including for already-downloaded videos):

```bash
tweetnook media download
tweetnook media download --photos-only --limit 100
tweetnook media download --retry-failed
```

Progress and limits count media items (a video and its poster count as one item). Normal syncs and downloads skip previously failed items; enable **Retry failed downloads** in **Jobs** or pass `--retry-failed` to try them again.

### Link previews

**Link previews** resolves shortened `t.co` links and saves page titles, descriptions, and site metadata:

```bash
tweetnook unfurl --limit 100
tweetnook unfurl --retry-failed
```

This contacts the linked websites and saves metadata for the preview card rather than a full copy of the page. Pass `--retry-failed` to revisit links that failed earlier.

### Imported posts

Select **Continue enrichment** above the feed (or resume **First sync** in **Jobs** when it is waiting or needs a retry), or run `tweetnook import enrich` to finish filling in incomplete posts from an official X export and catch up your collections. See [Imports](importing.md#resume-an-import) for details.

## Availability checks

Availability checks record whether your archived posts are still live on X, flag ones that disappear (searchable with `is:missing`), catch previously unavailable posts if they come back, and keep a history of Community Notes edits. Saved content always stays in your archive even when a post disappears from X.

### Running checks

Availability checks are off by default. Turn on **Look for missing tweets and community notes** under **Settings → Sync → Check saved tweets** (Daily, Weekly, or Monthly), or run one manually from **Jobs → Availability check** or the terminal:

```bash
tweetnook check
```

By default, a check covers your saved posts, their quoted posts, and previously unavailable posts that are due for another look. You can optionally check surrounding conversation context across runs under **Settings → Advanced → Checks**.

### Results

| Result | What it means |
| --- | --- |
| Still on X | The post was accessible during the check. |
| Restored | A previously unavailable post became accessible again. |
| Unavailable | The post could not be accessed (saved content stays in your archive). |
| To recheck | Needs one more check before marking the post unavailable. |
| Protected | Access depends on the account and your X login. |
| Failed | The check did not get a usable answer this time. |

### Privacy and FxTwitter

Public availability checks use FxTwitter and send the checked post IDs (plus the author's account ID when a post returns 404, to tell a deleted post apart from a suspended or closed account). **Load more replies** sends the ID of the post you open. Posts that require login are checked separately using your X cookies.

In **Settings → Advanced → FxEmbed**, you can point FxTwitter to a custom or self-hosted instance, or disable it completely. Disabling FxTwitter turns off the availability-check job and **Load more replies**; normal syncs can still recheck unavailable posts using your X login.

### Check options

```bash
tweetnook check --skip-context
tweetnook check --skip-saves --skip-unavailable
tweetnook check --detail-budget 0
```

`--skip-saves`, `--skip-context`, and `--skip-unavailable` skip those public FxTwitter passes. Authenticated rechecks run separately and default to a budget of `200` posts per check; pass `--detail-budget 0` to skip authenticated rechecks.
