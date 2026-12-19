/**
 * Search matches in the text read from images and videos: a box over each matched word
 * of a photo, a link card's image or a video's poster, and for a video the frames that
 * show one, with a button that seeks to them and marks on the seek bar.
 *
 * The server sends the matching lines with each search page (`ocr_matches`), each line's
 * box in the pixels of the picture read and where each word lies along it. A box is an
 * SVG over the picture, in those pixels, fitted the way the picture's object-fit fits it.
 * The SVG is placed by measuring the picture rather than by mirroring each media layout's
 * CSS: the same picture is a grid tile, a carousel tile, a capped portrait frame, a video
 * moved into the viewer's motion surface and a photo the viewer sizes to its content.
 */

// enrichment/ocr.py follows each line through a video and gives it a `span`, when it is on
// screen. Lines read before it did say only that the text was on screen at a frame sampled
// every 2 seconds: their boxes show for half that step, since boxes held until the next
// sample stayed over screen recordings that had already scrolled on. The lead covers a seek
// that lands just short of a frame's time.
const MEDIA_TEXT_FRAME_MS = 1000;
const MEDIA_TEXT_FRAME_LEAD_MS = 250;

// The box reaches past the detector's line box by this share of the line's height, so the
// outline doesn't sit on the letters.
const MEDIA_TEXT_PAD = 0.12;

// A picture and the box its overlays are placed in are both observed: the viewer centres a
// photo it doesn't resize, which moves the picture without changing its size.
const mediaTextPictures = new WeakMap();
// An element leaving the page reports a last size change, which lets it go: evicted
// cards and closed viewer slides aren't kept by the observer.
const mediaTextResizes = typeof ResizeObserver === 'function'
    ? new ResizeObserver(entries => entries.forEach(({target}) => {
        if (!target.isConnected) {
            mediaTextResizes.unobserve(target);
            mediaTextObserved.delete(target);
            mediaTextPictures.delete(target);
            return;
        }
        (mediaTextPictures.get(target) || [target]).forEach(tweetNookPlaceMediaText);
    }))
    : null;
const mediaTextObserved = new WeakSet();

// The readings of one media item, in the order the server sent them: a video's poster
// before its frames, and frames by time.
function mediaTextReadings(matches, mediaKey) {
    if (!Array.isArray(matches) || !mediaKey) return [];
    return matches.filter(reading => reading.media_key === mediaKey && Array.isArray(reading.lines));
}

// A link card's image is read under the media key its path ends with.
function mediaTextCardKey(image) {
    const match = typeof image === 'string' && image.match(/\/media\/([^/?#]+)/);
    return match ? decodeURIComponent(match[1]) : null;
}

// One rectangle per run of matched words: a phrase is one box. A line whose words the
// reader couldn't place is boxed whole, and so is a line with no `matched` list: the tag
// dialog draws every line read, not a search's matches. Each box keeps its line's index.
function mediaTextBoxes(reading) {
    const boxes = [];
    for (const [lineIndex, line] of (reading.lines || []).entries()) {
        const corners = line.box;
        if (!Array.isArray(corners) || corners.length !== 4) continue;
        const [topLeft, topRight, , bottomLeft] = corners;
        const along = [topRight[0] - topLeft[0], topRight[1] - topLeft[1]];
        const down = [bottomLeft[0] - topLeft[0], bottomLeft[1] - topLeft[1]];
        const length = Math.hypot(...along), height = Math.hypot(...down);
        if (!length || !height) continue;
        const angle = Math.atan2(along[1], along[0]) * 180 / Math.PI;
        const words = Array.isArray(line.words) ? line.words : null;
        const matched = [...new Set(line.matched || [])].sort((a, b) => a - b);
        const spans = [];
        if (!words || !Array.isArray(line.matched)) spans.push({start: 0, end: 1});
        else for (const index of matched) {
            const word = words[index];
            if (!word) continue;
            const last = spans[spans.length - 1];
            if (last && last.last === index - 1) Object.assign(last, {end: word[1], last: index});
            else spans.push({start: word[0], end: word[1], last: index});
        }
        const pad = height * MEDIA_TEXT_PAD;
        for (const {start, end} of spans) {
            boxes.push({
                line: lineIndex, x: topLeft[0], y: topLeft[1], angle,
                left: start * length - pad, top: -pad,
                width: (end - start) * length + 2 * pad, height: height + 2 * pad,
            });
        }
    }
    return boxes;
}

// Page scripts share one global scope, so the helper carries the module's prefix.
const mediaTextRound = value => Math.round(value * 10) / 10;

// kind: 'image' for a photo or card image, 'poster' and 'frame' for a video. A frame's
// overlay shows while the video is from `from` to `to` ms in, and its button seeks to `at`.
function renderMediaTextOverlay(reading, kind, { from, to, at, lineKey } = {}) {
    const boxes = mediaTextBoxes(reading);
    if (!boxes.length || !(reading.width > 0) || !(reading.height > 0)) return '';
    const timing = kind === 'frame' ? html` data-from="${from}" data-to="${to}" data-at="${at}"` : '';
    const rects = boxes.map(box => html`<rect${lineKey ? html` data-line="${lineKey(reading.lines[box.line])}"` : ''} x="${mediaTextRound(box.left)}" y="${mediaTextRound(box.top)}" width="${mediaTextRound(box.width)}" height="${mediaTextRound(box.height)}" rx="${mediaTextRound(box.height * 0.2)}" transform="translate(${mediaTextRound(box.x)} ${mediaTextRound(box.y)}) rotate(${mediaTextRound(box.angle)})"></rect>`);
    return String(html`<svg class="media-text-match" data-text-match="${kind}"${timing} viewBox="0 0 ${reading.width} ${reading.height}" aria-hidden="true" hidden>${rects}</svg>`);
}

function mediaTextTimeLabel(timeMs) {
    return formatMediaDuration(timeMs) || '0:00';
}

// A frame reading's lines grouped by when they are on screen, each group with the time a
// seek shows it at: a little after it comes on, so a seek that lands short still shows it.
function videoTextGroups(reading) {
    const time = Number(reading.time_ms) || 0;
    const groups = new Map();
    for (const line of reading.lines || []) {
        const span = Array.isArray(line.span) && line.span.length === 2 ? line.span.map(Number) : null;
        const [from, to] = span || [Math.max(0, time - MEDIA_TEXT_FRAME_LEAD_MS), time + MEDIA_TEXT_FRAME_MS];
        const key = `${from}:${to}`;
        if (!groups.has(key)) {
            const at = span ? Math.round(from + Math.min(MEDIA_TEXT_FRAME_LEAD_MS, (to - from) / 2)) : time;
            groups.set(key, { from, to, at, reading: { ...reading, lines: [] } });
        }
        groups.get(key).reading.lines.push(line);
    }
    return [...groups.values()];
}

// A video's overlays and its seek button. Frame matches start where the video shows the
// text, which a resting poster doesn't, so the button names when.
function renderVideoTextMatches(readings, { jump = true, lineKey } = {}) {
    const poster = readings.find(reading => reading.part === 'poster');
    const groups = readings.filter(reading => reading.part === 'frames').flatMap(videoTextGroups);
    const overlays = [poster && renderMediaTextOverlay(poster, 'poster', { lineKey }), ...groups.map(group => renderMediaTextOverlay(group.reading, 'frame', { ...group, lineKey }))]
        .filter(Boolean).join('');
    if (!overlays) return '';
    const first = groups.filter(group => mediaTextBoxes(group.reading).length).map(group => group.at).sort((a, b) => a - b)[0];
    const button = jump && first !== undefined ? html`<button type="button" class="media-text-jump" data-video-action="text-match" aria-label="Show the search text at ${mediaTextTimeLabel(first)}" title="Show the search text"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M8.5 8.5h7M12 8.5v7.5"/></svg><span data-text-match-time>${mediaTextTimeLabel(first)}</span></button>` : '';
    return overlays + String(button);
}

// The times a video's seek button shows its matches at, from its rendered overlays.
function videoTextTimes(player) {
    return [...player.querySelectorAll('svg[data-text-match="frame"]')]
        .map(overlay => Number(overlay.dataset.at))
        .filter((time, index, times) => Number.isFinite(time) && times.indexOf(time) === index)
        .sort((a, b) => a - b);
}

// The match after the current position, or the first again from the last.
function nextVideoTextTime(video, player) {
    const times = videoTextTimes(player);
    if (!times.length) return null;
    const now = (Number(video.currentTime) || 0) * 1000;
    const started = now > 0 || !video.paused;
    return times.find(time => started ? time > now + MEDIA_TEXT_FRAME_LEAD_MS : time >= now) ?? times[0];
}

function tweetNookSeekVideoText(video) {
    const player = tweetNookVideoPlayer(video);
    const time = player && nextVideoTextTime(video, player);
    if (time === null || time === undefined) return;
    // A resting feed video loads nothing (preload="none"), and seeking one that has no
    // data only moves where it would start.
    if (video.preload === 'none') video.preload = 'auto';
    // The button shows the text, which playing on would carry past before it could be read.
    // It pauses as the play button does, so autoplay leaves it paused.
    if (!video.paused) video.pause();
    video.currentTime = time / 1000;
    tweetNookSyncMediaText(video);
}

function mediaTextFit(media) {
    const fit = getComputedStyle(media).objectFit;
    if (fit === 'cover') return 'xMidYMid slice';
    if (fit === 'fill') return 'none';
    return 'xMidYMid meet';
}

// SVG elements don't reflect the hidden property to the attribute the CSS hides them by.
function showMediaTextOverlay(overlay, shown) {
    if (shown) overlay.removeAttribute('hidden');
    else overlay.setAttribute('hidden', '');
}

// The box an absolutely positioned overlay is placed in. SVG elements have no
// offsetParent, and the viewer wraps its overlays in display: contents elements.
function mediaTextContainer(overlay) {
    for (let element = overlay.parentElement; element; element = element.parentElement) {
        if (getComputedStyle(element).position !== 'static') return element;
    }
    return null;
}

// Covers the picture's own box with the overlay, in the coordinates of the overlay's
// positioned ancestor. A scaled ancestor (the viewer's opening flight) scales both.
function placeMediaTextOverlay(overlay, media) {
    const parent = mediaTextContainer(overlay);
    const box = media.getBoundingClientRect();
    if (!parent || !box.width || !box.height) {
        showMediaTextOverlay(overlay, false);
        return;
    }
    const frame = parent.getBoundingClientRect();
    const scale = frame.width / parent.offsetWidth || 1;
    overlay.style.left = `${mediaTextRound((box.left - frame.left) / scale - parent.clientLeft)}px`;
    overlay.style.top = `${mediaTextRound((box.top - frame.top) / scale - parent.clientTop)}px`;
    overlay.style.width = `${mediaTextRound(box.width / scale)}px`;
    overlay.style.height = `${mediaTextRound(box.height / scale)}px`;
    overlay.setAttribute('preserveAspectRatio', mediaTextFit(media));
    showMediaTextOverlay(overlay, true);
}

function observeMediaText(media, container) {
    if (!mediaTextResizes || mediaTextObserved.has(media)) return;
    mediaTextObserved.add(media);
    mediaTextResizes.observe(media);
    if (!container || container === media) return;
    if (!mediaTextPictures.has(container)) {
        mediaTextPictures.set(container, new Set());
        mediaTextResizes.observe(container);
    }
    mediaTextPictures.get(container).add(media);
}

// An image's overlays sit beside it; a video's sit in its player, and its poster image's
// with them. Called when the picture loads and when it changes size.
function tweetNookPlaceMediaText(media) {
    if (!media?.isConnected) return;
    if (media.tagName === 'VIDEO' || media.hasAttribute('data-video-poster')) {
        const video = media.tagName === 'VIDEO' ? media : tweetNookVideoPlayer(media)?.querySelector('video');
        if (video) tweetNookSyncMediaText(video);
        return;
    }
    const overlays = media.parentElement?.querySelectorAll('svg[data-text-match="image"]') || [];
    if (!overlays.length) return;
    observeMediaText(media, mediaTextContainer(overlays[0]));
    overlays.forEach(overlay => placeMediaTextOverlay(overlay, media));
}

// Shows a video's poster boxes until it starts and then the boxes of the frame on screen,
// keeps the seek button pointing at the next match, and marks the matches on the seek
// bar once the player has one. Runs with the player's own time updates.
function tweetNookSyncMediaText(video) {
    if (!video?.hasAttribute?.('data-search-text')) return;
    const player = tweetNookVideoPlayer(video);
    if (!player?.querySelectorAll) return;
    observeMediaText(video, player);
    const now = (Number(video.currentTime) || 0) * 1000;
    const started = now > 0 || !video.paused;
    const posterImage = player.querySelector('[data-video-poster]');
    const posterShown = posterImage && !posterImage.hidden && posterImage.getAttribute('src');
    if (posterShown) observeMediaText(posterImage, player);
    player.querySelectorAll('svg[data-text-match]').forEach(overlay => {
        const kind = overlay.dataset.textMatch;
        const shown = kind === 'poster' ? !started
            : kind === 'frame' ? started && now >= Number(overlay.dataset.from) && now < Number(overlay.dataset.to)
                : false;
        if (!shown) showMediaTextOverlay(overlay, false);
        else placeMediaTextOverlay(overlay, kind === 'poster' && posterShown ? posterImage : video);
    });
    avoidVideoTextBoxes(player);
    const next = nextVideoTextTime(video, player);
    const label = player.querySelector('[data-text-match-time]');
    if (label && next !== null) {
        const text = mediaTextTimeLabel(next);
        if (label.textContent !== text) {
            label.textContent = text;
            label.parentElement.setAttribute('aria-label', `Show the search text at ${text}`);
        }
    }
    syncVideoTextMarks(video, player);
}

// The seek button rests in the top corner, where a screen recording's address bar is,
// and drops to the bottom one while a box on screen would be under it there.
function avoidVideoTextBoxes(player) {
    const button = player.querySelector('.media-text-jump');
    if (!button) return;
    const frame = player.getBoundingClientRect();
    const top = {
        left: frame.left + button.offsetLeft, right: frame.left + button.offsetLeft + button.offsetWidth,
        top: frame.top + 12, bottom: frame.top + 12 + button.offsetHeight,
    };
    const shown = [...player.querySelectorAll('svg[data-text-match]')].filter(overlay => !overlay.hasAttribute('hidden'));
    const covered = shown.flatMap(overlay => [...overlay.querySelectorAll('rect')]).some(rect => {
        const box = rect.getBoundingClientRect();
        return box.left < top.right && box.right > top.left && box.top < top.bottom && box.bottom > top.top;
    });
    button.classList.toggle('is-low', covered);
}

function syncVideoTextMarks(video, player) {
    const wrap = player.querySelector('.video-seek-wrap');
    const duration = Number(video.duration);
    if (!wrap || !Number.isFinite(duration) || duration <= 0 || wrap.querySelector('.video-text-marks')) return;
    const marks = videoTextTimes(player)
        .filter(time => time <= duration * 1000)
        .map(time => html`<span style="left: ${mediaTextRound(time / (duration * 10))}%"></span>`);
    if (marks.length) wrap.insertAdjacentHTML('beforeend', String(html`<span class="video-text-marks" aria-hidden="true">${marks}</span>`));
}

window.tweetNookPlaceMediaText = tweetNookPlaceMediaText;
window.tweetNookSyncMediaText = tweetNookSyncMediaText;
