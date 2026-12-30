'use strict';

// The Tags dialog's media pane: which items it steps through, the text read from them,
// and how a video's lines are grouped. Layout, playback and box placement need a browser.

const assert = require('node:assert/strict');
const { appScripts, pageHtml } = require('./page_scripts.cjs');
const {
    browserContext,
    immediateComponent,
    loadScripts,
    mountTagDialog,
    parseFakeHTML,
    test,
    run,
} = require('./web_harness.cjs');

const photo = key => ({ media_key: key, type: 'photo', download: { path: `/media/${key}.jpg` } });
const video = key => ({ media_key: key, type: 'video', download: { path: `/media/${key}.mp4` }, duration_millis: 9000 });
const line = (text, score = 0.99) => ({ text, score, box: [[0, 0], [80, 0], [80, 10], [0, 10]] });

function dialogWith(tweets) {
    const context = browserContext();
    const requests = [];
    context.fetch = url => new Promise(resolve => {
        requests.push({ url, answer: (body, ok = true) => resolve({ ok, status: ok ? 200 : 500, json: async () => body }) });
    });
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    app.tweets = tweets;
    const dialog = mountTagDialog(context, app);
    const open = id => app.openTagModal(id, tweets.find(tweet => tweet.tweet_id === id)?.tags);
    return { context, dialog, requests, open };
}

const textHtml = dialog => dialog.tagMediaTextHeadHtml() + dialog.tagMediaTextBodyHtml();
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const itemKeys = dialog => Array.from(dialog.tagMediaItems, item => (item.quoteCard ? 'quote card' : `${item.quoted ? 'quoted ' : ''}${item.m.media_key}`));

test('items are the post\'s media, then its quoted post\'s, and text loads for both posts', async () => {
    const { dialog, requests, open } = dialogWith([{
        tweet_id: '1', text: 'two photos', media: [photo('a'), photo('b')],
        quoted_tweet: { tweet_id: '2', text: 'a clip', media: [video('c')] },
    }]);
    open('1');
    assert.deepEqual(itemKeys(dialog), ['a', 'b', 'quoted c']);
    assert.deepEqual(requests.map(request => request.url), ['/api/v1/tweets/1/ocr', '/api/v1/tweets/2/ocr']);
    assert.equal(dialog.tagMediaState(dialog.tagMediaItems[0]), 'loading');

    requests[0].answer({ parts: [{ media_key: 'a', part: 'image' }, { media_key: 'b', part: 'image', error: 'unreadable' }],
        readings: [{ media_key: 'a', part: 'image', lines: [line('Hello'), line('World')] }] });
    requests[1].answer(null, false);
    await settle();
    assert.equal(dialog.tagMediaState(dialog.tagMediaItems[0]), 'read');
    assert.equal(dialog.tagMediaLineCount(dialog.tagMediaItems[0]), 2);
    assert.equal(dialog.tagMediaState(dialog.tagMediaItems[1]), 'error');
    assert.equal(dialog.tagMediaState(dialog.tagMediaItems[2]), 'failed');
});

test('a quoted post without media follows the post\'s media as a card, and a placeholder quote does not', () => {
    const { dialog, requests, open } = dialogWith([
        { tweet_id: '1', media: [photo('a')], quoted_tweet: { tweet_id: '2', text: 'words only', author: { id: '42', display_name: 'Quoted' } } },
        { tweet_id: '3', media: [photo('b')], quoted_tweet: { tweet_id: '4', placeholder: true } },
        { tweet_id: '5', text: 'no media', quoted_tweet: { tweet_id: '6', media: [photo('c')] } },
        { tweet_id: '7', text: 'no media', quoted_tweet: { tweet_id: '8', text: 'none either' } },
    ]);
    open('1');
    assert.deepEqual(itemKeys(dialog), ['a', 'quote card']);
    assert.deepEqual(requests.map(request => request.url), ['/api/v1/tweets/1/ocr']);
    // The card shows its author's picture over the initial, as feed quotes do.
    dialog.tagMediaPick(1);
    const card = dialog.tagMediaStageHtml();
    assert.match(card, /<span class="avatar-initial">Q<\/span><img class="avatar-image [^"]*" alt="" src="\/api\/v1\/authors\/42\/avatar\?/);
    open('3');
    assert.deepEqual(itemKeys(dialog), ['b']);
    open('5');
    assert.deepEqual(itemKeys(dialog), ['quoted c']);
    open('7');
    assert.deepEqual(itemKeys(dialog), []);
    assert.equal(requests.length, 3, 'a post with no media anywhere asks for no text');
});

test('text that arrives after the dialog reopens on another post is dropped', async () => {
    const { dialog, requests, open } = dialogWith([
        { tweet_id: '1', media: [photo('a')] },
        { tweet_id: '2', media: [photo('b')] },
    ]);
    open('1');
    open('2');
    requests[0].answer({ parts: [{ media_key: 'a', part: 'image' }], readings: [] });
    await settle();
    assert.deepEqual(Object.keys(dialog.tagMediaText), []);
    assert.equal(dialog.tagMediaState(dialog.tagMediaItems[0]), 'loading');

    dialog.closeTagModal();
    requests[1].answer({ parts: [{ media_key: 'b', part: 'image' }], readings: [] });
    await settle();
    assert.deepEqual(Object.keys(dialog.tagMediaText), [], 'a closed dialog keeps no text');
});

test('stepping wraps around, and arrow keys in a field are left to the field', () => {
    const { dialog, open } = dialogWith([{ tweet_id: '1', media: [photo('a'), photo('b'), photo('c')] }]);
    open('1');
    dialog.tagMediaStep(-1);
    assert.equal(dialog.tagMediaIndex, 2);
    dialog.tagMediaStep(1);
    assert.equal(dialog.tagMediaIndex, 0);
    const key = (keyName, target) => dialog.tagMediaKeydown({ key: keyName, target });
    assert.equal(key('ArrowRight', { closest: () => null }), true);
    assert.equal(dialog.tagMediaIndex, 1);
    assert.equal(key('ArrowRight', { closest: selector => (selector.includes('input') ? {} : null) }), false);
    assert.equal(dialog.tagMediaIndex, 1);
});

test('a video lists each line once, with when it first shows, and lights the lines on screen', async () => {
    const { context, dialog, requests, open } = dialogWith([{ tweet_id: '1', media: [video('v')] }]);
    open('1');
    requests[0].answer({
        parts: [{ media_key: 'v', part: 'poster' }, { media_key: 'v', part: 'frames' }],
        readings: [
            { media_key: 'v', part: 'poster', lines: [line('Poster only')] },
            { media_key: 'v', part: 'frames', time_ms: 0, lines: [line('BREAKING NEWS'), line('Low', 0.5)] },
            { media_key: 'v', part: 'frames', time_ms: 2000, lines: [line('Weather'), line(' Breaking news ')] },
        ],
    });
    await settle();
    const item = dialog.tagMediaItems[0];
    assert.equal(dialog.tagMediaLineCount(item), 3, 'the poster repeats the first frame, and a repeated line counts once');

    const unique = dialog.tagMediaUniqueLines(item);
    assert.deepEqual(Array.from(unique, entry => [entry.text, Array.from(entry.times)]), [
        ['BREAKING NEWS', [0, 2000]], ['Low', [0]], ['Weather', [2000]],
    ]);

    const rows = html => [...html.matchAll(/<li class="nook-td-line([^"]*)"( data-line="([^"]*)")?[^>]*>\s*<span class="nook-td-line-text">([^<]*)</g)]
        .map(match => [match[4], match[1].replace('is-seek', '').trim(), match[3] ?? null]);
    dialog.tagMediaTime({ target: { tagName: 'VIDEO', currentTime: 0.5, paused: false } });
    const first = textHtml(dialog);
    assert.match(first, /<h3 id="nook-td-text-heading">Text in video<\/h3><span class="nook-td-badge">3<\/span>/);
    assert.deepEqual(rows(first), [
        ['BREAKING NEWS', 'is-on', 'breaking news'], ['Low', 'is-unsure is-on', 'low'], ['Weather', '', 'weather'],
    ]);
    // The whole row and its time button both seek to where the line first shows.
    assert.deepEqual([...first.matchAll(/<li class="[^"]*is-seek[^"]*"[^>]*data-tag-act="seek" data-time="(\d+)">/g)].map(match => match[1]),
        ['1', '1', '2000']);
    assert.deepEqual([...first.matchAll(/<button[^>]*data-time="(\d+)"[^>]*>([^<]+)</g)].map(match => match.slice(1)),
        [['1', '0:00'], ['1', '0:00'], ['2000', '0:02']]);

    // Its player plays only when asked, which the feed's autoplay knows by this mark.
    const stage = parseFakeHTML(dialog.tagMediaStageHtml()).find(node => node.querySelector);
    assert.ok(stage.querySelector('video').closest('[data-video-in-place]'));

    const seeks = [];
    const player = {
        paused: false, preload: 'none',
        pause() { this.paused = true; },
        set currentTime(seconds) { seeks.push([seconds, this.paused]); },
    };
    const findElement = context.document.querySelector;
    context.document.querySelector = selector => (
        selector === '.nook-td-stage video.nook-td-picture' ? player : findElement.call(context.document, selector));
    const weatherRow = { tagName: 'LI', dataset: { tagAct: 'seek', time: '2000' } };
    const clickRow = () => dialog.tagMediaClick({ target: { closest: () => weatherRow } });
    clickRow();
    assert.deepEqual(seeks, [[2, true]], 'clicking the row text pauses the video at that line');
    assert.equal(player.preload, 'auto');
    const getSelection = context.window.getSelection;
    context.window.getSelection = () => ({ isCollapsed: false });
    clickRow();
    assert.equal(seeks.length, 1, 'a click that ends selecting the text doesn\'t seek');
    context.window.getSelection = getSelection;
    assert.match(first, />50%</);
    assert.doesNotMatch(first, /Poster only/);

    dialog.tagMediaTime({ target: { tagName: 'VIDEO', currentTime: 2, paused: true } });
    assert.deepEqual(rows(textHtml(dialog)), [
        ['BREAKING NEWS', 'is-on', 'breaking news'], ['Low', 'is-unsure', 'low'], ['Weather', 'is-on', 'weather'],
    ]);
});

test('caption spans overlap across readings, and a timed row seeks inside even a single reading', async () => {
    const { dialog, requests, open } = dialogWith([{ tweet_id: '1', media: [video('v')] }]);
    open('1');
    requests[0].answer({
        parts: [{ media_key: 'v', part: 'frames' }],
        readings: [
            { media_key: 'v', part: 'frames', time_ms: 500, width: 100, height: 100, lines: [
                { ...line('Persistent'), span: [200, 4000] },
                { ...line('Early'), span: [400, 900] },
            ] },
            { media_key: 'v', part: 'frames', time_ms: 2000, width: 100, height: 100, lines: [
                { ...line('Later'), span: [1800, 2200] },
            ] },
        ],
    });
    await settle();
    const markup = dialog.tagMediaStageHtml();
    assert.deepEqual([...markup.matchAll(/data-from="(\d+)" data-to="(\d+)".*?<rect data-line="([^"]+)"/gs)].map(match => match.slice(1)), [
        ['200', '4000', 'persistent'], ['400', '900', 'early'], ['1800', '2200', 'later'],
    ]);
    dialog.tagMediaTime({ target: { tagName: 'VIDEO', currentTime: 2, paused: true } });
    assert.deepEqual(Array.from(dialog.tagMediaActiveLines), ['persistent', 'later']);
    dialog.tagMediaTime({ target: { tagName: 'VIDEO', currentTime: 5, paused: true } });
    assert.deepEqual(Array.from(dialog.tagMediaActiveLines), []);
    assert.match(textHtml(dialog), /data-line="early" data-tag-act="seek" data-time="650"/);
    assert.match(textHtml(dialog), /data-line="later" data-tag-act="seek" data-time="2000"/);
    dialog.tagMediaText['1'].readings.pop();
    assert.match(textHtml(dialog), /data-line="persistent" data-tag-act="seek" data-time="450"/);
});

test('a picture lists a repeated line once and lights every box it was read in', async () => {
    const { context, dialog, requests, open } = dialogWith([{ tweet_id: '1', media: [photo('a')] }]);
    open('1');
    requests[0].answer({
        parts: [{ media_key: 'a', part: 'image' }],
        readings: [{ media_key: 'a', part: 'image', width: 100, height: 100, lines: [line('SALE'), line('Shoes'), line('sale')] }],
    });
    await settle();
    const markup = textHtml(dialog);
    assert.deepEqual([...markup.matchAll(/data-line="([^"]*)">\s*<span class="nook-td-line-text">([^<]*)</g)].map(match => [match[2], match[1]]),
        [['SALE', 'sale'], ['Shoes', 'shoes']]);
    const stage = parseFakeHTML(`<div class="nook-td-stage">${dialog.tagMediaStageHtml()}</div>`)[0];
    const boxes = stage.querySelectorAll('rect[data-line]');
    assert.deepEqual(boxes.map(box => box.dataset.line), ['sale', 'shoes', 'sale']);
    context.document.querySelectorAll = selector => (selector === '.nook-td-stage rect[data-line]' ? boxes : []);
    const lit = () => boxes.map(box => box.classList.contains('is-hot'));
    const [row] = parseFakeHTML(markup).flatMap(node => node.querySelectorAll?.('li[data-line="sale"]') || []);
    dialog.tagMediaHover({ target: row.querySelector('.nook-td-line-text') });
    assert.deepEqual(lit(), [true, false, true], 'both boxes with the line under the pointer');
    dialog.tagMediaHover(null);
    assert.deepEqual(lit(), [false, false, false], 'none once the pointer leaves the list');
    assert.doesNotMatch(markup, /is-on|data-tag-act="seek"/, 'a picture has no times');
});

test('a quoted post without media shows no text section', () => {
    const { dialog, open } = dialogWith([{ tweet_id: '1', media: [photo('a')], quoted_tweet: { tweet_id: '2', text: 'words' } }]);
    open('1');
    dialog.tagMediaPick(1);
    assert.equal(textHtml(dialog), '');
});

test('a captioned video with OCR shows tabs, seeks cues, toggles repeats, and copies the active tab', async () => {
    const { context, dialog, requests, open } = dialogWith([{
        tweet_id: '1',
        media: [{ ...video('v'), captions: [{ language: 'en', auto: true }] }],
    }]);
    const copied = [];
    context.navigator = { clipboard: { writeText: async text => { copied.push(text); } } };
    open('1');
    assert.deepEqual(requests.map(r => r.url).sort(), ['/api/v1/tweets/1/captions', '/api/v1/tweets/1/ocr']);
    requests.find(r => r.url.endsWith('/captions')).answer({
        tracks: [{
            media_key: 'v', index: 0, language: 'en', auto: true,
            cues: [
                { start_ms: 0, end_ms: 2500, text: 'Welcome back everyone' },
                { start_ms: 2500, end_ms: 5000, text: 'Let us look at the chart' },
            ],
        }],
    });
    requests.find(r => r.url.endsWith('/ocr')).answer({
        parts: [{ media_key: 'v', part: 'frames' }],
        readings: [{
            media_key: 'v', part: 'frames', time_ms: 1000,
            lines: [
                { ...line('LOWER THIRD'), span: [500, 3000] },
                { ...line('Welcome back everyone'), span: [0, 2000], repeats_caption: true },
                { ...line('Look at the chart'), span: [2500, 4500], repeats_caption: true },
            ],
        }],
    });
    await settle();

    // Captions is the default tab; stage OCR boxes stay hidden until On-screen is active.
    assert.equal(dialog.tagMediaActiveTab(), 'captions');
    assert.equal(dialog.tagMediaBoxesVisible(), false);
    const ccHtml = textHtml(dialog);
    assert.match(ccHtml, /role="tablist"/);
    assert.match(ccHtml, /id="nook-td-tab-captions"[^>]*aria-selected="true"/);
    assert.match(ccHtml, /id="nook-td-tab-ocr"[^>]*aria-selected="false"/);
    assert.match(ccHtml, /English · Auto-generated/);
    assert.match(ccHtml, /<li class="nook-td-line is-seek" data-tag-act="seek-cc" data-time="50" data-from="0"/);
    assert.doesNotMatch(ccHtml, /data-tag-act="boxes"/, 'Boxes tool is only shown on the On-screen tab');

    // Clicking a cue seeks slightly inside it and highlights the row immediately.
    const seeks = [];
    const player = {
        paused: false, preload: 'none',
        pause() { this.paused = true; },
        set currentTime(seconds) { seeks.push(seconds); },
    };
    const findElement = context.document.querySelector;
    context.document.querySelector = selector => (
        selector === '.nook-td-stage video.nook-td-picture' ? player : findElement.call(context.document, selector));
    const cueRow = { tagName: 'LI', dataset: { tagAct: 'seek-cc', time: '50' } };
    dialog.tagMediaClick({ target: { closest: () => cueRow } });
    assert.deepEqual(seeks, [0.05]);
    assert.match(textHtml(dialog), /<li class="nook-td-line is-seek is-on" data-tag-act="seek-cc" data-time="50" data-from="0"/);

    // Drag-selecting text on a cue row does not seek.
    const origSel = context.window.getSelection;
    context.window.getSelection = () => ({ isCollapsed: false });
    dialog.tagMediaClick({ target: { closest: () => cueRow } });
    assert.equal(seeks.length, 1);
    context.window.getSelection = origSel;

    // Copy on Captions copies all cues and sets confirmation state.
    dialog.tagMediaClick({ target: { closest: () => ({ tagName: 'BUTTON', dataset: { tagAct: 'copy', source: 'captions' } }) } });
    await settle();
    assert.deepEqual(copied, ['Welcome back everyone\nLet us look at the chart']);
    assert.equal(dialog.tagMediaCopied, true);

    // Keyboard arrow inside tablist switches tabs; stage keydown ignores tablist arrows and T on Captions.
    assert.equal(dialog.tagMediaKeydown({ key: 't', target: { closest: () => null } }), false);
    assert.equal(dialog.tagMediaKeydown({ key: 'ArrowRight', target: { closest: s => (s.includes('tablist') ? {} : null) } }), false);
    dialog.tagMediaTextKeydown({
        key: 'ArrowRight',
        target: { closest: s => (s === '[role="tab"]' ? { dataset: { tab: 'captions' } } : null) },
        preventDefault() {},
        stopPropagation() {},
    });
    assert.equal(dialog.tagMediaActiveTab(), 'ocr');
    assert.equal(dialog.tagMediaCopied, false, 'switching tabs clears the Copied badge');
    assert.equal(dialog.tagMediaBoxesVisible(), true);

    // On-screen shows the repeat summary subnote and toggles repeated lines cleanly.
    const ocrHtml = textHtml(dialog);
    assert.match(ocrHtml, /2 lines repeated in captions hidden/);
    assert.match(ocrHtml, /data-tag-act="all">Show all</);
    assert.match(ocrHtml, /data-tag-act="boxes"/);
    assert.match(ocrHtml, /LOWER THIRD/);
    assert.doesNotMatch(ocrHtml, /Look at the chart/);

    dialog.tagMediaClick({ target: { closest: () => ({ tagName: 'BUTTON', dataset: { tagAct: 'all' } }) } });
    const allHtml = textHtml(dialog);
    assert.match(allHtml, /Showing 2 lines repeated in captions/);
    assert.match(allHtml, /data-tag-act="all">Hide repeats</);
    assert.match(allHtml, /is-repeat[^>]*data-line="look at the chart"/);

    dialog.tagMediaClick({ target: { closest: () => ({ tagName: 'BUTTON', dataset: { tagAct: 'copy', source: 'ocr' } }) } });
    await settle();
    assert.equal(copied[1], 'LOWER THIRD\nWelcome back everyone\nLook at the chart');
});

test('alt text hides an empty On-screen tab, shows tabs when OCR has lines, and thumbs carry CC/ALT badges', async () => {
    const { dialog, requests, open } = dialogWith([{
        tweet_id: '1',
        media: [
            { ...photo('a'), alt_text: 'A golden retriever on a beach' },
            { ...photo('b'), alt_text: 'Cafe menu board' },
            { ...video('v'), captions: [{ language: 'en', auto: false }] },
        ],
    }]);
    open('1');
    requests.find(r => r.url.endsWith('/captions')).answer({
        tracks: [{ media_key: 'v', index: 0, language: 'en', auto: false, cues: [{ start_ms: 0, end_ms: 1000, text: 'Hi' }] }],
    });
    requests.find(r => r.url.endsWith('/ocr')).answer({
        parts: [
            { media_key: 'a', part: 'image' },
            { media_key: 'b', part: 'image' },
            { media_key: 'v', part: 'frames' },
        ],
        readings: [
            { media_key: 'b', part: 'image', lines: [line('Espresso'), line('Latte')] },
            { media_key: 'v', part: 'frames', time_ms: 0, lines: [{ ...line('Hi'), span: [0, 1000], repeats_caption: true }] },
        ],
    });
    await settle();

    // Photo A: Alt text only (0 OCR lines) -> single-source heading, no tab bar.
    const aHtml = textHtml(dialog);
    assert.doesNotMatch(aHtml, /role="tablist"/);
    assert.match(aHtml, /<h3 id="nook-td-text-heading">Alt text<\/h3>/);
    assert.match(aHtml, /A golden retriever on a beach/);

    // Thumbnail strip carries ALT and CC badges alongside OCR line counts.
    const strip = dialog.tagMediaStripHtml();
    assert.match(strip, /data-index="0"[^>]*aria-label="image 1, has alt text"[\s\S]*?<span class="nook-td-thumb-meta is-top"[^>]*>ALT<\/span>/);
    assert.match(strip, /data-index="1"[^>]*aria-label="image 2, has alt text, 2 lines of text"/);
    assert.match(strip, /data-index="2"[^>]*aria-label="video 3, has captions"[\s\S]*?<span class="nook-td-thumb-meta"[^>]*>CC<\/span>/);

    // Photo B: Alt text + 2 OCR lines -> tabbed, defaulting to Alt text.
    dialog.tagMediaPick(1);
    assert.equal(dialog.tagMediaActiveTab(), 'alt');
    assert.match(textHtml(dialog), /role="tablist"/);
    assert.match(textHtml(dialog), /id="nook-td-tab-ocr"/);

    // Video V: all OCR lines repeat captions, so On-screen tab still appears for Show all.
    dialog.tagMediaSwitchTab('ocr');
    dialog.tagShowAll = true;
    dialog.tagMediaPick(2);
    assert.equal(dialog.tagMediaTab, null, 'switching items resets the selected tab');
    assert.equal(dialog.tagShowAll, false, 'switching items resets Show all');
    assert.equal(dialog.tagMediaActiveTab(), 'captions');
    assert.deepEqual(Array.from(dialog.tagMediaTabs(), t => t.id), ['captions', 'ocr']);
});

test('multiple caption tracks use the shared dropdown', async () => {
    const { dialog, requests, open } = dialogWith([{
        tweet_id: '1',
        media: [{ ...video('v'), captions: [{ language: 'en', auto: true }, { language: 'es', auto: false }] }],
    }]);
    open('1');
    requests.find(r => r.url.endsWith('/captions')).answer({
        tracks: [
            { media_key: 'v', index: 0, language: 'en', auto: true, cues: [{ start_ms: 0, end_ms: 1000, text: 'Hello' }] },
            { media_key: 'v', index: 1, language: 'es', auto: false, cues: [{ start_ms: 0, end_ms: 1000, text: 'Hola' }] },
        ],
    });
    requests.find(r => r.url.endsWith('/ocr')).answer({ parts: [{ media_key: 'v', part: 'frames' }], readings: [{ media_key: 'v', part: 'frames', time_ms: 0, lines: [line('Sign')] }] });
    await settle();

    assert.match(textHtml(dialog), /Hello/);
    assert.deepEqual(Array.from(dialog.tagCaptionTrackOptions(), option => ({ ...option })), [
        { value: 0, label: 'English · Auto-generated' }, { value: 1, label: 'Spanish' },
    ]);
    // The dropdown is a component of its own beside the list, so it keeps focus and its keys.
    const page = pageHtml();
    assert.match(page, /x-if="tagCaptionTrackOptions\(\)\.length > 1"[\s\S]{0,400}x-data="nookSelect\(\{ label: 'Caption track'/);
    assert.equal(dialog.tagMediaKeydown({ key: 'ArrowRight', target: { closest: s => (s.includes('.nook-select') ? {} : null) } }), false);

    dialog.tagCaptionPickTrack(1);
    assert.match(textHtml(dialog), /Hola/);
    assert.equal(dialog.tagCaptionTrack().language, 'es');

    dialog.tagMediaSwitchTab('ocr');
    assert.equal(dialog.tagCaptionTrackOptions().length, 0, 'the dropdown belongs to the Captions tab');
});

test('playback marks the spoken caption without rendering the transcript again', async () => {
    const { context, dialog, requests, open } = dialogWith([{
        tweet_id: '1',
        media: [{ ...video('v'), captions: [{ language: 'en', auto: false }] }],
    }]);
    open('1');
    requests.find(r => r.url.endsWith('/captions')).answer({
        tracks: [{ media_key: 'v', index: 0, language: 'en', auto: false, cues: [
            { start_ms: 1000, end_ms: 2000, text: 'One' }, { start_ms: 2000, end_ms: 3000, text: 'Two' },
        ] }],
    });
    await settle();
    const rows = parseFakeHTML(`<div>${textHtml(dialog)}</div>`)[0].querySelectorAll('.nook-td-line');
    context.document.querySelectorAll = selector => (selector === '.nook-td-text .nook-td-line[data-from]' ? rows : []);
    const marked = () => rows.filter(row => row.classList.contains('is-on')).map(row => row.querySelector('.nook-td-line-text').textContent);
    // Alpine renders markup again when state it read is written, so playback writes none.
    const written = [];
    const watched = new Proxy(dialog, { set(target, key, value) { written.push(key); return Reflect.set(target, key, value); } });

    for (const [time, spoken] of [[0.5, []], [1.2, ['One']], [1.6, ['One']], [2.4, ['Two']], [5, []]]) {
        watched.tagMediaTime({ target: { tagName: 'VIDEO', currentTime: time, paused: false } });
        assert.deepEqual(marked(), spoken);
    }
    assert.deepEqual(written, []);
});

run();
