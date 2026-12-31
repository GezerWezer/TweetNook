# Changelog

This changelog records user-visible changes to TweetNook. The project follows
semantic-style versioning.

## [2.0.0] - 2026-12-31

### Upgrade notes

- The first start after upgrading updates your archive database (`archive.db`) from schema 15 to 16. Going back to 1.6.0 means restoring a database backup, so make one before upgrading.
- The first start can take a minute or two on a large archive and needs free disk space of about 10% of the database's size. Don't stop the server while it runs.
- TweetNook now needs a 64-bit system with macOS 13 or later, or Linux other than Alpine. The packages for reading text in images come with every install and take about 200 MB.
- `tweetnook export json` is now `tweetnook export`, and the file has a new format. Anything that reads your exports needs updating.
- The `description:` search filter is replaced by `in:description`, as in `bicycle in:description`.
- Scripts that used the web app's own addresses should move to the new API and an app password.
- Automated tagging with Gemini is deprecated and replaced by agent tagging, described below. It keeps working where it's installed until you finish setting up agent tagging, and it will be removed in a future release. The installer no longer offers it.

### Added

- **TweetNook now has an official Docker image.** Download one `compose.yaml`, run `docker compose up -d`, and finish Setup in your browser. It runs on Intel, AMD and ARM machines, and on Windows through Docker Desktop. Your archive, media and settings live in one volume that survives updates, and the image is rebuilt between releases when its base gets security fixes. The new [Docker guide](https://github.com/GezerWezer/TweetNook/blob/main/docs/docker.md) covers setup, updates and backups.
- **Agent tagging replaces Gemini tagging, with much better results.** Connect an AI agent you already use, such as Claude Code or Codex, and ask it to tag your archive. Compared with Gemini tagging:
  - Tags are far more accurate. Your agent looks up the people, characters and memes it doesn't recognize, then takes a second look at posts that may have missed something.
  - Posts get tagged with the event they're about. Your agent checks what was happening when a post was made, so a joke about an event like the 2026 midterms can be tagged with it, even if the post never names it.
  - There's no separate bill. It runs on the agent plan you already have and counts toward that plan's limits, with no Gemini API key or cost per post.
  - Posts are easier to find. Every tagged post gets a description, and duplicate tags are merged as your archive grows.

  Tagging starts when you ask your agent, not after each sync. To redo your Gemini tags, choose Retag in `Settings → Add-ons → Agent tagging`. This also replaces tags you edited by hand before this version, because TweetNook can't tell them apart from Gemini's.
- **Search the text inside images and videos.** Turn on OCR in `Settings → Add-ons` and TweetNook reads memes, screenshots and video captions on your own machine. Search results box the matching words on the picture, and videos get a button that jumps to the match. The first run on a large archive can take many hours, but you can stop and resume it at any time.
- **Ask an AI agent about your archive.** Connect Claude Code, Codex, Claude Desktop or another MCP client with one copied prompt. It can search and read your posts, and show them as cards in the chat where the app supports it.
- **Build on your archive with the new API.** Your own scripts and apps can now use your archive, for example to copy new bookmarks into a notes app or put together your year in review.
  - Search and read posts, conversations, photos, videos, captions and text read from images. You can also count posts by author, date or tag.
  - Change a post's tags and description, or hide it. Everything else is read-only.
  - Give scripts an app password instead of your web password: one that can only read, or one that can also make those changes. You can replace either one without signing yourself out.
  - Open `/api/docs` on your server to see everything it can do and try requests in the browser. You can also read the [reference online](https://gezerwezer.github.io/TweetNook/api/docs/).
  - Updates to this version of the API will only add to it, so what you build should keep working.
- `Settings → Add-ons` is the new home for optional features. If you're updating, a "What's new" window shows them once on desktop.
- X's video captions and image alt text are now saved and searchable, including captions for videos you already downloaded. Use the CC button on videos and ALT on photos.
- "Load more replies" at the end of a conversation fetches replies your archive doesn't have and saves them. It uses FxTwitter, so it doesn't need your X account, and it works while a sync is running.
- Searches have their own address, so you can bookmark, share and reload them. Back returns you to your previous results and your place in them.
- More ways to search:
  - Paste a post's link or ID to find it.
  - Give a filter several values, such as `from:alice,bob` or `has:image,video`.
  - Choose where to look with `in:text`, `in:media` or `in:description`.
- `Settings → Access` gathers your web password, X login, app passwords and server address. You can also sign out every other browser.
- Verified badges appear beside author names. You can hide them or change their color in `Settings → Appearance`.
- Exports can cover just the posts a search finds, and can include related posts, history and the media files themselves.
- TweetNook is now on [GitHub Sponsors](https://github.com/sponsors/GezerWezer). If you find it useful, you can support its development there or from `Settings → About`.

### Changed

- Settings has one consistent layout and saves each change as you make it. What syncs and when is now all in `Settings → Sync`.
- "Post details" in a post's menu replaces the separate tag, history and Community Note windows. It opens beside the post and also shows the text, captions and alt text of its media.
- Searches match contractions with or without the apostrophe, so `im` finds "I'm". Put a word in quotes to match it exactly.
- Hidden search filters, such as `mentions:` and `min_faves:`, now appear as chips too. Suggestions leave out filters that can't match anything in your archive.
- Sorting a search by Relevance gives better results, in the web app and in `tweetnook search`. Posts where your words appear together, like "train station", now come before posts that only mention them separately.
- Unavailable posts look like X's own notice instead of a loading skeleton.
- Availability checks can tell more often whether a post was deleted or its account was suspended or closed.
- Availability checks stop looking for deleted posts, and for posts by accounts that have been gone for 90 days.
- Links in Community Notes show the address they lead to, instead of the few characters X shows.
- The Grid layout now works for posts with more than four photos.
- Feed cards show the bookmark count.
- Fast scrolling stalls far less. In a test at very high speed, the feed spent 1% of the time waiting for posts instead of 84%.
- Large photos in the feed download about 40% less data. Opening one loads the original.
- Repeated notifications are grouped into one row, and dismissed ones fold away.
- The storage breakdown in Analytics shows photos, videos, database contents and app files separately.
- Windows 95, Steam Green and Frutiger Aero are refined, and each has its own matching Nook.
- Nook has new animations for reading images and expanding conversations, and a smoother wave and blink. Four idle animations are out until they've been reworked.
- The installer has a clearer layout, asks fewer questions, and says at the start if your system isn't supported.

### Fixed

- Posts that are still on X are no longer marked missing because of one wrong answer from FxTwitter.
- Conversations show every saved reply instead of stopping at 250.
- Saving a change in the web app while a job runs no longer fails with "database is locked".
- When a job can't start or stop, the Jobs panel says why.
- Importing into an archive that already syncs no longer fetches everything since the export again.
- After an import, the Jobs panel says what it's doing instead of showing "Connect to X", and follows the work into your first sync.
- Imported posts that are gone from X can show who wrote them if their text has a `t.co` link to their own photo or video.
- Posts without a display name show the handle instead of "Unknown".
- A post saved in several collections shows all of them, whichever tab you open it from.
- Community Notes keep their links after an availability check, and note history appears only when a note has changed. Proposed notes are labeled as not shown on X.
- Email addresses and web addresses in a post's text no longer turn into mentions and hashtags.
- Replies that end in emoji are no longer cut off, and a broken emoji no longer stops posts from loading.
- Analytics bars are drawn to scale, and the storage view switches as soon as you click.
- The installer recovers from a dropped SSH connection, updates correctly on Fedora, and can repair an install whose Python was removed. It also refuses versions too old for your archive.

## [1.6.0] - 2026-12-04

### Added

- Nook, TweetNook's new mascot and logo, replaces the placeholder icon. He appears as the animated icon in your browser tab, joins you through Setup, acts out each step in the Jobs panel (from collecting posts to expanding conversations and downloading media), and sits in `Settings → About`. Most animations are final, though a few still need polish or will be replaced, and Nook will appear in more places in the future.
- Control Nook's animations in `Settings → Appearance` ("Match device", "Always animate", or "Keep still"). When kept still or under reduced motion, Nook rests in place and only blinks now and then.
- About page added. Open `Settings → About` to see your TweetNook and Python versions, when you started archiving, counts for posts, authors, and media, and links to the project. Check it out!
- Set run options for Sync and Availability check in the Jobs panel, just as you can for on-demand jobs. Pick a sync mode (such as fetching older history or starting over) or choose which posts the availability check covers. Options disabled by your current settings are greyed out with the reason.

### Changed

- Setup opens on a welcome page on first run, drops the Appearance step (theme and accent stay in Settings), shows cookie help inside the Setup dialog instead of a separate popup, and has a redesigned completion screen.
- While a job runs, the Jobs panel header shows the active step, a wrapping explanation, and the time left, with a larger stage for Nook. The panel fits longer labels, shows up to six stats per step (keeping zero counts such as `0 failed` visible), highlights both a count and its progress bar segment on hover, and makes the selected job easier to spot.
- During a sync, collection steps report fetched pages and new posts as each page lands, updating the Overview summary and Nook's page pile live instead of waiting for the step to finish.
- Expandable previews, compact quotes, link cards, detail view counts, and completed polls look closer to how they appear on X, along with phone text sizing and spacing. Post text keeps inline links and uses the reading direction of the text itself.

### Fixed

- The Scheduled and On demand lists load the first time you open the Jobs panel.
- Setup clears temporary status and connection errors the next time it loads successfully, and keeps Nook aligned beside the current step when an error banner appears.
- In Frutiger Aero, narrow progress bar segments keep their full height, and the status line still fits when stats wrap onto a second row.
- The public demo no longer shows feed refresh notices after replaying a Sync.

## [1.5.0] - 2026-11-15

### Upgrade notes

- The first start after upgrading updates your archive database (`archive.db`)
  from schema 14 to 15. Going back to 1.4.0 means restoring a database backup,
  so make one before upgrading.
- The first start can take a minute or two on a large archive. Don't stop the
  server while it runs.
- New dependencies, `httptools` and `uvloop`, make the web server faster. They
  install automatically (`uvloop` is omitted on Windows).

### Added

- The first part of a larger theme rework. Themes now set their own corner
  shape, edge style and font, and can draw their own versions of controls.
  Three themes in the new `Special` group change how the whole web app looks:
  a restyled Steam Green, Windows 95 and Frutiger Aero. Check them out! The
  rework and these themes are still a work in progress.
- X's Chirp font is now the default. The server downloads it from X's font
  servers in the background when it starts and serves it itself, so your
  browser never contacts X for the font. A copy of Chirp installed on your
  computer is used first.
- Settings > Logs (formerly Activity logs) has a new Server tab. It shows the
  web server's own log, which is also written to `logs/server.log` in the data
  directory.
- Run logs have a Verbose switch that shows the full log: every repeated
  warning, the tracebacks of errors, and X's response when an X request fails.
  Download always saves the full log. The Copy button is removed.
- Run logs now start with the TweetNook and Python versions, the platform and
  the command line. They also end with how a killed or hung worker stopped and
  what it was doing.
- Full support for posts with more than four photos or videos. These galleries
  show as a carousel and keep their original order, and compact quote
  thumbnails show how many items are hidden.
- A password changed from the terminal takes effect without restarting the
  server, and signs out existing sessions.

### Changed

Measured on a test server with all changes together, compared with 1.4.0:

- The first feed after a restart loads in 0.5 s instead of 10.4 s (95% faster).
- Page loads are 43% faster on a 20 Mbit connection (857 → 492 ms), 44% faster
  on a local network, 35% faster with a warm cache and 32% faster on a phone.
- Page loads make 60% fewer requests (85 → 34), because scripts and styles are
  served as one minified bundle each.
- Static files load 94% faster (156 → 9 ms), because they're sent
  precompressed.
- Startup sends one feed request instead of four and downloads 76% less feed
  data (67 → 16 KB). Pointing at a collection tab starts loading that
  collection.
- The feed requests the page makes on startup finish 63% faster (87 → 32 ms).
- The first page of Likes is 89% faster (23.7 → 2.5 ms) and the first page of
  All 88% faster (19.5 → 2.4 ms).
- The first page of Most-liked is 93% faster (37 → 2.6 ms).
- Later pages of searches and sorts take 2-3 ms instead of 24-52 ms.
- Search result counts are 88% faster (16-18 → 2 ms).
- Tag autocomplete takes 5-6 ms instead of 27-33 ms, and author autocomplete
  3 ms instead of 12-22 ms.
- Long threads open 44% faster on desktop (129 → 73 ms) and 45% faster on
  phones (564 → 312 ms).
- Videos stream 2.2x faster (284 → 611 MB/s on one CPU core).
- Photos load 53% faster (3.5 → 1.6 ms), and six photos at once 54% faster.
- Feed responses are 12% smaller.
- While the archive is idle, the page stops sending its 40 background requests
  a minute and checks Setup and notices once a minute instead.
- Cards that scroll back into view are restored 50% faster on desktop
  (436 → 220 ms) and 39% faster on phones (1,083 → 656 ms).
- Scrolling back to the top of a long feed takes 29% less main-thread work on
  desktop and 20% less on phones.
- Adding the next page while scrolling is 21% faster on desktop, and media
  cards skip drawing until they're near the screen, cutting the style and
  layout work of each new page by 64% on phones and 80% on desktop.
- The longest frame while adding a page is 44% shorter on phones.
- Browsers no longer download every avatar again each day.
- Generating a video poster no longer blocks scrolling.
- The Vesper and Steam Modern themes are removed. If you used one, the default
  theme is used instead.

### Fixed

- Link previews no longer hang on large or slow links, such as saved links to
  videos. Each link is saved as soon as it's fetched, so a stopped run doesn't
  lose progress.
  ([#1](https://github.com/GezerWezer/TweetNook/issues/1))
- Media downloads and retries of unavailable posts are also saved one at a
  time, so a stopped run doesn't download files again or spend extra X
  requests.
- A media download that timed out is recorded as failed and retried later,
  instead of being marked done with no file.
- Setup can be finished after copying an existing archive into a new install.
- Stopping or updating the server while TweetNook is open in a browser no
  longer waits five seconds and logs an error.
- Search suggestions, the Sort menu and post menus are no longer cut off on a
  short feed.
- When scrolling fast, the feed no longer stalls at the bottom without loading
  the next page. The longest stall is 97% shorter.
- On phones, the collection tabs no longer flash back in at the end of the
  feed.
- With a post open in the split view, autoplay stays on the side you're using.
- Closing Settings or Setup while Analytics is open no longer lets the page
  scroll behind it.
- Text fields in Settings and the tag editor show one focus ring, not two.
- The search date picker no longer opens inside a highlighted suggestion.
- On touch screens, the themed scrollbars give way to the thin overlay
  scrollbar.
- A link with an unknown collection shows an error instead of quietly showing
  every post.
- Server errors no longer include internal details such as SQL errors or file
  paths.
- Saving settings no longer fails on secret fields you didn't change. Changing
  the replay source's URL clears its saved password, so it's never sent to the
  new host.

## [1.4.0] - 2026-11-07

### Upgrade notes

- The first start after upgrading updates your archive database (`archive.db`) to a new format, rebuilding two search indexes. Saved posts and downloaded media aren't rewritten. To go back to 1.3.1, you'll need to restore a backup of the database, so make one before upgrading.
- The first start can take a minute or two on a large database, and TweetNook isn't available until the update finishes. Don't stop the server while it's running.
- `tweetnook update` says when it's upgrading the archive, and reports success only once TweetNook is running again.

### Added

- Redesigned Analytics around what your archive holds: headline numbers, posts
  by year or month, a posting-days calendar, a weekday-by-hour grid, post kinds,
  the accounts you saved most and the most active repliers, hashtags, mentions,
  and how many saved posts X no longer shows and why.
- The media step (during a sync or `tweetnook media download`) now saves avatars
  for the authors of saved posts and of the posts they quote, retweet or link to.
  These avatars are kept apart from the on-demand cache, so the weekly size
  cleanup never removes them. They refresh when a newer picture is captured.
  `web.fetch_avatars` now controls only the on-demand cache.

### Changed

- Search is faster: the first search after a start takes about 0.4 s instead of
  3-6 s on a large archive, and later text searches are about 4.5x faster.
- Feed pages load about 2.8x faster on the server, author suggestions are about
  twice as fast, and the first author and tag suggestions appear without waiting
  for a pause in typing.
- Fast scrolling on phones is smoother. It does far less style recalculation,
  and cards are measured before they change.
- The page starts with about half as many elements because Settings, Setup and
  spend history load the first time they're opened.
- A sync's Tweets step now includes older history, as Bookmarks and Likes
  already did, and shows a new-post count. The separate "Tweets history" step is
  gone.
- `tweetnook update` warns about an archive upgrade only when the new version
  performs one, and names the schema versions involved.
- On phones the top bar is solid instead of frosted.
- The back-to-top button uses the theme's accent color.

### Fixed

- Reloading the page no longer flashes the default colors or the Demo badge
  before your saved theme appears.
- The seek bar no longer shows a focus outline after a click. Moving the pointer
  over a playing video no longer causes jank.
- Clearing the search box refreshes the suggestions instead of keeping ones for
  the cleared text, and highlighted rows reach the dropdown's edges.
- The `has:note` search suggestion uses an outline icon like the other
  suggestions.
- The Replay mode badge fits beside the Settings title.
- `tweetnook web start` cleans up properly if it can't identify a running
  process.

## [1.3.1] - 2026-11-03

### Changed

- Updated icons across navigation, search, menus, setup, settings, and job
  status and history to use a consistent X Design System style.

### Fixed

- Long feeds stay responsive by unloading distant cards while preserving media
  playback and carousel positions when those cards return.
- Split conversations collapse before their columns clip at narrower widths.
- Mobile feed and post headers crossfade smoothly throughout swipe transitions.
- Video seeking keeps its focus indicator on the slider thumb.
- Deferred scheduled runs appear correctly in job history, and schedule changes
  clear stale deferral state.
- Run history clock hands stay inside the icon.

## [1.3.0] - 2026-11-02

### Upgrade notes

- The first start after upgrading migrates your archive database (`archive.db`) to a new format. Downloaded media is stored separately and doesn't count toward the space or time needed. This can't be undone: to go back to 1.2.0, you'll need to restore a backup of the database, so make one before upgrading.
- The migration needs free disk space of about twice the database's size. If there isn't enough, TweetNook reports the problem and leaves the database unchanged. Free up space, then restart TweetNook to try again.
- The first start can take several minutes on a large database, and TweetNook isn't available until the migration finishes. Don't stop the server while it's running.
- If you run `tweetnook update` from 1.2.0, it reports success before the migration finishes, so the web app may not respond for a while afterward.

### Added

- Added `tweetnook sync likes --catch-up` to fetch newer likes after importing a complete X export. It stops after two consecutive pages contain only imported likes. Import follow-ups and `import enrich` use this automatically; partial or sampled exports and other collections keep the full history walk. Use `tweetnook sync likes --backfill` to check for gaps deeper in history.

### Changed

- Video autoplay follows the most prominent visible clip and prepares nearby videos while you scroll. Small movements keep the current video stable, and only one feed video controls the audio.
- The fullscreen viewer preserves each video's playback position when swiping between media. Closing it returns to the selected clip in the feed. Portrait videos fill the viewer, with a fit control to show the complete picture.
- Web passwords now use salted scrypt hashes. Existing passwords continue to work, and successful login upgrades older hashes while keeping the current browser signed in. Other sessions may need to sign in again.
- Media attachments use the same identity across live syncs and imports. The database upgrade merges duplicate media records while preserving saved files and poster metadata.
- Reorganized the Python backend and browser UI by feature, splitting large shared files into dedicated modules, page fragments, and stylesheets. CI now checks package boundaries and file sizes.

### Fixed

- Concurrent archive requests no longer freeze the web server, including while typing tag searches.
- Later syncs and imports preserve complete long-form text, Article content, structured post data, and nested quotes when incoming copies contain less detail.
- Community Notes appear consistently on quoted and reposted posts. Note history is recorded independently of availability checks, and sparse copies preserve fuller saved notes.
- Replaying saved captures preserves current availability and keeps normalized timestamps consistent with their source dates. FxTwitter rate limits, server errors, and responses about another post no longer count as evidence that a post is unavailable.
- Media downloads retry missing files and video posters independently. A failed poster download preserves the saved video, and malformed remote URLs no longer stop downloads for other items.
- Link previews retain fetched destinations and metadata when their posts are saved again. Missing card images are restored from captures of the matching card.
- Link-preview extraction handles HTML attributes in different orders, relative canonical URLs, and IPv6 addresses.
- Feeds and searches use consistent chronological ordering, with undated posts last. Mixed post and Article searches combine results before applying the final limit.
- Invalid numeric filters and empty quoted search phrases produce clear errors. Timestamp filters retain fractional seconds, and invalid CLI limits or sort options fail before opening the archive.
- Author suggestions rank exact and prefix matches before substring matches and treat wildcard characters literally.
- Tag editing, search, merging, and deletion use consistent Unicode matching. Labels containing slashes can be deleted, and removing labels preserves separately saved descriptions.
- Delayed tag saves and deletions stay attached to their original post when another editor opens. Saved results reflect what the server accepted, and removing the last tag keeps the input focused.
- Automated tagging isolates unreadable media to the affected post, accepts one usable result per post, and preserves saved tags and descriptions after a failed retag.
- Paid-tagging cost calculations use the processing tier Gemini actually serves. Usage summaries recover from stale or incomplete updates, and requests cancelled after dispatch retain a billing estimate when the charge is unknown.
- Jobs reports one final outcome consistently across progress, history, Setup, and the browser. Startup and cleanup failures preserve the original error and release job resources.
- Failed queued launches no longer stall later jobs. Scheduled launch failures are reported and retried after a delay, and a failed sync launch does not prevent an availability check from running.
- Schedules handle repeated and skipped clock hours without starting the same occurrence twice.
- Collapsed Jobs keeps failed on-demand work visible, and progress retains its stage between updates. Removed the unsupported refresh option from the conversation-expansion job.
- Jobs finds outcomes across the full retained history. Loading the end of a large log no longer reads the entire file.
- Conflicting sync modes and misplaced subcommand options fail before work starts. `--head-only` clears saved older-history progress with each committed page, including limited or interrupted runs.
- Query-ID discovery retains usable fallback IDs after refresh failures. Malformed retry headers no longer break recovery, and temporary rate-limit pacing expires with its quota window.
- Imports reject malformed archive containers instead of reporting an empty success. ZIP and extracted exports handle media listings consistently, and imported videos retain both file and poster progress across batches.
- Settings saves are atomic and serialized, preventing overlapping updates from restoring older settings. Configuration files use private permissions, and empty environment overrides preserve saved X credentials.
- Failed or interrupted file publication preserves existing exports, downloads, and cache files. Regeneration keeps cleanup within the media directory; pruning retains failed deletions for retry and checks surviving file references before removal.
- Analytics reads related statistics from one archive snapshot, uses a consistent population for tag averages, and recovers after a refresh worker fails to start.
- Rendered feed cards escape saved values and validate links. Malformed session cookies are rejected safely, and session renewal cannot carry an old password's authentication across a password change.
- Content blockers no longer break collection labels and navigation by blocking the local archive-summary script. Quote bylines open author profiles, and avatars remain available if their cache entry is evicted before delivery.
- Desktop quote and media outlines follow every theme. Safari's header colors and Jobs overlay shading remain consistent.
- The documented Linux install command can request sudo when run directly from the downloaded script text. Installer startup checks wait for long archive upgrades and report migration failures.
- Server startup and readiness checks handle IPv6 listener addresses consistently. Stop and restart actions verify process identity before signalling a server or job.

## [1.2.0] - 2026-10-25

### Added

- Replaced the sync panel with Jobs. Run syncs, availability checks, archive imports and enrichment, conversation expansion, Article refreshes, media downloads, link previews, and automated tagging from the browser. Jobs includes run options, command previews, schedules, and past results.
- Added a job queue. Supported jobs wait for active work to finish, and queued jobs can be removed before they start. Manual queue entries are cleared when the server restarts.
- Added `tweetnook check` and optional automatic availability checks. Choose daily, weekly, or monthly checks, optionally include a rolling share of conversation context, and limit authenticated lookups. Automatic checks are off by default; their default frequency is weekly.
- Added public-post lookups through FxTwitter for imports and availability checks. FxTwitter is enabled by default and receives the requested post IDs without your X cookies. You can disable it, configure your own endpoint, or use `--offline` for local-only imports.
- Added post History and Community Notes dialogs showing saved captures, availability observations, restorations, and note versions, including notes later changed or removed.
- Added search filters:
  - `is:missing` finds posts recorded as unavailable.
  - `is:uncaptured` finds entries without saved post content.
  - `has:note` finds current or historical Community Notes, including notes on directly quoted posts.
- Added X’s new carousel media style alongside the existing grid. The default chooses by post date: a grid before July 10, 2026, and a carousel from that date onward. Quotes and reposts use their original publication dates.

### Changed

- Reworked phone browsing with post views that slide over the feed and support swipe-back navigation while preserving the feed’s position. Updated post spacing, reply positioning, typography, avatars, and media sizing.
- Updated the phone photo viewer with spring motion, swipe and flick navigation, a back button, page indicators, and engagement counts. Tapping shows or hides the controls. Page zoom is disabled on touch screens; fullscreen media retains pinch zoom.
- Updated desktop carousels, quoted-text truncation, gallery spacing, “Show more” placement, and large image link cards.
- Setup now fills in public post details and downloads media during import without requiring an X connection. The first live sync waits until import succeeds and Setup is complete with an account connected.
- Interrupted import follow-ups preserve saved posts and downloaded files. Automatic preparation waits for an explicit resume after failure or cancellation.
- Setup finishes without reloading the page, and archive-preparation progress appears within the feed below the header.
- Saved settings now update running schedules, avatar fetching and cache cleanup, Analytics refresh timing, and database tuning. Active jobs keep their starting settings. Changing the listening host or port still requires a restart.
- Advanced settings appear within their relevant configuration sections, with the advanced-settings switch at the top.
- Entries without captured content are excluded from default feeds, searches, and counts. Saved media or Articles still qualify as captured content when post text is absent.
- Reduced the default limit for following links in other people’s replies from 50 to one per sync. This optional discovery remains off by default.
- Increased default activity-log retention from 100 runs and 90 days to 200 runs and 180 days.
- The installer asks whether access should be limited to this computer or allowed from other devices. New personal installations default to local access; Linux services default to network access. `--access local|network` sets the choice explicitly.
- Rerunning the installer can update, reinstall, or add optional dependencies while preserving startup mode, paths, settings, archives, and installed add-ons. Added `--reinstall`; `--version` can change an existing installation’s version. Managed services stop and restart automatically.
- Rewrote and consolidated the user and developer guides, refreshed Setup’s cookie instructions, and removed the obsolete implementation plan.

### Fixed

- Saved text, photos, videos, Articles, link previews, quotes, and reposted content remain readable when the original post becomes unavailable, including after deletion. Unavailable posts with saved content show a warning.
- Richer saved copies take precedence over stale embedded tombstones. Posts containing only saved media or Articles remain visible in default feeds and searches.
- Link-card images survive later timeline responses that omit them. Media downloads also run a one-time repair that restores missing card images from saved captures where available.
- Link cards and links beyond the legacy text cutoff in long posts open their expanded destinations.
- Article searches use the shared query parser, respect hidden posts and collection filters before selecting results, and apply chronological sorting before limits.
- Opened phone posts show their full text. Short replies scroll into the correct position, and taps in carousel gaps or padding open the surrounding post.
- Reduced delays when opening and leaving posts deep in long feeds. Fixed split-view width changes, desktop sticky-header bounce, and feed jumps during audible-video handoffs.
- Improved phone media transitions, including reopening media immediately after dismissal and keeping video positioning consistent during animations.
- The phone Jobs sheet supports broader dismissal gestures, preserves content scrolling, locks the feed behind it, and keeps actions reachable around Safari’s controls.
- Mobile browser colors follow the selected theme and the Jobs backdrop.
- Copying logs falls back when the Clipboard API is unavailable or rejects the request.
- Media limits and progress consistently count items. A video or GIF and its poster count as one item.
- Completed standalone jobs retain their results and no longer appear as interrupted syncs.
- Changing the web password through Setup keeps the current browser signed in.
- Availability checks guard against repeated lookup failures and widespread FxTwitter 404 responses. Scheduled syncs wait when an availability check occupies their slot. Unavailable-post retries remain part of sync when automatic checks or FxTwitter are disabled.

## [1.1.0] - 2026-10-20

### Added

- Feeds can be sorted by most likes.
- Settings can include tweets quoted or linked in other people's replies, with
  a maximum number of reply links fetched per sync.
- The sync activity panel streams live updates and falls back to polling when
  the stream is unavailable.
- Added a favicon that follows the current theme and accent color.

### Changed

- Archives open faster: the first feed page and linked conversations no longer
  wait for Setup status, counters, or sync settings.
- Setup's Appearance step includes accent colors, and theme choices fit the step.
- Missing-avatar placeholders are cached briefly when avatar downloads are off,
  and Setup status polls no longer re-render unchanged pages.

### Fixed

- Right-click and Control-click open the browser's context menu on posts and
  videos again.
- Mobile videos keep their sound setting and poster image while moving between
  players.
- Feed media prepares ahead of scrolling, and visible videos hand off playback
  without blank frames.

### Validation

- `.venv/bin/ruff format --check`
- `.venv/bin/ruff check`
- `.venv/bin/pytest -q` (three optional SDK skips)
- `node --test tests/js/*.cjs`
- `bash -n install.sh`
- `.venv/bin/pytest tests/test_installer.py tests/test_system_install.py tests/test_cli_service.py -q`
- `git diff --check`
- Fresh `uv build`, `uvx --from twine twine check`, isolated wheel CLI help
  smoke test, and source/wheel content inspection (including `install.sh`,
  `tweetnook.system_install`, and the static favicon).
- Startup timings were measured against a copy of a real archive, locally and
  with added API latency. A live Linux systemd installation was not exercised
  on this macOS release host.

## [1.0.3] - 2026-10-18

### Changed

- The installer now offers a clearer setup flow and verifies service startup
  before showing the configured address.
- Sync controls stay in a stable position while a sync starts, runs, and stops;
  folded activity steps align with their message text.
- Web tweet details request available Grok translations.

### Fixed

- Tag settings remain responsive when editing large archives.

### Validation

- `.venv/bin/ruff format --check`
- `.venv/bin/ruff check`
- `.venv/bin/pytest -q` (three optional SDK skips)
- `node --test tests/js/test_web_assets.cjs tests/js/test_demo_api.cjs tests/js/test_articles.cjs`
- `bash -n install.sh`
- `.venv/bin/pytest tests/test_installer.py tests/test_system_install.py tests/test_cli_service.py -q`
- `git diff --check`
- Fresh `uv build`, `uvx --from twine twine check`, isolated wheel CLI help
  smoke test, and source/wheel content inspection (including `install.sh` and
  `tweetnook.system_install`).
- Helium desktop/mobile checks cover sync controls and activity alignment;
  installer/service lifecycle coverage includes startup verification. A live
  Linux systemd installation was not exercised on this macOS release host.

## [1.0.2] - 2026-10-18

### Changed

- Moved the feed refresh action into its own full-width row above posts, below
  the count and sort controls, with theme colors and a visible keyboard focus.

### Fixed

- Opening the demo or an archive no longer treats a previous completed sync as
  a new update. Refresh notifications still appear for later archive changes.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff format --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync pytest -o addopts= -q`
- `node --test tests/js/test_web_assets.cjs tests/js/test_demo_api.cjs tests/js/test_articles.cjs`
- `bash -n install.sh`
- `git diff --check`
- Fresh wheel/source build, Twine metadata checks, isolated wheel CLI/Web imports,
  and package-content checks.
- Helium checks at desktop and phone widths cover startup, repeated polling,
  later updates, refresh placement, keyboard activation, and light/dark themes.
- Installer/service lifecycle tests cover privilege and existing-service behavior;
  a live Linux systemd installation was not exercised on this macOS release host.

## [1.0.1] - 2026-10-18

### Changed

- Clarified critical sync failure boundaries and simplified the README introduction.

### Fixed

- Collection tabs collapse on scroll after switching tabs, while keyboard focus
  keeps the tabs accessible.
- Removed the visible seam between the archive title and collection tabs by
  sharing one header backdrop.
- Successful collection syncs remain successful when optional follow-ups fail or
  automated tagging pauses at a budget or quota limit. Activity retains the
  affected step details; critical collection and storage failures still fail the run.
- Clicking blank space beside narrow media opens another post in split view.
- Video volume and mute changes apply across feed, detail, and fullscreen players,
  including newly loaded videos, in both autoplay and click-to-play modes.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff format --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync pytest -o addopts= -q`
- `node --test tests/js/test_web_assets.cjs tests/js/test_demo_api.cjs tests/js/test_articles.cjs`
- `bash -n install.sh`
- `git diff --check`
- Fresh wheel/source build, Twine metadata checks, isolated wheel CLI/Web imports,
  and package-content checks.
- Synthetic-data Helium checks reproduce the split-view click issue and verify
  header scrolling, shared volume, and desktop/mobile header appearance.
- Installer/service lifecycle tests cover privilege and existing-service behavior;
  a live Linux systemd installation was not exercised on this macOS release host.

## [1.0.0] - 2026-10-18

### Added

- Added a guided Setup flow for archive imports, Twitter/X connection, schedules,
  appearance, and an optional Web password, with browser-specific cookie help.
- Added standalone macOS/Linux installers with private Python environments;
  fresh Linux systemd installs use a dedicated service account and isolated
  archive paths. Update and service restart request sudo when needed.
- Added saved X Article previews, rich-text reading, and a focus mode.
- Added X-style video controls, autoplay preferences, and an expanded phone
  photo/GIF viewer with swipe navigation and dismissal.
- Added `tweetnook prune` to preview and remove context outside the configured
  linked-depth scope; deletion requires `--apply`.
- Added replay-source connection controls in Setup for test installs, including
  placeholder media and options to skip quote expansion and link previews.

### Changed

- Redesigned the Web header, sync panel, activity step tabs, tag editor, search
  suggestions, date picker, and Settings pages. Configuration now groups related
  fields and shows their units and dependencies.
- Shared the selected bookmarks, likes, and authored-tweet collections across
  Sync now, scheduled syncs, and the default CLI sync command.
- Added confirmations for starting with an empty archive or finishing Setup
  without a password, and explained archive preparation after Setup finishes.
- Showed step skip/pause reasons, truthful progress for unknown totals, new-post
  counts, and schedule labels in the sync panel; live logs load incrementally.
- Added theme-specific colors for destructive actions and errors, refreshed
  tweet-menu/article icons, and moved the back-to-top control to the right.
- New desktop archives default to split view while preserving saved layout
  preferences.
- Showed multiple reply recipients and improved quoted media, conversation
  presentation, video sizing, and feed image loading.
- Linked notices to run logs, added bulk inbox actions, and timestamped new Web
  and scheduled-worker log lines for local display and UTC exports.
- Refreshed the live demo with archived posts, optimized media, and system
  appearance defaults.

### Fixed

- Remembered Web password logins with a renewable session cookie.
- Preserved video aspect ratios and single-video playback across playback modes,
  and improved mobile media transitions and Safari overlays.
- Kept browser keyboard shortcuts working in the video player, made seek arrows
  move five seconds, and prevented duplicate players after phone-viewer handoff.
- Archived link-preview images, rendered quotes on thread parents, expanded
  quoted portraits with main media, and cropped quoted gallery tiles correctly.
- Removed leftover date-picker markup that prevented Settings from working.
- Made setup collection confirmation, archive account identity, authentication,
  and deferred follow-up status accurate.
- Completed enrichment within the sync pipeline, refreshed collections after
  committed stages, and kept disk-full failures visible without losing saved work.
- Corrected Unicode avatar initials, Archive preparation labels, and Settings
  log refresh after reopening.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff format --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync pytest -o addopts= -q`
- `node --test tests/js/test_web_assets.cjs tests/js/test_demo_api.cjs tests/js/test_articles.cjs`
- `bash -n install.sh`
- `git diff --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv build --out-dir /tmp/tweetnook-release-1.0.0-20261018`
- `UV_CACHE_DIR=/tmp/uv-cache uvx --from twine twine check /tmp/tweetnook-release-1.0.0-20261018/tweetnook-1.0.0.tar.gz /tmp/tweetnook-release-1.0.0-20261018/tweetnook-1.0.0-py3-none-any.whl`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --isolated --no-project --with /tmp/tweetnook-release-1.0.0-20261018/tweetnook-1.0.0-py3-none-any.whl -- tweetnook --help`
- Installer/service privilege and existing-service update behavior are covered
  by isolated tests; a live Linux systemd installation was not exercised on the
  macOS release host.

## [0.3.2] - 2026-10-16

### Added

- Added an authenticated developer replay source that lets test installs replay
  saved Twitter/X responses from an archive without contacting Twitter/X.

### Validation

- `ruff format --check`
- `ruff check`
- `pytest -q`
- `node --test tests/js/test_web_assets.cjs`
- `node --test tests/js/test_demo_api.cjs`
- `git diff --check`
- `UV_CACHE_DIR=/tmp/uv-cache-release-0.3.2 uv build --out-dir /tmp/tweetnook-release-0.3.2`
- `UV_CACHE_DIR=/tmp/uv-cache-release-0.3.2 uvx --from twine twine check /tmp/tweetnook-release-0.3.2/tweetnook-0.3.2.tar.gz /tmp/tweetnook-release-0.3.2/tweetnook-0.3.2-py3-none-any.whl`
- `UV_CACHE_DIR=/tmp/uv-cache-release-0.3.2 uv run --isolated --no-project --with /tmp/tweetnook-release-0.3.2/tweetnook-0.3.2-py3-none-any.whl -- tweetnook --help`

## [0.3.1] - 2026-10-12

### Fixed

- Capped single portrait videos and photos in lists at X's 510px frame height
  instead of stretching them to full width.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff format --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync pytest -q`
- `node --test tests/js/test_web_assets.cjs`
- `node --test tests/js/test_demo_api.cjs`
- `git diff --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv build /tmp/tweetnook-release-source-0.3.1 --out-dir /tmp/tweetnook-release-0.3.1`
- `UV_CACHE_DIR=/tmp/uv-cache uvx --from twine twine check /tmp/tweetnook-release-0.3.1/tweetnook-0.3.1.tar.gz /tmp/tweetnook-release-0.3.1/tweetnook-0.3.1-py3-none-any.whl`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --isolated --no-project --with /tmp/tweetnook-release-0.3.1/tweetnook-0.3.1-py3-none-any.whl -- tweetnook --help`

## [0.3.0] - 2026-10-12

### Added

- Added `sync.reply_linked_depth` (`--reply-linked-depth`,
  `TWEETNOOK_REPLY_LINKED_DEPTH`) to optionally fetch statuses quoted or linked
  by other people's replies in saved conversations, one hop only.
- Followed links and quotes in a saved author's own thread, with
  `sync.max_linked_depth` now a safety cap defaulting to `50`.
- Showed the newest captured profile on profile cards, with arrows to step
  through older captures, and resolved @mention cards through saved tweets.
- Tucked mention-only replies behind **Show other replies** in threads.
- Bolded matching query text in search results.
- Showed media quoting media as compact quotes with tiled thumbnails, and
  nested a quote's own quote like X.

### Changed

- Rebuilt Analytics in the background when the archive opens and once a day at
  `web.analytics_refresh_time` (default 05:00 local) instead of on read.
- Aligned tweet typography, author rows, action rows, quote cards, media frames,
  badges, community notes, and thread reply connectors more closely with X.

### Fixed

- Kept Web requests responsive while Analytics collects.
- Showed exact search totals without delaying results.
- Matched partial fragments in tag autocomplete.
- Formatted `is:hidden` as a valid search capsule.
- Refreshed feed results after a profile search.
- Ignored hidden thread scroll anchors and kept narrow tweet bylines clear of
  menus.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff format --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync pytest -q`
- `node --test tests/js/test_web_assets.cjs`
- `node --test tests/js/test_demo_api.cjs`
- `git diff --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv build /tmp/tweetnook-release-source-0.3.0 --out-dir /tmp/tweetnook-release-0.3.0`
- `UV_CACHE_DIR=/tmp/uv-cache UV_TOOL_DIR=/tmp/uv-tools uvx --from twine twine check /tmp/tweetnook-release-0.3.0/tweetnook-0.3.0.tar.gz /tmp/tweetnook-release-0.3.0/tweetnook-0.3.0-py3-none-any.whl`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --isolated --no-project --with /tmp/tweetnook-release-0.3.0/tweetnook-0.3.0-py3-none-any.whl -- tweetnook --help`

## [0.2.0] - 2026-10-11

### Added

- Added **Hide** and **Unhide** to tweet menus, keeping hidden tweets out of Web
  and CLI lists and searches unless the query includes `is:hidden`.
- Added `description:` search for words in local tag descriptions, including
  descriptions on directly quoted tweets.

### Changed

- Made `tag:` and `description:` search capsules editable, with automatic quoting
  for multiword values when submitting or copying queries.
- Automatically upgrade SQLite archives to schema 10 to index descriptions.
  Back up the data folder before upgrading; no automatic backup or downgrade is
  provided. See [archive upgrades](docs/maintenance.md#upgrade-or-migrate-an-older-archive)
  for supported schemas, validation, and restoring an older version.

### Fixed

- Retried explicit Gemini overload responses without exhausting the daily
  unknown-attempt count under the reserve policy, while retaining cost reserves,
  spend limits, and the provider failure pause.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff format --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync pytest -q`
- `node --test tests/js/test_web_assets.cjs`
- `node --test tests/js/test_demo_api.cjs`
- `git diff --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv build /tmp/tweetnook-release-source-0.2.0 --out-dir /tmp/tweetnook-release-0.2.0`
- `UV_CACHE_DIR=/tmp/uv-cache UV_TOOL_DIR=/tmp/uv-tools uvx --from twine twine check /tmp/tweetnook-release-0.2.0/tweetnook-0.2.0.tar.gz /tmp/tweetnook-release-0.2.0/tweetnook-0.2.0-py3-none-any.whl`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --isolated --no-project --with /tmp/tweetnook-release-0.2.0/tweetnook-0.2.0-py3-none-any.whl -- tweetnook --help`

## [0.1.8] - 2026-10-11

### Changed

- Made Web feed rendering and archive JSON processing faster, improving browsing,
  search, and conversation response times.

### Fixed

- Showed saved quote tweets outside your collections and retained placeholders
  for quotes whose content has not been archived.
- Kept video time badges visible only while native playback controls are hidden.
- Preserved photo sharpness when hovering over feed images.
- Safely handled stored lightbox media and community-note links, and kept playing
  feed media uninterrupted when editing tags.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff format --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync pytest -q`
- `node --test tests/js/test_web_assets.cjs`
- `node --test tests/js/test_demo_api.cjs`
- `git diff --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv build /tmp/tweetnook-release-source-0.1.8 --out-dir /tmp/tweetnook-release-0.1.8`
- `UV_CACHE_DIR=/tmp/uv-cache UV_TOOL_DIR=/tmp/uv-tools uvx --from twine twine check /tmp/tweetnook-release-0.1.8/tweetnook-0.1.8.tar.gz /tmp/tweetnook-release-0.1.8/tweetnook-0.1.8-py3-none-any.whl`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --isolated --no-project --with /tmp/tweetnook-release-0.1.8/tweetnook-0.1.8-py3-none-any.whl -- tweetnook --help`

## [0.1.7] - 2026-10-11

### Changed

- Made large archive browsing and filtered searches more responsive by warming
  frequently used data in the background and answering JSON-backed filters from
  indexed facts.
- Reduced Web feed and conversation payloads, loaded reply batches and tag lists
  on demand, and improved page switching and thread navigation.
- Added compressed text responses and longer-lived caching for static assets,
  media, and avatars.

### Fixed

- Stopped automated tagging after repeated provider-wide failures and preserved
  actionable token-count and provider diagnostics.
- Kept avatar work off shared request threads and fixed thread/list loading states.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff format --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --no-sync pytest -q`
- `node --test tests/js/test_web_assets.cjs`
- `node --test tests/js/test_demo_api.cjs`
- `git diff --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv build --out-dir /tmp/tweetnook-release-0.1.7`
- `UV_CACHE_DIR=/tmp/uv-cache UV_TOOL_DIR=/tmp/uv-tools uvx --from twine twine check /tmp/tweetnook-release-0.1.7/tweetnook-0.1.7.tar.gz /tmp/tweetnook-release-0.1.7/tweetnook-0.1.7-py3-none-any.whl`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --isolated --no-project --with /tmp/tweetnook-release-0.1.7/tweetnook-0.1.7-py3-none-any.whl -- tweetnook --help`

## [0.1.6] - 2026-10-07

### Changed

- Improved mobile fullscreen gallery motion with drag feedback, flick navigation,
  responsive controls, reduced-motion support, and active media playback handling.
- Automated tagging now reserves estimated costs for missing billing metadata and
  tolerates a bounded number of unknown billing/Search requests. Strict stop and
  Search-disable policies remain configurable.
- Engagement counts now use compact K/M/B/T units and promote rounded boundaries.

### Fixed

- Allowed mobile header dropdowns to close reliably on touch browsers.
- Recovered cached one-pixel avatar placeholders, preserved valid image formats and
  transparency, and published avatar downloads atomically.
- Retried distinct avatar sources, image sizes, and redirects when saved URLs fail.
- Hid fallback initials after avatars load so transparent images render correctly.
- Decoded captured HTML entities before safely rendering tweet text.
- Preserved provider error diagnostics, retried transient tagging failures, deferred
  repeatedly failing tweets, and reported dispatched attempts accurately.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run ruff format --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run pytest -q`
- `node --test tests/js/test_web_assets.cjs`
- `node --test tests/js/test_demo_api.cjs`
- `git diff --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv build --out-dir /tmp/tweetnook-release-0.1.6`
- `UV_CACHE_DIR=/tmp/uv-cache uvx --from twine twine check /tmp/tweetnook-release-0.1.6/tweetnook-0.1.6.tar.gz /tmp/tweetnook-release-0.1.6/tweetnook-0.1.6-py3-none-any.whl`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --isolated --no-project --with /tmp/tweetnook-release-0.1.6/tweetnook-0.1.6-py3-none-any.whl -- tweetnook --help`

## [0.1.5] - 2026-09-11

### Added

- Added touch-swipe navigation and downward dismissal to the fullscreen media
  gallery while preserving pinch zoom and native video controls.

### Changed

- Reduced Web sync activity tray rendering and polling work so progress updates
  stay more responsive during active runs.

### Fixed

- Disabled pip's cache during managed updates so upgrades do not reuse stale
  package artifacts.
- Kept tweet text out of media descriptions passed to automated tagging.
- Kept tweet dates on one line when author names are long by truncating the
  author name to fit.
- Hid video duration labels while playback controls are visible.
- Avoided showing a red failure status when a run completed with no failures.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run ruff format --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run pytest -q`
- `node --test tests/js/test_web_assets.cjs`
- `node --test tests/js/test_demo_api.cjs`
- `git diff --check`
- `uv build --out-dir /tmp/tweetnook-release-0.1.5`
- `uvx --from twine twine check /tmp/tweetnook-release-0.1.5/tweetnook-0.1.5.tar.gz /tmp/tweetnook-release-0.1.5/tweetnook-0.1.5-py3-none-any.whl`
- `uv run --isolated --no-project --with /tmp/tweetnook-release-0.1.5/tweetnook-0.1.5-py3-none-any.whl -- tweetnook --help`

## [0.1.4] - 2026-09-11

### Added

- Added an enabled-by-default 512 MiB avatar cache limit. The Web server now
  records recent use with throttled file modification times and independently
  evicts least-recently-used avatars in a weekly cleanup job.

### Changed

- Managed updates now reject a conflicting manual Web process and verify that
  the restarted systemd service remains active before reporting success.

### Fixed

- Bounded cold saved-reply-tree lookups with indexed breadth-first frontiers,
  global deduplication, and the existing 250-descendant cap.
- Prevented uncached author avatars from scanning the full post archive and
  stalling reply navigation and pagination. Disabling avatar fetching now skips
  database candidate lookup while continuing to serve cached avatars.
- Disabled Python's prepared-statement cache on the shared archive connection
  to avoid inconsistent results and SQLite errors during concurrent requests.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run ruff format --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run pytest -q`
- `node --test tests/js/test_web_assets.cjs`
- `node --test tests/js/test_demo_api.cjs`
- `git diff --check`
- `UV_CACHE_DIR=/tmp/uv-cache uv build`
- `UV_CACHE_DIR=/tmp/uv-cache UV_TOOL_DIR=/tmp/uv-tools uvx --from twine twine check dist/tweetnook-0.1.4.tar.gz dist/tweetnook-0.1.4-py3-none-any.whl`
- `UV_CACHE_DIR=/tmp/uv-cache uv run --isolated --no-project --with dist/tweetnook-0.1.4-py3-none-any.whl -- tweetnook --help`

## [0.1.3] - 2026-09-10

### Changed

- Kept complete saved conversation trees responsive with one indexed recursive
  lookup, cycle protection, bounded visual indentation, and a 250-descendant
  response cap that is disclosed when reached.

### Fixed

- Fixed archived conversation views omitting replies below the first level or
  replies from non-original-post authors, so every saved descendant is shown in
  its reply hierarchy.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run ruff format --check`
- `uv run ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run pytest -q`
- `node --test tests/js/test_web_assets.cjs`
- `node --test tests/js/test_demo_api.cjs`
- `git diff --check`
- `uv build --clear`
- `uvx --from twine twine check dist/*`
- `uv run --isolated --no-project --with dist/tweetnook-0.1.3-py3-none-any.whl -- tweetnook --help`

## [0.1.2] - 2026-09-10

### Added

- Added a paged, segmented Web pipeline activity drawer with state-aware
  progress cards, live sync outcome metrics, and an Analytics-style run summary.

### Changed

- Scaled the static Pages demo’s Analytics data to its synthetic archive while
  preserving production category proportions and fixture-specific tag data.
- Sorted Analytics archive-status reasons and rows by descending unavailable
  tweet count, and recorded the latest cold-read performance findings for
  future optimization work.

### Fixed

- Fixed video duration overlays across standalone and gallery media so they
  synchronize with loaded metadata, show live remaining playback time, and
  reach `0:00` at the end of playback.
- Fixed resurrection thread expansion so recovered tweets retain the complete
  TweetDetail context and stale expansion markers are retried after recovery.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run ruff format --check`
- `uv run ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run pytest -q`
- `node tests/js/test_web_assets.cjs`
- `node tests/js/test_demo_api.cjs`
- `git diff --check`
- `uv build --clear --out-dir /tmp/tweetnook-release-0.1.2`
- `uvx --from twine twine check /tmp/tweetnook-release-0.1.2/tweetnook-0.1.2.tar.gz /tmp/tweetnook-release-0.1.2/tweetnook-0.1.2-py3-none-any.whl`
- `uv run --isolated --no-project --with /tmp/tweetnook-release-0.1.2/tweetnook-0.1.2-py3-none-any.whl -- tweetnook --help`

## [0.1.1] - 2026-09-08

### Highlights

- Made archive browsing, filtered search, Likes pagination, enrichment, and
  bounded exports substantially faster and more responsive on large archives.
- Improved archive reliability by preserving full-text search data during
  updates and recovering profile avatars after temporary lookup failures.
- Added saved video durations and GIF playback controls across feeds, galleries,
  quotes, and conversation views.
- Made background operation more dependable with correct randomized schedule
  advancement and managed-service restarts after reinstall.
- Smoothed Web interactions with contained Analytics scrolling, lighter sync
  drawer transitions, and cleaner mobile controls.

### Changed

- Feed and Likes continuation now use indexed cursors and safely recover when
  the underlying like order changes.
- Filtered search and enrichment work now avoid unnecessary materialization and
  hydration, while preserving complete result sets and existing query behavior.
- Archive writes now repair derived full-text documents, preserve stable rowids,
  batch live-graph lookups, and maintain relevant SQLite planner statistics.

### Fixed

- Fixed randomized daily, weekly, and monthly schedules so consumed and overdue
  occurrences advance to the next valid run.
- Fixed Analytics modal scroll chaining into the page background.
- Fixed profile-avatar misses becoming permanent after a transient failure.
- Fixed managed-service reinstall leaving active Python processes on stale code.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run ruff format --check`
- `uv run ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run pytest -q`
- `node tests/js/test_web_assets.cjs`
- `node tests/js/test_demo_api.cjs`
- `git diff --check`

## [0.1.0] - 2026-09-07

### Added

- Added `sudo tweetnook update` for safely upgrading TweetNook-managed systemd
  installations with service ownership checks, preflight validation, and
  restart-on-failure protection.
- Added canonical, copyable Web URLs for archived posts and quote-tweet lists,
  including browser Back/Forward behavior and responsive split-panel routing.
- Added a static GitHub Pages demo with realistic synthetic posts, media,
  conversations, search, settings, tagging previews, statistics, and a simulated
  sync run. Tagged releases deploy the demo after PyPI publication and GitHub
  Release creation.

### Changed

- Web text search now evaluates the complete SQLite FTS result set before
  pagination instead of stopping at 1,000 candidates. It preserves boolean and
  structured filters, collection membership, all sort modes, deduplication, and
  stable random ordering while hydrating only the displayed page.
- Automated-tagging candidate selection now streams index-ordered saved and
  quoted posts and stops as soon as a batch is full, avoiding archive-sized
  temporary sorts.
- LanceDB is now installed only through the `legacy-migration` extra. Direct
  PyArrow, unused Loguru setup, and the unused Mypy development dependency were
  removed from the default dependency graph.
- Automated Tagging defaults now match the documented conservative settings:
  Google Search starts disabled, the free daily limit is 20, and paid requests
  use Flex processing.
- Setup and maintenance documentation was condensed around the current
  server-first workflow.

### Fixed

- Fixed quote-tweet rendering inside direct and nested thread replies.
- Restored keyboard and button navigation in the full-screen media gallery.
- Kept the activity drawer beneath Settings and Setup dialogs.
- Prevented hidden Settings checkboxes from scrolling modal content out of view.
- Added a fallback for copying raw tweet JSON when the modern Clipboard API is
  unavailable or rejects the request.

### Validation

- `UV_CACHE_DIR=/tmp/uv-cache uv run ruff format --check`
- `uv run ruff check`
- `UV_CACHE_DIR=/tmp/uv-cache uv run pytest -q`
- `node tests/js/test_web_assets.cjs`
- `node tests/js/test_demo_api.cjs`
- `uv build --clear --out-dir /tmp/tweetnook-release-0.1.0`
- `uvx --from twine twine check /tmp/tweetnook-release-0.1.0/tweetnook-0.1.0.tar.gz /tmp/tweetnook-release-0.1.0/tweetnook-0.1.0-py3-none-any.whl`
- `uv run --isolated --no-project --with /tmp/tweetnook-release-0.1.0/tweetnook-0.1.0-py3-none-any.whl -- tweetnook --help`

## [0.0.9] - 2026-09-06

### Added

- Initial TweetNook release: a self-hosted Web archive for Twitter/X bookmarks,
  likes, authored tweets, and official account exports.
- Added server-first setup, local SQLite/SeekDB storage, full-text search,
  conversation and quote browsing, media archiving, scheduling, activity logs,
  and optional automated tagging.
- Added PyPI Trusted Publishing through the tagged GitHub Actions release
  workflow.

[2.0.0]: https://github.com/gezerwezer/tweetnook/compare/v1.6.0...v2.0.0
[1.6.0]: https://github.com/gezerwezer/tweetnook/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/gezerwezer/tweetnook/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/gezerwezer/tweetnook/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/gezerwezer/tweetnook/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/gezerwezer/tweetnook/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/gezerwezer/tweetnook/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/gezerwezer/tweetnook/compare/v1.0.3...v1.1.0
[1.0.3]: https://github.com/gezerwezer/tweetnook/compare/v1.0.2...v1.0.3
[1.0.2]: https://github.com/gezerwezer/tweetnook/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/gezerwezer/tweetnook/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/gezerwezer/tweetnook/compare/v0.3.2...v1.0.0
[0.3.2]: https://github.com/gezerwezer/tweetnook/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/gezerwezer/tweetnook/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/gezerwezer/tweetnook/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/gezerwezer/tweetnook/compare/v0.1.8...v0.2.0
[0.1.8]: https://github.com/gezerwezer/tweetnook/compare/v0.1.7...v0.1.8
[0.1.7]: https://github.com/gezerwezer/tweetnook/compare/v0.1.6...v0.1.7
[0.1.6]: https://github.com/gezerwezer/tweetnook/compare/v0.1.5...v0.1.6
[0.1.5]: https://github.com/gezerwezer/tweetnook/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/gezerwezer/tweetnook/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/gezerwezer/tweetnook/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/gezerwezer/tweetnook/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/gezerwezer/tweetnook/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/gezerwezer/tweetnook/compare/v0.0.9...v0.1.0
[0.0.9]: https://github.com/gezerwezer/tweetnook/releases/tag/v0.0.9
