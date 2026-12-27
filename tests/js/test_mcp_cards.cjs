'use strict';

// Chat cards (tweetnook/mcp/cards.js): posts drawn in an MCP client's chat with the app's
// card renderers, from the posts and inlined pictures a show_posts result carries.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { FakeElement, ROOT, dispatchFeed, test, run } = require('./web_harness.cjs');

// The scripts in the order the chat page inlines them, read from cards.py's _SCRIPTS, so the
// harness loads what the page does.
function pageScripts() {
    const source = fs.readFileSync(path.join(ROOT, 'tweetnook', 'mcp', 'cards.py'), 'utf8');
    const block = source.match(/^_SCRIPTS = \(\n([\s\S]*?)^\)/m)[1];
    const roots = { _WEB: ['tweetnook', 'web'], 'files("tweetnook.mcp")': ['tweetnook', 'mcp'] };
    return block.trim().split('\n').map(line => {
        const [root, ...parts] = line.trim().replace(/,$/, '').split(' / ');
        return path.join(ROOT, ...roots[root], ...parts.map(part => JSON.parse(part)));
    });
}

function chat() {
    // A chat app shows the page in a sandboxed frame, whose origin is opaque.
    const context = vm.createContext({ console, URL, Intl, location: { origin: 'null' } });
    context.window = context;
    for (const file of pageScripts()) vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
    return context;
}

// The page itself (cards.html) in a chat app's frame: its own scripts, which speak to the app
// over postMessage. `sent` holds what the page asked or told the app, `reply` answers its latest
// request for a method (or a tool), and `tell` sends it a notification. `openai` is what ChatGPT
// adds to the frame.
function openPage(openai) {
    const html = fs.readFileSync(path.join(ROOT, 'tweetnook', 'mcp', 'cards.html'), 'utf8');
    const [before, main] = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
    const container = new FakeElement('div');
    container.connected = true;
    const sent = [];
    const listeners = {};
    const app = { postMessage: message => sent.push(JSON.parse(JSON.stringify(message))) };
    const context = vm.createContext({
        openai, console, URL, Intl, setTimeout, clearTimeout, location: { origin: 'null' }, parent: app,
        requestAnimationFrame: setImmediate, cancelAnimationFrame: clearImmediate,
        matchMedia: () => ({ matches: false }),
        ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
        addEventListener: (type, listener) => { listeners[type] = listener; },
        document: {
            getElementById: id => (id === 'cards' ? container : null),
            documentElement: new FakeElement('html'),
            addEventListener() {},
        },
    });
    context.window = context;
    vm.runInContext(before, context);
    for (const file of pageScripts()) vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
    vm.runInContext(main, context, { filename: 'cards.html' });
    const settle = () => new Promise(resolve => setImmediate(resolve));
    const receive = async message => {
        listeners.message({ source: app, data: { jsonrpc: '2.0', ...message } });
        await settle();
    };
    return {
        container, sent,
        reply: (method, result) => {
            const request = sent.findLast(message => message.method === method || message.params?.name === method);
            assert.ok(request?.id, `the page never asked for ${method}`);
            return receive({ id: request.id, result });
        },
        tell: (method, params) => receive({ method, params }),
        // ChatGPT's own globals, which it fills in and then announces.
        setGlobals: globals => { Object.assign(openai, globals); listeners['openai:set_globals'](); },
    };
}

const AUTHOR = { id: '9', username: 'ann', display_name: 'Ann' };
const post = (id, fields) => ({ tweet_id: id, text: `post ${id}`, author: AUTHOR, created_at: '2023-11-19T10:00:00Z', ...fields });
const PHOTO = { type: 'photo', media_key: 'p1', url: 'https://pbs.twimg.com/media/p1.jpg', width: 2000, height: 1000, download: { path: '/api/v1/tweets/1/media/p1' } };
const IMAGES = {
    '/api/v1/tweets/1/media/p1': 'data:image/jpeg;base64,UEhPVE8=',
    '/api/v1/tweets/2/media/v/poster': 'data:image/jpeg;base64,UE9TVEVS',
};

test('photos come from the inlined pictures, and nothing points at the server', () => {
    const { cards: [card] } = chat().renderChatCards([post('1', { media: [PHOTO] })], IMAGES);

    assert.match(card, /src="data:image\/jpeg;base64,UEhPVE8="/);
    assert.doesNotMatch(card, /\/api\//);
    assert.doesNotMatch(card, /loading="lazy"/);
    // No avatar was inlined, so the author shows as an initial.
    assert.match(card, />A</);
});

test("a saved video keeps its archive path for the view to fetch, with the feed's player", () => {
    const video = {
        type: 'video', media_key: 'v', width: 1280, height: 720, duration_millis: '4000',
        download: { path: '/api/v1/tweets/2/media/v', thumbnail_path: '/api/v1/tweets/2/media/v/poster' },
    };
    const { cards: [card] } = chat().renderChatCards([post('2', { media: [video] })], IMAGES);

    assert.match(card, /<video[^>]* src="\/api\/v1\/tweets\/2\/media\/v"/);
    assert.match(card, /poster="data:image\/jpeg;base64,UE9TVEVS"/);
    assert.match(card, /data-video-controls/);
    assert.match(card, />0:04</);
});

// The keys below are written out: they are what the server puts in a result's _meta
// (tests/mcp/test_cards_mcp.py), and the page has its own copy of them.
test('the page draws a result, readies its video and shows the file the server sends', async () => {
    const page = openPage();
    await page.reply('ui/initialize', { hostCapabilities: { serverTools: {} }, hostContext: { theme: 'dark' } });
    const video = { type: 'video', media_key: 'v', width: 1280, height: 720, download: { path: '/api/v1/tweets/2/media/v', thumbnail_path: '/api/v1/tweets/2/media/v/poster' } };
    await page.tell('ui/notifications/tool-result', {
        _meta: { 'tweetnook/cards': { posts: [post('2', { media: [video] })], pictures: { 2: IMAGES }, post_url: 'http://nook.lan:8000/post/{id}' } },
    });

    assert.equal(page.container.hidden, false);
    assert.equal(page.container.querySelectorAll('.feed-card').length, 1);
    assert.equal(page.container.querySelectorAll('[data-chat-step]').length, 0, 'one post has nothing to step through');
    const drawn = page.container.querySelector('video');
    assert.equal(drawn.getAttribute('src'), null, 'the frame never loads the archive path');
    assert.ok(drawn.hasAttribute('data-video-player'), "the feed's player has its controls on it");
    assert.deepEqual(page.sent.at(-1).params, { name: 'play_video', arguments: { post_id: '2', media_key: 'v' } });

    await page.reply('play_video', { _meta: { 'tweetnook/video': 'data:video/mp4;base64,Vg==' } });
    assert.equal(drawn.src, 'data:video/mp4;base64,Vg==');
});

test("a video the chat's frame refuses opens its post in TweetNook when clicked", async () => {
    const page = openPage();
    await page.reply('ui/initialize', { hostCapabilities: { serverTools: {} }, hostContext: { theme: 'dark' } });
    const video = { type: 'video', media_key: 'v', width: 1280, height: 720, download: { path: '/api/v1/tweets/2/media/v' } };
    await page.tell('ui/notifications/tool-result', {
        _meta: { 'tweetnook/cards': { posts: [post('2', { media: [video] })], pictures: { 2: {} }, post_url: 'http://nook.lan:8000/post/{id}' } },
    });
    await page.reply('play_video', { _meta: { 'tweetnook/video': 'data:video/mp4;base64,Vg==' } });
    const drawn = page.container.querySelector('video');
    drawn.setAttribute('src', 'data:video/mp4;base64,Vg==');
    dispatchFeed(drawn, 'error', drawn);
    assert.equal(drawn.getAttribute('src'), null, 'the click is the card\'s to handle again');

    // The fake DOM doesn't match the player's :has() selector, so its answer stands in.
    const target = { closest: selector => (selector.startsWith('div:has') ? { querySelector: () => drawn } : null) };
    dispatchFeed(page.container, 'click', target);
    assert.deepEqual(page.sent.at(-1).params, { url: 'http://nook.lan:8000/post/2' });
});

const CARDS = {
    posts: [post('1', { media: [PHOTO] }), post('2', { media: [{ ...PHOTO, download: { path: '/api/v1/tweets/2/media/p1' } }] })],
    pictures: { 1: IMAGES },
    post_url: 'http://nook.lan:8000/post/{id}',
};
const shownPost = page => page.container.querySelector('.feed-card')?.getAttribute('data-thread-id');
const askedFor = page => page.sent.filter(message => message.method === 'tools/call').map(message => message.params);

test('several posts show one at a time, with arrows and the next one\'s pictures ready', async () => {
    const page = openPage();
    await page.reply('ui/initialize', { hostCapabilities: { serverTools: {} } });
    await page.tell('ui/notifications/tool-result', { _meta: { 'tweetnook/cards': CARDS } });

    const [previous, next] = page.container.querySelectorAll('[data-chat-step]');
    const counter = page.container.querySelector('.chat-count');
    assert.equal(counter.textContent, '1 of 2');
    assert.equal(shownPost(page), '1');
    assert.equal(previous.disabled, true);
    assert.deepEqual(askedFor(page), [{ name: 'post_pictures', arguments: { post_id: '2' } }], "the first post's came along");
    await page.reply('post_pictures', { _meta: { 'tweetnook/cards': { images: { '/api/v1/tweets/2/media/p1': 'data:image/jpeg;base64,VFdP' } } } });
    assert.equal(shownPost(page), '1', 'pictures for the next post leave this one up');

    dispatchFeed(next, 'click', next);
    assert.equal(counter.textContent, '2 of 2');
    assert.equal(shownPost(page), '2');
    assert.equal(next.disabled, true);
    assert.ok(page.container.querySelectorAll('img').some(image => image.getAttribute('src') === 'data:image/jpeg;base64,VFdP'));
    dispatchFeed(previous, 'click', previous);
    assert.equal(shownPost(page), '1');
    assert.equal(askedFor(page).length, 1);
});

test('a result the host cut down has the page ask for its posts again', async () => {
    const page = openPage();
    await page.reply('ui/initialize', { hostCapabilities: { serverTools: {} } });
    await page.tell('ui/notifications/tool-input', { arguments: { ids: ['1', '2'] } });
    await page.tell('ui/notifications/tool-result', { content: [{ type: 'text', text: '{"content":…' }] });

    assert.deepEqual(askedFor(page), [{ name: 'show_posts', arguments: { ids: ['1', '2'] } }]);
    await page.reply('show_posts', { _meta: { 'tweetnook/cards': CARDS } });
    assert.equal(page.container.hidden, false);
    assert.equal(shownPost(page), '1');
});

test('posts that never reach the page say so, and a refused call shows nothing', async () => {
    const lost = openPage();
    await lost.reply('ui/initialize', { hostCapabilities: {} });
    await lost.tell('ui/notifications/tool-input', { arguments: { ids: ['1'] } });
    await lost.tell('ui/notifications/tool-result', { content: [] });
    assert.deepEqual(askedFor(lost), []);
    assert.equal(lost.container.hidden, false);
    assert.match(lost.container.textContent, /didn't pass the posts on/);

    const refused = openPage();
    refused.container.hidden = true;
    await refused.reply('ui/initialize', { hostCapabilities: { serverTools: {} } });
    await refused.tell('ui/notifications/tool-result', { isError: true, content: [] });
    assert.equal(refused.container.hidden, true);
});

test("ChatGPT's own copy of a result is read too, whichever way it is wrapped", async () => {
    const own = { 'tweetnook/cards': CARDS };
    for (const toolResponseMetadata of [own, { mcp_tool_result: { _meta: own } }, { call_tool_result: { _meta: own } }]) {
        const page = openPage({ toolResponseMetadata });
        await page.reply('ui/initialize', { hostCapabilities: {} });
        await page.tell('ui/notifications/tool-result', { structuredContent: null });
        assert.equal(shownPost(page), '1');
    }

    const late = openPage({});
    await late.reply('ui/initialize', { hostCapabilities: {} });
    late.setGlobals({ toolResponseMetadata: own });
    assert.equal(shownPost(late), '1');
});

test("the page asks for a sample post's pictures and draws them on its card", async () => {
    const page = openPage();
    await page.reply('ui/initialize', { hostCapabilities: { serverTools: {} } });
    await page.tell('ui/notifications/tool-result', {
        _meta: { 'tweetnook/cards': { sample: true, posts: [post('1', { media: [PHOTO], tags: TAGGED })], post_url: 'http://nook.lan:8000/post/{id}' } },
    });
    const pictures = () => page.container.querySelectorAll('img').map(image => image.getAttribute('src'));
    assert.ok(!pictures().includes(IMAGES['/api/v1/tweets/1/media/p1']));
    assert.deepEqual(page.sent.at(-1).params, { name: 'post_pictures', arguments: { post_id: '1' } });

    await page.reply('post_pictures', { _meta: { 'tweetnook/cards': { images: IMAGES } } });
    assert.ok(pictures().includes(IMAGES['/api/v1/tweets/1/media/p1']));
});

test("a video whose file isn't saved shows its poster as a still", () => {
    const video = { type: 'video', media_key: 'v', download: { thumbnail_path: '/api/v1/tweets/2/media/v/poster' } };
    const { cards: [card] } = chat().renderChatCards([post('2', { media: [video] })], IMAGES);

    assert.doesNotMatch(card, /<video/);
    assert.match(card, /<img src="data:image\/jpeg;base64,UE9TVEVS"/);
});

test('a GIF waits for its file before it plays', () => {
    const gif = { type: 'animated_gif', media_key: 'g', download: { path: '/api/v1/tweets/3/media/g' } };
    const { cards: [card] } = chat().renderChatCards([post('3', { media: [gif] })], IMAGES);

    assert.match(card, /<video[^>]* src="\/api\/v1\/tweets\/3\/media\/g"[^>]* data-animated-gif/);
    assert.doesNotMatch(card, /autoplay/);
});

const photo = (id, key, width = 1000, height = 1000) => ({ type: 'photo', media_key: key, width, height, download: { path: `/api/v1/tweets/${id}/media/${key}` } });
const count = (markup, pattern) => (markup.match(pattern) || []).length;

test('two or more pictures scroll in a carousel with arrows, however old the post', () => {
    // Long before X's carousel, when the app's own default draws a grid.
    const old = post('11', { created_at: '2015-03-01T10:00:00Z', media: [photo('11', 'a'), photo('11', 'b')] });
    const { cards: [card] } = chat().renderChatCards([old], IMAGES);

    assert.match(card, /class="media-carousel media-carousel-feed/);
    assert.equal(count(card, /class="media-carousel-item"/g), 2);
    assert.match(card, /media-carousel-previous/);
    assert.match(card, /media-carousel-next/);
    assert.doesNotMatch(card, /grid-cols-2/);
});

test('every picture of a large gallery is a tile, none hidden behind a count', () => {
    const media = Array.from({ length: 7 }, (_, idx) => photo('12', `m${idx}`));
    const { cards: [card] } = chat().renderChatCards([post('12', { media })], IMAGES);

    assert.equal(count(card, /class="media-carousel-item"/g), 7);
    assert.doesNotMatch(card, /media-photo-grid-more/);
    assert.doesNotMatch(card, / hidden/);
});

test("a mixed carousel keeps each video's player and each missing picture's placeholder", () => {
    const media = [
        photo('13', 'p'),
        { type: 'video', media_key: 'v', width: 1280, height: 720, download: { path: '/api/v1/tweets/13/media/v' } },
        { type: 'animated_gif', media_key: 'g', width: 400, height: 400, download: { path: '/api/v1/tweets/13/media/g' } },
        { type: 'photo', media_key: 'x', width: 800, height: 600 },
    ];
    const { cards: [card] } = chat().renderChatCards([post('13', { media })], IMAGES);

    assert.equal(count(card, /class="media-carousel-item"/g), 4);
    assert.match(card, /<video[^>]* src="\/api\/v1\/tweets\/13\/media\/v"[^>]* data-video-custom/);
    assert.match(card, /<video[^>]* src="\/api\/v1\/tweets\/13\/media\/g"[^>]* data-animated-gif/);
    assert.match(card, /Media not downloaded/);
});

test('a post with no text shows a page indicator over its carousel, as in the app', () => {
    const silent = post('14', { text: '', media: [photo('14', 'a'), photo('14', 'b'), photo('14', 'c')] });
    const { cards: [card] } = chat().renderChatCards([silent], IMAGES);

    assert.match(card, /class="media-carousel-dots"/);
    assert.doesNotMatch(chat().renderChatCards([post('15', { media: [photo('15', 'a'), photo('15', 'b')] })], IMAGES).cards[0], /media-carousel-dots/);
});

test('a repost or quote with no text shows the indicator once it is a card of its own', () => {
    const silent = post('18', { text: '', media: [photo('18', 'a'), photo('18', 'b')] });
    const reposter = { id: '7', username: 'bo', display_name: 'Bo' };
    const { cards: [repost] } = chat().renderChatCards([post('19', { author: reposter, text: '', retweeted_tweet: silent })], IMAGES);
    const { cards: [quoting], quotes } = chat().renderChatCards([post('20', { quoted_tweet: silent })], IMAGES);

    assert.equal(count(repost, /class="media-carousel-dots"/g), 1);
    // Inside the card that quotes it, as in the app, the quote has none...
    assert.doesNotMatch(quoting, /media-carousel-dots/);
    // ...and opened in its place, it is a post like any other.
    assert.equal(count(quotes['18'], /class="media-carousel-dots"/g), 1);
});

test("a quoted post's pictures scroll in the quote's carousel, and a single picture stays whole", () => {
    const quoted = post('16', { media: [photo('16', 'a'), photo('16', 'b')] });
    const { cards: [card], quotes } = chat().renderChatCards([post('17', { quoted_tweet: quoted })], IMAGES);

    assert.match(card, /class="media-carousel media-carousel-quote/);
    assert.match(quotes['16'], /class="media-carousel media-carousel-feed/);
    const { cards: [single] } = chat().renderChatCards([post('1', { media: [PHOTO] })], IMAGES);
    assert.match(single, /media-single/);
    assert.doesNotMatch(single, /media-carousel/);
});

test('each quoted post gets its own card, nested quotes and quotes in reposts too', () => {
    const original = post('1', { media: [PHOTO] });
    const quoting = post('5', { quoted_tweet: original });
    const posts = [
        post('6', { quoted_tweet: quoting }),
        post('7', { retweeted_tweet: post('8', { quoted_tweet: post('4') }) }),
        post('9', { quoted_tweet: { tweet_id: '10', placeholder: true } }),
    ];

    const { cards, quotes } = chat().renderChatCards(posts, IMAGES);

    assert.equal(cards.length, 3);
    assert.deepEqual(Object.keys(quotes).sort(), ['1', '4', '5']);
    assert.match(quotes['1'], /data-thread-id="1"/);
    assert.match(quotes['1'], /src="data:image\/jpeg;base64,UEhPVE8="/);
    assert.match(quotes['5'], /quote-card[^"]*" data-thread-id="1"/);
});

test("an X Article shows its preview with its cover inlined, from its own card or a quote", () => {
    const cover = { type: 'photo', source: 'article_cover', media_key: 'c', download: { path: '/api/v1/tweets/1/media/p1' } };
    const article = { title: 'On cats', summary_text: 'A summary', content_text: 'First.\n\nSecond.', media: [cover] };
    const { cards: [card, quoting] } = chat().renderChatCards([post('21', { text: '', article }), post('22', { quoted_tweet: post('23', { article }) })], IMAGES);

    assert.match(card, /class="article-preview" data-article-id="21"/);
    assert.match(card, /<img src="data:image\/jpeg;base64,UEhPVE8="/);
    assert.match(card, /On cats/);
    assert.doesNotMatch(card, /\/api\/|Second\./);
    assert.match(quoting, /class="article-preview" data-article-id="23"/);
});

test('a post gone from X keeps its mark, and the view hides only the menu beside it', () => {
    const gone = post('24', { availability: { state: 'unavailable', reason: 'protected_account' } });
    const { cards: [card] } = chat().renderChatCards([gone], IMAGES);
    const shell = fs.readFileSync(path.join(ROOT, 'tweetnook', 'mcp', 'cards.html'), 'utf8');

    assert.match(card, /class="tweet-missing-badge"/);
    assert.match(shell, /\.tweet-menu-trigger \[data-action="menu"\] \{ display: none; \}/);
    assert.doesNotMatch(shell, /\.tweet-menu-trigger button/);
    // The page carries the mark's own styles.
    const sheets = fs.readFileSync(path.join(ROOT, 'tweetnook', 'mcp', 'cards.py'), 'utf8').match(/^_STYLESHEETS = \(([\s\S]*?)^\)/m)[1];
    const styled = JSON.parse(`[${sheets.trim().replace(/,$/, '')}]`)
        .some(name => /\.tweet-missing-badge \{/.test(fs.readFileSync(path.join(ROOT, 'tweetnook', 'web', 'static', 'css', name), 'utf8')));
    assert.ok(styled);
});

test('the page has every player function its scripts call', () => {
    const page = fs.readFileSync(path.join(ROOT, 'tweetnook', 'mcp', 'cards.html'), 'utf8');
    const source = [page, ...pageScripts().map(file => fs.readFileSync(file, 'utf8'))].join('\n');
    // A declaration is no call.
    const called = new Set([...source.matchAll(/(?<!function |[.\w])(tweetNook[A-Z]\w*)\(/g)].map(match => match[1]));

    assert.ok(called.size > 10, [...called].join());
    // One left out throws while a card is set up, and the chat shows nothing.
    assert.deepEqual([...called].filter(name => !new RegExp(`(function|const) ${name}\\b`).test(source)), []);
});

// A first run's tagging sample (tweetnook/mcp/sample.js).
const TAGGED = { tags: ['Cats', 'Keyboards'], description: 'A cat <asleep> on a keyboard.' };
const rows = (posts, images = IMAGES) => posts.map((saved, index) => chat().renderSampleRow(saved, images, 'http://nook.lan:8000/post/{id}', index));

test("a sample card is the app's card with the agent's description and tags below", () => {
    const page = chat();
    const saved = post('30', { media: [PHOTO], quoted_tweet: post('29', { text: 'the original' }), tags: TAGGED });
    const { card, quotes } = page.renderSampleCard(saved, IMAGES);

    const [feedCard, notes] = card.split('<section class="sample-notes"');
    assert.ok(feedCard.endsWith(page.renderChatCards([saved], IMAGES).cards[0]), 'the same card show_posts draws');
    assert.match(notes, /class="sample-description">A cat &lt;asleep&gt; on a keyboard\.</);
    assert.match(notes, /aria-label="Tags"><li dir="auto"><span class="sample-tag">Cats<\/span><\/li><li dir="auto"><span class="sample-tag">Keyboards<\/span><\/li><\/ul>/);
    assert.deepEqual(Object.keys(quotes), ['29']);
});

test('a post the agent found no tags for says so, and tags are never markup', () => {
    const page = chat();
    const notes = tags => page.renderSampleCard(post('31', { tags }), IMAGES).card.split('sample-notes')[1];

    assert.match(notes(null), /No tags/);
    assert.doesNotMatch(notes(null), /sample-tags|sample-description/);
    assert.match(notes({ tags: ['<script>'], description: null }), /<span class="sample-tag">&lt;script&gt;<\/span>/);
});

test("pictures still on their way are clear, not missing", () => {
    const page = chat();
    const saved = post('32', { media: [PHOTO] });

    const pending = page.renderSampleCard(saved, vm.runInContext('PENDING_IMAGES', page)).card;
    assert.match(pending, /<img[^>]* src="data:image\/gif;base64,/);
    assert.doesNotMatch(pending, /Media not downloaded/);
    assert.match(page.renderSampleCard(saved, {}).card, /Media not downloaded/);
});

test('a row in the list is the post in brief, with the same notes', () => {
    const [row, hostile] = rows([
        post('30', { text: 'look & see', media: [PHOTO], tags: TAGGED }),
        post('33', { text: '<b>x</b>', author: { ...AUTHOR, display_name: '<i>' } }),
    ]);

    assert.match(row, /<article class="sample-row hover-bg" data-sample-row="0">/);
    assert.match(row, /class="sample-name">Ann</);
    assert.match(row, /href="http:\/\/nook\.lan:8000\/post\/30"/);
    assert.match(row, /class="sample-text">look &amp; see</);
    assert.match(row, /<img src="data:image\/jpeg;base64,UEhPVE8="/);
    assert.match(row, /class="sample-description">A cat &lt;asleep&gt;/);
    assert.match(row, /<span class="sample-tag">Cats</);
    assert.doesNotMatch(row, /\/api\/|loading="lazy"/);
    assert.doesNotMatch(hostile, /<b>|<i>/);
});

test("a row's thumbnail is the post's own media, else what it links to or quotes", () => {
    const video = {
        type: 'video', media_key: 'v', duration_millis: '4000',
        download: { path: '/api/v1/tweets/2/media/v', thumbnail_path: '/api/v1/tweets/2/media/v/poster' },
    };
    const quoted = post('1', { text: 'the original', media: [PHOTO] });
    const [played, quoting, both, linking, many, bare] = rows([
        post('33', { media: [video] }),
        post('34', { quoted_tweet: quoted }),
        post('35', { media: [video], quoted_tweet: quoted }),
        post('36', { card: { image: '/api/v1/tweets/1/media/p1' } }),
        post('37', { media: Array.from({ length: 6 }, () => PHOTO) }),
        post('38', { media: [{ ...video, download: { path: '/api/v1/tweets/2/media/v' } }] }),
    ]);

    // A still with its length: the row opens the card, which plays it.
    assert.match(played, /<img src="data:image\/jpeg;base64,UE9TVEVS"/);
    assert.match(played, />0:04</);
    assert.doesNotMatch(played, /<video/);
    assert.match(quoting, /class="sample-quote"><span class="sample-detail">@ann<\/span> the original</);
    assert.match(quoting, /UEhPVE8=/);
    assert.equal(count(both, /<img /g), 1);
    assert.match(both, /UE9TVEVS/);
    assert.match(linking, /UEhPVE8=/);
    assert.equal(count(many, /<img /g), 4);
    assert.match(many, />\+2</);
    assert.match(bare, /Media not downloaded/);
    assert.doesNotMatch(bare, /<video/);
});

test('a reposted post and an Article read as such in the list', () => {
    const cover = { type: 'photo', source: 'article_cover', download: { path: '/api/v1/tweets/1/media/p1' } };
    const shared = post('40', { author: { id: '7', username: 'bo', display_name: 'Bo' }, text: 'shared' });
    const [repost, article] = rows([
        post('39', { retweeted_tweet: shared, tags: TAGGED }),
        post('41', { text: '', article: { title: 'On cats', content_text: 'First.', media: [cover] } }),
    ]);

    // The tags are the saved post's, and so is the link.
    assert.match(repost, /\/post\/39"/);
    assert.match(repost, /class="sample-name">Bo</);
    assert.match(repost, /<span class="sample-tag">Cats</);
    assert.match(article, /class="sample-text">On cats</);
    assert.match(article, /UEhPVE8=/);
});

// showSample over stand-ins for the elements it looks up. `answer(id, images)` settles the oldest
// request for a post's pictures, with an error when it has none.
function sampleView(posts, { sendMessage = null } = {}) {
    const element = dataset => ({
        dataset, hidden: false, disabled: false, innerHTML: '', textContent: '', value: '', attributes: {}, click: null,
        setAttribute(name, value) { this.attributes[name] = value; },
        addEventListener(type, listener) { this[type] = listener; },
        querySelectorAll: () => [],
    });
    const [previous, next] = [element({ chatStep: '-1' }), element({ chatStep: '1' })];
    const [cards, list] = [element({ sampleView: 'cards' }), element({ sampleView: 'list' })];
    const [body, counter] = [element({}), element({})];
    const redrawn = [];
    let focused = null;
    const refocused = [];
    body.querySelector = selector => {
        if (selector === '[data-sample-tag]:focus') return focused && { dataset: { sampleTag: focused } };
        if (selector.startsWith('[data-sample-tag=')) return { focus: () => refocused.push(selector) };
        return { set outerHTML(markup) { redrawn.push([selector, markup]); } };
    };
    const [note, noteBox, send, status, copy, copied] = [1, 2, 3, 4, 5, 6].map(() => element({}));
    copy.querySelector = () => copied;
    const container = {
        querySelector: selector => ({
            '.chat-body': body, '.chat-count': counter, '[data-sample-note]': note, '.sample-note': noteBox, '[data-sample-send]': send,
            '.sample-feedback [role="status"]': status, '[data-sample-copy]': copy,
        })[selector],
        querySelectorAll: selector => ({ '[data-chat-step]': [previous, next], '[data-sample-view]': [cards, list] })[selector],
    };
    const asked = [];
    const waiting = [];
    const shownQuotes = [];
    chat().showSample(container, {
        posts,
        postUrl: 'http://nook.lan:8000/post/{id}',
        fetchPictures: id => new Promise((resolve, reject) => { asked.push(id); waiting.push({ id, resolve, reject }); }),
        sendMessage,
        drawn: (_body, quotes) => shownQuotes.push(Object.keys(quotes)),
    });
    const answer = async (id, images) => {
        const index = waiting.findIndex(item => item.id === id);
        assert.ok(index >= 0, `nothing asked for post ${id}'s pictures`);
        const [request] = waiting.splice(index, 1);
        if (images) request.resolve(images); else request.reject(new Error('refused'));
        await new Promise(resolve => setImmediate(resolve));
    };
    // Clicks what a selector would find around the target: a row, or a tag inside one.
    const click = found => body.click({ target: { closest: selector => found[selector] || null } });
    const openRow = index => click({ '[data-sample-row]': { dataset: { sampleRow: String(index) } } });
    const cross = key => {
        const tag = element({ sampleTag: key });
        click({ '[data-sample-tag]': tag, '[data-sample-row]': { dataset: { sampleRow: '0' } } });
        return tag.attributes['aria-pressed'];
    };
    const write = text => { note.value = text; note.input(); };
    const focus = key => { focused = key; };
    return {
        previous, next, cards, list, body, counter, redrawn, asked, answer, openRow, shownQuotes,
        container, cross, write, note, noteBox, send, status, copy, copied, focus, refocused,
    };
}

test('the sample opens on its first card and steps through the rest, a picture ahead', async () => {
    const view = sampleView([
        post('1', { media: [PHOTO] }),
        post('2', { quoted_tweet: post('9', {}) }),
        post('3', {}),
    ]);

    assert.equal(view.counter.textContent, '1 of 3');
    assert.equal(view.cards.attributes['aria-pressed'], 'true');
    assert.equal(view.previous.disabled, true);
    assert.match(view.body.innerHTML, /data-thread-id="1"/);
    assert.deepEqual(view.asked, ['1', '2']);
    await view.answer('1', IMAGES);
    assert.match(view.body.innerHTML, /UEhPVE8=/);

    view.next.click();
    assert.equal(view.counter.textContent, '2 of 3');
    assert.equal(view.previous.disabled, false);
    assert.deepEqual(view.shownQuotes.at(-1), ['9']);
    view.next.click();
    assert.equal(view.next.disabled, true);
    // Pictures for a card no longer shown don't bring it back.
    await view.answer('2', IMAGES);
    assert.match(view.body.innerHTML, /data-thread-id="3"/);
    assert.deepEqual(view.asked, ['1', '2', '3'], 'each asked for once');
});

test('the list shows every post, loads a few at a time, and opens a card from its row', async () => {
    const view = sampleView(['1', '2', '3', '4', '5', '6'].map(id => post(id, { media: [PHOTO] })));
    view.list.click();

    assert.equal(view.counter.textContent, '6 posts');
    assert.equal(view.next.hidden, true);
    assert.equal(view.list.attributes['aria-pressed'], 'true');
    assert.equal(count(view.body.innerHTML, /data-sample-row=/g), 6);
    assert.deepEqual(view.asked, ['1', '2', '3']);
    await view.answer('2', IMAGES);
    assert.deepEqual(view.asked, ['1', '2', '3', '4']);
    assert.equal(view.redrawn[0][0], '[data-sample-row="1"]');
    assert.match(view.redrawn[0][1], /UEhPVE8=/);

    view.openRow(4);
    assert.equal(view.counter.textContent, '5 of 6');
    assert.equal(view.next.hidden, false);
    assert.match(view.body.innerHTML, /data-thread-id="5"/);
    assert.deepEqual(view.asked.slice(4), ['5', '6']);
    await view.answer('1', IMAGES);
    assert.equal(view.asked.length, 6, 'the list stops loading once it is closed');
});

test("pictures that didn't come are asked for again when the post is next shown", async () => {
    const view = sampleView([post('1', { media: [PHOTO] }), post('2', {})]);
    await view.answer('1', null);
    assert.match(view.body.innerHTML, /data:image\/gif/);

    view.next.click();
    view.previous.click();
    assert.deepEqual(view.asked, ['1', '2', '1']);
    await view.answer('1', IMAGES);
    assert.match(view.body.innerHTML, /UEhPVE8=/);
});

const SAMPLE = () => [
    post('41', { tags: { tags: ['Esports', 'Twitch "live"'], description: 'A final.' } }),
    post('42', { tags: { tags: ['Recipes', '<Food>'], description: 'A pie.' } }),
    post('43', { tags: null }),
];

test('tags crossed out and a note on each post become one chat message', async () => {
    const sent = [];
    const view = sampleView(SAMPLE(), { sendMessage: async text => { sent.push(text); } });
    assert.match(view.body.innerHTML, /<button type="button" class="sample-tag" data-sample-tag="0:0" aria-pressed="false" aria-label="Cross out Esports">/);

    assert.equal(view.cross('0:1'), 'true');
    assert.equal(view.status.textContent, 'Feedback on 1 post');
    view.write('  Name the game.\nAnd the player. ');
    view.next.click();
    assert.equal(view.note.value, '', "the next post's note is its own");
    assert.equal(view.cross('1:0'), 'true');
    assert.equal(view.cross('1:1'), 'true');
    assert.equal(view.cross('1:0'), 'false', 'a second click puts it back');
    view.next.click();
    view.write('This one is about <b>pie</b>.');
    assert.equal(view.status.textContent, 'Feedback on 3 posts');
    view.previous.click();
    view.previous.click();
    assert.equal(view.note.value, '  Name the game.\nAnd the player. ');

    assert.deepEqual(sent, [], 'nothing leaves before Send');
    await view.send.click();
    assert.deepEqual(sent, [
        'Feedback on the tagging sample:\n'
        + '- https://x.com/i/status/41: remove "Twitch "live""; note: Name the game. And the player.\n'
        + '- https://x.com/i/status/42: remove "<Food>"\n'
        + '- https://x.com/i/status/43: note: This one is about <b>pie</b>.',
    ]);
    assert.match(view.status.textContent, /^Added to the chat/);
    assert.equal(view.send.disabled, true, 'the same message is not sent twice');

    view.write('Name the player.');
    assert.equal(view.send.disabled, false);
    assert.equal(view.status.textContent, 'Feedback on 3 posts');
});

test('the list shows what was crossed out and written, and a row opens the card to change it', () => {
    const view = sampleView(SAMPLE(), { sendMessage: async () => {} });
    view.cross('0:1');
    view.write('Name the <game>.');
    view.list.click();

    assert.equal(view.noteBox.hidden, true, 'a note belongs to one post, and the list shows them all');
    assert.match(view.body.innerHTML, /data-sample-tag="0:1" aria-pressed="true" aria-label="Cross out Twitch &quot;live&quot;"/);
    assert.match(view.body.innerHTML, /data-sample-tag="1:0" aria-pressed="false"/);
    assert.equal(count(view.body.innerHTML, /class="sample-own-note"/g), 1);
    assert.match(view.body.innerHTML, /Your note:<\/span> Name the &lt;game&gt;\.</);
    view.cross('1:0');
    assert.equal(count(view.body.innerHTML, /data-sample-row=/g), 3, 'crossing out a tag never opens its row');

    view.openRow(0);
    assert.equal(view.noteBox.hidden, false);
    assert.equal(view.note.value, 'Name the <game>.');
});

test('a note is enough to send, and spaces are not', async () => {
    const sent = [];
    const view = sampleView(SAMPLE(), { sendMessage: async text => { sent.push(text); } });
    assert.equal(view.send.disabled, true, 'nothing to send yet');
    view.write('   ');
    assert.equal(view.send.disabled, true);
    view.write('Fewer tags.');
    await view.send.click();
    assert.deepEqual(sent, ['Feedback on the tagging sample:\n- https://x.com/i/status/41: note: Fewer tags.']);
});

test('feedback the app refuses is there to copy, or to send again', async () => {
    let takes = false;
    const view = sampleView(SAMPLE(), { sendMessage: async () => { if (!takes) throw new Error('refused'); } });
    assert.equal(view.copy.hidden, true);
    view.cross('0:0');
    const sending = view.send.click();
    assert.equal(view.status.textContent, 'Sending…');
    assert.equal(view.send.disabled, true);
    await sending;

    assert.match(view.status.textContent, /didn't take it/);
    assert.equal(view.copy.hidden, false);
    assert.equal(view.copied.value, 'Feedback on the tagging sample:\n- https://x.com/i/status/41: remove "Esports"');
    assert.equal(view.send.disabled, false);

    takes = true;
    await view.send.click();
    assert.equal(view.copy.hidden, true);
    assert.match(view.status.textContent, /^Added to the chat/);
});

test("where the chat takes no messages, the tags are plain and there's no feedback box", () => {
    const view = sampleView(SAMPLE());
    assert.match(view.body.innerHTML, /<span class="sample-tag">Esports</);
    assert.doesNotMatch(view.body.innerHTML, /data-sample-tag/);
    assert.doesNotMatch(view.container.innerHTML, /sample-feedback|sample-note"/);
    assert.match(sampleView(SAMPLE(), { sendMessage: async () => {} }).container.innerHTML, /sample-feedback/);
});

test('pictures arriving leave the keyboard on the tag it was on', async () => {
    const view = sampleView(SAMPLE(), { sendMessage: async () => {} });
    await view.answer('42', IMAGES);
    assert.deepEqual(view.refocused, []);
    view.focus('0:1');
    await view.answer('41', IMAGES);
    assert.deepEqual(view.refocused, ['[data-sample-tag="0:1"]']);
});

test("the chat's scheme takes the app's Classic Dark and Light colors", () => {
    const themes = chat().chatThemes();

    assert.match(themes.dark['--bg-primary'], /^#/);
    assert.notEqual(themes.dark['--bg-primary'], themes.light['--bg-primary']);
    assert.ok(Object.keys(themes.dark).every(name => name.startsWith('--')));
});

test("the chat's own colors replace the app's, and the rest stay the app's", () => {
    const page = chat();
    const themes = page.chatThemes();
    const host = {
        '--color-background-primary': 'light-dark(rgb(255, 255, 255), rgb(48, 48, 48))',
        '--color-background-tertiary': 'light-dark(rgb(249, 249, 249), rgb(21, 21, 21))',
        '--color-text-tertiary': 'light-dark(rgb(107, 107, 107), rgb(164, 164, 164))',
        '--color-border-tertiary': 'light-dark(rgba(30, 30, 30, .15), rgba(224, 224, 224, .15))',
    };
    const colors = page.chatColors(themes, 'dark', host);

    // The card sits at the chat's own shade, not on its raised panel grey.
    assert.equal(colors['--bg-primary'], 'light-dark(rgb(249, 249, 249), rgb(21, 21, 21))');
    assert.equal(colors['--text-secondary'], 'light-dark(rgb(107, 107, 107), rgb(164, 164, 164))');
    assert.equal(colors['--border-color'], 'light-dark(rgba(30, 30, 30, .15), rgba(224, 224, 224, .15))');
    assert.equal(colors['--thread-line'], 'light-dark(rgba(30, 30, 30, .15), rgba(224, 224, 224, .15))');
    // Ones the chat didn't send, and the likes' and links' colors, are the app's.
    assert.equal(colors['--text-primary'], themes.dark['--text-primary']);
    assert.equal(colors['--accent-color'], '#1d9bf0');
    assert.equal(colors['--danger-color'], '#f91880');
});

test('a chat that sends no colors gets the app theme as it is', () => {
    const page = chat();
    const themes = page.chatThemes();

    assert.deepEqual({ ...page.chatColors(themes, 'light', undefined) }, { ...themes.light });
});

run();
