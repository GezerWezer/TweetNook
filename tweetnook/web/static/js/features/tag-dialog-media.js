/**
 * The tag dialog's media pane: a post's photos, videos and GIFs, then its quoted post's,
 * one at a time, with the text OCR read from the one shown. Its fields and methods join
 * tagDialog()'s component (features/tag-dialog.js).
 *
 * The stage, the strip and the text list are HTML strings, as feed cards are, so they
 * reuse the feed's renderers: its video player and control bar (media/player.js), and
 * search's boxes over text read from a picture (media/text-match.js), which outline every
 * line here because the readings carry no search matches. The stage and strip sit under
 * the post; the text list sits beside them, under the description.
 */

// A line read with less confidence than this is shown fainter, with its score.
const TAG_MEDIA_SURE = 0.95;

// Glyphs from X's XDS icon set, copied unchanged, as the other features' icons are. Each is
// the inside of a 24 x 24 currentColor SVG, and a constant, so rawHTML passes it through.
const TAG_MEDIA_ICONS = {
    text: '<path d="M6.75 9.48 9.87 18H7.7l-.62-1.92H3.92L3.3 18H1.13l3.12-8.52zm-1.27 1.57q-.14.7-.34 1.3l-.73 2.24h2.16l-.73-2.24q-.2-.6-.34-1.3zm12.8-5.12L22.7 18h-3.1l-.88-2.72h-4.46L13.38 18H10.3l4.42-12.07zm-1.8 2.23q-.21.99-.48 1.83l-1.04 3.18h3.06L16.98 10q-.27-.84-.47-1.83z"/>', // text-format-size
    quote: '<path d="M6.8 5.01a4.6 4.6 0 0 1 3.87 2.37c.78 1.37.96 3.11.75 4.75a10 10 0 0 1-1.82 4.6A5.3 5.3 0 0 1 5.45 19h-1v-4.58C2.9 13.62 1.5 12 1.5 10v-.25A4.96 4.96 0 0 1 6.43 5zm-.52 2a2.97 2.97 0 0 0-2.78 3c0 1.18 1.03 2.36 2.29 2.82l.66.23v3.74q.86-.36 1.56-1.28a8 8 0 0 0 1.42-3.65c.18-1.36 0-2.62-.5-3.5C8.47 7.55 7.7 7 6.43 7zm11.52-2a4.6 4.6 0 0 1 3.87 2.37c.78 1.37.96 3.11.75 4.75a10 10 0 0 1-1.82 4.6A5.3 5.3 0 0 1 16.45 19h-1v-4.58C13.9 13.62 12.5 12 12.5 10v-.25A4.96 4.96 0 0 1 17.43 5zm-.52 2a2.97 2.97 0 0 0-2.78 3c0 1.18 1.03 2.36 2.29 2.82l.66.23v3.74q.86-.36 1.56-1.28a8 8 0 0 0 1.42-3.65c.18-1.36 0-2.62-.5-3.5C19.47 7.55 18.7 7 17.43 7z"/>', // quotes
    play: '<path d="M6 17.93V6.07a2 2 0 0 1 3.05-1.7l9.67 5.92a2 2 0 0 1 0 3.42l-9.67 5.92A2 2 0 0 1 6 17.93"/>', // player-play
    boxes: '<path d="M14.42 21.5H9.58v-2h4.84zm-9.84-4.58c.05.44.13.72.25.94a3 3 0 0 0 1.3 1.31c.23.12.5.2.95.25v2.01a5 5 0 0 1-1.85-.47 5 5 0 0 1-2.19-2.19 5 5 0 0 1-.47-1.85zm16.85 0a5 5 0 0 1-.47 1.85 5 5 0 0 1-2.19 2.19c-.56.28-1.17.4-1.85.47v-2.01c.44-.05.72-.13.94-.25a3 3 0 0 0 1.31-1.3c.12-.23.2-.5.25-.95zM4.5 9.9v4.52h-2V9.58h2zm17 0v4.52h-2V9.58h2zM7.08 4.58a3 3 0 0 0-.94.25 3 3 0 0 0-1.31 1.3c-.12.23-.2.5-.25.95H2.57q.07-1.01.47-1.85a5 5 0 0 1 2.19-2.19 5 5 0 0 1 1.85-.47zm9.84-2.01q1.02.07 1.85.47a5 5 0 0 1 2.19 2.19c.28.56.4 1.17.47 1.85h-2.01a3 3 0 0 0-.25-.94 3 3 0 0 0-1.3-1.31c-.23-.12-.5-.2-.95-.25zm-2.5-.07v2H9.58v-2z"/>', // square-dashed
    copy: '<path d="M11.2 7q1.23-.01 2.05.04a4 4 0 0 1 1.57.4 4 4 0 0 1 1.74 1.74c.25.49.35 1 .4 1.57q.05.82.04 2.05v3.4q.01 1.23-.04 2.05a4 4 0 0 1-.4 1.57 4 4 0 0 1-1.74 1.74c-.49.25-1 .35-1.57.4q-.82.05-2.05.04H7.8q-1.23.01-2.05-.04a4 4 0 0 1-1.57-.4 4 4 0 0 1-1.74-1.74 4 4 0 0 1-.4-1.57Q2 17.43 2 16.2v-3.4q-.01-1.23.04-2.05a4 4 0 0 1 .4-1.57 4 4 0 0 1 1.74-1.74c.49-.25 1-.35 1.57-.4Q6.57 7 7.8 7zM7.8 9c-.86 0-1.44 0-1.89.04-.44.03-.66.1-.82.18a2 2 0 0 0-.87.87c-.08.16-.15.38-.18.82C4 11.36 4 11.94 4 12.8v3.4c0 .86 0 1.44.04 1.89.03.44.1.66.18.82q.3.57.87.87c.16.08.38.15.82.18.45.04 1.03.04 1.89.04h3.4c.86 0 1.44 0 1.89-.04.44-.03.66-.1.82-.18a2 2 0 0 0 .87-.87c.08-.16.15-.38.18-.82.04-.45.04-1.03.04-1.89v-3.4c0-.86 0-1.44-.04-1.89-.03-.44-.1-.66-.18-.82a2 2 0 0 0-.87-.87 2 2 0 0 0-.82-.18C12.64 9 12.06 9 11.2 9z"/><path d="M16.2 2q1.23-.01 2.05.04a4 4 0 0 1 1.57.4 4 4 0 0 1 1.74 1.74c.25.49.35 1 .4 1.57q.05.82.04 2.05v3.4q.01 1.23-.04 2.05a4 4 0 0 1-.4 1.57 4 4 0 0 1-1.74 1.74q-.4.2-.82.29v-2.12a2 2 0 0 0 .78-.82c.08-.16.15-.38.18-.82.04-.45.04-1.03.04-1.89V7.8c0-.86 0-1.44-.04-1.89-.03-.44-.1-.66-.18-.82a2 2 0 0 0-.87-.87 2 2 0 0 0-.82-.18C17.64 4 17.06 4 16.2 4h-3.4c-.86 0-1.44 0-1.89.04-.44.03-.66.1-.82.18a2 2 0 0 0-.82.78H7.15q.09-.42.29-.82a4 4 0 0 1 1.74-1.74c.49-.25 1-.35 1.57-.4Q11.57 2 12.8 2z"/>', // copy
    check: '<path d="M9.64 18.952l-5.55-4.861 1.317-1.504 3.951 3.459 8.459-10.948L19.4 6.32 9.64 18.952z"/>',
    chevron: '<path d="M12 15.4 6 9.4 7.4 8l4.6 4.6L16.6 8 18 9.4z"/>',
    missing: '<path d="M15 7a2 2 0 1 1 0 4 2 2 0 0 1 0-4"/><path d="M14.1 2.5q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.9q-.02-1.65.06-2.7c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q1.06-.07 2.71-.06zM4.5 15.44q.01.7.05 1.2c.05.61.14.96.28 1.22a3 3 0 0 0 1.3 1.31c.27.14.62.23 1.22.28.62.05 1.41.05 2.55.05h5.18l-7.12-7.13zM9.9 4.5c-1.14 0-1.93 0-2.55.05-.6.05-.95.14-1.21.28a3 3 0 0 0-1.31 1.3 3 3 0 0 0-.28 1.22c-.05.62-.05 1.41-.05 2.55v2.87l3.54-3.14 9.63 9.63.2-.09a3 3 0 0 0 1.3-1.3c.14-.27.23-.62.28-1.22.05-.62.05-1.41.05-2.55V9.9c0-1.14 0-1.93-.05-2.55a3 3 0 0 0-.28-1.21 3 3 0 0 0-1.3-1.31 3 3 0 0 0-1.22-.28c-.62-.05-1.41-.05-2.55-.05z"/>', // photo
};
const tagMediaIcon = name => html`<svg viewBox="0 0 24 24" aria-hidden="true">${rawHTML(TAG_MEDIA_ICONS[name])}</svg>`;

const tagMediaIsMotion = m => m?.type === 'video' || m?.type === 'animated_gif';
const tagMediaLineKey = line => line.text.trim().toLowerCase();
const tagMediaKind = m => m.type === 'video' ? 'video' : m.type === 'animated_gif' ? 'GIF' : 'image';
const tagCaptionLang = code => {
    if (!code) return '';
    try {
        return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code;
    } catch (_) {
        return code;
    }
};
const tagCaptionTrackLabel = track => {
    if (!track) return '';
    const lang = tagCaptionLang(track.language) || track.language || 'Captions';
    return track.auto ? `${lang} · Auto-generated` : lang;
};
// Seek slightly inside a cue so floating-point currentTime lands inside [start_ms, end_ms)
// and non-zero timestamps activate cue 0 immediately.
const tagCaptionSeekMs = cue => {
    const start = Math.max(0, Number(cue?.start_ms) || 0);
    const end = Number(cue?.end_ms) || 0;
    if (end > start + 100) return start + 50;
    if (end > start + 1) return Math.min(end - 1, start + 1);
    return start;
};

function tagDialogMediaMethods() {
    let request = 0;
    let copiedTimer = null;
    return {
        // The items the pane steps through: { m, tweetId, quoted } for a media item, or
        // { quoteCard, tweet } for a quoted post with no media beside a post with some.
        tagMediaItems: [],
        tagMediaIndex: 0,
        // The OCR payload of each post by ID once it arrives; null when it couldn't load.
        tagMediaText: {},
        // Text on screen at the selected video's playhead, including overlapping captions.
        tagMediaActiveLines: [],
        tagCaptionTracks: {},
        tagCaptionTime: 0,
        tagCaptionTrackIndex: 0,
        tagCaptionMenuOpen: false,
        tagMediaTab: null,
        tagShowAll: false,
        tagMediaBoxes: true,
        tagMediaCopied: false,
        tagPostOpen: false,
        // Whether the post's text is cut off by its line clamp, so Show more has more to show.
        tagPostClamped: false,

        // Lays out the pane for `tweet` (the loaded post, or null when it isn't loaded)
        // and loads the text read from its media and its quoted post's.
        openTagMedia(tweet) {
            const generation = ++request;
            this.tagMediaItems = this.tagMediaList(tweet);
            this.tagMediaIndex = 0;
            this.tagMediaText = {};
            this.tagCaptionTracks = {};
            this.tagCaptionTime = 0;
            this.tagCaptionTrackIndex = 0;
            this.tagCaptionMenuOpen = false;
            this.tagMediaTab = null;
            this.tagShowAll = false;
            clearTimeout(copiedTimer);
            this.tagMediaCopied = false;
            const captionIds = [...new Set(this.tagMediaItems.filter(item => item.m?.captions?.length).map(item => item.tweetId))];
            captionIds.forEach(async id => {
                let tracks = null;
                try {
                    tracks = await loadVideoCaptions('/api/v1/tweets/' + encodeURIComponent(id) + '/captions');
                } catch (_) {
                    tracks = null;
                }
                if (generation === request) this.tagCaptionTracks = { ...this.tagCaptionTracks, [id]: tracks };
            });
            this.tagMediaActiveLines = [];
            this.tagPostOpen = false;
            this.tagPostClamped = false;
            const ids = [...new Set(this.tagMediaItems.filter(item => !item.quoteCard).map(item => item.tweetId))];
            ids.forEach(async id => {
                let data = null;
                try {
                    const res = await fetch(`/api/v1/tweets/${encodeURIComponent(id)}/ocr`);
                    if (res.ok) data = await res.json();
                } catch (_) {
                    // The pane says the text couldn't load; tags still work.
                }
                // A reopened dialog shows its own post's text, never an older request's.
                if (generation === request) this.tagMediaText = { ...this.tagMediaText, [id]: data };
            });
        },

        closeTagMedia() {
            request++;
            this.tagMediaItems = [];
            this.tagMediaText = {};
            this.tagCaptionTracks = {};
            this.tagCaptionTime = 0;
            this.tagCaptionTrackIndex = 0;
            this.tagCaptionMenuOpen = false;
            this.tagMediaTab = null;
            clearTimeout(copiedTimer);
            this.tagMediaCopied = false;
        },

        tagMediaList(tweet) {
            if (!tweet) return [];
            const media = (post, quoted) => (post?.media || [])
                .filter(m => m?.media_key)
                .map(m => ({ m, tweetId: String(post.tweet_id), quoted }));
            const own = media(tweet, false);
            const quote = this.getQuoteTweet(tweet);
            const quoted = media(quote, true);
            const items = [...own, ...quoted];
            if (own.length && quote && !quoted.length && !this.isPlaceholderTweet(quote)) items.push({ quoteCard: true, tweet: quote, quoted: true });
            return items;
        },

        tagMediaSelected() {
            return this.tagMediaItems[this.tagMediaIndex] || null;
        },

        // Every reading of an item: a video's poster, then its frames.
        tagMediaReadingsOf(item) {
            if (!item || item.quoteCard) return [];
            return mediaTextReadings(this.tagMediaText[item.tweetId]?.readings, item.m.media_key);
        },

        // The readings the text list shows. A video's poster repeats its first frame, so
        // a video that has frames lists only those.
        tagMediaListed(item) {
            const readings = this.tagMediaReadingsOf(item);
            const frames = readings.filter(reading => reading.part === 'frames');
            return frames.length ? frames : readings;
        },

        tagMediaLineCount(item) {
            return this.tagMediaUniqueLines(item).length;
        },

        // loading, failed (the request), unread (OCR hasn't reached it), error (OCR
        // couldn't read the file) or read.
        tagMediaState(item) {
            if (!(item.tweetId in this.tagMediaText)) return 'loading';
            const data = this.tagMediaText[item.tweetId];
            if (!data) return 'failed';
            const parts = (data.parts || []).filter(part => part.media_key === item.m.media_key);
            if (!parts.length) return 'unread';
            return parts.every(part => part.error) ? 'error' : 'read';
        },

        tagMediaStep(by) {
            const count = this.tagMediaItems.length;
            if (count > 1) this.tagMediaPick((this.tagMediaIndex + by + count) % count);
        },

        tagMediaPick(index) {
            if (index === this.tagMediaIndex || !this.tagMediaItems[index]) return;
            this.tagMediaIndex = index;
            this.tagCaptionTime = 0;
            this.tagCaptionTrackIndex = 0;
            this.tagCaptionMenuOpen = false;
            this.tagMediaTab = null;
            this.tagShowAll = false;
            this.tagMediaActiveLines = [];
            clearTimeout(copiedTimer);
            this.tagMediaCopied = false;
        },

        tagMediaTabs(item = this.tagMediaSelected()) {
            if (!item || item.quoteCard) return [];
            const tabs = [];
            const hasCaptions = Boolean(item.m?.captions?.length || this.tagCaptionTracksFor(item).length);
            const hasAlt = Boolean(item.m?.alt_text?.trim());
            const ocrLines = this.tagMediaUniqueLines(item);
            const ocrHidden = this.tagMediaHiddenRepeatCount(item);
            const hasOcr = ocrLines.length > 0 || ocrHidden > 0;
            if (hasCaptions) tabs.push({ id: 'captions', label: 'Captions', count: this.tagCaptionCues(item).length });
            if (hasAlt) tabs.push({ id: 'alt', label: 'Alt text', count: 0 });
            if (hasOcr || (!hasCaptions && !hasAlt)) tabs.push({ id: 'ocr', label: 'On-screen', count: ocrLines.length });
            return tabs;
        },

        tagMediaActiveTab(item = this.tagMediaSelected()) {
            const tabs = this.tagMediaTabs(item);
            if (!tabs.length) return null;
            if (this.tagMediaTab && tabs.some(tab => tab.id === this.tagMediaTab)) return this.tagMediaTab;
            return tabs[0].id;
        },

        tagMediaBoxesVisible() {
            return this.tagMediaBoxes && this.tagMediaActiveTab() === 'ocr';
        },

        tagMediaSwitchTab(tabId) {
            if (!tabId || tabId === this.tagMediaActiveTab()) return;
            this.tagMediaTab = tabId;
            this.tagCaptionMenuOpen = false;
            clearTimeout(copiedTimer);
            this.tagMediaCopied = false;
            if (tabId !== 'ocr') this.tagMediaHover(null);
        },

        // The pane's buttons are in x-html markup, so one listener reads what they ask.
        tagMediaClick(event) {
            const button = event.target.closest?.('[data-tag-act]');
            if (this.tagCaptionMenuOpen && !event.target.closest?.('.nook-td-track-picker')) {
                this.tagCaptionMenuOpen = false;
            }
            if (!button) return;
            // A video's whole line seeks, but not when the click ends a drag that selected
            // its text to copy.
            if (button.tagName === 'LI' && window.getSelection?.()?.isCollapsed === false) return;
            const { tagAct: act } = button.dataset;
            if (act === 'pick') this.tagMediaPick(Number(button.dataset.index));
            else if (act === 'previous') this.tagMediaStep(-1);
            else if (act === 'next') this.tagMediaStep(1);
            else if (act === 'tab') this.tagMediaSwitchTab(button.dataset.tab);
            else if (act === 'track-menu') this.tagCaptionMenuOpen = !this.tagCaptionMenuOpen;
            else if (act === 'track') {
                this.tagCaptionTrackIndex = Number(button.dataset.track);
                this.tagCaptionMenuOpen = false;
                clearTimeout(copiedTimer);
                this.tagMediaCopied = false;
            } else if (act === 'boxes') this.tagMediaBoxes = !this.tagMediaBoxes;
            else if (act === 'seek' || act === 'seek-cc') this.tagMediaSeek(Number(button.dataset.time));
            else if (act === 'all') this.tagShowAll = !this.tagShowAll;
            else if (act === 'copy-alt') this.tagMediaCopy('alt');
            else if (act === 'copy-cc') this.tagMediaCopy('captions');
            else if (act === 'copy') this.tagMediaCopy(button.dataset.source || this.tagMediaActiveTab());
        },

        tagMediaTextKeydown(event) {
            if (event.key === 'Escape' && this.tagCaptionMenuOpen) {
                this.tagCaptionMenuOpen = false;
                event.stopPropagation();
                event.preventDefault();
                return;
            }
            const tab = event.target?.closest?.('[role="tab"]');
            if (!tab) return;
            const tabs = this.tagMediaTabs();
            if (tabs.length < 2) return;
            const current = tabs.findIndex(entry => entry.id === tab.dataset.tab);
            if (current < 0) return;
            let next = -1;
            if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
            else if (event.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = tabs.length - 1;
            if (next < 0) return;
            event.preventDefault();
            event.stopPropagation();
            const targetId = tabs[next].id;
            this.tagMediaSwitchTab(targetId);
            const focusTab = () => document.getElementById(`nook-td-tab-${targetId}`)?.focus();
            if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focusTab);
            else focusTab();
        },

        // Arrow keys step through the items and T shows or hides the boxes, unless a
        // field, the tab strip or the video player has focus.
        tagMediaKeydown(event) {
            if (!this.tagMediaItems.length || event.metaKey || event.ctrlKey || event.altKey) return false;
            const target = event.target;
            if (target?.closest?.('input, textarea, select, [contenteditable="true"], .media-video-player, [role="tablist"]')) return false;
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                this.tagMediaStep(event.key === 'ArrowLeft' ? -1 : 1);
                return true;
            }
            if (event.key.toLowerCase() === 't' && this.tagMediaActiveTab() === 'ocr' && this.tagMediaLineCount(this.tagMediaSelected())) {
                this.tagMediaBoxes = !this.tagMediaBoxes;
                return true;
            }
            return false;
        },

        tagMediaVideo() {
            return document.querySelector('.nook-td-stage video.nook-td-picture');
        },

        tagMediaSeek(timeMs) {
            const video = this.tagMediaVideo();
            if (!video || !Number.isFinite(timeMs)) return;
            // Paused at the frame, so its boxes stay up while the text is read.
            if (video.preload === 'none') video.preload = 'auto';
            if (!video.paused) video.pause();
            video.currentTime = timeMs / 1000;
            this.tagCaptionTime = timeMs;
            window.tweetNookSyncMediaText?.(video);
            window.tweetNookSyncVideoDuration?.(video);
        },

        // Use the same caption spans (or legacy sample windows) as the video's overlays.
        tagMediaTime(event) {
            const video = event.target;
            if (video?.tagName !== 'VIDEO') return;
            const now = (Number(video.currentTime) || 0) * 1000;
            this.tagCaptionTime = now;
            const readings = this.tagMediaReadingsOf(this.tagMediaSelected());
            const shown = now === 0 && video.paused
                ? readings.filter(reading => reading.part === 'poster')
                : readings.filter(reading => reading.part === 'frames').flatMap(videoTextGroups)
                    .filter(group => now >= group.from && now < group.to).map(group => group.reading);
            const keys = [...new Set(shown.flatMap(reading => reading.lines.map(tagMediaLineKey)))];
            if (keys.length !== this.tagMediaActiveLines.length || keys.some((key, i) => key !== this.tagMediaActiveLines[i])) {
                this.tagMediaActiveLines = keys;
            }
        },

        // A row lights every box with its text, even when a caption spans several readings.
        // Classes are set in place since re-rendering the stage would restart a video.
        tagMediaHover(event) {
            const line = event?.target?.closest?.('[data-line]')?.dataset.line;
            document.querySelectorAll('.nook-td-stage rect[data-line]').forEach(rect => {
                rect.classList.toggle('is-hot', rect.dataset.line === line);
            });
        },

        // Each line once, in the order first read, however many frames repeat it, with
        // the times it was read at. Case and surrounding space don't make a line new.
        tagMediaUniqueLines(item, { includeRepeated = this.tagShowAll } = {}) {
            const lines = new Map();
            for (const reading of this.tagMediaListed(item)) {
                const groups = reading.part === 'frames' ? videoTextGroups(reading) : [{ reading }];
                for (const group of groups) {
                    for (const line of group.reading.lines) {
                        if (line.repeats_caption && !includeRepeated) continue;
                        const key = tagMediaLineKey(line);
                        if (!lines.has(key)) lines.set(key, { ...line, key, times: [], seek: null });
                        else if (!line.repeats_caption) lines.get(key).repeats_caption = false;
                        if (group.at === undefined) continue;
                        const entry = lines.get(key);
                        const time = line.span?.[0] ?? reading.time_ms ?? 0;
                        if (!entry.times.length || time < entry.times[0]) entry.seek = group.at || 1;
                        if (!entry.times.includes(time)) entry.times.push(time);
                        entry.times.sort((a, b) => a - b);
                    }
                }
            }
            return [...lines.values()];
        },

        tagMediaHiddenRepeatCount(item) {
            const all = this.tagMediaUniqueLines(item, { includeRepeated: true });
            if (!all.length) return 0;
            const uniqueOnly = this.tagMediaUniqueLines(item, { includeRepeated: false });
            return Math.max(0, all.length - uniqueOnly.length);
        },

        async tagMediaCopy(source = this.tagMediaActiveTab()) {
            const item = this.tagMediaSelected();
            if (!item || item.quoteCard) return;
            const text = source === 'captions'
                ? this.tagCaptionCues(item).map(cue => cue.text).join('\n')
                : source === 'alt'
                    ? (item.m?.alt_text || '')
                    : this.tagMediaUniqueLines(item).map(line => line.text).join('\n');
            if (!text) return;
            try { await navigator.clipboard.writeText(text); } catch (_) { return; }
            this.tagMediaCopied = true;
            clearTimeout(copiedTimer);
            copiedTimer = setTimeout(() => { this.tagMediaCopied = false; }, 1200);
        },

        // Blank lines are dropped so the post's short preview is all text.
        tagPostText() {
            return (this.tagModalTweet()?.text || '').trim().replace(/\n\s*\n/g, '\n');
        },

        // Measured after layout, since the clamp depends on the column's width and the
        // text's line breaks rather than its length. The observer measures again once the
        // dialog is shown and whenever the column's width changes.
        tagPostMeasure(el) {
            const measure = () => {
                if (!this.tagPostOpen && el.clientHeight) this.tagPostClamped = el.scrollHeight > el.clientHeight + 1;
            };
            if (!el.nookClampObserver && typeof ResizeObserver === 'function') {
                el.nookClampObserver = new ResizeObserver(measure);
                el.nookClampObserver.observe(el);
            }
            requestAnimationFrame(measure);
        },

        // ---- markup ---------------------------------------------------------------

        tagMediaStageHtml() {
            const item = this.tagMediaSelected();
            if (!item) return '';
            if (item.quoteCard) return String(html`<div class="nook-td-stage-quote">${rawHTML(this.tagQuoteCardHtml(item.tweet))}</div>`);
            const m = item.m;
            const src = this.mediaSource(m);
            const poster = this.mediaPoster(m);
            const aspect = this.mediaFrameLayout(m).sourceAspect;
            const style = `--nook-td-aspect: ${aspect}`;
            if (!src) {
                return String(html`<div class="nook-td-frame is-missing" style="${style}">${tagMediaIcon('missing')}<span>Media not downloaded</span></div>`);
            }
            const readings = this.tagMediaReadingsOf(item);
            if (!tagMediaIsMotion(m)) {
                const boxes = readings.map(reading => renderMediaTextOverlay(reading, 'image', { lineKey: tagMediaLineKey })).join('');
                return String(html`<div class="nook-td-frame" style="${style}"><img class="nook-td-picture" src="${src}" alt="${m.alt_text || ''}" decoding="async" onload="window.tweetNookPlaceMediaText(this)">${rawHTML(boxes)}</div>`);
            }
            const gif = m.type === 'animated_gif';
            const text = readings.length ? rawHTML(renderVideoTextMatches(readings, { jump: false, lineKey: tagMediaLineKey })) : '';
            const searchText = readings.length ? html` data-search-text` : '';
            const posterImage = html`<img ${poster ? html`src="${poster}"` : html`hidden`} data-video-poster${readings.length ? html` onload="window.tweetNookPlaceMediaText(this)"` : ''} decoding="async" alt="" aria-hidden="true">`;
            const indicator = rawHTML(this.renderMediaPlaybackIndicator({ m, isGif: gif }));
            if (gif) {
                return String(html`<div class="nook-td-frame" style="${style}">
                    <video class="nook-td-picture" src="${src}" poster="${poster || ''}" autoplay muted loop playsinline data-animated-gif onplay="window.tweetNookSyncGifIndicator(this)" onpause="window.tweetNookSyncGifIndicator(this)" onloadeddata="window.tweetNookSyncGifIndicator(this)"${readings.length ? html` ontimeupdate="window.tweetNookSyncMediaText(this)"` : ''}${searchText}></video>
                    ${posterImage}${text}${indicator}</div>`);
            }
            return String(html`<div class="nook-td-frame media-video-player" data-video-in-place style="${style}">
                <video class="nook-td-picture" src="${src}" poster="${poster || ''}" preload="metadata" playsinline data-video-custom ${m.captions?.length ? html`data-captions="/api/v1/tweets/${item.tweetId}/captions" data-media-key="${m.media_key}"` : ''} data-video-aspect="${aspect}" ${rawHTML(VIDEO_PLAYER_EVENTS)}${searchText}></video>
                ${posterImage}${text}${indicator}${rawHTML(renderVideoControls())}</div>`);
        },

        // The quoted post as the dialog's own post card, with the tags it carries.
        tagQuoteCardHtml(tweet) {
            const author = tweet.author || {};
            const date = tweet.created_at ? ` · ${this.formatDate(tweet.created_at)}` : '';
            const tags = tweet.tags?.tags || [];
            return String(html`<figure class="nook-td-tweet" aria-label="Quoted post">
                <div class="nook-td-tweet-head"><span class="nook-td-avatar avatar" aria-hidden="true"><span class="avatar-initial">${this.getInitial(tweet)}</span><img class="avatar-image absolute inset-0 w-full h-full object-cover" alt="" src="${this.avatarUrl(author.id)}"></span>
                <span class="nook-td-name">${author.display_name || 'Unknown'}</span>${rawHTML(this.verifiedBadge(author))}<span class="nook-td-handle">@${author.username || 'unknown'}${date}</span></div>
                ${tweet.text ? html`<p class="nook-td-quote-text">${tweet.text}</p>` : ''}
                ${tags.length ? html`<p class="nook-td-quote-tags">Tagged ${tags.join(', ')}</p>` : ''}</figure>`);
        },

        tagMediaStripHtml() {
            if (this.tagMediaItems.length < 2) return '';
            const firstQuoted = this.tagMediaItems.findIndex(item => item.quoted);
            return this.tagMediaItems.map((item, index) => {
                const rule = index === firstQuoted && index > 0 ? html`<span class="nook-td-strip-rule" aria-hidden="true"></span>` : '';
                return String(html`${rule}${rawHTML(this.tagMediaThumbHtml(item, index))}`);
            }).join('');
        },

        tagMediaThumbHtml(item, index) {
            const selected = index === this.tagMediaIndex;
            if (item.quoteCard) {
                return String(html`<button type="button" class="nook-td-thumb is-quote" data-tag-act="pick" data-index="${index}" aria-pressed="${String(selected)}" aria-label="Quoted post">${tagMediaIcon('quote')}<span>Quoted post</span></button>`);
            }
            const m = item.m;
            const kind = tagMediaKind(m);
            const src = this.mediaSource(m);
            const still = tagMediaIsMotion(m) ? this.mediaPoster(m) : src;
            const picture = still ? html`<img src="${still}" loading="lazy" decoding="async" alt="">`
                : src ? html`<video src="${src.includes('#') ? src : `${src}#t=0.1`}" preload="metadata" muted playsinline></video>`
                    : tagMediaIcon('missing');
            const lines = this.tagMediaLineCount(item);
            const hasCc = Boolean(m.captions?.length || this.tagCaptionTracksFor(item).length);
            const hasAlt = Boolean(m.alt_text?.trim());
            const meta = hasCc ? 'CC' : hasAlt ? 'ALT' : '';
            const badge = m.type === 'animated_gif' ? 'GIF' : m.type === 'video' ? this.formatMediaDuration(m.duration_millis) : '';
            const parts = [
                `${item.quoted ? 'Quoted ' : ''}${kind} ${index + 1}`,
                hasCc ? 'has captions' : '',
                hasAlt ? 'has alt text' : '',
                lines ? `${lines} ${lines === 1 ? 'line' : 'lines'} of text` : '',
            ].filter(Boolean);
            return String(html`<button type="button" class="nook-td-thumb" data-tag-act="pick" data-index="${index}" aria-pressed="${String(selected)}" aria-label="${parts.join(', ')}">
                ${picture}
                ${badge ? html`<span class="nook-td-thumb-kind">${m.type === 'video' ? tagMediaIcon('play') : ''}${badge}</span>` : ''}
                ${item.quoted ? html`<span class="nook-td-thumb-quoted" title="From the quoted post">${tagMediaIcon('quote')}</span>` : ''}
                ${lines ? html`<span class="nook-td-thumb-lines" title="${lines} ${lines === 1 ? 'line' : 'lines'} of text">${tagMediaIcon('text')}${lines}</span>` : ''}
                ${meta ? html`<span class="nook-td-thumb-meta${badge ? '' : ' is-top'}" title="${hasCc ? 'Has captions' : 'Has alt text'}">${meta}</span>` : ''}
            </button>`);
        },

        tagMediaTextTitle(item) {
            if (!item || item.quoteCard) return '';
            const own = this.tagMediaItems.filter(other => !other.quoted && !other.quoteCard).length;
            return `Text in ${item.quoted ? 'quoted ' : ''}${tagMediaKind(item.m)}${!item.quoted && own > 1 ? ` ${this.tagMediaIndex + 1}` : ''}`;
        },

        tagCaptionTracksFor(item = this.tagMediaSelected()) {
            if (!item || item.quoteCard) return [];
            const tracks = this.tagCaptionTracks[item.tweetId];
            if (!Array.isArray(tracks)) return [];
            return tracks.filter(track => track.media_key === item.m?.media_key);
        },

        tagCaptionState(item = this.tagMediaSelected()) {
            if (!item || item.quoteCard || !item.m?.captions?.length) return 'none';
            if (!(item.tweetId in this.tagCaptionTracks)) return 'loading';
            return this.tagCaptionTracksFor(item).length ? 'ready' : 'failed';
        },

        tagCaptionTrack(item = this.tagMediaSelected()) {
            const tracks = this.tagCaptionTracksFor(item);
            if (!tracks.length) return null;
            return tracks.find(track => track.index === this.tagCaptionTrackIndex)
                || tracks.find(track => track.index === 0)
                || tracks[0];
        },

        tagCaptionCues(item = this.tagMediaSelected()) {
            return this.tagCaptionTrack(item)?.cues || [];
        },

        // Captions, alt text and on-screen OCR for the item shown, unified under one sticky
        // header: a plain heading when only one source applies, or tabs when more than one does.
        tagMediaTextHtml() {
            const item = this.tagMediaSelected();
            if (!item || item.quoteCard) return '';
            const tabs = this.tagMediaTabs(item);
            if (!tabs.length) return '';
            const active = this.tagMediaActiveTab(item);
            const tabbed = tabs.length > 1;
            const kind = tagMediaKind(item.m);
            const ocrLines = this.tagMediaUniqueLines(item);
            const cues = this.tagCaptionCues(item);
            const canCopy = active === 'captions' ? cues.length > 0
                : active === 'alt' ? Boolean(item.m?.alt_text?.trim())
                    : ocrLines.length > 0;
            const showBoxes = active === 'ocr' && ocrLines.length > 0;
            const copyLabel = active === 'captions' ? 'Copy captions' : active === 'alt' ? 'Copy alt text' : 'Copy text';
            const copyBtn = canCopy ? html`<button type="button" class="nook-button is-sm nook-td-text-tool${this.tagMediaCopied ? ' is-copied' : ''}" data-tag-act="copy" data-source="${active}" title="${this.tagMediaCopied ? 'Copied' : copyLabel}" aria-label="${this.tagMediaCopied ? 'Copied' : copyLabel}">${tagMediaIcon(this.tagMediaCopied ? 'check' : 'copy')}<span>${this.tagMediaCopied ? 'Copied' : 'Copy'}</span></button>` : '';
            const boxesBtn = showBoxes ? html`<button type="button" class="nook-button is-sm nook-td-text-tool" data-tag-act="boxes" aria-pressed="${String(this.tagMediaBoxes)}" title="Outline the text on the ${kind} (T)" aria-label="Outline the text on the ${kind}">${tagMediaIcon('boxes')}<span>Boxes</span></button>` : '';
            const tools = (showBoxes || canCopy) ? html`<span class="nook-td-text-tools">${boxesBtn}${copyBtn}</span>` : '';

            let head;
            if (tabbed) {
                const tabButtons = tabs.map(tab => {
                    const selected = tab.id === active;
                    return html`<button type="button" role="tab" class="nook-tab is-sm" id="nook-td-tab-${tab.id}" aria-controls="nook-td-panel" aria-selected="${String(selected)}" tabindex="${selected ? '0' : '-1'}" data-tag-act="tab" data-tab="${tab.id}"><span class="nook-tab-label"><span>${tab.label}</span>${tab.count ? html`<span class="nook-td-badge">${tab.count}</span>` : ''}</span></button>`;
                });
                head = html`<div class="nook-td-section-head nook-td-text-head is-tabbed"><div class="nook-tabs nook-td-tabs" role="tablist" aria-label="Media text">${tabButtons}</div>${tools}</div>`;
            } else {
                const title = active === 'captions' ? 'Captions' : active === 'alt' ? 'Alt text' : this.tagMediaTextTitle(item);
                const count = active === 'captions' ? cues.length : active === 'ocr' ? ocrLines.length : 0;
                head = html`<div class="nook-td-section-head nook-td-text-head"><h3 id="nook-td-text-heading">${title}</h3>${count ? html`<span class="nook-td-badge">${count}</span>` : ''}${tools}</div>`;
            }

            const body = active === 'captions' ? this.tagCaptionsBodyHtml(item)
                : active === 'alt' ? html`<p class="nook-td-alt">${item.m.alt_text}</p>`
                    : this.tagOcrBodyHtml(item, ocrLines);
            const panel = tabbed
                ? html`<div id="nook-td-panel" role="tabpanel" aria-labelledby="nook-td-tab-${active}">${body}</div>`
                : body;
            return String(html`${head}${panel}`);
        },

        tagCaptionsBodyHtml(item) {
            const state = this.tagCaptionState(item);
            if (state === 'loading') return html`<p class="nook-td-empty">Loading captions…</p>`;
            const tracks = this.tagCaptionTracksFor(item);
            const track = this.tagCaptionTrack(item);
            if (!track) return html`<p class="nook-td-empty">Couldn’t load captions for this video.</p>`;
            const cues = track.cues || [];
            const label = tagCaptionTrackLabel(track);
            let meta;
            if (tracks.length > 1) {
                const options = tracks.map(entry => {
                    const selected = entry.index === track.index;
                    return html`<li role="option" class="nook-option${selected ? ' is-active' : ''}" aria-selected="${String(selected)}" data-tag-act="track" data-track="${entry.index}">${tagCaptionTrackLabel(entry)}</li>`;
                });
                meta = html`<div class="nook-td-subnote"><div class="nook-td-track-picker"><button type="button" class="nook-td-track-btn" data-tag-act="track-menu" aria-haspopup="listbox" aria-expanded="${String(this.tagCaptionMenuOpen)}"><span>${label}</span>${tagMediaIcon('chevron')}</button>${this.tagCaptionMenuOpen ? html`<ul class="nook-popover nook-td-track-menu" role="listbox" aria-label="Caption track">${options}</ul>` : ''}</div></div>`;
            } else {
                meta = html`<div class="nook-td-subnote"><span>${label}</span></div>`;
            }
            if (!cues.length) return html`${meta}<p class="nook-td-empty">No captions available.</p>`;
            const rows = cues.map(cue => this.tagCaptionRowHtml(cue));
            return html`${meta}<ol class="nook-td-lines">${rows}</ol>`;
        },

        tagCaptionRowHtml(cue) {
            const seek = tagCaptionSeekMs(cue);
            const label = mediaTextTimeLabel(cue.start_ms);
            const on = this.tagCaptionTime > 0 && this.tagCaptionTime >= cue.start_ms && this.tagCaptionTime < cue.end_ms;
            return html`<li class="nook-td-line is-seek${on ? ' is-on' : ''}" data-tag-act="seek-cc" data-time="${seek}">
                <span class="nook-td-line-text">${cue.text}</span><button type="button" class="nook-td-line-time" data-tag-act="seek-cc" data-time="${seek}" aria-label="Show ${label}">${label}</button></li>`;
        },

        tagOcrBodyHtml(item, lines) {
            const kind = tagMediaKind(item.m);
            const hiddenCount = this.tagMediaHiddenRepeatCount(item);
            const subnote = hiddenCount ? html`<div class="nook-td-subnote"><span>${this.tagShowAll
                ? `Showing ${hiddenCount} ${hiddenCount === 1 ? 'line' : 'lines'} repeated in captions`
                : `${hiddenCount} ${hiddenCount === 1 ? 'line' : 'lines'} repeated in captions hidden`}</span><button type="button" class="nook-td-link" data-tag-act="all">${this.tagShowAll ? 'Hide repeats' : 'Show all'}</button></div>` : '';
            const note = {
                loading: 'Loading the text read from it…',
                failed: `Couldn’t load the text read from this ${kind}.`,
                unread: `Not read yet. OCR reads saved media once it’s downloaded.`,
                error: `OCR couldn’t read this ${kind}.`,
            }[this.tagMediaState(item)] || (lines.length ? '' : hiddenCount ? 'All on-screen text repeats the captions.' : `No text found in this ${kind}.`);
            if (note) return html`${subnote}<p class="nook-td-empty">${note}</p>`;
            const rows = lines.map(line => this.tagMediaRowHtml(line));
            return html`${subnote}<ol class="nook-td-lines">${rows}</ol>`;
        },

        // The row and its time button seek to the same point; the button is keyboard accessible.
        tagMediaRowHtml(line) {
            const unsure = line.score < TAG_MEDIA_SURE;
            const score = Math.round(line.score * 100);
            const on = this.tagMediaActiveLines.includes(line.key);
            const repeat = this.tagShowAll && Boolean(line.repeats_caption);
            const seek = line.seek !== null;
            const label = seek ? mediaTextTimeLabel(line.times[0]) : '';
            const action = seek ? html` data-tag-act="seek" data-time="${line.seek}"` : '';
            const time = seek ? html`<button type="button" class="nook-td-line-time"${action} aria-label="Show ${label}"${line.times.length > 1 ? html` title="First of ${line.times.length} times it was read"` : ''}>${label}</button>` : '';
            return html`<li class="nook-td-line${unsure ? ' is-unsure' : ''}${repeat ? ' is-repeat' : ''}${on ? ' is-on' : ''}${seek ? ' is-seek' : ''}" data-line="${line.key}"${action}>
                <span class="nook-td-line-text">${line.text}</span>${unsure ? html`<span class="nook-td-line-score" title="Read with ${score}% confidence">${score}%</span>` : ''}${time}</li>`;
        },
    };
}
