# Browsing

Most day-to-day reading, searching, organizing, and archive management happens in the web app.

## Feed, sorting, and search

Switch between **All tweets**, **Likes**, **Bookmarks**, and **Your tweets** from the top bar. You can sort by post date, likes, or random order (random stays steady while you scroll and reshuffles on a new search). **Likes** also offers **Recently liked** and **Earliest liked** order, following the order you liked posts rather than when they were published (posts without enough ordering information appear at the end).

### Searching in the browser

Type keywords into the search bar, pick suggested authors, tags, or dates from the dropdown, or enter filters directly (recognized filters turn into editable pills). When a search matches text inside a photo or video, TweetNook highlights the matching region right on the media and adds jump buttons to skip to matching frames or spoken captions in videos.

See [Search](search.md) for the full list of search operators and examples.

## Reading posts, threads, and Articles

- **Threads and quotes:** Open any post to read its saved parent posts, replies, and quotes. On desktop, choose between reading posts in the feed or beside it in a split panel (**Settings → Appearance → Open tweets**). On phones, tap back or swipe back to return to where you were browsing. Large reply trees load in sections (**Show more replies** / **Show other replies**). When X may have replies your archive lacks, **Load more replies** at the end fetches some through FxTwitter and saves them with their pictures and videos, even while a sync is running. Direct post and quote URLs (`/post/ID` and `/post/ID/quotes`) can be bookmarked or shared with anyone who has access to your server.
- **Articles:** Open an X Article preview to read its saved body, then switch to **Focus mode** for a centered reader (`Esc` closes it). If an Article only saved a preview or is missing inline images, run **Refresh articles** or **Download media** in **Jobs**.
- **Unavailable posts and Community Notes:** Archived text and media remain readable with a notice if a post disappears from X; entries with no captured content show a placeholder explaining what is missing. Open a post's `…` menu and choose **Post details → History** to see when TweetNook observed the post as live, missing, or protected, along with every recorded version of its Community Note.
- **Profiles and counts:** Click an author's name, avatar, or `@mention` to open their saved profile card and step through past snapshots (names, bios, and counts) by fetch date. Like, bookmark, and quote indicators reflect your local archive rather than live actions on X.

## Media, captions, and image text

Open any photo or video for the fullscreen viewer. Swipe sideways (or press `Left`/`Right`) to step through a post's attachments, and swipe down or press `Esc` to close. Portrait videos fill the screen by default with a toggle to fit the full frame. Click **ALT** on a photo to read its alt text.

Video captions start off even when muted. Click **CC** or press `C` while the player is focused, and the player remembers your choice. Changing volume or mute applies across videos on the page until you reload; GIFs stay silent. Video player shortcuts: `Space` or `K` (play/pause), `M` (mute), `F` (fullscreen), `C` (captions), `Left`/`Right` (±5 seconds).

### Viewing OCR text and captions

On any post with images or videos, open `…` → **Post details → Text** to inspect captions (with a language switcher when multiple tracks exist), alt text, and OCR text line by line. Select between multiple media items using the thumbnail strip or arrow keys, press `T` to toggle boxes on the post, hover a line to highlight its box on the image, or click a line from a video to jump straight to that timestamp. Choose **View quoted tweet details** to inspect the quoted post's tags, media text, and history.

## Tags

### Adding and editing tags

Open a post's `…` menu and choose **Post details**, then click **Add** (or **Edit**) beside Tags. Existing tags autocomplete as you type, tags can contain spaces (such as `weekend projects`), and capitalization differences count as the same tag. You can also add or edit a personal description alongside tags. Removing a tag only changes that post's labels and leaves the post itself intact.

Click any tag chip to browse its posts, or search explicitly with `tag:` (for example `tag:gardening` or `tag:"weekend projects"`). Tag searches also match posts quoting a tagged post; plain word searches do not check tags unless you use `tag:` (or `in:description` for descriptions).

### Managing tags

**Settings → Tags** lists every tag in your archive, sortable by usage or name:

- **Merge tags** to combine duplicate or similar names into one chosen name across all affected posts.
- **Delete a tag** to remove it everywhere (to remove a tag from a single post, use its **Post details**).

Global merges and deletions cannot be undone, so back up first if you might want the old organization back.

### Agent tagging

You can also let an AI agent tag and describe your archive; see [AI agents](ai-agents.md). Agent-assigned tags and descriptions use the same editor, and tags you create or edit yourself are protected from agent cleanups.

### Hiding posts

Choose **Hide** in a post's `…` menu to remove it from ordinary feeds and search results without deleting it (hidden posts remain reachable via direct links, threads, quotes, CLI views, and JSON exports). Search `is:hidden` to find hidden posts and unhide them.

## Appearance

**Settings → Appearance** lets you customize themes, accent colors, text size, fonts (including loading local fonts from your device on supported browsers over localhost or HTTPS), single-column vs split-panel reading (**Open tweets**), muted video autoplay, and mascot motion (**Nook**).

Multi-photo and multi-video posts can display as a **Grid**, a **Carousel**, or **By post date** (grid for posts published before July 10, 2026; carousel from that date onward). Appearance settings are saved per browser, so your phone and desktop can be configured independently.

## Jobs, logs, and analytics

- **Jobs:** Open **Jobs** from the top bar (a bottom sheet on phones) to run a sync, check availability, import an archive, or run standalone tasks like downloading media or refreshing Articles. You can adjust run options, view the next scheduled run, queue jobs while another job is active (queued jobs live in memory and clear on server restart), or stop active work without losing already-saved data.
- **Logs and notifications:** **Settings → Logs** stores past job runs under **Activity** and server logs under **Server**, both downloadable in full. **Settings → Notifications** collects failed runs and notices that need attention (dismissing notifications never deletes archived posts).
- **Analytics:** Open **Analytics** from the top bar for collection totals, storage breakdown, pending work, posting heatmaps, top authors, hashtags, mentions, and posts missing from X. Switch to **With conversations** to include archived reply context, click any chart bar, author, or highlight to search those posts, or trigger a manual refresh for a fresh snapshot.

## Access and passwords

Open TweetNook's network address from any device on your network. There is no default web password; when your browser prompts for a username and password, any username works with the password you set in Setup.

Change the web password or sign out other browsers anytime in **Settings → Access** (or run `tweetnook set-password` from the terminal, which takes effect without restarting).

Separate read-only and read-and-edit app passwords for AI clients and scripts live under **Settings → Add-ons** (and **Settings → Access**). Regenerating an app password immediately disconnects anything using the old one. See [AI agents](ai-agents.md) and the [API guide](api.md#logging-in).
