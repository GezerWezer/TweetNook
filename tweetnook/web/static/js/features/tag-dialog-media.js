/**
 * Post details' Text tab: the captions, alt text or on-screen text of one of the post's
 * pictures or videos at a time. Its fields and methods join tagDialog()'s component
 * (features/tag-dialog.js).
 *
 * The post is on the page beside the popover, so nothing here draws its media. While the tab is
 * open the item whose text is shown is marked on the post instead: a ring when there are
 * several, a box around each line read from it while those are listed, and a line of a video's
 * text seeks the video there. The boxes are search's (media/text-match.js), which outline every
 * line here because the readings carry no search matches.
 */

// A line read with less confidence than this is shown fainter, with its score.
const TAG_MEDIA_SURE = 0.95;
// How long the list takes to scroll to the line that has come up.
const TAG_MEDIA_SCROLL_MS = 600;

// Glyphs from X's XDS icon set, copied unchanged, as the other features' icons are. Each is
// the inside of a 24 x 24 currentColor SVG, and a constant, so rawHTML passes it through.
const TAG_MEDIA_ICONS = {
    play: '<path d="M6 17.93V6.07a2 2 0 0 1 3.05-1.7l9.67 5.92a2 2 0 0 1 0 3.42l-9.67 5.92A2 2 0 0 1 6 17.93"/>', // player-play
    missing: '<path d="M15 7a2 2 0 1 1 0 4 2 2 0 0 1 0-4"/><path d="M14.1 2.5q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.9q-.02-1.65.06-2.7c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q1.06-.07 2.71-.06zM4.5 15.44q.01.7.05 1.2c.05.61.14.96.28 1.22a3 3 0 0 0 1.3 1.31c.27.14.62.23 1.22.28.62.05 1.41.05 2.55.05h5.18l-7.12-7.13zM9.9 4.5c-1.14 0-1.93 0-2.55.05-.6.05-.95.14-1.21.28a3 3 0 0 0-1.31 1.3 3 3 0 0 0-.28 1.22c-.05.62-.05 1.41-.05 2.55v2.87l3.54-3.14 9.63 9.63.2-.09a3 3 0 0 0 1.3-1.3c.14-.27.23-.62.28-1.22.05-.62.05-1.41.05-2.55V9.9c0-1.14 0-1.93-.05-2.55a3 3 0 0 0-.28-1.21 3 3 0 0 0-1.3-1.31 3 3 0 0 0-1.22-.28c-.62-.05-1.41-.05-2.55-.05z"/>', // photo
    boxes: '<path d="M14.42 21.5H9.58v-2h4.84zm-9.84-4.58c.05.44.13.72.25.94a3 3 0 0 0 1.3 1.31c.23.12.5.2.95.25v2.01a5 5 0 0 1-1.85-.47 5 5 0 0 1-2.19-2.19 5 5 0 0 1-.47-1.85zm16.85 0a5 5 0 0 1-.47 1.85 5 5 0 0 1-2.19 2.19c-.56.28-1.17.4-1.85.47v-2.01c.44-.05.72-.13.94-.25a3 3 0 0 0 1.31-1.3c.12-.23.2-.5.25-.95zM4.5 9.9v4.52h-2V9.58h2zm17 0v4.52h-2V9.58h2zM7.08 4.58a3 3 0 0 0-.94.25 3 3 0 0 0-1.31 1.3c-.12.23-.2.5-.25.95H2.57q.07-1.01.47-1.85a5 5 0 0 1 2.19-2.19 5 5 0 0 1 1.85-.47zm9.84-2.01q1.02.07 1.85.47a5 5 0 0 1 2.19 2.19c.28.56.4 1.17.47 1.85h-2.01a3 3 0 0 0-.25-.94 3 3 0 0 0-1.3-1.31c-.23-.12-.5-.2-.95-.25zm-2.5-.07v2H9.58v-2z"/>', // square-dashed
    screen: '<path d="M2 8V5a3 3 0 0 1 3-3h3v2H5a1 1 0 0 0-1 1v3zm14-6h3a3 3 0 0 1 3 3v3h-2V5a1 1 0 0 0-1-1h-3zm6 14v3a3 3 0 0 1-3 3h-3v-2h3a1 1 0 0 0 1-1v-3zM8 22H5a3 3 0 0 1-3-3v-3h2v3a1 1 0 0 0 1 1h3z"/><path d="M7 7h10v2h-4v8h-2V9H7z"/>', // the text reading job's icon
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
const tagCaptionTrackLang = track => tagCaptionLang(track.language) || track.language || 'Unknown language';
const tagCaptionOn = (time, from, to) => time > 0 && time >= from && time < to;

function tagDialogMediaMethods() {
    let request = 0;
    // Whether the reader has chosen an item.
    let picked = false;
    // Undoes what linkTagMedia() did to the post.
    let unlink = null;
    let linkedVideo = null;
    // The playhead and the keys of the lines on screen there, kept out of Alpine's state so
    // that playing doesn't render the list.
    let playhead = 0;
    let onScreen = new Set();
    // The playhead when the list last kept up with it, and where that scrolled to and when.
    let followed = null;
    let scrolled = { top: 0, at: -Infinity };
    const rewind = () => {
        playhead = 0;
        onScreen = new Set();
        followed = null;
    };
    return {
        // The post's media, as { m, tweetId }.
        tagMediaItems: [],
        tagMediaIndex: 0,
        // { data } once the post's OCR payload arrives, null when it couldn't load.
        tagMediaText: {},
        // { tracks } likewise, for the post's videos.
        tagCaptionTracks: {},
        tagCaptionTrackIndex: 0,
        // Whether the selected video is on the page, so its lines can seek it.
        tagMediaSeekable: false,
        // The source chosen: captions, alt or screen.
        tagMediaSource: null,
        // Whether the lines read from the item are boxed on the post while they're listed, and
        // whether it has any there to box.
        tagMediaOutlined: true,
        tagMediaOutlinable: false,

        // Loads the text of `tweet`'s media (null when the post isn't loaded), and starts on the
        // first item that has any.
        openTagMedia(tweet) {
            const generation = ++request;
            picked = false;
            this.tagMediaItems = this.tagMediaList(tweet);
            this.tagMediaIndex = 0;
            this.tagMediaText = {};
            this.tagCaptionTracks = {};
            this.tagCaptionTrackIndex = 0;
            this.tagMediaSource = null;
            rewind();
            if (!this.tagMediaItems.length) return;
            const post = '/api/v1/tweets/' + encodeURIComponent(this.tagMediaItems[0].tweetId);
            // A reopened dialog shows its own post's text, never an older request's.
            const load = async (get, show) => {
                let data = null;
                try {
                    data = await get();
                } catch (_) {
                    // The section says the text couldn't load; tags still work.
                }
                if (generation === request) show(data);
            };
            if (this.tagMediaItems.some(item => item.m?.captions?.length)) {
                load(() => loadVideoCaptions(post + '/captions'), tracks => { this.tagCaptionTracks = { tracks }; });
            }
            load(async () => {
                const res = await fetch(post + '/ocr');
                return res.ok ? res.json() : null;
            }, data => {
                this.tagMediaText = { data };
                const first = this.tagMediaItems.findIndex(item => item.m.captions?.length || item.m.alt_text?.trim() || this.tagMediaLineCount(item));
                if (!picked && first > 0) this.tagMediaIndex = first;
                this.linkTagMedia({ reveal: this.tagMediaIndex > 0 });
            });
        },

        // Takes its marks off the post, and drops text still on its way.
        closeTagMedia() {
            request++;
            unlink?.();
        },

        clearTagMedia() {
            this.tagMediaItems = [];
            this.tagMediaText = {};
            this.tagCaptionTracks = {};
            this.tagCaptionTrackIndex = 0;
            rewind();
        },

        tagMediaList(tweet) {
            return (tweet?.media || []).filter(m => m?.media_key).map(m => ({ m, tweetId: String(tweet.tweet_id) }));
        },

        tagMediaSelected() {
            return this.tagMediaItems[this.tagMediaIndex] || null;
        },

        // Every reading of an item: a video's poster, then its frames.
        tagMediaReadingsOf(item) {
            if (!item) return [];
            return mediaTextReadings(this.tagMediaText.data?.readings, item.m.media_key);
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
            const { data } = this.tagMediaText;
            if (data === undefined) return 'loading';
            if (!data) return 'failed';
            const parts = (data.parts || []).filter(part => part.media_key === item.m.media_key);
            if (!parts.length) return 'unread';
            return parts.every(part => part.error) ? 'error' : 'read';
        },

        tagMediaPick(index) {
            if (!this.tagMediaItems[index]) return;
            picked = true;
            if (index === this.tagMediaIndex) return;
            // Drawing the thumbnails again drops the focus of the one pressed.
            const focused = this.$refs?.tagStrip?.contains(document.activeElement);
            this.tagMediaIndex = index;
            this.tagCaptionTrackIndex = 0;
            rewind();
            if (this.$refs?.tagText) this.$refs.tagText.scrollTop = 0;
            this.linkTagMedia({ reveal: true });
            if (focused) this.$nextTick(() => this.$refs.tagStrip.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true }));
        },

        tagMediaStep(by) {
            const count = this.tagMediaItems.length;
            this.tagMediaPick((this.tagMediaIndex + by + count) % count);
        },

        // The item at a point on the post, while Text has several to choose from, or -1.
        tagMediaAt(target) {
            if (this.postTab !== 'text' || this.tagMediaItems.length < 2) return -1;
            return this.tagMediaItems.findIndex(item => this.tagMediaElement(item)?.parentElement.contains(target));
        },

        // What there is to read of an item, as [source, label] pairs. Text that couldn't be
        // loaded keeps its place, to say so.
        tagMediaSources(item = this.tagMediaSelected()) {
            if (!item) return [];
            const captions = Boolean(item.m.captions?.length || this.tagCaptionTracksFor(item).length);
            const alt = Boolean(item.m.alt_text?.trim());
            const screen = this.tagMediaLineCount(item) > 0 || (!captions && !alt) || this.tagMediaState(item) === 'failed';
            return [
                ...(captions ? [['captions', 'Captions']] : []),
                ...(alt ? [['alt', 'Alt text']] : []),
                ...(screen ? [['screen', 'On-screen']] : []),
            ];
        },

        // The source chosen, on items that have it.
        tagMediaSourceShown(item = this.tagMediaSelected()) {
            const sources = this.tagMediaSources(item).map(([source]) => source);
            return sources.includes(this.tagMediaSource) ? this.tagMediaSource : sources[0] || null;
        },

        // What a lone source is headed, with no choice to name it.
        tagMediaHeading() {
            const item = this.tagMediaSelected();
            const sources = this.tagMediaSources(item);
            if (sources.length !== 1) return '';
            const [[source, label]] = sources;
            return source !== 'screen' ? label
                : `Text in ${tagMediaKind(item.m)}${this.tagMediaItems.length > 1 ? ` ${this.tagMediaIndex + 1}` : ''}`;
        },

        tagMediaShow(source) {
            if (source === this.tagMediaSourceShown()) return;
            this.tagMediaSource = source;
            followed = null;
            scrolled = { top: 0, at: -Infinity };
            if (this.$refs?.tagText) this.$refs.tagText.scrollTop = 0;
            this.tagMediaHover(null);
            this.tagMediaOutline();
            this.tagMediaCatchUp();
        },

        // The list opens at the moment the video is at.
        tagMediaCatchUp() {
            const video = linkedVideo;
            if (video?.currentTime > 0) this.$nextTick?.(() => linkedVideo === video && this.tagMediaTime({ target: video }));
        },

        tagMediaOutline() {
            const on = this.tagMediaOutlined && this.tagMediaSourceShown() === 'screen';
            outsideAlpine(() => document.querySelectorAll('.media-text-match.is-details').forEach(overlay => overlay.classList.toggle('is-outlined', on)));
        },

        tagMediaToggleOutline() {
            this.tagMediaOutlined = !this.tagMediaOutlined;
            this.tagMediaOutline();
        },

        // The arrow keys go through the pictures, and T takes the boxes off the post or puts them
        // back, with the focus on the popover or, as after a click on the post, nowhere.
        tagMediaKeydown(event) {
            if (this.postTab !== 'text' || this.isEditingTags || event.metaKey || event.ctrlKey || event.altKey) return false;
            const target = event.target;
            if (target !== document.body && !target?.closest?.('.nook-td-layer')) return false;
            if (target.closest('input, textarea, [role="tablist"], .nook-picker')) return false;
            if (['ArrowLeft', 'ArrowRight'].includes(event.key) && this.tagMediaItems.length > 1) {
                this.tagMediaStep(event.key === 'ArrowLeft' ? -1 : 1);
                return true;
            }
            if (event.key.toLowerCase() === 't' && this.tagMediaOutlinable && this.tagMediaSourceShown() === 'screen') {
                this.tagMediaToggleOutline();
                return true;
            }
            return false;
        },

        // The element an item is on the post beside the popover. A quote shown small has only
        // a still, and a post scrolled far away may have no card.
        tagMediaElement(item) {
            const shown = this.tagMediaItems.filter(other => this.mediaSource(other.m));
            const holder = [...this.tagPostElement()?.querySelectorAll?.('[data-lightbox-media]') || []]
                .find(element => element.dataset.lightboxMedia.startsWith(`#${item.tweetId}:`));
            return holder?.querySelectorAll('.media-photo > img, video')[shown.indexOf(item)] || null;
        },

        // Marks the selected item on the post and readies the boxes of the text read from it,
        // or takes the marks off when another tab is open. `reveal` brings it into view in a
        // post that scrolls through its media.
        linkTagMedia({ reveal = false } = {}) {
            // First, since finding a redrawn card links to it too.
            this.tagAnchor();
            unlink?.();
            const item = this.postTab === 'text' ? this.tagMediaSelected() : null;
            if (!item) return;
            if (reveal) this.$nextTick?.(() => this.tagMediaRevealThumb());
            const ring = this.tagMediaItems.length > 1 && this.tagPopoverSide !== 'sheet';
            const media = this.tagMediaElement(item);
            if (!media) {
                // A quote shown small still has its pictures to ring.
                const still = ring && this.tagModalDepth && this.tagPostElement()?.querySelectorAll('.quote-thumbnail-cell')[this.tagMediaIndex];
                if (!still) return;
                outsideAlpine(() => still.classList.add('is-details-shown'));
                unlink = () => {
                    unlink = null;
                    outsideAlpine(() => still.classList.remove('is-details-shown'));
                };
                return;
            }
            const motion = tagMediaIsMotion(item.m);
            const readings = this.tagMediaReadingsOf(item);
            const boxes = document.createElement('template');
            boxes.innerHTML = motion ? renderVideoTextMatches(readings, { jump: false, lineKey: tagMediaLineKey })
                : readings.map(reading => renderMediaTextOverlay(reading, 'image', { lineKey: tagMediaLineKey })).join('');
            const added = [...boxes.content.children];
            const tile = media.parentElement;
            const searched = media.hasAttribute('data-search-text');
            const follow = event => {
                if (item.m.type === 'animated_gif') window.tweetNookSyncMediaText(media);
                this.tagMediaTime(event);
            };
            outsideAlpine(() => {
                added.forEach(overlay => overlay.classList.add('is-details'));
                (tile.querySelector('[data-video-poster]') || media).after(...added);
                tile.classList.toggle('is-details-shown', ring);
                if (motion && added.length) media.setAttribute('data-search-text', '');
            });
            if (motion) media.addEventListener('timeupdate', follow);
            if (added.length) window.tweetNookPlaceMediaText(media);
            linkedVideo = item.m.type === 'video' ? media : null;
            this.tagMediaSeekable = Boolean(linkedVideo);
            this.tagMediaOutlinable = added.length > 0;
            this.tagMediaOutline();
            this.tagMediaCatchUp();
            const track = reveal && tile.closest('.media-carousel-track');
            if (track) track.scrollTo({ left: track.scrollLeft + tile.getBoundingClientRect().left - track.getBoundingClientRect().left });
            unlink = () => {
                unlink = linkedVideo = null;
                this.tagMediaSeekable = this.tagMediaOutlinable = false;
                media.removeEventListener('timeupdate', follow);
                outsideAlpine(() => {
                    added.forEach(overlay => overlay.remove());
                    tile.classList.remove('is-details-shown');
                    if (!searched) media.removeAttribute('data-search-text');
                });
            };
        },

        // The thumbnail chosen comes to the middle of a row too long to show whole.
        tagMediaRevealThumb() {
            const strip = this.$refs?.tagStrip;
            const thumb = strip?.querySelector('[aria-pressed="true"]');
            if (thumb) strip.scrollTo({ left: thumb.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2 });
        },

        // The section's buttons are in x-html markup, so one listener reads what they ask.
        tagMediaClick(event) {
            const button = event.target.closest?.('[data-tag-act]');
            if (!button) return;
            // A video's whole line seeks, but not when the click ends a drag that selected
            // its text to copy.
            if (button.tagName === 'LI' && window.getSelection?.()?.isCollapsed === false) return;
            const { tagAct: act } = button.dataset;
            if (act === 'pick') this.tagMediaPick(Number(button.dataset.index));
            else if (act === 'seek') this.tagMediaSeek(Number(button.dataset.time));
        },

        tagMediaSeek(timeMs) {
            this.tagAnchor();
            const video = linkedVideo;
            if (!video || !Number.isFinite(timeMs)) return;
            // Paused at the frame, so the text stays up while it's read, and held there: the
            // feed would start it again.
            if (video.preload === 'none') video.preload = 'auto';
            heldAutoplayVideos.add(video);
            if (!video.paused) video.pause();
            video.currentTime = timeMs / 1000;
            this.tagMediaMark(timeMs);
            followed = timeMs;
            window.tweetNookSyncMediaText?.(video);
            window.tweetNookSyncVideoDuration?.(video);
            // A sheet covers the post, so it makes way for the moment asked for.
            if (this.tagPopoverSide !== 'sheet') return;
            this.closeTagModal();
            video.scrollIntoView({ block: 'center' });
        },

        tagMediaTime(event) {
            const video = event.target;
            if (video?.tagName !== 'VIDEO') return;
            this.tagMediaMark((Number(video.currentTime) || 0) * 1000, video.paused);
            // A GIF comes round again too soon to follow.
            if (linkedVideo) this.tagMediaFollow();
        },

        // Marks what is spoken and on screen at `time`. The rows are marked in place: rendering
        // them again would drop the reader's selection and focus several times a second while
        // the video plays.
        tagMediaMark(time, paused = true) {
            playhead = time;
            // The same spans as the boxes on the video.
            const readings = this.tagMediaReadingsOf(this.tagMediaSelected());
            const shown = time === 0 && paused
                ? readings.filter(reading => reading.part === 'poster')
                : readings.filter(reading => reading.part === 'frames').flatMap(videoTextGroups)
                    .filter(group => time >= group.from && time < group.to).map(group => group.reading);
            onScreen = new Set(shown.flatMap(reading => reading.lines.map(tagMediaLineKey)));
            document.querySelectorAll('.nook-td-text .nook-td-line[data-from]').forEach(row => {
                const { from, to, line } = row.dataset;
                row.classList.toggle('is-on', line === undefined ? tagCaptionOn(time, Number(from), Number(to)) : onScreen.has(line));
            });
        },

        // Keeps the line that came up last in view as the video plays, until the reader scrolls
        // away from it. Scrolling back to it, or choosing a line, picks the video up again.
        tagMediaFollow() {
            const page = this.$refs?.tagText;
            if (!page?.clientHeight || window.getSelection?.()?.isCollapsed === false) return;
            const rows = [...page.querySelectorAll('.nook-td-line[data-from]')];
            const at = time => rows.findLast(row => Number(row.dataset.from) <= time);
            const row = at(playhead);
            const last = followed === null ? null : at(followed);
            if (!row || row === last) return;
            const { top: edge, bottom } = page.getBoundingClientRect();
            const top = edge + (page.querySelector('.nook-td-pin')?.offsetHeight || 0);
            // While it scrolls, the page counts as already where it's going.
            const going = performance.now() - scrolled.at < TAG_MEDIA_SCROLL_MS ? scrolled.top - page.scrollTop : 0;
            const place = entry => {
                const box = entry.getBoundingClientRect();
                return { top: box.top - going, bottom: box.bottom - going };
            };
            const inView = entry => place(entry).bottom > top && place(entry).top < bottom;
            if (last ? !inView(last) : page.scrollTop > 0 && !inView(row)) return;
            const opening = followed === null;
            followed = playhead;
            const box = place(row);
            const quarter = (bottom - top) / 4;
            // It moves up once it nears the foot of the list, so what comes next shows too.
            if (box.top >= top && box.bottom <= bottom - quarter) return;
            const still = opening || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
            const target = page.scrollTop + going + box.top - top - quarter;
            scrolled = { top: Math.max(0, Math.min(target, page.scrollHeight - page.clientHeight)), at: still ? -Infinity : performance.now() };
            page.scrollTo({ top: scrolled.top, behavior: still ? 'instant' : 'smooth' });
        },

        // The line under the pointer is boxed on the post, everywhere it was read.
        tagMediaHover(event) {
            if (event) this.tagAnchor();
            const line = event?.target?.closest?.('[data-line]')?.dataset.line;
            document.querySelectorAll('.media-text-match.is-details rect[data-line]').forEach(rect => {
                rect.parentElement.classList.toggle('is-hot', rect.dataset.line === line);
            });
        },

        // Each line once, in the order first read, however many frames repeat it, with
        // the times it was read at. Case and surrounding space don't make a line new. Lines
        // that repeat the captions are left out, since Captions has them.
        tagMediaUniqueLines(item) {
            const lines = new Map();
            for (const reading of this.tagMediaListed(item)) {
                const groups = reading.part === 'frames' ? videoTextGroups(reading) : [{ reading }];
                for (const group of groups) {
                    for (const line of group.reading.lines) {
                        if (line.repeats_caption) continue;
                        const key = tagMediaLineKey(line);
                        if (!lines.has(key)) lines.set(key, { ...line, key, times: [], seek: null });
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

        // ---- markup ---------------------------------------------------------------

        // The post's media to choose from. A lone item needs no choosing.
        tagMediaStripHtml() {
            if (this.tagMediaItems.length < 2) return '';
            return this.tagMediaItems.map((item, index) => this.tagMediaThumbHtml(item, index)).join('');
        },

        tagMediaThumbHtml(item, index) {
            const selected = index === this.tagMediaIndex;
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
                `${kind} ${index + 1}`,
                hasCc ? 'has captions' : '',
                hasAlt ? 'has alt text' : '',
                lines ? `${lines} ${lines === 1 ? 'line' : 'lines'} of text` : '',
            ].filter(Boolean);
            return String(html`<button type="button" class="nook-td-thumb" data-tag-act="pick" data-index="${index}" aria-pressed="${String(selected)}" aria-label="${parts.join(', ')}">
                ${picture}
                ${badge ? html`<span class="nook-td-thumb-kind">${m.type === 'video' ? tagMediaIcon('play') : ''}${badge}</span>` : ''}
                ${lines ? html`<span class="nook-td-thumb-lines" title="${lines} ${lines === 1 ? 'line' : 'lines'} of text">${tagMediaIcon('screen')}${lines}</span>` : ''}
                ${meta ? html`<span class="nook-td-thumb-meta${badge ? '' : ' is-top'}" title="${hasCc ? 'Has captions' : 'Has alt text'}">${meta}</span>` : ''}
            </button>`);
        },

        tagCaptionTracksFor(item = this.tagMediaSelected()) {
            if (!item) return [];
            const { tracks } = this.tagCaptionTracks;
            if (!Array.isArray(tracks)) return [];
            return tracks.filter(track => track.media_key === item.m?.media_key);
        },

        tagCaptionState(item = this.tagMediaSelected()) {
            if (!item?.m?.captions?.length) return 'none';
            if (!('tracks' in this.tagCaptionTracks)) return 'loading';
            return this.tagCaptionTracksFor(item).length ? 'ready' : 'failed';
        },

        tagCaptionTrack(item = this.tagMediaSelected()) {
            const tracks = this.tagCaptionTracksFor(item);
            if (!tracks.length) return null;
            return tracks.find(track => track.index === this.tagCaptionTrackIndex)
                || tracks.find(track => track.index === 0)
                || tracks[0];
        },

        // The caption languages. A lone track is listed too, to name its language.
        tagCaptionTrackOptions() {
            if (this.tagMediaSourceShown() !== 'captions') return [];
            const tracks = this.tagCaptionTracksFor();
            return tracks.map(track => {
                const label = tagCaptionTrackLang(track);
                // The same language twice has to say which it is without the menu open.
                const twice = tracks.some(other => other !== track && tagCaptionTrackLang(other) === label);
                return {
                    value: track.index,
                    label: track.auto && twice ? `${label} (auto)` : label,
                    detail: track.auto && !twice ? 'Auto-generated' : '',
                };
            });
        },

        tagCaptionPickTrack(index) {
            this.tagCaptionTrackIndex = index;
        },

        // The text of the source shown, a video's in the order it comes up.
        tagMediaListHtml() {
            const item = this.tagMediaSelected();
            const source = this.tagMediaSourceShown(item);
            if (!source) return '';
            if (source === 'alt') return String(html`<p class="nook-td-alt">${item.m.alt_text.trim()}</p>`);
            const rows = source === 'captions' ? (this.tagCaptionTrack(item)?.cues || []).map(cue => this.tagCaptionRowHtml(cue))
                : this.tagMediaUniqueLines(item).sort((a, b) => (a.times[0] ?? 0) - (b.times[0] ?? 0)).map(line => this.tagMediaRowHtml(line));
            return String(rows.length ? html`<ol class="nook-td-lines">${rows}</ol>` : html`<p class="nook-td-empty">${this.tagMediaNote(item, source)}</p>`);
        },

        // Why the source shown has nothing to read.
        tagMediaNote(item, source) {
            const kind = tagMediaKind(item.m);
            if (source === 'captions') {
                return { loading: 'Loading…', failed: `Couldn’t load this ${kind}’s captions.` }[this.tagCaptionState(item)] || 'These captions are empty.';
            }
            return {
                loading: 'Loading…',
                failed: `Couldn’t load the text read from this ${kind}.`,
                unread: 'Not read yet. OCR reads saved media once it’s downloaded.',
                error: `OCR couldn’t read this ${kind}.`,
            }[this.tagMediaState(item)] || `No text found in this ${kind}.`;
        },

        tagCaptionRowHtml(cue) {
            const on = tagCaptionOn(playhead, cue.start_ms, cue.end_ms);
            const action = this.tagMediaSeekable ? html` data-tag-act="seek" data-time="${captionSeekMs(cue)}"` : '';
            return html`<li class="nook-td-line${action ? ' is-seek' : ''}${on ? ' is-on' : ''}"${action} data-from="${cue.start_ms}" data-to="${cue.end_ms}">
                <span class="nook-td-line-text">${cue.text}</span>${this.tagLineTimeHtml(mediaTextTimeLabel(cue.start_ms), action)}</li>`;
        },

        // A line's time: a button that shows the video there, when the video is on the page.
        tagLineTimeHtml(label, action, title = '') {
            const tip = title && html` title="${title}"`;
            return action ? html`<button type="button" class="nook-td-line-time"${action} aria-label="Show ${label}"${tip}>${label}</button>`
                : html`<span class="nook-td-line-time"${tip}>${label}</span>`;
        },

        // A video's row and its time button seek to the same point; the button is for the keyboard.
        tagMediaRowHtml(line) {
            const unsure = line.score < TAG_MEDIA_SURE;
            const score = Math.round(line.score * 100);
            const on = onScreen.has(line.key);
            const timed = line.seek !== null;
            const action = timed && this.tagMediaSeekable ? html` data-tag-act="seek" data-time="${line.seek}"` : '';
            const time = timed ? this.tagLineTimeHtml(mediaTextTimeLabel(line.times[0]), action,
                line.times.length > 1 ? `First of ${line.times.length} times it was read` : '') : '';
            return html`<li class="nook-td-line${unsure ? ' is-unsure' : ''}${on ? ' is-on' : ''}${action ? ' is-seek' : ''}" data-line="${line.key}"${timed && html` data-from="${line.times[0]}"`}${action}>
                <span class="nook-td-line-text">${line.text}</span>${unsure ? html`<span class="nook-td-line-score" title="Read with ${score}% confidence">${score}%</span>` : ''}${time}</li>`;
        },
    };
}
