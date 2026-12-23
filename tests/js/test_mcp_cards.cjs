'use strict';

// Chat cards (tweetnook/mcp/cards.js): posts drawn in an MCP client's chat with the app's
// card renderers, from the posts and inlined pictures a show_posts result carries.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT, test, run } = require('./web_harness.cjs');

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

const AUTHOR = { id: '9', username: 'ann', display_name: 'Ann' };
const post = (id, fields) => ({ tweet_id: id, text: `post ${id}`, author: AUTHOR, created_at: '2023-11-19T10:00:00Z', ...fields });
const PHOTO = { type: 'photo', media_key: 'p1', width: 2000, height: 1000, download: { path: '/api/v1/tweets/1/media/p1' } };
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
    const called = new Set([...source.matchAll(/(?<![.\w])(tweetNook[A-Z]\w*)\(/g)].map(match => match[1]));

    assert.ok(called.has('tweetNookInitVideoPlayer'));
    // One left out throws while a card is set up, and the chat shows nothing.
    assert.deepEqual([...called].filter(name => !new RegExp(`(function|const) ${name}\\b`).test(source)), []);
});

const TAGGED = { tags: ['Cats', 'Keyboards'], description: 'A cat <asleep> on a keyboard.' };
const sample = (posts, images = IMAGES) => chat().renderSampleCards(posts, images, 'http://nook.lan:8000/post/{id}');

test("a sample card is the post in brief, with the agent's description and tags", () => {
    const [card] = sample([post('30', { text: 'look & see', media: [PHOTO], tags: TAGGED })]);

    assert.match(card, /<article class="sample-card hover-bg" data-thread-id="30">/);
    assert.match(card, /class="sample-name">Ann</);
    assert.match(card, /href="http:\/\/nook\.lan:8000\/post\/30"/);
    assert.match(card, /class="sample-text">look &amp; see</);
    assert.match(card, /<img src="data:image\/jpeg;base64,UEhPVE8="/);
    assert.match(card, /class="sample-description">A cat &lt;asleep&gt; on a keyboard\.</);
    assert.match(card, /aria-label="Tags"><li dir="auto">Cats<\/li><li dir="auto">Keyboards<\/li><\/ul>/);
    assert.doesNotMatch(card, /\/api\/|loading="lazy"/);
});

test('a post the agent found no tags for says so, and text is never markup', () => {
    const [untagged, hostile] = sample([
        post('31', {}),
        post('32', { text: '<b>x</b>', author: { ...AUTHOR, display_name: '<i>' }, tags: { tags: ['<script>'], description: null } }),
    ]);

    assert.match(untagged, /No tags/);
    assert.doesNotMatch(untagged, /sample-tags|sample-description|sample-media/);
    assert.doesNotMatch(hostile, /<b>|<i>|<script>/);
    assert.match(hostile, /<li dir="auto">&lt;script&gt;<\/li>/);
});

test("a sample card's thumbnail is the post's own media, else what it links to or quotes", () => {
    const video = {
        type: 'video', media_key: 'v', duration_millis: '4000',
        download: { path: '/api/v1/tweets/2/media/v', thumbnail_path: '/api/v1/tweets/2/media/v/poster' },
    };
    const quoted = post('1', { text: 'the original', media: [PHOTO] });
    const [played, quoting, both, linking, many] = sample([
        post('33', { media: [video] }),
        post('34', { quoted_tweet: quoted }),
        post('35', { media: [video], quoted_tweet: quoted }),
        post('36', { card: { image: '/api/v1/tweets/1/media/p1' } }),
        post('37', { media: Array.from({ length: 6 }, () => PHOTO) }),
    ]);

    // A still with its length: the tagging server has no tool to play it with.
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
});

test('a video with no saved poster has a stand-in, never a player', () => {
    const video = { type: 'video', media_key: 'v', download: { path: '/api/v1/tweets/2/media/v' } };
    const [card] = sample([post('38', { media: [video] })]);

    assert.match(card, /Media not downloaded/);
    assert.doesNotMatch(card, /<video/);
});

test('a repost shows the post it shares, and an Article its title and cover', () => {
    const cover = { type: 'photo', source: 'article_cover', download: { path: '/api/v1/tweets/1/media/p1' } };
    const shared = post('40', { author: { id: '7', username: 'bo', display_name: 'Bo' }, text: 'shared' });
    const [repost, article] = sample([
        post('39', { retweeted_tweet: shared, tags: TAGGED }),
        post('41', { text: '', article: { title: 'On cats', content_text: 'First.', media: [cover] } }),
    ]);

    // The tags are the saved post's, and so is the link.
    assert.match(repost, /data-thread-id="39"/);
    assert.match(repost, /class="sample-name">Bo</);
    assert.match(repost, /<li dir="auto">Cats</);
    assert.match(article, /class="sample-text">On cats</);
    assert.match(article, /UEhPVE8=/);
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
