# Browsing

## Collections and sorting

Use the search box for words or an author, or open the filters to narrow things down. You can sort by post date, popularity, or random order. The Likes view also has newest-liked and oldest-liked order; those follow your likes rather than the date the author posted.

The [search guide](search.md) has examples you can paste into the search box.

## Reading posts

Open a card to read the post with its saved conversation and quotes. On a desktop you can keep it beside the feed in a split panel or read it in the main column. On a phone, use the back button or the swipe-back gesture to return to where you were browsing.

Photos, videos, GIFs, link cards, quoted posts, and Articles appear with the saved post. Open media to see it at a larger size. Articles can be read in TweetNook when their full text has been saved; otherwise you'll see the information currently available.

Saved content stays readable with a warning if the original post or quote is deleted or becomes unavailable on X. If nothing was saved, an unavailable placeholder explains the gap. Text and media can be saved separately: saved media can appear without post text, and saved text can appear beside a **Media not downloaded** frame. That frame appears only when TweetNook has captured the media details.

Posts can include saved translation and Community Note information. To see what changed after a post was collected, open its `…` menu, choose **Post details**, then **History**. It shows when the post was on X, missing or protected, and each version of its Community Note. These are records of what TweetNook has observed, rather than a complete history of every change on X.

## Tags

### Editing tags

Open the post's `…` menu and choose **Post details**. It opens beside the post and shows its tags and description; choose **Add** beside Tags (or **Edit** once it has some), enter a name, and save it. Existing tags are suggested as you type. Use a tag such as `weekend projects` if that's how you'll remember the post later; tags can contain spaces.

You can also write a local description, edit an existing one, or clear all tags and the description. Both text-only and media posts support manual tags. Empty tags are ignored, and names that differ only in capitalization count as duplicates.

Click ALT on a photo to read its description. Captions start off, even when a video plays muted. Use CC or press C with the player focused. The player remembers your choice.

On a post with pictures or videos, Post details has a **Text** tab with their captions, alt text and any text OCR has read from them, one at a time. When there are several pictures or videos, choose one from the row of thumbnails, by clicking it on the post, or with the arrow keys; it's outlined on the post. While the text on screen is listed, each line of it is boxed on the post too. Press `T` or use the button beside the list's name to hide the boxes, and point at a line to see which box is its own. Click a line of a video's text to seek to it. The list follows the video as it plays, until you scroll away. A menu beside the list's name says which language captions are in and switches between several. On-screen lines that repeat nearby speech are left out. To see the tags, media text and history of a post it quotes, choose **View quoted tweet details**, then the back arrow to return.

Remove a tag from Post details when it no longer fits. Removing a tag changes the organization of that post and leaves the post itself in your archive.

### Searching tags

Select a tag to see its posts, or search explicitly:

```text
tag:gardening
tag:"weekend projects" has:video
```

Tag searches also find saved posts that quote a post with that tag. A search for ordinary words doesn't look at tags; use `tag:` when you're searching your labels.

### Managing tags

To change the wording of a tag on one post, replace it in that post's tag editor. Settings > Tags lists the tags in your archive. You can sort by name or by how often a tag is used and open the posts carrying it.

- Merge tags when several names mean the same thing. Choose the name to keep; the others are replaced on every affected post.
- Delete a tag to remove it everywhere. To remove it from just one post, use its **Post details**.

If a merge combines the same tag on a post, it stays a single tag. Review the selected names before confirming a merge or global deletion.

Global merges and deletions have no undo. Make a backup if you may need the old organization later.

### Suggested tags

[Automated tagging](automated-tagging.md) can add AI-generated tags and descriptions. It's optional, and manual tags work without it. You can review and edit suggested tags in the same places as your own.

Manual and generated values share the same editor; normal automated runs skip completed, nonempty tags, while explicitly tagging a post can replace its values.

### Hidden posts

Use a post's menu to open it on X or hide it. Hiding removes the post from ordinary feed and search results. It remains accessible through direct links, conversations, quotes, terminal views and JSON exports; hiding does not restrict access to its contents. Search for `is:hidden` to find hidden posts and show them again.

## Appearance

Settings > Appearance has themes, accent colors, text sizes, and fonts. Open tweets chooses between opening a tweet in the feed and beside it. Several photos or videos can use a grid, a carousel, or choose by post date: a grid before July 10, 2026, and a carousel from that date onward. The grid shows up to six photos at first. Select the `+N` tile to reveal the remaining photos. Galleries with more than four attachments that include video or GIFs use a carousel. Nook can match your device's reduced-motion setting, always animate, or keep still apart from an occasional blink. When your device reduces motion, a note beside Setup's welcome page offers the same choice.

You can turn muted video autoplay on or off. Videos start when about a quarter of the picture is visible, accounting for sticky headers. When several are visible, playback follows the picture occupying more of the screen, including sideways swipes through a post's videos. Small movements keep the current video stable; without a replacement, it keeps playing until less than a tenth remains. Videos can start while you are scrolling; nearby clips keep preparing playback without waiting for scrolling to stop. One feed video owns the audio at a time. Appearance choices are kept by the browser, so your phone can have different preferences from your desktop.

## Jobs and logs

Open Jobs to start a sync, check availability, or run an individual task such as downloading media or refreshing Articles. Each job shows the available run options, and scheduled jobs show their next run. You can queue supported jobs while another job is running and remove a queued job before it starts.

Queued manual jobs are held in memory. After restarting the server, queue them again if they are still needed. Setup keeps its first-sync intent separately.

Completed and unsuccessful jobs stay in Jobs. Select a job to review its saved steps and errors; use its options button to change run settings.

On a phone, Jobs opens as a bottom sheet. Scroll inside it to browse jobs. To close it, pull down when its content is at the top, swipe down on the handle, or tap outside.

Use the stop action if you need to interrupt active work. Give it time to finish stopping before starting another task. Work already saved remains available.

Settings > Logs keeps past runs and their logs under Activity, and the server's own log under Server: startup, scheduled syncs, job launches and errors outside a run. Download saves either log in full. Settings > Notifications collects events that need attention and links them to the relevant run. Dismissing a notification or clearing dismissed history doesn't delete archived posts.

Analytics shows collection totals, storage usage, and the state of outstanding work, along with highlights from what you've saved: when the posts were published, the accounts, hashtags and mentions you save most, and how many saved posts X no longer shows. Switch to With conversations to add the surrounding conversation posts you've archived to the figures. Select a year, account, tag or highlight to search for those posts. Some figures refresh periodically; use the refresh action when you need a new snapshot.

## Network access

Open the server's network address from another device, and use your web password if one is set. TweetNook continues doing scheduled work when every browser tab is closed, as long as its server stays running.

[Maintenance](maintenance.md) covers settings, server access, updates, and backups.

## Profiles and counts

Select an author's name or avatar to open their saved profile. An @mention can open a profile when your archive has a saved post by that account. The card starts with the most recently fetched profile, and its arrows let you step through older saved versions of the name, bio, or counts. The fetch date tells you when TweetNook observed each version.

Post counts and profile figures reflect saved observations. The like and bookmark icons show where you saved a post; selecting them isn't a way to like or bookmark it on X. Quote counts refer to quotes in your own archive.

Random order stays steady as you scroll and reshuffles for a new search. In liked-order views, posts without enough ordering evidence stay at the end in either direction.

## Conversations and Articles

Conversation views show saved parents and replies. Large reply trees load in sections; use Show more replies to continue. Show other replies reveals replies kept in a separate group. A view can show up to 250 descendant replies; if a notice says more are saved, open a later reply to continue there. Saved posts stay in the main reply list.

Post and quote views have copyable URLs, `/post/ID` and `/post/ID/quotes`. You can bookmark those addresses or share them with someone who has access to the same TweetNook server.

Open an Article preview to read its saved body, then use Focus mode for a centered reader. Close it or press Escape to return. Saved headings, links, lists, quotations and inline images remain part of the Article. A preview-only Article or undownloaded image tells you what's still missing; use Refresh articles or Download media to complete it.

## Media controls

In the fullscreen viewer, swipe horizontally through a post's photos and videos without closing it, and swipe down to close. Each video keeps its playback position; closing returns to the selected clip in the feed. Portrait videos fill the available viewer area by cropping their sides, and the fit control shows the complete picture. The viewer requests edge-to-edge display while open; Safari may still reserve its status and toolbar areas. On a focused carousel strip, Left/Right and Home/End move through the tiles. Wide images can be cropped in tiles; open them to see the complete picture.

By post date uses each original post's publication date, including quoted and reposted content, with a UTC boundary on July 10, 2026. Unknown dates use a grid. Saving an old post today doesn't give it a newer layout, and single attachments keep their existing layout.

Changing volume or mute affects other videos on the same page, including fullscreen and split-panel players, until the page reloads. GIFs stay silent.

Load local fonts asks the browser for permission to list fonts on the device you're using. It needs a supporting browser and HTTPS or localhost. If permission or support isn't available, choose a fallback font.

## Passwords

There is no default web password. When the browser asks for a username and password, any username works; enter the password you chose in Setup. A saved browser session can remember it. Change it in Settings > Access, which signs out your other browsers (Access can also sign them out without a change), or use `tweetnook set-password` if you need to replace it from the terminal; the running server picks it up without a restart.

Separate read-only and editing app passwords live under Settings > Add-ons, in Agent search and Agent tagging. Setting up the add-on makes its password, which you can copy from its page from then on. Regenerate it there to disconnect programs using it. See [the API guide](api.md#logging-in).
