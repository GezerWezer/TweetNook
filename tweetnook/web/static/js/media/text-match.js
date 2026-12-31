/**
 * Search matches in the text read from images and videos: a box over each matched word
 * of a photo, a link card's image or a video's poster, and for a video the frames that
 * show one, with a button that seeks to them and marks on the seek bar. Matches in a
 * video's captions have a button of their own, and are marked in the caption as it shows.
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

// The detector's line box leaves room around the letters that grows with them: on large text
// it reached well into the lines above and below. These shares of the line's height are the
// room nearly every line has (measured on 550 lines), so a box cut by them still holds its
// letters. Below, it depends on whether a letter hangs under the baseline, and a character
// not listed here is taken to.
const MEDIA_TEXT_TRIM = { top: 0.1, bottom: 0.1, descender: 0.04, end: 0.07 };
const MEDIA_TEXT_ON_BASELINE = /^[a-fhik-or-xzA-PR-Z0-9 .'"!?:#%&*+-]*$/;
// The recogniser places words too far right by about 5% of the line's height; the rest keeps
// a first letter off the outline.
const MEDIA_TEXT_WORD_LEAD = 0.07;
// Between the letters' box and the middle of its outline, and the outline's width, in screen
// pixels: a share of the text's size would cover small text and reach far past large text.
// The spaces beside a word under MEDIA_TEXT_SMALL pixels tall are only 3 or so wide, so its
// outline is thinner and closer (`is-small` in media-text.css).
const MEDIA_TEXT_OUTLINE = { gap: 2, width: 2 };
const MEDIA_TEXT_SMALL_OUTLINE = { gap: 1, width: 1.5 };
const MEDIA_TEXT_SMALL = 16;
// A line this many times taller than wide reads downwards (the detector's own threshold).
// The reader's word positions run across the line, so they can't cut one that does.
const MEDIA_TEXT_UPRIGHT = 1.5;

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

// One rectangle around the letters of each run of matched words: a phrase is one box. A line
// whose words the reader couldn't place is boxed whole, and so is a line with no `matched`
// list: Post details boxes any line read, not a search's matches. Each box keeps its
// line's index.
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
        const box = { line: lineIndex, x: topLeft[0], y: topLeft[1], angle: Math.atan2(along[1], along[0]) * 180 / Math.PI };
        const matched = Array.isArray(line.matched) ? [...new Set(line.matched)].sort((a, b) => a - b) : null;
        if (matched && !matched.length) continue;
        if (height > length * MEDIA_TEXT_UPRIGHT) {
            boxes.push({ ...box, left: 0, top: 0, width: length, height });
            continue;
        }
        const spans = [];
        if (!matched || !Array.isArray(line.words)) {
            const end = Math.min(MEDIA_TEXT_TRIM.end * height, length / 4);
            spans.push({ start: end, end: length - end });
        } else for (const index of matched) {
            const word = line.words[index];
            if (!word) continue;
            const last = spans[spans.length - 1];
            if (last && last.last === index - 1) Object.assign(last, { end: word[1] * length, last: index });
            else spans.push({ start: word[0] * length - MEDIA_TEXT_WORD_LEAD * height, end: word[1] * length, last: index });
        }
        const top = MEDIA_TEXT_TRIM.top * height;
        const bottom = height * (MEDIA_TEXT_ON_BASELINE.test(line.text) ? MEDIA_TEXT_TRIM.bottom : MEDIA_TEXT_TRIM.descender);
        for (const { start, end } of spans) boxes.push({ ...box, left: start, top, width: end - start, height: height - top - bottom });
    }
    return boxes;
}

// Page scripts share one global scope, so the helper carries the module's prefix.
const mediaTextRound = value => Math.round(value * 10) / 10;

// kind: 'image' for a photo or card image, 'poster' and 'frame' for a video. A frame's
// overlay shows while the video is from `from` to `to` ms in, and its button seeks to `at`.
// Each box is an outline inside a thin line of the colour it contrasts with; they get their
// size once the overlay is placed (sizeMediaTextBoxes).
function renderMediaTextOverlay(reading, kind, { from, to, at, lineKey } = {}) {
    const boxes = mediaTextBoxes(reading);
    if (!boxes.length || !(reading.width > 0) || !(reading.height > 0)) return '';
    const timing = kind === 'frame' ? html` data-from="${from}" data-to="${to}" data-at="${at}"` : '';
    const marks = boxes.map(box => html`<g data-box="${[box.left, box.top, box.width, box.height].map(mediaTextRound).join(' ')}" transform="translate(${mediaTextRound(box.x)} ${mediaTextRound(box.y)}) rotate(${mediaTextRound(box.angle)})"><rect class="media-text-edge"></rect><rect${lineKey ? html` data-line="${lineKey(reading.lines[box.line])}"` : ''}></rect></g>`);
    return String(html`<svg class="media-text-match" data-text-match="${kind}"${timing} viewBox="0 0 ${reading.width} ${reading.height}" aria-hidden="true" hidden>${marks}</svg>`);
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

// Where a seek shows a caption: slightly inside it, since a browser can land just short of
// the time asked for.
function captionSeekMs(cue) {
    const start = Math.max(0, Number(cue?.start_ms) || 0);
    const end = Number(cue?.end_ms) || 0;
    if (end > start + 100) return start + 50;
    if (end > start + 1) return Math.min(end - 1, start + 1);
    return start;
}

// A caption with its matched words marked, a run of them as one. `matched` counts words as the
// server splits them (line_words in storage/ocr.py): runs of letters and digits.
function captionMarkup(text, matched = []) {
    const words = [...text.matchAll(/[\p{L}\p{N}]+/gu)];
    const runs = [];
    for (const index of matched) {
        const word = words[index], run = runs[runs.length - 1];
        if (!word) continue;
        const end = word.index + word[0].length;
        if (run?.last === index - 1) Object.assign(run, { end, last: index });
        else runs.push({ start: word.index, end, last: index });
    }
    let offset = 0;
    const parts = runs.map(({ start, end }) => {
        const before = text.slice(offset, start);
        offset = end;
        return html`${before}<mark>${text.slice(start, end)}</mark>`;
    });
    return String(html`${parts}${text.slice(offset)}`);
}

// The buttons that seek to a video's matches: one for text on screen and one for speech, since
// a video often shows a word at one time and says it at another. `matches` selects the elements
// that carry each kind's times; Post details' boxes (`is-details`) are no search's matches.
const MEDIA_TEXT_JUMPS = {
    'text-match': {
        matches: 'svg[data-text-match="frame"]:not(.is-details)', label: 'Show the search text',
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M8.5 8.5h7M12 8.5v7.5"/></svg>',
    },
    'caption-match': {
        matches: '[data-caption-match]', label: 'Show the matching caption',
        get icon() { return videoIcon('captions'); },
    },
};

function renderMediaTextJump(action, times) {
    if (!times.length) return '';
    const { label, icon } = MEDIA_TEXT_JUMPS[action];
    const time = mediaTextTimeLabel(Math.min(...times));
    return html`<button type="button" class="media-text-jump" data-video-action="${action}" aria-label="${label} at ${time}" title="${label}">${rawHTML(icon)}<span data-text-match-time>${time}</span></button>`;
}

// A video's overlays and its seek buttons. Matches start where the video shows or says the
// words, which a resting poster doesn't, so each button names when.
function renderVideoTextMatches(readings, { jump = true, lineKey } = {}) {
    const poster = readings.find(reading => reading.part === 'poster');
    const groups = readings.filter(reading => reading.part === 'frames').flatMap(videoTextGroups);
    const captions = readings.filter(reading => reading.part === 'captions');
    const speech = captions.map(cue => html`<span hidden data-from="${cue.start_ms}" data-to="${cue.end_ms}" data-at="${captionSeekMs(cue)}" data-caption-match="${cue.text}" data-matched="${(cue.matched || []).join(' ')}"></span>`).join('');
    const overlays = speech + [poster && renderMediaTextOverlay(poster, 'poster', { lineKey }), ...groups.map(group => renderMediaTextOverlay(group.reading, 'frame', { ...group, lineKey }))]
        .filter(Boolean).join('');
    if (!overlays) return '';
    if (!jump) return overlays;
    const buttons = [
        renderMediaTextJump('text-match', groups.filter(group => mediaTextBoxes(group.reading).length).map(group => group.at)),
        renderMediaTextJump('caption-match', captions.map(captionSeekMs)),
    ].filter(Boolean);
    return overlays + (buttons.length ? String(html`<div class="media-text-jumps">${buttons}</div>`) : '');
}

// The times of a video's matches, all of them or one button's, from its rendered overlays.
function videoTextTimes(player, action = null) {
    const kinds = action ? [MEDIA_TEXT_JUMPS[action]] : Object.values(MEDIA_TEXT_JUMPS);
    return [...player.querySelectorAll(kinds.map(kind => kind.matches).join(', '))]
        .map(overlay => Number(overlay.dataset.at))
        .filter((time, index, times) => Number.isFinite(time) && times.indexOf(time) === index)
        .sort((a, b) => a - b);
}

// The match after the current position, or the first again from the last.
function nextVideoTextTime(video, player, action) {
    const times = videoTextTimes(player, action);
    if (!times.length) return null;
    const now = (Number(video.currentTime) || 0) * 1000;
    const started = now > 0 || !video.paused;
    return times.find(time => started ? time > now + MEDIA_TEXT_FRAME_LEAD_MS : time >= now) ?? times[0];
}

function tweetNookSeekVideoText(video, action = 'text-match') {
    const player = tweetNookVideoPlayer(video);
    const time = player && nextVideoTextTime(video, player, action);
    if (time === null || time === undefined) return;
    // A resting feed video loads nothing (preload="none"), and seeking one that has no
    // data only moves where it would start.
    if (video.preload === 'none') video.preload = 'auto';
    // The button shows the text, which playing on would carry past before it could be read.
    // Autoplay may be about to start the video, when there is nothing to pause yet, so it is
    // held as one the reader paused.
    heldAutoplayVideos.add(video);
    if (!video.paused) video.pause();
    video.captionJump = action === 'caption-match' ? String(time) : null;
    video.currentTime = time / 1000;
    if (video.dataset?.captions) syncVideoCaptions(video, player);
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

// Draws an overlay's boxes for the size its picture is shown at: an outline is measured in
// screen pixels, and the overlay's units are the picture's. Runs with a video's time updates,
// so an unchanged size does nothing.
function sizeMediaTextBoxes(overlay, width, height, fit) {
    const [, , pictureWidth, pictureHeight] = overlay.getAttribute('viewBox').split(' ').map(Number);
    const across = pictureWidth / width, down = pictureHeight / height;
    // The picture's pixels in one screen pixel.
    const unit = String(Number((fit.endsWith('slice') ? Math.min(across, down) : Math.max(across, down)).toPrecision(4)));
    if (overlay.dataset.unit === unit) return;
    overlay.dataset.unit = unit;
    overlay.style.setProperty('--media-text-unit', unit);
    overlay.querySelectorAll('g').forEach(mark => {
        const [left, top, boxWidth, boxHeight] = mark.dataset.box.split(' ').map(Number);
        const small = boxHeight / unit < MEDIA_TEXT_SMALL;
        const outline = small ? MEDIA_TEXT_SMALL_OUTLINE : MEDIA_TEXT_OUTLINE;
        mark.classList.toggle('is-small', small);
        mark.querySelectorAll('rect').forEach(rect => {
            const edge = rect.classList.contains('media-text-edge');
            // The line around the outline is 1 pixel wide. Each is centred on its rect.
            const gap = (outline.gap + (edge ? outline.width / 2 + 0.5 : 0)) * unit;
            rect.setAttribute('x', mediaTextRound(left - gap));
            rect.setAttribute('y', mediaTextRound(top - gap));
            rect.setAttribute('width', mediaTextRound(boxWidth + 2 * gap));
            rect.setAttribute('height', mediaTextRound(boxHeight + 2 * gap));
        });
    });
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
    const fit = mediaTextFit(media);
    overlay.setAttribute('preserveAspectRatio', fit);
    sizeMediaTextBoxes(overlay, box.width / scale, box.height / scale, fit);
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
// keeps each seek button pointing at its next match, and marks the matches on the seek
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
    player.querySelectorAll('.media-text-jump').forEach(button => {
        const action = button.dataset.videoAction;
        const next = nextVideoTextTime(video, player, action);
        const time = button.querySelector('[data-text-match-time]');
        const text = next === null ? time.textContent : mediaTextTimeLabel(next);
        if (time.textContent === text) return;
        time.textContent = text;
        button.setAttribute('aria-label', `${MEDIA_TEXT_JUMPS[action].label} at ${text}`);
    });
    syncVideoTextMarks(video, player);
}

// The seek buttons rest in the top corner, where a screen recording's address bar is,
// and drop to the bottom one while a box on screen would be under them there.
function avoidVideoTextBoxes(player) {
    const buttons = player.querySelector('.media-text-jumps');
    if (!buttons) return;
    const frame = player.getBoundingClientRect();
    const top = {
        left: frame.left + buttons.offsetLeft, right: frame.left + buttons.offsetLeft + buttons.offsetWidth,
        top: frame.top + 12, bottom: frame.top + 12 + buttons.offsetHeight,
    };
    const shown = [...player.querySelectorAll('svg[data-text-match]')].filter(overlay => !overlay.hasAttribute('hidden'));
    const covered = shown.flatMap(overlay => [...overlay.querySelectorAll('rect')]).some(rect => {
        const box = rect.getBoundingClientRect();
        return box.left < top.right && box.right > top.left && box.top < top.bottom && box.bottom > top.top;
    });
    buttons.classList.toggle('is-low', covered);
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
