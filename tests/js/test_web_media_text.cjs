'use strict';

const assert = require('node:assert/strict');
const vm = require('node:vm');
const { appScripts } = require('./page_scripts.cjs');
const { browserContext, dispatchFeed, feedListApp, loadScripts, parseFakeHTML, test, run } = require('./web_harness.cjs');

function load() {
    const context = browserContext();
    const exported = loadScripts(context, appScripts(), '({tweetApp, mediaTextBoxes, tweetNookSyncMediaText, tweetNookSeekVideoText})');
    return { context, ...exported };
}

// A 100 x 20 line, flat, at (10, 30), with three words.
const line = (matched, extra = {}) => ({
    text: 'one two three',
    score: 0.9,
    box: [[10, 30], [110, 30], [110, 50], [10, 50]],
    words: [[0, 0.3], [0.4, 0.6], [0.7, 1]],
    matched,
    ...extra,
});

const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message || 'size'}: ${actual}, not ${expected}`);

test('a run of matched words is one box, cut to the letters inside the line', () => {
    const { mediaTextBoxes } = load();
    const boxes = mediaTextBoxes({ width: 200, height: 100, lines: [line([1, 2])] });
    assert.equal(boxes.length, 1, 'adjacent words two and three make one box');
    const [box] = boxes;
    assert.deepEqual([box.x, box.y, box.angle], [10, 30, 0]);
    // The words run from 40 to 100, and the box starts 7% of the line's height sooner.
    near(box.left, 38.6);
    near(box.width, 61.4);
    // A tenth of the 20-pixel line comes off above and below.
    near(box.top, 2);
    near(box.height, 16);

    const apart = mediaTextBoxes({ width: 200, height: 100, lines: [line([0, 2])] });
    assert.equal(apart.length, 2, 'words with one between them are boxed apart');
});

test('a line with a letter under the baseline keeps the room below it', () => {
    const { mediaTextBoxes } = load();
    const height = text => mediaTextBoxes({ width: 200, height: 100, lines: [line([1], { text })] })[0].height;
    near(height('one two three'), 16);
    near(height('one two thirty'), 17.2, 'y hangs below the line');
    near(height('один два три'), 17.2, 'a letter outside the known ones may');
});

test('a line read without word positions is boxed whole, and a slanted line keeps its angle', () => {
    const { mediaTextBoxes } = load();
    const [whole] = mediaTextBoxes({ width: 200, height: 100, lines: [line([1], { words: null })] });
    near(whole.left, 1.4);
    near(whole.width, 97.2);
    // Run 30, rise 40: a 50-pixel line at atan(4/3).
    const [slanted] = mediaTextBoxes({ width: 200, height: 200, lines: [{
        text: 'word', box: [[0, 0], [30, 40], [22, 46], [-8, 6]], words: [[0, 1]], matched: [0],
    }] });
    near(slanted.angle, Math.atan2(4, 3) * 180 / Math.PI);
    near(slanted.left, -0.7);
    near(slanted.width, 50.7);
});

test('a line that reads downwards is boxed whole, since its word positions run across it', () => {
    const { mediaTextBoxes } = load();
    const [box] = mediaTextBoxes({ width: 200, height: 400, lines: [{
        text: 'low noise', box: [[10, 20], [50, 20], [50, 320], [10, 320]], words: [[0, 0.9], [0, 1]], matched: [1],
    }] });
    assert.deepEqual([box.left, box.top, box.width, box.height], [0, 0, 40, 300]);
});

test('a reading without matches, as Post details draws it, boxes each line whole under its index', () => {
    const { mediaTextBoxes, context } = load();
    const second = { text: 'four', box: [[10, 60], [50, 60], [50, 70], [10, 70]], words: [[0, 1]] };
    const boxes = mediaTextBoxes({ width: 200, height: 100, lines: [line(undefined), second] });
    assert.deepEqual(Array.from(boxes, box => box.line), [0, 1]);
    near(boxes[0].left, 1.4, 'the first line starts inside its own left edge');
    near(boxes[0].width, 97.2, 'and spans all three words');
    near(boxes[1].width, 38.6);
    // An empty match list is a search that matched nothing on this line: no box.
    assert.equal(mediaTextBoxes({ width: 200, height: 100, lines: [line([])] }).length, 0);

    const render = vm.runInContext('renderMediaTextOverlay', context);
    const reading = { width: 200, height: 100, lines: [line([2]), second] };
    assert.doesNotMatch(render(reading, 'image'), /data-line=/, 'search overlays need no dialog metadata');
    const svg = render(reading, 'image', { lineKey: line => line.text });
    assert.deepEqual([...svg.matchAll(/data-line="([^"]+)"/g)].map(match => match[1]), ['one two three', 'four']);
});

const photo = { media_key: '3_1', type: 'photo', download: { path: '/api/v1/tweets/1/media/3_1' } };
const video = {
    media_key: '7_2', type: 'video', duration_millis: 30000,
    download: { path: '/api/v1/tweets/1/media/7_2', thumbnail_path: '/api/v1/tweets/1/media/7_2/poster' },
};
const reading = (media_key, part, time_ms = null) => ({
    media_key, part, time_ms, width: 200, height: 100,
    // A video's line comes on 250 ms before the frame it was read from, and stays for 1.25 s.
    lines: [line([1], time_ms === null ? {} : { span: [time_ms - 250, time_ms + 1000] })],
});

// The app and the page's functions, from one page, with these matches for post 1.
function appWithMatches(matches) {
    const page = load();
    const app = page.tweetApp();
    app.searchTextMatches = Object.freeze({ 1: matches });
    return { app, ...page };
}

test('feed media boxes the search matches only when asked and only for media that has them', () => {
    const { app } = appWithMatches([reading('3_1', 'image')]);
    const tweet = { tweet_id: '1', media: [photo] };
    const plain = app.renderMediaGrid(tweet.media, 'feed', tweet);
    assert.doesNotMatch(plain, /media-text-match|tweetNookPlaceMediaText/);
    const boxed = app.renderMediaGrid(tweet.media, 'feed', tweet, { highlightSearch: true });
    const [frame] = parseFakeHTML(boxed);
    const image = frame.querySelector('img');
    assert.equal(image.getAttribute('onload'), 'window.tweetNookPlaceMediaText(this)');
    const overlay = frame.querySelector('[data-text-match="image"]');
    assert.equal(overlay.getAttribute('viewBox'), '0 0 200 100');
    assert.equal(overlay.querySelectorAll('g').length, 1);
    assert.equal(overlay.parentElement, image.parentElement, 'the box sits beside the picture it covers');

    const other = { tweet_id: '2', media: [photo] };
    assert.doesNotMatch(app.renderMediaGrid(other.media, 'feed', other, { highlightSearch: true }), /media-text-match/);
});

test('a video carries its poster and frame boxes and a button that names the first match', () => {
    const { app } = appWithMatches([reading('7_2', 'poster'), reading('7_2', 'frames', 12000), reading('7_2', 'frames', 4000)]);
    const tweet = { tweet_id: '1', media: [video] };
    const [frame] = parseFakeHTML(app.renderMediaGrid(tweet.media, 'feed', tweet, { highlightSearch: true }));
    assert.ok(frame.querySelector('video').hasAttribute('data-search-text'));
    assert.equal(frame.querySelectorAll('[data-text-match="poster"]').length, 1);
    const frames = frame.querySelectorAll('[data-text-match="frame"]');
    assert.deepEqual(frames.map(node => [node.dataset.from, node.dataset.to, node.dataset.at]), [['11750', '13000', '12000'], ['3750', '5000', '4000']]);
    const button = frame.querySelector('.media-text-jump');
    assert.equal(button.getAttribute('data-video-action'), 'text-match');
    assert.equal(button.querySelector('[data-text-match-time]').textContent, '0:04', 'the button names the earliest match');
});

function mountedPlayer(app) {
    const tweet = { tweet_id: '1', media: [video] };
    const [frame] = parseFakeHTML(app.renderMediaGrid(tweet.media, 'feed', tweet, { highlightSearch: true }));
    frame.connected = true;
    const player = frame.querySelector('.media-video-player');
    const videoElement = player.querySelector('video');
    Object.assign(videoElement, { currentTime: 0, paused: true, duration: 30, preload: 'none' });
    const rect = { left: 0, top: 0, width: 400, height: 225, right: 400, bottom: 225 };
    player.offsetWidth = 400;
    player.clientLeft = 0;
    player.clientTop = 0;
    for (const element of [player, videoElement, ...player.querySelectorAll('img')]) element.rect = rect;
    player.computedStyle = { position: 'relative' };
    videoElement.computedStyle = { objectFit: 'contain' };
    return { player, video: videoElement };
}

test('a resting video shows its poster boxes, and a playing one the boxes of the frame on screen', () => {
    const { app, tweetNookSyncMediaText } = appWithMatches([reading('7_2', 'poster'), reading('7_2', 'frames', 4000), reading('7_2', 'frames', 12000)]);
    const { player, video: element } = mountedPlayer(app);
    const shown = () => player.querySelectorAll('[data-text-match]')
        .filter(overlay => overlay.dataset.textMatch !== undefined && !overlay.hasAttribute('hidden'))
        .map(overlay => overlay.dataset.textMatch + (overlay.dataset.from ? `@${overlay.dataset.from}` : ''));

    tweetNookSyncMediaText(element);
    assert.deepEqual(shown(), ['poster']);
    const poster = player.querySelector('[data-text-match="poster"]');
    assert.equal(poster.getAttribute('preserveAspectRatio'), 'xMidYMid meet', 'a contained picture is fitted whole');
    assert.equal(poster.style.width, '400px');

    Object.assign(element, { currentTime: 4.5, paused: false });
    tweetNookSyncMediaText(element);
    assert.deepEqual(shown(), ['frame@3750']);

    element.currentTime = 5.5;
    tweetNookSyncMediaText(element);
    assert.deepEqual(shown(), [], 'a frame\'s boxes go with its line');

    element.currentTime = 12;
    tweetNookSyncMediaText(element);
    assert.deepEqual(shown(), ['frame@11750']);
    assert.notEqual(element.hidden, true, 'the video itself is never taken for an overlay');
});

test('a box keeps its distance from the letters in screen pixels, whatever size the picture is shown at', () => {
    const { app, tweetNookSyncMediaText } = appWithMatches([reading('7_2', 'poster')]);
    const { player, video: element } = mountedPlayer(app);
    const [edge, outline] = player.querySelectorAll('[data-text-match="poster"] rect');
    const size = rect => ['x', 'y', 'width', 'height'].map(name => Number(rect.getAttribute(name)));
    // The word "two" lies at 38.6, 2, 21.4 x 16 in its line. The 200 x 100 picture is fitted
    // whole into 400 x 225, so its outline's 2 screen pixels are 1 of its own, and the 3.5 of
    // the line around that are 1.75.
    tweetNookSyncMediaText(element);
    assert.deepEqual(size(outline), [37.6, 1, 23.4, 18]);
    assert.deepEqual(size(edge).slice(1), [0.3, 24.9, 19.5]);

    const larger = { left: 0, top: 0, width: 800, height: 450, right: 800, bottom: 450 };
    player.offsetWidth = 800;
    for (const node of [player, element, ...player.querySelectorAll('img')]) node.rect = larger;
    tweetNookSyncMediaText(element);
    assert.deepEqual(size(outline), [38.1, 1.5, 22.4, 17]);
    assert.ok(!outline.parentElement.classList.contains('is-small'), 'the word is 64 pixels tall');

    // At a quarter of the first size the word is 8 pixels tall: its outline is 1 away, which is
    // 2 of the picture's, and the line around it 2.25, which is 4.5.
    const smaller = { left: 0, top: 0, width: 100, height: 56.25, right: 100, bottom: 56.25 };
    player.offsetWidth = 100;
    for (const node of [player, element, ...player.querySelectorAll('img')]) node.rect = smaller;
    tweetNookSyncMediaText(element);
    assert.ok(outline.parentElement.classList.contains('is-small'));
    assert.deepEqual(size(outline), [36.6, 0, 25.4, 20]);
    assert.deepEqual(size(edge).slice(1), [-2.5, 30.4, 25]);
});

test('lines show while they are on screen, and the button seeks to just after one comes on', () => {
    const onScreen = { ...reading('7_2', 'frames', 5000), lines: [
        line([1], { span: [4200, 5600] }),
        line([0], { span: [4900, 9000], box: [[10, 60], [110, 60], [110, 80], [10, 80]] }),
        line([2], { span: [1000, 1300], box: [[10, 5], [110, 5], [110, 25], [10, 25]] }),
    ] };
    const { app, tweetNookSyncMediaText, tweetNookSeekVideoText } = appWithMatches([onScreen]);
    const { player, video: element } = mountedPlayer(app);
    const overlays = player.querySelectorAll('[data-text-match="frame"]');
    // One overlay for each time on screen; a seek lands 250 ms in, or halfway into a shorter one.
    assert.deepEqual(overlays.map(node => [node.dataset.from, node.dataset.to, node.dataset.at]), [
        ['4200', '5600', '4450'], ['4900', '9000', '5150'], ['1000', '1300', '1150'],
    ]);
    const shown = () => overlays.filter(overlay => !overlay.hasAttribute('hidden')).map(overlay => overlay.dataset.from);

    Object.assign(element, { currentTime: 5.2, paused: false });
    tweetNookSyncMediaText(element);
    assert.deepEqual(shown(), ['4200', '4900']);
    element.currentTime = 5.6;
    tweetNookSyncMediaText(element);
    assert.deepEqual(shown(), ['4900'], 'a line\'s box goes when the line does');
    element.currentTime = 9;
    tweetNookSyncMediaText(element);
    assert.deepEqual(shown(), []);

    Object.assign(element, { currentTime: 0, paused: true });
    tweetNookSeekVideoText(element);
    assert.equal(element.currentTime, 1.15);
    tweetNookSeekVideoText(element);
    assert.equal(element.currentTime, 4.45);
});

test('a search page\'s matches box its cards, and a click on the button seeks the video', async () => {
    const context = browserContext();
    const { app, list } = feedListApp(context);
    const author = { id: '1', username: 'a', display_name: 'A' };
    const pages = [
        { tweets: [{ tweet_id: '1', text: 'Clip', author, media: [video] }], next_cursor: 'c1',
            ocr_matches: { 1: [reading('7_2', 'frames', 4000)] } },
        { tweets: [{ tweet_id: '2', text: 'Picture', author, media: [photo] }], next_cursor: null,
            ocr_matches: { 2: [reading('3_1', 'image')] } },
    ];
    context.fetch = async () => ({ ok: true, status: 200, json: async () => ({ total: null, highlight_terms: ['two'], ...pages.shift() }) });
    app.fetchResultCount = () => {};
    app.searchQuery = 'two';

    await app.search();
    await app.fetchTweets(true);

    const [clip, picture] = list.children;
    assert.equal(clip.querySelectorAll('[data-text-match="frame"]').length, 1);
    assert.equal(picture.querySelectorAll('[data-text-match="image"]').length, 1, 'a later page adds its own');

    const player = clip.querySelector('.media-video-player');
    const element = player.querySelector('video');
    Object.assign(element, { currentTime: 0, paused: true, duration: 30, preload: 'none' });
    player.computedStyle = { position: 'relative' };
    element.computedStyle = { objectFit: 'contain' };
    vm.runInContext('tweetNookInitVideoPlayer', context)(element);
    dispatchFeed(player, 'click', clip.querySelector('.media-text-jump'));
    assert.equal(element.currentTime, 4);
    assert.equal(element.paused, true, 'the text stays on screen to be read');
});

test('the seek button goes to the next match, then back to the first', () => {
    const { app, tweetNookSeekVideoText } = appWithMatches([reading('7_2', 'frames', 4000), reading('7_2', 'frames', 12000)]);
    const { player, video: element } = mountedPlayer(app);
    const label = () => player.querySelector('[data-text-match-time]').textContent;

    tweetNookSeekVideoText(element);
    assert.equal(element.currentTime, 4);
    assert.equal(element.preload, 'auto', 'a resting video loads so the seek shows the frame');
    assert.equal(label(), '0:12');
    tweetNookSeekVideoText(element);
    assert.equal(element.currentTime, 12);
    assert.equal(label(), '0:04');
    tweetNookSeekVideoText(element);
    assert.equal(element.currentTime, 4);
});

const cue = (start_ms, end_ms, text, matched = []) => ({ media_key: '7_2', part: 'captions', lines: [], start_ms, end_ms, text, matched });

// A player with captions, and what its caption reads: its markup, or null while none shows.
function captionedPlayer(app) {
    const mounted = mountedPlayer(app);
    mounted.video.dataset.captions = '/api/v1/tweets/1/captions';
    mounted.video.captionTrack = { cues: [] };
    mounted.player.insertAdjacentHTML('beforeend', '<div class="video-captions"><span></span></div>');
    const overlay = mounted.player.querySelector('.video-captions');
    overlay.firstChild = overlay.querySelector('span');
    return { ...mounted, shown: () => (overlay.hidden ? null : overlay.captionMarkup) };
}

test('text on screen and speech each have a button, with its own icon, time and next match', () => {
    const { app, tweetNookSeekVideoText } = appWithMatches([
        reading('7_2', 'frames', 4000), reading('7_2', 'frames', 20000), cue(9000, 11000, 'said once', [0]), cue(15000, 16000, 'said twice', [0]),
    ]);
    const { player, video: element } = captionedPlayer(app);
    const buttons = player.querySelectorAll('.media-text-jump');
    assert.deepEqual(buttons.map(button => button.dataset.videoAction), ['text-match', 'caption-match']);
    assert.match(app.renderMediaGrid([video], 'feed', { tweet_id: '1', media: [video] }, { highlightSearch: true }),
        /data-video-action="caption-match"[^>]*><svg[^>]*><rect [^>]*><path d="M10 10a2\.5/, 'the CC icon of the captions control');
    const labels = () => buttons.map(button => button.querySelector('[data-text-match-time]').textContent);
    assert.deepEqual(labels(), ['0:04', '0:09']);

    tweetNookSeekVideoText(element, 'caption-match');
    assert.equal(element.currentTime, 9.05, 'past the text on screen at 0:04');
    assert.deepEqual(labels(), ['0:20', '0:15']);
    assert.equal(buttons[1].getAttribute('aria-label'), 'Show the matching caption at 0:15');
    tweetNookSeekVideoText(element, 'text-match');
    assert.equal(element.currentTime, 20);

    const only = matches => {
        const { player: single } = mountedPlayer(appWithMatches(matches).app);
        return single.querySelectorAll('.media-text-jump').map(button => button.dataset.videoAction);
    };
    assert.deepEqual(only([cue(1000, 2000, 'speech', [0])]), ['caption-match']);
    assert.deepEqual(only([reading('7_2', 'frames', 4000)]), ['text-match']);
});

test('the matched words of a caption are marked, whether a button or playback shows it', () => {
    const { app, context, tweetNookSeekVideoText } = appWithMatches([
        cue(1000, 3000, '\u{1F3B5} Open <the> window, please', [0, 1, 2]), cue(4000, 5000, 'A window & a window', [1, 3]),
    ]);
    const { player, video: element, shown } = captionedPlayer(app);
    const marked = '\u{1F3B5} <mark>Open &lt;the&gt; window</mark>, please';
    tweetNookSeekVideoText(element, 'caption-match');
    assert.equal(shown(), marked, 'words next to each other are marked as one, and the text stays escaped');
    tweetNookSeekVideoText(element, 'caption-match');
    assert.equal(shown(), 'A <mark>window</mark> &amp; a <mark>window</mark>');

    // Playing with captions on marks the same words, and leaves other captions plain.
    element.captionTrack = { cues: [
        { start_ms: 1000, end_ms: 3000, text: '\u{1F3B5} Open <the> window, please' }, { start_ms: 6000, end_ms: 7000, text: 'Nothing here' },
    ] };
    vm.runInContext('tweetNookPlayerAction', context)(element, 'captions');
    const sync = vm.runInContext('syncVideoCaptions', context);
    element.currentTime = 2;
    sync(element, player);
    assert.equal(shown(), marked);
    element.currentTime = 6.5;
    sync(element, player);
    assert.equal(shown(), 'Nothing here');
});

test('the CC button shows each spoken match inside its caption, also where two overlap', () => {
    const { app, tweetNookSeekVideoText } = appWithMatches([
        cue(1000, 4000, 'first match'), cue(2500, 5000, 'second match'), cue(8000, 8060, 'brief match'),
    ]);
    const { video: element, shown } = captionedPlayer(app);

    // A browser can land just short of the time asked for, so a seek goes past the start.
    tweetNookSeekVideoText(element, 'caption-match');
    assert.equal(element.currentTime, 1.05);
    assert.equal(shown(), 'first match');
    tweetNookSeekVideoText(element, 'caption-match');
    assert.equal(element.currentTime, 2.55);
    assert.equal(shown(), 'second match');
    tweetNookSeekVideoText(element, 'caption-match');
    assert.equal(element.currentTime, 8.001);
    assert.equal(shown(), 'brief match');
});

test('the seek button drops to the bottom corner while a box on screen is under it', () => {
    const { app, tweetNookSyncMediaText } = appWithMatches([reading('7_2', 'frames', 4000), reading('7_2', 'frames', 12000)]);
    const { player, video: element } = mountedPlayer(app);
    const button = player.querySelector('.media-text-jumps');
    Object.assign(button, { offsetLeft: 12, offsetWidth: 60, offsetHeight: 24 });
    const [early, late] = player.querySelectorAll('[data-text-match="frame"]');
    early.querySelector('rect').rect = { left: 40, right: 140, top: 20, bottom: 40 };
    late.querySelector('rect').rect = { left: 40, right: 140, top: 180, bottom: 200 };

    Object.assign(element, { currentTime: 4, paused: true });
    tweetNookSyncMediaText(element);
    assert.ok(button.classList.contains('is-low'), 'a box across the top corner moves the button');
    element.currentTime = 12;
    tweetNookSyncMediaText(element);
    assert.ok(!button.classList.contains('is-low'), 'a box lower down leaves it in the top corner');
});

test('matches are marked on the seek bar once the player has one', () => {
    const { app, tweetNookSyncMediaText } = appWithMatches([reading('7_2', 'frames', 4000), reading('7_2', 'frames', 12000)]);
    const { player, video: element } = mountedPlayer(app);
    tweetNookSyncMediaText(element);
    assert.equal(player.querySelector('.video-text-marks'), null);
    player.querySelector('[data-video-bar]').innerHTML = '<div class="video-seek-wrap"></div>';
    tweetNookSyncMediaText(element);
    tweetNookSyncMediaText(element);
    const marks = player.querySelectorAll('.video-text-marks span');
    assert.deepEqual(marks.map(mark => mark.getAttribute('style')), ['left: 13.3%', 'left: 40%']);
});

test('a link card boxes the matches read from its image', () => {
    const { app } = appWithMatches([reading('card_9', 'image')]);
    const tweet = { tweet_id: '1', card: {
        type: 'summary_large_image', title: 'Story', domain: 'example.test', url: 'https://example.test',
        image: '/api/v1/tweets/1/media/card_9',
    } };
    assert.doesNotMatch(app.renderCard(tweet), /media-text-match/);
    const [card] = parseFakeHTML(app.renderCard(tweet, 'preview', { highlightSearch: true }));
    const image = card.querySelector('.link-card-image');
    assert.equal(image.querySelectorAll('[data-text-match="image"]').length, 1);
    assert.equal(image.querySelector('img').getAttribute('onload'), 'window.tweetNookPlaceMediaText(this)');
});

run();
