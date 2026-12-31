'use strict';

// Post details: where the popover goes and what its arrow points at, which clicks close it, the
// way into the quoted post and back, the text read from the post's media, and what it marks on
// the post beside it. Layout, playback and box placement need a browser.

const assert = require('node:assert/strict');
const { appScripts, pageHtml } = require('./page_scripts.cjs');
const {
    FakeElement,
    browserContext,
    feedListApp,
    loadScripts,
    mountTagDialog,
    parseFakeHTML,
    test,
    run,
} = require('./web_harness.cjs');

const photo = key => ({ media_key: key, type: 'photo', download: { path: `/media/${key}.jpg` } });
const video = key => ({ media_key: key, type: 'video', download: { path: `/media/${key}.mp4` }, duration_millis: 9000 });
const line = (text, score = 0.99) => ({ text, score, box: [[0, 0], [80, 0], [80, 10], [0, 10]] });
// Puts lines on screen for this long: every line read from a video says when it is.
const during = (from, to) => entry => ({ ...entry, span: [from, to] });
const author = { id: '42', display_name: 'Example', username: 'example' };

// The dialog over a feed that shows `tweets`. `open` opens it from a post's menu button, and
// `openText` goes on to its Text tab.
function dialogWith(tweets) {
    const context = browserContext();
    const requests = [];
    context.fetch = url => new Promise(resolve => {
        if (/\/(history|notes)$/.test(url)) return; // test_web_post_history.cjs has these
        requests.push({ url, answer: (body, ok = true) => resolve({ ok, status: ok ? 200 : 500, json: async () => body }) });
    });
    const { app, list } = feedListApp(context);
    app.tweets = tweets.map(tweet => ({ author, created_at: '2026-12-01T10:00:00Z', text: '', ...tweet }));
    app.renderFeedList(app.tweets);
    const { createElement } = context.document;
    context.document.createElement = tag => {
        if (tag !== 'template') return createElement.call(context.document, tag);
        const template = new FakeElement(tag);
        template.content = template;
        return template;
    };
    context.document.querySelectorAll = selector => list.querySelectorAll(selector);
    const popover = new FakeElement('div');
    app.$refs.tagPopover = popover;
    const dialog = mountTagDialog(context, app);
    const card = id => list.children.find(element => element.dataset.tweetId === id);
    const open = id => app.openTagModal(id, app.tweets.find(tweet => tweet.tweet_id === id)?.tags, card(id)?.querySelector('[data-action="menu"]'));
    const openText = id => {
        open(id);
        dialog.showPostTab('text');
    };
    return { context, app, dialog, list, popover, requests, open, openText, card };
}

const textHtml = dialog => dialog.tagMediaListHtml();
const sourceNames = dialog => Array.from(dialog.tagMediaSources(), ([, label]) => label);
const clickOn = (dialog, target, { fromInside = false, detail = 1 } = {}) => {
    const event = { target, detail, stopped: false, prevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; } };
    dialog.tagOutsideClick(event, fromInside);
    return { open: dialog.tagModalOpen, swallowed: event.stopped && event.prevented };
};
const lineTexts = markup => [...markup.matchAll(/<span class="nook-td-line-text">([^<]*)</g)].map(match => match[1]);
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const itemKeys = dialog => Array.from(dialog.tagMediaItems, item => item.m.media_key);
const rect = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });

function placement() {
    return loadScripts(browserContext(), appScripts(), '({ placeTagPopover, tagPopoverArrow })');
}

test('the popover goes beside the column with room for it, else hangs from its button', () => {
    const { placeTagPopover } = placement();
    const place = (width, height, column, anchor) => ({ ...placeTagPopover({ width, height, column: rect(...column), anchor: rect(...anchor) }) });
    // Its top edge is 28 pixels over the middle of the button.
    assert.deepEqual(place(1440, 900, [420, 0, 1020, 6000], [970, 200, 1006, 236]),
        { side: 'right', left: 1030, top: 190, width: 360, height: 480 });
    assert.deepEqual(place(1280, 800, [340, 0, 940, 6000], [890, 200, 926, 236]),
        { side: 'right', left: 950, top: 190, width: 318, height: 480 }, 'narrower where there is a little less room');
    assert.deepEqual(place(1440, 900, [720, 0, 1320, 900], [1270, 80, 1306, 116]),
        { side: 'left', left: 350, top: 70, width: 360, height: 480 }, 'an open conversation has the feed to its left');
    assert.deepEqual(place(1440, 900, [420, 0, 1020, 6000], [970, 860, 1006, 896]),
        { side: 'right', left: 1030, top: 408, width: 360, height: 480 }, 'no lower than the window');
    assert.deepEqual(place(856, 800, [128, 0, 728, 6000], [690, 100, 726, 136]),
        { side: 'below', left: 376, top: 146, width: 360, height: 480 });
    assert.deepEqual(place(856, 800, [128, 0, 728, 6000], [690, 700, 726, 736]),
        { side: 'above', left: 376, top: 210, width: 360, height: 480 });
    assert.deepEqual(place(599, 800, [0, 0, 599, 6000], [550, 100, 586, 136]), { side: 'sheet' });
});

test('the popover stays in the window wherever its button is', () => {
    const { placeTagPopover } = placement();
    for (const width of [600, 856, 1100, 1280, 1920]) {
        const left = (width - 600) / 2;
        for (const height of [420, 700, 1100]) {
            for (const top of [-2000, -10, 40, height / 2, height - 20, height + 3000]) {
                const box = placeTagPopover({ width, height, column: rect(left, -5000, left + 600, 9000), anchor: rect(left + 550, top, left + 586, top + 36) });
                const at = `${width} x ${height}, button at ${top}: ${JSON.stringify(box)}`;
                assert.ok(box.left >= 12 && box.left + box.width <= width - 12, at);
                assert.ok(box.top >= 12 && box.top + box.height <= height - 12, at);
                assert.ok(box.height >= 280, at);
            }
        }
    }
});

test('the arrow follows the post, and goes when the post is no longer alongside', () => {
    const { tagPopoverArrow } = placement();
    const box = { side: 'right', left: 1030, top: 190, width: 360, height: 480 };
    const scrolled = by => tagPopoverArrow(box, rect(970, 200 - by, 1006, 236 - by), rect(420, 188 - by, 1020, 700 - by));
    assert.equal(scrolled(0), 28, 'level with the button');
    assert.equal(scrolled(-100), 128);
    assert.equal(scrolled(400), 28, 'the button has gone off the top, but the post is still beside it');
    assert.equal(scrolled(600), null);
    assert.equal(scrolled(-600), null, 'below the popover');
    assert.equal(tagPopoverArrow({ ...box, side: 'below', left: 376 }, rect(680, 100, 716, 136), rect(680, 100, 716, 136)), 322);
});

test('a click elsewhere closes the popover without reaching the post under it', () => {
    const { dialog, open, card } = dialogWith([{ tweet_id: '1', text: 'this one', media: [video('v')] }, { tweet_id: '2', text: 'another' }]);
    const click = target => clickOn(dialog, target);
    assert.deepEqual(click(card('2')), { open: false, swallowed: false }, 'a closed popover leaves clicks alone');
    open('1');
    const [layer] = parseFakeHTML('<div class="nook-td-layer"><p>inside</p></div>');
    assert.deepEqual(click(layer.children[0]), { open: true, swallowed: false });
    assert.deepEqual(click(card('1').querySelector('.media-video-player')), { open: true, swallowed: false }, 'its post\'s video plays');
    assert.deepEqual(click(card('2')), { open: false, swallowed: true });
    open('1');
    assert.deepEqual(click(card('2').querySelector('[data-action="menu"]')), { open: false, swallowed: false }, 'a control still does its work');
    assert.equal(dialog.tagModalLeaving, true);
    open('2');
    assert.equal(dialog.tagModalLeaving, false, 'which may be to open another post before this one has faded');

    open('1');
    dialog.startEditingTags('description');
    assert.deepEqual(click(card('2')), { open: false, swallowed: true }, 'nothing is lost by closing an untouched editor');
    open('1');
    dialog.startEditingTags('description');
    dialog.editableDescription = 'half-written';
    assert.deepEqual(click(card('2')), { open: true, swallowed: true });
    assert.match(dialog.tagError, /go back to discard/, 'it says why it stays');
    dialog.tagError = '';
    assert.deepEqual(click(card('2').querySelector('[data-action="menu"]')), { open: true, swallowed: true }, 'nor does a control act behind it');
    dialog.tagError = '';
    open('2');
    assert.equal(dialog.tagModalTweetId, '1', 'nor can another post take its place');
    assert.equal(dialog.editableDescription, 'half-written');
    assert.match(dialog.tagError, /go back to discard/);
    dialog.cancelEditingTags();
    open('2');
    assert.equal(dialog.tagModalTweetId, '2');
});

test('a click that began inside, or that is the rest of the one that opened it, closes nothing', () => {
    const { context, dialog, open, card } = dialogWith([{ tweet_id: '1', text: 'this one' }, { tweet_id: '2', text: 'another' }]);
    let now = 5000;
    context.Date.now = () => now;
    open('1');
    assert.deepEqual(clickOn(dialog, card('2'), { fromInside: true }), { open: true, swallowed: true }, 'text selected past the edge');
    now += 200;
    assert.deepEqual(clickOn(dialog, card('1').querySelector('[data-action="menu"]'), { detail: 2 }), { open: true, swallowed: true });
    now += 600;
    assert.deepEqual(clickOn(dialog, card('2'), { detail: 2 }), { open: false, swallowed: true }, 'a double-click later on is meant');
});

test('clicking one of the post\'s pictures reads that one while Text is open', () => {
    const { dialog, open, openText, card } = dialogWith([{ tweet_id: '1', media: [photo('a'), photo('b'), photo('c')] }, { tweet_id: '2', media: [photo('d')] }]);
    const picture = (id, index) => card(id).querySelectorAll('.media-photo')[index].querySelector('img');
    openText('1');
    assert.deepEqual(clickOn(dialog, picture('1', 2)), { open: true, swallowed: true });
    assert.equal(dialog.tagMediaIndex, 2);
    dialog.showPostTab('details');
    assert.equal(clickOn(dialog, picture('1', 1)).open, false, 'the other tabs have nothing to choose');
    open('1');
    dialog.showPostTab('text');
    assert.equal(clickOn(dialog, picture('2', 0)).open, false, 'nor is another post\'s picture one of them');
    openText('2');
    assert.equal(clickOn(dialog, picture('2', 0)).open, false, 'nor is there a choice with one');
});

test('scrolling its post out of sight closes the popover, but never an editor', () => {
    const { context, dialog, open, card } = dialogWith([{ tweet_id: '1', text: 'one' }]);
    context.window.innerHeight = 900;
    context.document.documentElement.clientWidth = 1440;
    const button = card('1').querySelector('[data-action="menu"]');
    const { closest } = button;
    const column = Object.assign(new FakeElement('div'), { rect: rect(420, 0, 1020, 6000) });
    button.closest = selector => (selector.includes('.app-column') ? column : closest.call(button, selector));
    const at = top => {
        card('1').rect = rect(420, top, 1020, top + 300);
        button.rect = rect(970, top + 12, 1006, top + 48);
    };
    const scrollTo = top => {
        at(top);
        dialog.tagPostMoved();
        return dialog.tagModalOpen;
    };
    at(200);
    open('1');
    assert.equal(dialog.tagPopoverSide, 'right');
    assert.deepEqual([scrollTo(-200), scrollTo(880)], [true, true], 'some of it is still there');
    assert.equal(scrollTo(-260), false, 'what is left is behind the bar over the feed');
    at(200);
    open('1');
    assert.equal(scrollTo(901), false);
    at(200);
    open('1');
    dialog.startEditingTags('desc');
    assert.equal(scrollTo(-900), true);
});

test('the wheel over the popover scrolls what is in it, never the feed', () => {
    const { context, dialog, popover } = dialogWith([{ tweet_id: '1', text: 'one' }]);
    context.getComputedStyle = element => ({ overflowY: element.overflowY || 'visible' });
    const page = { scrollHeight: 900, clientHeight: 400, overflowY: 'auto', parentElement: popover };
    const wheel = (target, given = {}) => {
        const event = { target, deltaX: 0, deltaY: 40, prevented: false, preventDefault() { this.prevented = true; }, ...given };
        dialog.tagPopoverWheel(event);
        return event.prevented;
    };
    assert.equal(wheel({ scrollHeight: 20, clientHeight: 20, parentElement: page }), false);
    page.scrollHeight = 400;
    assert.equal(wheel({ scrollHeight: 20, clientHeight: 20, parentElement: page }), true);
    assert.equal(wheel(popover), true, 'nor does its title');
    assert.equal(wheel(popover, { deltaX: 60 }), false, 'thumbnails scroll sideways');
});

test('Escape leaves the editor before the popover, and keeps what was typed', () => {
    const { dialog, open } = dialogWith([{ tweet_id: '1', text: 'one' }]);
    const escape = () => {
        dialog.tagDialogKeydown({ key: 'Escape', target: null, preventDefault() {} });
        return [dialog.tagModalOpen, dialog.isEditingTags];
    };
    open('1');
    dialog.startEditingTags('desc');
    assert.deepEqual(escape(), [true, false]);
    assert.deepEqual(escape(), [false, false]);
    open('1');
    dialog.startEditingTags('desc');
    dialog.editableDescription = 'half-written';
    assert.deepEqual(escape(), [true, true]);
    assert.equal(dialog.editableDescription, 'half-written');
    assert.match(dialog.tagError, /go back to discard/);
});

test('the quoted post opens in place, with its own tags and text, and leads back', () => {
    const { dialog, requests, open } = dialogWith([
        { tweet_id: '1', text: 'mine', media: [photo('a')], tags: { tags: ['Outer'] },
            quoted_tweet: { tweet_id: '2', text: 'theirs', author, media: [photo('b'), photo('c')], tags: { tags: ['One', 'Two'], description: 'Inner' } } },
        { tweet_id: '3', text: 'another' },
    ]);
    open('1');
    assert.deepEqual(itemKeys(dialog), ['a'], 'its own media only');
    assert.deepEqual(requests.map(request => request.url), ['/api/v1/tweets/1/ocr']);

    dialog.openTagQuote();
    assert.equal(dialog.tagModalDepth, 1);
    assert.equal(dialog.tagModalTweetId, '2');
    assert.equal(dialog.tagModalTweet().text, 'theirs');
    assert.deepEqual([Array.from(dialog.tagModalData.tags), dialog.tagModalData.description], [['One', 'Two'], 'Inner']);
    assert.deepEqual(itemKeys(dialog), ['b', 'c']);
    assert.equal(requests.at(-1).url, '/api/v1/tweets/2/ocr');

    dialog.closeTagQuote();
    assert.equal(dialog.tagModalDepth, 0);
    assert.equal(dialog.tagModalTweetId, '1');
    assert.deepEqual(Array.from(dialog.tagModalData.tags), ['Outer']);
    assert.deepEqual(itemKeys(dialog), ['a']);
    dialog.closeTagQuote();
    assert.equal(dialog.tagModalTweetId, '1', 'there is nowhere further back');

    dialog.openTagQuote();
    open('3');
    assert.equal(dialog.tagModalDepth, 0, 'another post starts afresh');
});

test('the arrow moves to the quoted post when it opens', () => {
    const { context, dialog, popover, open, card } = dialogWith([{ tweet_id: '1', media: [photo('a')], quoted_tweet: { tweet_id: '2', text: 'theirs', author } }]);
    context.window.innerHeight = 900;
    context.document.documentElement.clientWidth = 1440;
    const button = card('1').querySelector('[data-action="menu"]');
    button.rect = rect(970, 200, 1006, 236);
    card('1').rect = rect(420, 188, 1020, 700);
    card('1').querySelector('.quote-card').rect = rect(480, 500, 1004, 600);
    const { closest } = button;
    const column = Object.assign(new FakeElement('div'), { rect: rect(420, 0, 1020, 6000) });
    button.closest = selector => (selector.includes('.app-column') ? column : closest.call(button, selector));
    open('1');
    const arrow = () => popover.style.getPropertyValue('--td-arrow');
    assert.equal(popover.style.top, '190px');
    assert.equal(arrow(), '28px');
    dialog.openTagQuote();
    assert.equal(arrow(), '360px', 'the middle of its card, 550, from the popover\'s top');
    assert.equal(popover.style.top, '190px', 'and the popover stays where it was');
    dialog.closeTagQuote();
    assert.equal(arrow(), '28px');
});

test('the Text tab is there for a post with media, and the arrow keys go through it', () => {
    const { dialog, open } = dialogWith([
        { tweet_id: '1', text: 'words', quoted_tweet: { tweet_id: '2', author, media: [photo('a')] } }, { tweet_id: '3', media: [video('v')] },
    ]);
    const tabs = () => Array.from(dialog.postTabs(), ([, label]) => label);
    const press = key => { dialog.postTabKeydown({ key, preventDefault() {} }); return dialog.postTab; };
    open('1');
    assert.deepEqual(tabs(), ['Details', 'History']);
    assert.equal(press('ArrowRight'), 'history');
    open('3');
    assert.deepEqual(tabs(), ['Details', 'Text', 'History']);
    assert.deepEqual(['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft'].map(press), ['text', 'history', 'details', 'history', 'text']);
    open('1');
    assert.equal(dialog.postTab, 'details', 'every post opens on Details');
    dialog.openTagQuote();
    assert.deepEqual(tabs(), ['Details', 'Text', 'History']);
});

test('text loads for the post, and says how far reading it got', async () => {
    const { dialog, requests, open } = dialogWith([
        { tweet_id: '1', media: [photo('a'), photo('b'), photo('c')] }, { tweet_id: '2', media: [photo('d')] }, { tweet_id: '3', text: 'no media' },
    ]);
    open('1');
    const states = () => Array.from(dialog.tagMediaItems, item => dialog.tagMediaState(item));
    assert.deepEqual(states(), ['loading', 'loading', 'loading']);
    requests[0].answer({ parts: [{ media_key: 'a', part: 'image' }, { media_key: 'b', part: 'image', error: 'unreadable' }],
        readings: [{ media_key: 'a', part: 'image', lines: [line('Hello'), line('World')] }] });
    await settle();
    assert.deepEqual(states(), ['read', 'error', 'unread']);
    assert.equal(dialog.tagMediaLineCount(dialog.tagMediaItems[0]), 2);
    open('2');
    requests[1].answer(null, false);
    await settle();
    assert.deepEqual(states(), ['failed']);
    open('3');
    assert.equal(requests.length, 2, 'a post with no media asks for no text');
});

test('several pictures have thumbnails to choose from, and one has none', () => {
    const labels = markup => [...markup.matchAll(/data-index="(\d)" aria-pressed="(\w+)" aria-label="([^"]*)"/g)].map(match => match.slice(1).join(' '));
    const { dialog, open } = dialogWith([
        { tweet_id: '1', media: [photo('a'), video('b')] }, { tweet_id: '2', media: [photo('c')] },
    ]);
    open('1');
    assert.deepEqual(labels(dialog.tagMediaStripHtml()), ['0 true image 1', '1 false video 2']);
    dialog.tagMediaPick(1);
    assert.deepEqual(labels(dialog.tagMediaStripHtml()), ['0 false image 1', '1 true video 2']);
    dialog.tagMediaPick(2);
    assert.equal(dialog.tagMediaIndex, 1, 'there is no third');
    open('2');
    assert.equal(dialog.tagMediaStripHtml(), '');
});

test('the picture chosen is ringed on the post and scrolled to, only while there is a choice', () => {
    const { dialog, open, openText, card } = dialogWith([
        { tweet_id: '1', media: [photo('a'), photo('b'), photo('c')] }, { tweet_id: '2', media: [photo('d')] },
    ]);
    const tiles = id => card(id).querySelectorAll('.media-photo');
    const ringed = id => tiles(id).map(tile => tile.classList.contains('is-details-shown'));
    const track = card('1').querySelector('.media-carousel-track');
    track.rect = rect(480, 0, 1000, 350);
    tiles('1')[2].rect = rect(1300, 0, 1700, 350);
    open('1');
    assert.deepEqual(ringed('1'), [false, false, false], 'nothing is marked until its text is shown');
    dialog.showPostTab('text');
    assert.deepEqual(ringed('1'), [true, false, false]);
    assert.equal(track.scrollLeft, 0, 'opening moves nothing');
    dialog.tagMediaPick(2);
    assert.deepEqual(ringed('1'), [false, false, true]);
    assert.equal(track.scrollLeft, 820, 'its left edge comes to the start of the row');
    dialog.showPostTab('history');
    assert.deepEqual(ringed('1'), [false, false, false]);
    dialog.showPostTab('text');
    assert.deepEqual(ringed('1'), [false, false, true], 'the choice is kept');
    openText('2');
    assert.deepEqual([ringed('1'), ringed('2')], [[false, false, false], [false]]);
    openText('1');
    dialog.closeTagModal();
    assert.deepEqual(ringed('1'), [false, false, false]);
});

test('a gallery starts on the first picture that has something to read', async () => {
    const media = [photo('a'), photo('b'), photo('c')];
    const { dialog, requests, open, openText, card } = dialogWith([
        { tweet_id: '1', media }, { tweet_id: '2', media: [photo('d'), { ...photo('e'), alt_text: 'A dog' }] }, { tweet_id: '3', media: [photo('f'), photo('g')] },
    ]);
    const ringed = id => card(id).querySelectorAll('.media-photo').map(tile => tile.classList.contains('is-details-shown'));
    const track = card('1').querySelector('.media-carousel-track');
    track.rect = rect(480, 0, 1000, 350);
    card('1').querySelectorAll('.media-photo')[2].rect = rect(1300, 0, 1700, 350);
    const read = {
        parts: ['a', 'b', 'c'].map(key => ({ media_key: key, part: 'image' })),
        readings: [{ media_key: 'c', part: 'image', width: 100, height: 100, lines: [line('Menu')] }],
    };
    open('1');
    requests.at(-1).answer(read);
    await settle();
    assert.equal(track.scrollLeft, 0, 'the post stays where it was until its text is shown');
    dialog.showPostTab('text');
    assert.deepEqual(ringed('1'), [false, false, true]);
    assert.equal(track.scrollLeft, 820);
    assert.deepEqual(lineTexts(textHtml(dialog)), ['Menu']);

    openText('1');
    dialog.tagMediaPick(0);
    requests.at(-1).answer(read);
    await settle();
    assert.deepEqual(ringed('1'), [true, false, false], 'a choice made while it loads is kept');

    openText('2');
    requests.at(-1).answer({}, false);
    await settle();
    assert.deepEqual(ringed('2'), [false, true], 'alt text counts, whether or not the rest loads');
    openText('3');
    requests.at(-1).answer({ parts: [], readings: [] });
    await settle();
    assert.deepEqual(ringed('3'), [true, false], 'with nothing to read it starts on the first');
});

test('a card the feed redraws is marked again, and its new video is the one that seeks', async () => {
    const { app, dialog, requests, openText, card } = dialogWith([{ tweet_id: '1', media: [video('v'), photo('a')] }, { tweet_id: '2', text: 'other' }]);
    openText('1');
    requests[0].answer({ parts: [{ media_key: 'v', part: 'frames' }],
        readings: [{ media_key: 'v', part: 'frames', time_ms: 2000, width: 100, height: 100, lines: [line('Weather')].map(during(2000, 3000)) }] });
    await settle();
    const marks = () => [card('1').querySelectorAll('.is-details-shown').length, card('1').querySelectorAll('.media-text-match.is-details').length];
    assert.deepEqual(marks(), [1, 1]);
    const old = card('1');
    const fresh = parseFakeHTML(String(app.renderFeedCard(app.tweets[0]))).find(node => node.querySelector);
    old.replaceWith(fresh);
    assert.deepEqual(marks(), [0, 0]);
    const seeks = [];
    const player = card('1').querySelector('video');
    Object.assign(player, { paused: true, preload: 'none' });
    Object.defineProperty(player, 'currentTime', { get: () => 0, set(seconds) { seeks.push(seconds); } });
    dialog.tagMediaSeek(2000);
    assert.deepEqual(seeks, [2]);
    assert.deepEqual(marks(), [1, 1], 'once each, not again for every look at the post');
    dialog.tagMediaHover({ target: { closest: () => null } });
    assert.deepEqual(marks(), [1, 1]);
});

test('a quote shown small has its little picture ringed', () => {
    const { dialog, open, card } = dialogWith([
        { tweet_id: '1', media: [photo('a')], quoted_tweet: { tweet_id: '2', author, media: [photo('b'), photo('c')] } },
    ]);
    const ringed = () => card('1').querySelectorAll('.quote-thumbnail-cell').map(cell => cell.classList.contains('is-details-shown'));
    open('1');
    assert.deepEqual(ringed(), [false, false]);
    dialog.openTagQuote();
    dialog.showPostTab('text');
    dialog.tagMediaPick(1);
    assert.deepEqual(ringed(), [false, true]);
    dialog.closeTagQuote();
    assert.deepEqual(ringed(), [false, false]);
});

test('the post stays up when the feed reloads without it, until another is opened', () => {
    const { app, dialog, open } = dialogWith([{ tweet_id: '1', text: 'still here' }]);
    open('1');
    app.tweets = [{ tweet_id: '2', text: 'another' }];
    assert.equal(dialog.tagModalTweet().text, 'still here');
    app.openTagModal('2');
    assert.equal(dialog.tagModalTweet().text, 'another');
    app.openTagModal('1');
    assert.equal(dialog.tagModalTweet(), null);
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

test('a video lists each line once, with when it first shows, and lights the lines on screen', async () => {
    const { context, dialog, requests, openText, card } = dialogWith([{ tweet_id: '1', media: [video('v')] }]);
    openText('1');
    requests[0].answer({
        parts: [{ media_key: 'v', part: 'poster' }, { media_key: 'v', part: 'frames' }],
        readings: [
            { media_key: 'v', part: 'poster', lines: [line('Poster only')] },
            { media_key: 'v', part: 'frames', time_ms: 0, lines: [line('BREAKING NEWS'), line('Low', 0.5)].map(during(0, 1000)) },
            { media_key: 'v', part: 'frames', time_ms: 2000, lines: [line('Weather'), line(' Breaking news ')].map(during(2000, 3000)) },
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
    assert.deepEqual([sourceNames(dialog), dialog.tagMediaHeading()], [['On-screen'], 'Text in video'], 'with nothing else to read there is no choice');
    assert.deepEqual(rows(first), [
        ['BREAKING NEWS', 'is-on', 'breaking news'], ['Low', 'is-unsure is-on', 'low'], ['Weather', '', 'weather'],
    ]);
    // The whole row and its time button both seek to just after the line first shows.
    assert.deepEqual([...first.matchAll(/<li class="[^"]*is-seek[^"]*"[^>]*data-tag-act="seek" data-time="(\d+)">/g)].map(match => match[1]),
        ['250', '250', '2250']);
    assert.deepEqual([...first.matchAll(/<button[^>]*data-time="(\d+)"[^>]*>([^<]+)</g)].map(match => match.slice(1)),
        [['250', '0:00'], ['250', '0:00'], ['2250', '0:02']]);

    // It's the post's own video that goes there.
    const seeks = [];
    const player = card('1').querySelector('video');
    Object.assign(player, { paused: false, preload: 'none', pause() { this.paused = true; } });
    Object.defineProperty(player, 'currentTime', { get: () => 0, set(seconds) { seeks.push([seconds, this.paused]); } });
    const weatherRow = { tagName: 'LI', dataset: { tagAct: 'seek', time: '2250' } };
    const clickRow = () => dialog.tagMediaClick({ target: { closest: () => weatherRow } });
    clickRow();
    assert.deepEqual(seeks, [[2.25, true]], 'clicking the row text pauses the video at that line');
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

test('lines whose times overlap are boxed and lit together, and a row seeks inside even a single reading', async () => {
    const { dialog, requests, openText, card } = dialogWith([{ tweet_id: '1', media: [video('v')] }]);
    openText('1');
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
    const boxes = card('1').querySelectorAll('.media-text-match.is-details');
    assert.deepEqual(boxes.map(box => [box.dataset.from, box.dataset.to, box.querySelector('rect[data-line]').dataset.line]), [
        ['200', '4000', 'persistent'], ['400', '900', 'early'], ['1800', '2200', 'later'],
    ]);
    const lit = () => [...textHtml(dialog).matchAll(/<li class="[^"]*is-on[^"]*" data-line="([^"]*)"/g)].map(match => match[1]);
    dialog.tagMediaTime({ target: { tagName: 'VIDEO', currentTime: 2, paused: true } });
    assert.deepEqual(lit(), ['persistent', 'later']);
    dialog.tagMediaTime({ target: { tagName: 'VIDEO', currentTime: 5, paused: true } });
    assert.deepEqual(lit(), []);
    const seek = key => textHtml(dialog).match(new RegExp(`data-line="${key}"[^>]*data-tag-act="seek" data-time="(\\d+)"`))[1];
    assert.equal(seek('early'), '650');
    assert.equal(seek('later'), '2000');
    dialog.tagMediaText.data.readings.pop();
    assert.equal(seek('persistent'), '450');
});

test('a picture lists a repeated line once and lights every box it was read in', async () => {
    const { dialog, requests, openText, card } = dialogWith([{ tweet_id: '1', media: [photo('a')] }]);
    openText('1');
    requests[0].answer({
        parts: [{ media_key: 'a', part: 'image' }],
        readings: [{ media_key: 'a', part: 'image', width: 100, height: 100, lines: [line('SALE'), line('Shoes'), line('sale')] }],
    });
    await settle();
    const markup = textHtml(dialog);
    assert.deepEqual([...markup.matchAll(/data-line="([^"]*)">\s*<span class="nook-td-line-text">([^<]*)</g)].map(match => [match[2], match[1]]),
        [['SALE', 'sale'], ['Shoes', 'shoes']]);
    const boxes = card('1').querySelectorAll('.media-text-match.is-details rect[data-line]');
    assert.deepEqual(boxes.map(box => box.dataset.line), ['sale', 'shoes', 'sale']);
    const lit = () => boxes.map(box => box.parentElement.classList.contains('is-hot'));
    const [row] = parseFakeHTML(markup).flatMap(node => node.querySelectorAll?.('li[data-line="sale"]') || []);
    dialog.tagMediaHover({ target: row.querySelector('.nook-td-line-text') });
    assert.deepEqual(lit(), [true, false, true], 'both boxes with the line under the pointer');
    dialog.tagMediaHover(null);
    assert.deepEqual(lit(), [false, false, false], 'none once the pointer leaves the list');
    assert.doesNotMatch(markup, /is-on|data-tag-act="seek"/, 'a picture has no times');
    dialog.closeTagModal();
    assert.equal(card('1').querySelectorAll('.media-text-match').length, 0, 'and the post is left as it was');
});

test('a video that isn\'t on the page shows its times without offering to go there', async () => {
    const { dialog, requests, open } = dialogWith([
        { tweet_id: '1', text: 'quotes a clip', media: [photo('a')], quoted_tweet: { tweet_id: '2', author, media: [video('v')] } },
    ]);
    open('1');
    dialog.openTagQuote();
    dialog.showPostTab('text');
    requests.at(-1).answer({ parts: [{ media_key: 'v', part: 'frames' }], readings: [{ media_key: 'v', part: 'frames', time_ms: 2000, lines: [line('Weather')].map(during(2000, 3000)) }] });
    await settle();
    const markup = textHtml(dialog);
    assert.match(markup, />0:02</);
    assert.doesNotMatch(markup, /data-tag-act="seek"|is-seek/, 'the quote is drawn small, with only a still');
});

// A captioned video, with the caption tracks and the lines read from it answered.
async function captioned({ tracks, lines = [], media = {} }) {
    const setup = dialogWith([{ tweet_id: '1', media: [{ ...video('v'), captions: tracks.map(({ language, auto }) => ({ language, auto })), ...media }] }]);
    setup.openText('1');
    const request = part => setup.requests.find(entry => entry.url === `/api/v1/tweets/1/${part}`);
    request('captions').answer({ tracks: tracks.map((track, index) => ({ media_key: 'v', index, ...track })) });
    request('ocr').answer({ parts: [{ media_key: 'v', part: 'frames' }], readings: [{ media_key: 'v', part: 'frames', time_ms: 1000, lines }] });
    await settle();
    return setup;
}

test('captions and the lines on screen are listed apart, one at a time', async () => {
    const { context, dialog, card } = await captioned({
        tracks: [{ language: 'en', auto: true, cues: [
            { start_ms: 0, end_ms: 2500, text: 'Welcome back everyone' },
            { start_ms: 2500, end_ms: 5000, text: 'Let us look at the chart' },
        ] }],
        lines: [
            { ...line('Weather'), span: [2500, 4000] },
            { ...line('LOWER THIRD'), span: [500, 3000] },
            { ...line('Welcome back everyone'), span: [0, 2000], repeats_caption: true },
            { ...line('Look at the chart'), span: [2500, 4500], repeats_caption: true },
        ],
    });
    assert.deepEqual([sourceNames(dialog), dialog.tagMediaHeading()], [['Captions', 'On-screen'], '']);
    const markup = textHtml(dialog);
    assert.deepEqual(lineTexts(markup), ['Welcome back everyone', 'Let us look at the chart']);
    dialog.tagMediaShow('screen');
    assert.deepEqual(lineTexts(textHtml(dialog)), ['LOWER THIRD', 'Weather'], 'as they come up, without what only repeats the speech');
    dialog.tagMediaShow('captions');

    // Clicking a caption seeks slightly inside it and lights its row at once.
    const seeks = [];
    const player = card('1').querySelector('video');
    Object.assign(player, { paused: false, preload: 'none', pause() { this.paused = true; } });
    Object.defineProperty(player, 'currentTime', { get: () => 0, set(seconds) { seeks.push(seconds); } });
    const [, act, time] = markup.match(/<li class="nook-td-line is-seek" data-tag-act="(\w+)" data-time="(\d+)" data-from="0"/);
    const row = { tagName: 'LI', dataset: { tagAct: act, time } };
    dialog.tagMediaClick({ target: { closest: () => row } });
    assert.deepEqual(seeks, [0.05]);
    assert.match(textHtml(dialog), /<li class="nook-td-line is-seek is-on" data-tag-act="seek" data-time="50" data-from="0"/);

    const getSelection = context.window.getSelection;
    context.window.getSelection = () => ({ isCollapsed: false });
    dialog.tagMediaClick({ target: { closest: () => row } });
    assert.equal(seeks.length, 1, 'selecting some of it to copy doesn\'t');
    context.window.getSelection = getSelection;
});

test('each item offers the texts it has, and the source chosen is kept where there is one', async () => {
    const { dialog, requests, openText } = dialogWith([{
        tweet_id: '1',
        media: [
            { ...photo('a'), alt_text: 'A golden retriever on a beach' },
            { ...photo('b'), alt_text: 'Cafe <menu> board' },
            { ...video('v'), captions: [{ language: 'en', auto: false }], alt_text: 'A talk' },
            photo('c'),
            photo('d'),
        ],
    }]);
    openText('1');
    requests.find(r => r.url.endsWith('/captions')).answer({
        tracks: [{ media_key: 'v', index: 0, language: 'en', auto: false, cues: [{ start_ms: 0, end_ms: 1000, text: 'Hi' }] }],
    });
    requests.find(r => r.url.endsWith('/ocr')).answer({
        parts: ['a', 'b', 'c', 'd'].map(key => ({ media_key: key, part: 'image' })).concat({ media_key: 'v', part: 'frames' }),
        readings: [
            { media_key: 'b', part: 'image', lines: [line('Espresso'), line('Latte')] },
            { media_key: 'd', part: 'image', lines: [line('Exit')] },
            { media_key: 'v', part: 'frames', time_ms: 0, lines: [{ ...line('Hi'), span: [0, 1000], repeats_caption: true }] },
        ],
    });
    await settle();
    const shown = index => {
        dialog.tagMediaPick(index);
        const texts = [...textHtml(dialog).matchAll(/<(?:p|span class="nook-td-line-text")[^>]*>([^<]*)</g)].map(match => match[1]);
        return [sourceNames(dialog).join(', '), dialog.tagMediaHeading(), ...texts];
    };
    assert.deepEqual(shown(0), ['Alt text', 'Alt text', 'A golden retriever on a beach'], 'which says enough when no text was found');
    assert.deepEqual(shown(1), ['Alt text, On-screen', '', 'Cafe &lt;menu&gt; board']);
    dialog.tagMediaShow('screen');
    assert.deepEqual(shown(3), ['On-screen', 'Text in image 4', 'No text found in this image.']);
    assert.deepEqual(shown(4), ['On-screen', 'Text in image 5', 'Exit']);
    assert.deepEqual(shown(2), ['Captions, Alt text', '', 'Hi'], 'the lines on it only repeat what it says');
    assert.deepEqual(shown(1), ['Alt text, On-screen', '', 'Espresso', 'Latte'], 'back where there is some');

    dialog.tagMediaPick(0);
    const strip = dialog.tagMediaStripHtml();
    assert.match(strip, /data-index="0"[^>]*aria-label="image 1, has alt text"[\s\S]*?<span class="nook-td-thumb-meta is-top"[^>]*>ALT<\/span>/);
    assert.match(strip, /data-index="1"[^>]*aria-label="image 2, has alt text, 2 lines of text"/);
    assert.match(strip, /data-index="2"[^>]*aria-label="video 3, has captions, has alt text"[\s\S]*?<span class="nook-td-thumb-meta"[^>]*>CC<\/span>/);

    openText('1');
    dialog.tagMediaPick(1);
    assert.equal(dialog.tagMediaSourceShown(), 'alt', 'reopened, it starts on the first again');
});

test('text that couldn\'t load is still offered, to say so', async () => {
    const answers = async (captionsOk, readOk) => {
        const { dialog, requests, openText } = dialogWith([{ tweet_id: '1', media: [{ ...video('v'), captions: [{ language: 'en' }] }] }]);
        openText('1');
        assert.match(textHtml(dialog), />Loading…</);
        requests.find(r => r.url.endsWith('/captions')).answer({ tracks: [{ media_key: 'v', index: 0, language: 'en', cues: [{ start_ms: 0, end_ms: 1000, text: 'Hi' }] }] }, captionsOk);
        requests.find(r => r.url.endsWith('/ocr')).answer({ parts: [{ media_key: 'v', part: 'frames' }], readings: [{ media_key: 'v', part: 'frames', time_ms: 0, lines: [line('Sign')].map(during(0, 1000)) }] }, readOk);
        await settle();
        return ['captions', 'screen'].map(source => {
            dialog.tagMediaShow(source);
            const markup = textHtml(dialog);
            return markup.match(/<p[^>]*>([^<]*)</)?.[1] ?? lineTexts(markup).join();
        });
    };
    assert.deepEqual(await answers(true, true), ['Hi', 'Sign']);
    assert.deepEqual(await answers(false, true), ['Couldn’t load this video’s captions.', 'Sign']);
    assert.deepEqual(await answers(true, false), ['Hi', 'Couldn’t load the text read from this video.']);
});

test('every line is boxed on the post while On-screen is open, until T or its button hides them', async () => {
    const { context, dialog, requests, openText, card } = dialogWith([{ tweet_id: '1', media: [{ ...photo('a'), alt_text: 'A shop' }, photo('b')] }]);
    openText('1');
    requests[0].answer({
        parts: [{ media_key: 'a', part: 'image' }, { media_key: 'b', part: 'image' }],
        readings: [{ media_key: 'a', part: 'image', width: 100, height: 100, lines: [line('SALE'), line('Shoes')] }],
    });
    await settle();
    const outlined = () => card('1').querySelectorAll('.media-text-match.is-details').map(box => box.classList.contains('is-outlined'));
    const [layer] = parseFakeHTML('<div class="nook-td-layer"><button></button><input></div>');
    context.document.body.closest = () => null;
    const press = (key, target = layer.children[0], given = {}) => {
        const event = { key, target, prevented: false, preventDefault() { this.prevented = true; }, ...given };
        dialog.tagDialogKeydown(event);
        return event.prevented;
    };
    assert.deepEqual(outlined(), [false], 'the alt text is what is listed');
    assert.equal(press('t'), false);
    dialog.tagMediaShow('screen');
    assert.deepEqual(outlined(), [true]);
    assert.equal(press('t'), true);
    assert.deepEqual(outlined(), [false]);
    assert.equal(press('T', context.document.body), true, 'as after a click on the post');
    assert.deepEqual(outlined(), [true]);
    assert.equal(press('t', layer.children[1]), false, 'typing is left alone');
    assert.equal(press('t', layer.children[0], { metaKey: true }), false);
    dialog.tagMediaToggleOutline();
    dialog.tagMediaPick(1);
    assert.equal(dialog.tagMediaOutlinable, false, 'nothing was read from this one');
    dialog.tagMediaPick(0);
    assert.deepEqual(outlined(), [false], 'the choice is kept');
    dialog.showPostTab('details');
    assert.equal(press('t'), false);
});

test('the arrow keys go through the pictures, round from the last to the first', () => {
    const { dialog, openText } = dialogWith([{ tweet_id: '1', media: [photo('a'), photo('b'), photo('c')] }, { tweet_id: '2', media: [photo('d')] }]);
    const [layer] = parseFakeHTML('<div class="nook-td-layer"><button></button><div role="tablist"><button></button></div><div class="nook-picker"><button></button></div></div>');
    const [button, tabs, picker] = layer.children;
    const press = (key, target = button) => {
        dialog.tagDialogKeydown({ key, target, preventDefault() {} });
        return dialog.tagMediaIndex;
    };
    openText('1');
    assert.deepEqual(['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft'].map(key => press(key)), [1, 2, 0, 2]);
    assert.equal(press('ArrowRight', tabs.children[0]), 2, 'the tabs have those keys');
    assert.equal(press('ArrowRight', picker.children[0]), 2);
    dialog.showPostTab('history');
    assert.equal(press('ArrowRight'), 2);
    openText('2');
    assert.equal(press('ArrowRight'), 0);
});

test('the caption language has the shared picker, even alone, and only over the captions', async () => {
    const { dialog } = await captioned({
        tracks: [
            { language: 'en', auto: true, cues: [{ start_ms: 0, end_ms: 1000, text: 'Hello' }] },
            { language: 'es', auto: false, cues: [{ start_ms: 0, end_ms: 1000, text: 'Hola' }] },
        ],
        lines: [{ ...line('Sign'), span: [500, 900] }],
    });
    assert.deepEqual(lineTexts(textHtml(dialog)), ['Hello']);
    assert.deepEqual(Array.from(dialog.tagCaptionTrackOptions(), option => ({ ...option })), [
        { value: 0, label: 'English', detail: 'Auto-generated' }, { value: 1, label: 'Spanish', detail: '' },
    ]);
    // The picker is a component of its own beside the list, so it keeps focus and its keys.
    assert.match(pageHtml(), /x-if="tagCaptionTrackOptions\(\)\.length"[\s\S]{0,400}class="nook-picker is-end" x-data="nookSelect\(\{ label: 'Caption language'/);
    dialog.tagCaptionPickTrack(1);
    assert.deepEqual(lineTexts(textHtml(dialog)), ['Hola']);
    dialog.tagMediaShow('screen');
    assert.equal(dialog.tagCaptionTrackOptions().length, 0);
    const { dialog: lone } = await captioned({ tracks: [{ language: 'en', auto: false, cues: [{ start_ms: 0, end_ms: 1000, text: 'Hello' }] }] });
    assert.deepEqual(Array.from(lone.tagCaptionTrackOptions(), option => option.label), ['English'], 'to say which language it is');
    // The menu's button shows only the label, so two in one language must differ there.
    const cues = [{ start_ms: 0, end_ms: 1000, text: 'Hello' }];
    const { dialog: twice } = await captioned({ tracks: [{ language: 'en', auto: false, cues }, { language: 'en', auto: true, cues }] });
    assert.deepEqual(Array.from(twice.tagCaptionTrackOptions(), ({ label, detail }) => [label, detail]), [['English', ''], ['English (auto)', '']]);
});

// The list as the page has it: rows 50 pixels tall in a page 200 tall, which scrolls.
function shownList(context, dialog) {
    const [holder] = parseFakeHTML(`<div>${textHtml(dialog)}</div>`);
    const rows = holder.querySelectorAll('.nook-td-line');
    const page = {
        clientHeight: 200, scrollHeight: rows.length * 50, scrollTop: 0, moves: [],
        querySelector: () => null,
        querySelectorAll: () => rows,
        getBoundingClientRect: () => rect(0, 100, 360, 300),
        scrollTo({ top, behavior }) {
            this.moves.push([top, behavior]);
            this.scrollTop = top;
        },
    };
    rows.forEach((row, index) => {
        row.getBoundingClientRect = () => rect(0, 100 + index * 50 - page.scrollTop, 360, 150 + index * 50 - page.scrollTop);
    });
    context.document.querySelectorAll = selector => (selector === '.nook-td-text .nook-td-line[data-from]' ? rows : []);
    context.performance = { now: () => context.performance.time, time: 0 };
    dialog.$refs.tagText = page;
    const lit = () => rows.filter(row => row.classList.contains('is-on')).map(row => row.querySelector('.nook-td-line-text').textContent);
    return { page, lit };
}

test('playback lights what is said or shown without rendering the list again', async () => {
    const { context, dialog } = await captioned({
        tracks: [{ language: 'en', auto: false, cues: [{ start_ms: 1000, end_ms: 2000, text: 'One' }, { start_ms: 2000, end_ms: 3000, text: 'Two' }] }],
        lines: [{ ...line('Sign'), span: [1500, 2500] }],
    });
    // Alpine renders markup again when state it read is written, so playback writes none.
    const written = [];
    const watched = new Proxy(dialog, { set(target, key, value) { written.push(key); return Reflect.set(target, key, value); } });
    const litAt = times => {
        const { lit } = shownList(context, dialog);
        return times.map(time => {
            watched.tagMediaTime({ target: { tagName: 'VIDEO', currentTime: time, paused: false } });
            return lit().join();
        });
    };
    assert.deepEqual(litAt([0.5, 1.2, 2.4, 5]), ['', 'One', 'Two', '']);
    dialog.tagMediaShow('screen');
    assert.deepEqual(litAt([1.2, 1.6, 2.4, 2.7]), ['', 'Sign', 'Sign', '']);
    assert.deepEqual(written, []);
});

test('the list keeps up with the video until the reader scrolls away from it', async () => {
    const { context, dialog, card } = await captioned({
        tracks: [{ language: 'en', auto: false, cues: Array.from({ length: 20 }, (_, i) => ({ start_ms: i * 1000, end_ms: i * 1000 + 900, text: `Line ${i}` })) }],
    });
    const { page } = shownList(context, dialog);
    const play = seconds => {
        context.performance.time += 1000;
        dialog.tagMediaTime({ target: { tagName: 'VIDEO', currentTime: seconds, paused: false } });
        return page.scrollTop;
    };
    assert.deepEqual([play(0.5), play(1.5), play(2.5)], [0, 0, 0], 'the first lines are in view');
    assert.equal(play(3.5), 100, 'the last in view moves up to a quarter of the way down');
    assert.deepEqual(page.moves, [[100, 'smooth']]);
    assert.equal(play(3.8), 100, 'once for each line');

    page.scrollTop = 700;
    assert.equal(play(4.5), 700, 'the reader is somewhere else');
    assert.equal(play(5.5), 700);
    page.scrollTop = 100;
    assert.equal(play(6.5), 250, 'and is back where the video was');

    // A line chosen far from where the video was takes the list with it.
    page.scrollTop = 750;
    const player = card('1').querySelector('video');
    Object.assign(player, { paused: true, preload: 'auto', currentTime: 0 });
    dialog.tagMediaSeek(16050);
    assert.equal(play(17.5), 750, 'the next line is in view too');
    assert.equal(play(18.5), 800, 'as far as the list goes');

    context.window.getSelection = () => ({ isCollapsed: false });
    assert.equal(play(1.5), 800, 'text being selected stays put');
    context.window.getSelection = () => ({ isCollapsed: true });
});

test('the phone sheet is pulled down and away, but not off its page or over unsaved edits', () => {
    const { context, dialog, popover, open } = dialogWith([{ tweet_id: '1', text: 'one' }]);
    context.window.innerHeight = 800;
    context.document.documentElement.clientWidth = 390;
    const at = (x, y) => ({ clientX: x, clientY: y });
    const page = { scrollTop: 0 };
    // Moves a finger by `steps` from 100, 100, a frame apart, and lifts it after `wait`.
    const pull = (steps, { on = null, wait = 200, type = 'touchend' } = {}) => {
        open('1');
        const target = { closest: selector => (selector === '.nook-td-page' ? on : null) };
        let time = 1000;
        let held = 0;
        dialog.tagSheetStart({ target, touches: [at(100, 100)], timeStamp: time });
        for (const [x, y] of steps) {
            time += 16;
            dialog.tagSheetMove({ touches: [at(100 + x, 100 + y)], timeStamp: time, cancelable: true, preventDefault() { held++; } });
        }
        const by = popover.style.getPropertyValue('--td-pull') || '';
        dialog.tagSheetEnd({ type, timeStamp: time + wait });
        return [by, held, dialog.tagModalOpen];
    };
    assert.deepEqual(pull([[0, 5], [0, 60], [0, 130]]), ['130px', 2, false]);
    assert.deepEqual(pull([[0, 20], [0, 60]]), ['60px', 2, true], 'not far enough');
    assert.equal(popover.style.getPropertyValue('--td-pull') || '', '', 'so it goes back up');
    assert.deepEqual(pull([[0, 20], [0, 60]], { wait: 16 }), ['60px', 2, false], 'unless it was flicked');
    assert.deepEqual(pull([[0, 130]], { type: 'touchcancel' }), ['130px', 1, true]);
    assert.deepEqual(pull([[0, 130]], { on: page }), ['130px', 1, false]);
    assert.deepEqual(pull([[0, 130]], { on: { scrollTop: 40 } }), ['', 0, true], 'the page scrolls instead');
    assert.deepEqual(pull([[60, 20], [60, 160]]), ['', 0, true], 'as do the thumbnails, sideways');
    assert.deepEqual(pull([[0, -40], [0, 130]]), ['', 0, true]);

    open('1');
    dialog.startEditingTags('description');
    dialog.editableDescription = 'half-written';
    dialog.tagSheetStart({ target: { closest: () => null }, touches: [at(100, 100)], timeStamp: 0 });
    dialog.tagSheetMove({ touches: [at(100, 300)], timeStamp: 16, cancelable: true, preventDefault() {} });
    dialog.tagSheetEnd({ type: 'touchend', timeStamp: 200 });
    assert.equal(dialog.tagModalOpen, true);
    assert.equal(dialog.editableDescription, 'half-written');
});

run();
