'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { appScripts, appScriptsWith, pageHtml } = require('./page_scripts.cjs');
const {
    ROOT,
    WEB_FIXTURE,
    browserContext,
    dispatchFeed,
    feedListApp,
    immediateComponent,
    loadScripts,
    parseFakeHTML,
    test,
    run,
    pageCss,
} = require('./web_harness.cjs');

test('media cards skip rendering until the prefetch margin, then stay rendered', () => {
    const css = pageCss();
    // Media cards keep content-visibility: auto from .feed-card, with their own estimate.
    const mediaRule = css.match(/\n\.feed-card-media \{([^}]*)\}/)[1];
    assert.doesNotMatch(mediaRule, /content-visibility/);
    assert.match(mediaRule, /contain-intrinsic-size: auto \d+px/);

    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.initVideoPlayback();
    const observer = app.mediaPrefetchObserver;
    assert.equal(observer.options.rootMargin, '1600px 0px');
    const card = { tagName: 'DIV', classList: { contains: name => name === 'feed-card' }, style: {}, querySelectorAll: () => [] };
    observer.observe(card);
    observer.callback([{ target: card, isIntersecting: false }]);
    assert.equal(card.style.contentVisibility, undefined, 'a distant card stays skippable');
    assert.deepEqual(observer.observed, [card]);
    observer.callback([{ target: card, isIntersecting: true }]);
    assert.equal(card.style.contentVisibility, 'visible');
    assert.deepEqual(observer.observed, [], 'rendered once, it is never skipped again');
});

test('lazy feed images are observed per card and loaded and decoded ahead of scrolling', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const observed = [];
    app.mediaPrefetchObserver = { observe: node => observed.push(node) };
    const image = card => {
        const img = { tagName: 'IMG', loading: 'lazy', decoded: 0, closest: () => card };
        img.decode = () => { img.decoded += 1; return Promise.resolve(); };
        return img;
    };
    const card = { tagName: 'DIV' };
    const images = [image(card), image(card)];
    card.querySelectorAll = () => images;
    const threadImage = image(null);

    app.observeMediaPrefetch(card);
    app.observeMediaPrefetch(threadImage);
    assert.deepEqual(observed, [card, card, threadImage]);

    app.prefetchMedia(card);
    app.prefetchMedia(threadImage);
    for (const img of [...images, threadImage]) {
        assert.equal(img.loading, 'eager');
        assert.equal(img.decoded, 1);
    }
    observed.length = 0;
    app.observeMediaPrefetch(threadImage);
    assert.deepEqual(observed, []);
});

test('feed images load a few at a time, nearest first, and yield to pictures coming into view', () => {
    const context = browserContext();
    context.window.innerHeight = 800;
    const frames = [];
    context.requestAnimationFrame = callback => frames.push(callback);
    const frame = () => frames.splice(0).forEach(callback => callback());
    const { app, list } = feedListApp(context);
    app.mediaPrefetchObserver = { observe() {} };
    app.renderFeedCard = tweet => `<div class="feed-card" data-tweet-id="${tweet.tweet_id}"><img src="/a/${tweet.tweet_id}" loading="lazy"><img src="/m/${tweet.tweet_id}.jpg" loading="lazy"></div>`;
    app.tweets = ['1', '2', '3'].map(id => ({ tweet_id: id }));
    app.renderFeedList(app.tweets);
    const sources = () => list.querySelectorAll('img').map(image => image.getAttribute('src'));
    const load = image => image.listeners.filter(entry => entry.type === 'load').forEach(entry => entry.listener({ type: 'load', currentTarget: image }));
    assert.deepEqual(sources(), [null, null, null, null, null, null], 'nothing loads before its card is near');

    const [first, second, third] = list.children;
    first.rect = { top: 2400, bottom: 2800 };
    second.rect = { top: 100, bottom: 500 };
    third.rect = { top: 1500, bottom: 1900 };
    for (const card of [first, second, third]) app.prefetchMedia(card, false);
    assert.deepEqual(sources(), [null, null, null, null, null, null], 'queued images start on the next frame');
    frame();
    // Three at a time: both of the card on screen, then the nearer card below.
    assert.deepEqual(sources(), [null, null, '/a/2', '/m/2.jpg', '/a/3', null]);
    assert.equal(second.querySelector('img').loading, 'eager');
    load(second.querySelector('img'));
    assert.deepEqual(sources(), [null, null, '/a/2', '/m/2.jpg', '/a/3', '/m/3.jpg']);

    // The reader jumps to the first card: its pictures take the connections of the two
    // loads farthest behind, which go back in the queue.
    first.rect = { top: 100, bottom: 500 };
    second.rect = { top: -5000, bottom: -4600 };
    third.rect = { top: -4000, bottom: -3600 };
    app.pumpFeedImages();
    assert.deepEqual(sources(), ['/a/1', '/m/1.jpg', '/a/2', null, null, '/m/3.jpg']);

    // With nothing nearer waiting, the cards passed finish loading, nearest first.
    load(first.querySelector('img'));
    assert.deepEqual(sources(), ['/a/1', '/m/1.jpg', '/a/2', null, '/a/3', '/m/3.jpg']);
    load(first.querySelectorAll('img')[1]);
    assert.deepEqual(sources(), ['/a/1', '/m/1.jpg', '/a/2', '/m/2.jpg', '/a/3', '/m/3.jpg']);

    // A card evicted to the reuse pool keeps loading; one that is gone stops.
    let pooled = true;
    app.isPooledFeedCard = card => pooled && card === third;
    third.remove();
    app.pumpFeedImages();
    assert.deepEqual(third.querySelectorAll('img').map(image => image.getAttribute('src')), ['/a/3', '/m/3.jpg']);
    pooled = false;
    app.pumpFeedImages();
    assert.deepEqual(third.querySelectorAll('img').map(image => image.getAttribute('src')), [null, null]);

    // Cards rendered again show what already loaded, from the browser's cache, at once;
    // what never finished waits for its card to come near again.
    app.tweets = [{ tweet_id: '1' }, { tweet_id: '3' }];
    app.renderFeedList(app.tweets);
    assert.deepEqual(sources(), ['/a/1', '/m/1.jpg', null, null]);
});

test('feed images are decoded ahead only while the reader is not racing past them', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const decodes = speed => {
        let decoded = 0;
        app.feedScrollSpeed = () => speed;
        app.decodeFeedImageAhead({ decode() { decoded += 1; return Promise.resolve(); } });
        return decoded;
    };
    assert.deepEqual([0, 3, -3, 25, -25].map(decodes), [1, 1, 1, 0, 0]);
});

test('avatar load and error state hides initials only for real images and recovers on reuse', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const classes = () => {
        const values = new Set();
        return {
            contains: value => values.has(value),
            toggle(value, enabled) { enabled ? values.add(value) : values.delete(value); },
            remove(value) { values.delete(value); },
        };
    };
    const parent = { classList: classes() };
    const image = { naturalWidth: 128, naturalHeight: 128, classList: classes(), parentElement: parent };

    app.avatarLoaded(image); // A real alpha image must suppress the fallback.
    assert.equal(parent.classList.contains('avatar-loaded'), true);
    assert.equal(image.classList.contains('avatar-image-loaded'), true);

    image.naturalWidth = image.naturalHeight = 1;
    app.avatarLoaded(image); // HTTP 200 transparent placeholders do not trigger error.
    assert.equal(parent.classList.contains('avatar-loaded'), false);
    assert.equal(image.classList.contains('avatar-image-loaded'), false);

    image.naturalWidth = image.naturalHeight = 48;
    app.avatarLoaded(image);
    app.avatarFailed(image);
    assert.equal(parent.classList.contains('avatar-loaded'), false);
    assert.equal(image.classList.contains('avatar-image-loaded'), false);
    app.avatarLoaded(image); // Reusing the same element must recover after an error.
    assert.equal(parent.classList.contains('avatar-loaded'), true);
    assert.equal(image.classList.contains('avatar-image-loaded'), true);
});

test('avatar initials preserve emoji and combining graphemes across author surfaces', () => {
    const context = browserContext();
    const { tweetApp, avatarInitial } = loadScripts(context, appScripts(), '({tweetApp, avatarInitial})');
    const app = immediateComponent(tweetApp());
    app.positionProfileCard = () => {};
    for (const initial of ['😀', '👩🏽‍💻', '🇨🇦', 'e\u0301', 'A']) {
        const name = initial + ' Author';
        assert.equal(avatarInitial(name), initial);
        assert.equal(app.getInitial({author: {display_name: name}}), initial);
        assert.equal(app.getInitial({author: {username: name}}), initial);
        assert.equal(app.getQuoteAuthor({author: {display_name: name}}).initial, initial);
        app.profileCard = { name: 'Original', snapshots: [{display_name: name}] };
        app.showProfileSnapshot(0);
        assert.equal(app.profileCard.initial, initial.toUpperCase());
    }
    assert.equal(app.getInitial({author: {}}), '?');
    assert.equal(avatarInitial(''), '?');
    assert.equal(avatarInitial(null), '?');
    // Older browsers still preserve a complete supplementary-plane code point.
    const fallbackContext = browserContext();
    vm.runInContext('Intl.Segmenter = undefined', fallbackContext);
    const fallback = loadScripts(fallbackContext, appScripts(), 'avatarInitial');
    assert.equal(fallback('😀 Author'), '😀');
    assert.equal(fallback('Alice'), 'A');
});

test('all avatar templates expose load and error handling, including reply and profile initials', () => {
    const html = pageHtml();
    const images = html.match(/<img\b[^>]*:src="avatarUrl\([^>]*>/g) || [];
    // Thread replies render outside Alpine (see the thread reply rendering test).
    assert.equal(images.length, 15);
    for (const image of images) {
        assert.ok(image.includes('@load="avatarLoaded($el)"'));
        assert.ok(image.includes('@error="avatarFailed($el)"'));
        assert.ok(image.includes('class="avatar-image '));
    }
    const initialPairs = html.match(/<span[^>]*x-text="(?:getInitial\([^\"]*|getQuoteAuthor\([^\"]*\.initial|profileCard\?\.initial|avatarInitial\([^\"]*)"[^>]*><\/span>\s*<img[^>]*:src="avatarUrl/g) || [];
    assert.equal(initialPairs.length, 11);
    for (const pair of initialPairs) assert.ok(pair.includes('class="avatar-initial"'));
    // Feed cards (main and quote avatars) render in app.js; capture listeners on the
    // list handle their load and error events.
    const { app } = feedListApp();
    const card = parseFakeHTML(app.renderFeedCard(JSON.parse(JSON.stringify(WEB_FIXTURE.model[0]))))[0];
    const avatars = card.querySelectorAll('img.avatar-image');
    assert.equal(avatars.length, 2);
    for (const avatar of avatars) assert.ok(avatar.parentElement.firstElementChild.matches('span.avatar-initial'));
});

test('tweet text and link cards open expanded destinations instead of t.co', () => {
    const context = browserContext();
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    // The model resolves each t.co link, a long post's included (see test_post_model.py).
    const link = { url: 'https://t.co/late', expanded_url: 'https://late.example/post', display_url: 'late.example/post' };
    const longText = `${'word '.repeat(70)}see https://t.co/late`;
    const note = { tweet_id: '1', text: longText, links: [link] };
    const body = app.formatText(note, true);
    assert.match(body, /href="https:\/\/late\.example\/post"[^>]*>late\.example\/post<\/a>$/);
    assert.doesNotMatch(body, /t\.co/);

    const card = url => app.renderCard({ tweet_id: '2', card: { type: 'summary', title: 'Story', url } });
    assert.match(card('https://story.example/a'), /href="https:\/\/story\.example\/a"/);
    assert.match(card('https://t.co/other'), /href="https:\/\/t\.co\/other"/, 'an unmatched short link still opens');
});

test('media quoting media is compact in lists and flush in the detail view', () => {
    const { app, list } = feedListApp();
    const author = { id: '2', username: 'a', display_name: 'A' };
    const photo = { type: 'photo', download: { path: '/media/outer.jpg' } };
    const video = {
        type: 'video',
        duration_millis: 21000,
        download: { path: '/media/q.mp4', thumbnail_path: '/media/q.jpg' },
    };
    const quoted_tweet = {
        tweet_id: '3',
        text: `quote ${'word '.repeat(80)}`,
        author: { username: 'q', display_name: 'Q' },
        reply_to: ['frank'],
        media: [video],
    };
    const doubleMedia = { tweet_id: '1', text: 'x', author, media: [photo], quoted_tweet };

    assert.equal(app.isMediaQuotingMedia(doubleMedia), true);
    assert.equal(app.isMediaQuotingMedia({ media: [], quoted_tweet }), false);
    assert.equal(app.isMediaQuotingMedia({ media: [photo] }), false);
    assert.equal(app.isMediaQuotingMedia(null), false);

    // Lists: a thumbnail with the duration badge beside the reply line and clamped
    // text, never Show more.
    const compact = app.renderFeedCard(doubleMedia);
    assert.ok(compact.includes(app.renderQuoteCard(doubleMedia)), 'feed quote markup comes from the shared renderer');
    assert.match(compact, /cursor-pointer quote-compact" data-thread-id="3" data-action="quote"/);
    assert.match(compact, /<div class="quote-reply tweet-reply-context text-\[15px\][^"]*">Replying to <span[^>]*data-username="frank">@frank<\/span>/);
    assert.match(compact, /<div class="quote-media"><div class="quote-thumbnail"><img src="\/media\/q\.jpg" loading="lazy" decoding="async" alt=""><span class="quote-thumbnail-badge quote-thumbnail-duration">0:21<\/span><\/div><\/div>/);
    assert.match(compact, /class="quote-text text-\[15px\]/);
    assert.match(compact, /class="avatar w-4 h-4/);
    assert.doesNotMatch(compact, /media-video-player|expand-tweet/);

    // A quote under a tweet without media keeps the full media grid.
    const regular = app.renderFeedCard({ ...doubleMedia, tweet_id: '4', media: [] });
    assert.doesNotMatch(regular, /quote-compact|quote-thumbnail/);
    assert.match(regular, /media-video-player/);
    assert.doesNotMatch(regular, /expand-tweet/);

    // The thumbnail has no controls, so a click opens the quoted tweet.
    app.tweets = [doubleMedia];
    app.renderFeedList(app.tweets);
    let opened;
    app.openThread = id => { opened = id; };
    dispatchFeed(list, 'click', list.children[0].querySelector('.quote-thumbnail img'));
    assert.equal(opened, '3');

    // Several items tile in a small grid of up to four, without badges.
    const pair = app.renderQuoteThumbnail([{ type: 'photo', download: { path: '/media/p.jpg' } }, video]);
    assert.match(
        pair,
        /^<div class="quote-thumbnail quote-thumbnail-grid"><div class="quote-thumbnail-cell"><img src="\/media\/p\.jpg"[^>]*><\/div><div class="quote-thumbnail-cell"><img src="\/media\/q\.jpg"[^>]*><\/div><\/div>$/,
    );
    const four = app.renderQuoteThumbnail(Array(4).fill(video));
    assert.doesNotMatch(four, /quote-thumbnail-more/);
    // Past four, the fourth cell counts the items it leaves out.
    const videos = app.renderQuoteThumbnail(Array(7).fill(video));
    assert.equal((videos.match(/class="quote-thumbnail-cell"/g) || []).length, 4);
    assert.doesNotMatch(videos, /quote-thumbnail-badge/);
    assert.equal((videos.match(/quote-thumbnail-more/g) || []).length, 1);
    assert.match(videos, /<span class="quote-thumbnail-more" aria-label="3 more">\+3<\/span><\/div><\/div>$/);
    const gif = app.renderQuoteThumbnail([{ type: 'animated_gif', download: { path: '/media/g.mp4' } }]);
    assert.match(gif, /<video src="\/media\/g\.mp4#t=0\.1" preload="metadata" muted playsinline><\/video><span class="quote-thumbnail-badge">GIF<\/span>/);
    assert.doesNotMatch(gif, /autoplay|controls/);
    assert.match(app.renderQuoteThumbnail([{ type: 'video' }]), /aria-label="Media not downloaded"/);
    assert.equal(app.renderQuoteThumbnail([]), '');

    // Thread replies share the compact quote: their rows embed the feed's quote markup.
    const replyRow = app.renderThreadReplyRow(doubleMedia);
    assert.ok(replyRow.includes(app.renderQuoteCard(doubleMedia, { highlightSearch: false })));
    assert.match(replyRow, /quote-compact" data-thread-id="3" data-action="quote"/);

    const html = pageHtml();
    for (const main of ['threadData?.main', 'panelThreadData?.main']) {
        const mainQuote = html.split(`:data-thread-id="getTweetId(getQuoteTweet(${main}))"`)[0].split('\n').at(-1);
        assert.match(mainQuote, /class="quote-card quote-card-detail /);
        const mediaOwner = main === 'threadData?.main' ? 'threadData' : 'panelThreadData';
        assert.ok(html.includes(`class="main-tweet-quote" :class="{ 'main-tweet-quote-after-single-media': (${mediaOwner}.main.media || []).length === 1 }"`));
        assert.ok(html.includes(`<div class="quote-media" x-html="renderMediaGrid(getQuoteTweet(${main})?.media, (${mediaOwner}.main.media || []).length ? 'quote-detail-expanded' : 'quote-detail', getQuoteTweet(${mediaOwner}.main))" @click="stopMediaClick($event)"></div>`));
    }
    assert.equal((html.match(/renderMediaGrid\((?:threadData|panelThreadData)\.main\.media, 'detail', (?:threadData|panelThreadData)\.main\)/g) || []).length, 2);
    const css = pageCss();
    assert.match(css, /\.quote-card > \.quote-text \{[^}]*-webkit-line-clamp: 5;/);
    assert.match(css, /\.quote-compact \{[^}]*grid-template-columns: 96px minmax\(0, 1fr\);[^}]*column-gap: 8px;/);
    assert.match(css, /\.quote-compact > \.quote-media \{[^}]*margin-top: 4px;/);
    assert.match(css, /\.quote-compact:not\(:has\(> \.quote-reply\)\) > \.quote-text \{[^}]*margin-top: 8px;/);
    assert.match(css, /\.quote-compact \.quote-thumbnail \{[^}]*width: 100%;[^}]*aspect-ratio: 1;[^}]*border-radius: var\(--radius-xl\);/);
    assert.match(css, /\.quote-compact > \.quote-reply \{[^}]*grid-row: 2;/);
    assert.match(css, /\.quote-thumbnail-cell:first-child:nth-last-child\(3\) \{[^}]*grid-row: span 2;/);
    assert.match(css, /\.quote-card:not\(\.quote-compact\) > \.quote-media:not\(:empty\) \{[^}]*margin: 16px -12px 0;/);
});

test('demo hides captured media and quote links while preserving ordinary links', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'jobs-replay.js'), 'utf8'), context);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'search-unicode.js'), 'utf8'), context);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'search.js'), 'utf8'), context);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'demo-api.js'), 'utf8'), context);
    const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'data.json'), 'utf8'));
    const store = context.window.TweetNookDemo.createStore(fixture);
    const app = immediateComponent(tweetApp());
    const mediaOnly = store.hydrate('2087274031749927040');
    assert.equal(app.formatText(mediaOnly, true), '');
    // The model's text leaves out the media link X appended.
    assert.equal(mediaOnly.text, '');
    assert.equal(mediaOnly.media.length, 1);
    for (const source of fixture.tweets) {
        const html = app.formatText(store.hydrate(source.tweet_id), true);
        for (const url of [...(source.media_short_urls || []), source.quote_short_url].filter(Boolean)) {
            assert.ok(!html.includes(url), `${source.tweet_id} displays attachment URL ${url}`);
        }
    }
    const mixed = fixture.tweets.find(tweet => tweet.tweet_id === '2087274031749927040');
    mixed.text = 'Read https://t.co/story https://t.co/iJmE5Nu84I';
    mixed.urls = [{url: 'https://t.co/story', expanded_url: 'https://example.com/story', display_url: 'example.com/story'}];
    const regular = app.formatText(context.window.TweetNookDemo.createStore(fixture).hydrate(mixed.tweet_id), true);
    assert.match(regular, /href="https:\/\/example.com\/story"/);
    assert.match(regular, />example.com\/story<\/a>/);
    assert.ok(!regular.includes('https://t.co/iJmE5Nu84I'));
    mixed.text = 'A quote https://t.co/quote';
    mixed.quote_short_url = 'https://t.co/quote';
    assert.equal(app.formatText(context.window.TweetNookDemo.createStore(fixture).hydrate(mixed.tweet_id), true), 'A quote');
});

test('single media layout distinguishes portraits, square boundaries, GIFs and quotes', () => {
    const { app } = feedListApp();
    const layout = (type, width, height, context = 'feed', extra = {}) =>
        app.mediaFrameLayout({ type, width, height, ...extra }, context);

    // Captured square and landscape photos must fill detail columns, even when
    // their width/ratio would otherwise produce a height above 510px.
    for (const context of ['feed', 'detail', 'quote', 'quote-detail']) {
        assert.equal(layout('photo', 2400, 2400, context).maxWidth, null);
        assert.equal(layout('photo', 1200, 1168, context).photoCapWidth, null);
        assert.equal(layout('photo', 1200, 1168, context).maxWidth, null);
        assert.equal(layout('video', 1080, 1080, context).maxWidth, null);
    }
    const portrait = layout('photo', '1028', '1275', 'detail');
    assert.ok(Math.abs(portrait.maxWidth - 411.2) < 0.00001);
    assert.equal(portrait.photoCapWidth, portrait.maxWidth);
    assert.equal(layout('photo', 999, 1000, 'detail').maxWidth, 509.49);
    assert.equal(layout('photo', 1000, 1000, 'detail').maxWidth, null);
    assert.equal(layout('photo', 1001, 1000, 'detail').maxWidth, null);

    // Quoted photo previews crop very tall sources to 3:4. Only list previews
    // retain the 510px cap; a focal quote fills its available detail column.
    for (const context of ['quote', 'quote-detail']) {
        const quoted = layout('photo', 1536, 2048, context);
        assert.equal(quoted.maxWidth, null);
        assert.equal(quoted.photoCapWidth, context === 'quote' ? 382.5 : null);
        assert.equal(quoted.frameAspect, 0.75);
        assert.equal(quoted.portraitPhoto, context === 'quote');
        assert.equal(layout('video', 720, 1280, context).frameAspect, 16 / 9);
        assert.equal(layout('animated_gif', 498, 402, context).frameAspect, 16 / 9);
    }
    for (const [width, height] of [[360, 640], [600, 900], [750, 1000], [800, 1000]]) {
        const previewAspect = Math.max(width / height, 3 / 4);
        for (const context of ['quote', 'quote-detail', 'quote-detail-expanded']) {
            const photo = layout('photo', width, height, context);
            assert.equal(photo.sourceAspect, width / height);
            assert.equal(photo.frameAspect, previewAspect);
            assert.equal(photo.photoCapWidth, context === 'quote' ? 510 * previewAspect : null);
        }
        assert.equal(layout('photo', width, height).frameAspect, width / height);
    }
    const expandedQuote = layout('photo', 2816, 3072, 'quote-detail-expanded');
    assert.equal(expandedQuote.frameAspect, 2816 / 3072);
    assert.equal(expandedQuote.maxWidth, null);
    assert.equal(expandedQuote.photoCapWidth, null);
    assert.equal(expandedQuote.portraitPhoto, false);
    assert.equal(layout('video', 1639, 2048, 'quote-detail-expanded').frameAspect, 16 / 9);
    assert.equal(layout('animated_gif', 1639, 2048, 'quote-detail-expanded').frameAspect, 16 / 9);
    assert.ok(Math.abs(layout('video', 720, 742).maxWidth - 494.8787062) < 0.00001);
    assert.equal(layout('video', 480, 472).maxWidth, null);
    assert.equal(layout('animated_gif', 404, 512).frameAspect, 1);
    assert.equal(layout('animated_gif', 404, 512).maxWidth, null);
    assert.equal(layout('animated_gif', 746, 640).frameAspect, 1.165625);
    assert.equal(layout('photo', 637, 130).frameAspect, 4.9);
    assert.equal(layout('photo', 1634, 67).frameAspect, 5);

    // Playback metadata can differ from a poster; missing or invalid dimensions
    // must not leave a collapsed frame or produce invalid CSS values.
    const playback = layout('video', 1600, 900, 'detail', { aspect_ratio: [3, 4] });
    assert.equal(playback.sourceAspect, 0.75);
    assert.equal(playback.maxWidth, 382.5);
    assert.equal(layout('video', null, null, 'feed', { aspect_ratio: [3, 4] }).frameAspect, 0.75);
    for (const dimensions of [[null, null], [0, 100], [-2, 100], ['bad', 100], [Infinity, 2]]) {
        assert.equal(layout('photo', ...dimensions).frameAspect, 16 / 9);
        assert.equal(layout('animated_gif', ...dimensions).frameAspect, 1);
    }
    for (const aspect_ratio of [[true, 1], [0, 1], [1, -1], [Infinity, 1], [1], '3:4']) {
        assert.equal(layout('video', 16, 9, 'feed', { aspect_ratio }).frameAspect, 16 / 9);
    }
});

test('saved media and Articles remain readable with unavailable warnings and no text', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScriptsWith('articles.js'), '({ tweetApp })');
    const app = immediateComponent(tweetApp());
    const missing = {
        tweet_id: 'saved', text: '', media: [], author: { id: '1', username: 'a', display_name: 'A' }, collections: [],
        availability: { state: 'unavailable', reason: 'deleted_by_author' },
        placeholder: false, display: { text_missing: true },
    };
    // Saved media, an Article or a link card picture is something to show, so the model
    // doesn't mark the text missing (see test_post_model.py).
    for (const [content, shown] of [
        [{ media: [{ type: 'photo', download: { path: '/media/saved.jpg' } }] }, /<img[^>]* src="\/media\/saved\.jpg"/],
        [{ article: { title: 'Saved article', content_text: 'Saved article body', status: 'body_present' } }, /Saved article<[\s\S]*Saved article body/],
        [{ card: { type: 'summary_large_image', title: null, description: null, domain: null, url: null, image: '/api/v1/tweets/1/media/link-card%3Aab' } },
            /<img[^>]* src="\/api\/v1\/tweets\/1\/media\/link-card%3Aab"/],
    ]) {
        const tweet = { ...missing, ...content, placeholder: false, display: { text_missing: false } };
        assert.equal(app.isPlaceholderTweet(tweet), false);
        assert.equal(app.isTextPlaceholderTweet(tweet), false);
        assert.doesNotMatch(app.formatText(tweet), /post-placeholder/);
        assert.match(app.missingBadge(tweet), /deleted by its author/);
        assert.notEqual(app.renderActionBar(tweet), '');
        assert.match(app.renderFeedCard(tweet), shown, 'its card shows what was saved');
    }
    assert.equal(app.isTextPlaceholderTweet(missing), true);
    assert.equal(app.isPlaceholderTweet({ ...missing, placeholder: true }), true);
});

test('link cards show archived large images and summary thumbnails', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({ tweetApp })');
    const app = immediateComponent(tweetApp());
    for (const type of ['summary', 'summary_large_image']) {
        const card = { type, title: 'A saved story', description: null, domain: null, url: null, image: '/api/v1/tweets/1/media/link-card%3Aab' };
        const tweet = { card, media: [] };
        const html = app.renderCard(tweet);
        assert.match(html, /<img src="\/api\/v1\/tweets\/1\/media\/link-card%3Aab" alt=""/);
        assert.match(html, /A saved story/);
        assert.equal(html.includes('link-card-summary'), type === 'summary');
        assert.doesNotMatch(html, /src="https?:/);
        card.image = null;
        assert.doesNotMatch(app.renderCard(tweet), /<img/);
        assert.match(app.renderCard(tweet), /A saved story/);
        // Only archived pictures draw; the model never links a remote one.
        card.image = 'https://host/remote.jpg';
        assert.doesNotMatch(app.renderCard(tweet), /<img/);
    }
});

test('media grid sources and posters are escaped inside their attributes', () => {
    const app = immediateComponent(loadScripts(browserContext(), appScripts(), 'tweetApp')());
    const odd = '/media/1/a"b&c<d>.jpg';
    const photo = { type: 'photo', url: 'https://pbs.twimg.com/media/p.jpg', width: 10, height: 10, download: { path: odd } };
    const video = { type: 'video', download: { path: '/media/1/v"x.mp4', thumbnail_path: odd } };
    const escaped = '/media/1/a&quot;b&amp;c&lt;d&gt;.jpg';
    for (const markup of [app.renderMediaGrid([photo]), app.renderMediaGrid([photo, video]), app.renderMediaGrid([video])]) {
        assert.doesNotMatch(markup, /a"b|v"x|&c<d>/);
    }
    assert.ok(app.renderMediaGrid([photo]).includes(`<img src="${escaped}?preview=1"`));
    const single = app.renderMediaGrid([video]);
    assert.ok(single.includes('src="/media/1/v&quot;x.mp4"'));
    assert.ok(single.includes(`poster="${escaped}"`));
    assert.ok(app.renderMediaGrid([photo, video]).includes(`<img src="${escaped}?preview=1"`));
});

test('feed cards show a JPEG from its preview, and the viewer swaps in the original once decoded', async () => {
    const context = browserContext();
    const created = [];
    const decodes = [];
    context.Image = class {
        set src(value) { created.push(value); }
        decode() { return new Promise((resolve, reject) => decodes.push({ resolve, reject })); }
    };
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    const preview = (url, fields = {}) => app.mediaPreview({ type: 'photo', url, download: { path: '/media/1/3_1' }, ...fields });
    assert.equal(preview('https://pbs.twimg.com/media/p.jpg'), '/media/1/3_1?preview=1');
    assert.equal(preview('https://pbs.twimg.com/media/p.JPEG?name=orig'), '/media/1/3_1?preview=1');
    assert.equal(preview('https://pbs.twimg.com/media/p.png'), null);
    assert.equal(preview(undefined), null, 'a photo whose format is unknown shows as it is');
    assert.equal(preview('https://pbs.twimg.com/media/p.jpg', { type: 'video' }), null);
    assert.equal(preview('https://pbs.twimg.com/media/p.jpg', { download: { path: null } }), null, 'nothing is saved to preview');

    app.lightboxMedia = [{ type: 'photo', src: '/media/1/3_1', preview: '/media/1/3_1?preview=1' }, { type: 'photo', src: '/media/1/3_2', preview: null }];
    assert.equal(app.lightboxPhotoSource(0), '/media/1/3_1?preview=1', 'opens from the preview the feed has');
    assert.equal(app.lightboxPhotoSource(0), '/media/1/3_1?preview=1');
    assert.deepEqual(created, ['/media/1/3_1'], 'the original is requested once');
    assert.equal(app.lightboxPhotoSource(1), '/media/1/3_2', 'a picture without a preview shows as it is');
    assert.equal(created.length, 1);
    decodes[0].resolve();
    await Promise.resolve();
    assert.equal(app.lightboxPhotoSource(0), '/media/1/3_1');

    // An original that fails stays on the preview, and the next render asks again.
    app.lightboxMedia = [{ type: 'photo', src: '/media/2/3_1', preview: '/media/2/3_1?preview=1' }];
    app.lightboxPhotoSource(0);
    decodes[1].reject(new Error('gone'));
    await Promise.resolve();
    assert.equal(app.lightboxPhotoSource(0), '/media/2/3_1?preview=1');
    assert.deepEqual(created, ['/media/1/3_1', '/media/2/3_1', '/media/2/3_1']);
});

test('feed media loads lazily and tweets render without mutating their data', () => {
    const app = immediateComponent(loadScripts(browserContext(), appScripts(), 'tweetApp')());
    const photo = { type: 'photo', url: 'https://pbs.twimg.com/media/p.jpg', width: 10, height: 10, download: { path: '/media/1/p.jpg' } };
    const video = { type: 'video', download: { path: '/media/1/v.mp4', thumbnail_path: '/media/1/v.jpg' } };
    const bare = { type: 'video', download: { path: '/media/1/w.mp4' } };
    assert.match(app.renderMediaGrid([photo]), /<img src="\/media\/1\/p\.jpg\?preview=1" loading="lazy" decoding="async"/);
    assert.match(app.renderMediaGrid([photo, video]), /loading="lazy" decoding="async"/);
    assert.match(app.renderMediaGrid([video]), /preload="none"/);
    assert.match(app.renderMediaGrid([bare]), /preload="metadata"/);

    const tweet = {
        tweet_id: '1', collections: [{ name: 'bookmarks', added_at: null, synced_at: null, folder_id: null }],
        quoted_tweet: { tweet_id: '2', text: 'q' },
    };
    const before = JSON.stringify(tweet);
    app.renderFeedCard(tweet);
    assert.equal(JSON.stringify(tweet), before);
    app.renderActionBar(tweet);
    app.renderActionBar(tweet);
    assert.deepEqual(JSON.parse(JSON.stringify(tweet.collections)), [{ name: 'bookmarks', added_at: null, synced_at: null, folder_id: null }]);
});

test('gallery preference defaults to the post date and changes the already rendered feed', () => {
    const context = browserContext();
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    assert.equal(app.mediaGallery, 'date');
    const calls = [];
    app.tweets = [{tweet_id: 'keep'}];
    app.renderFeedList = tweets => calls.push(tweets);
    app.setMediaGallery('carousel');
    assert.equal(context.localStorage.getItem('tvx-media-gallery'), 'carousel');
    assert.equal(calls[0], app.tweets);
    app.setMediaGallery('carousel');
    assert.equal(calls.length, 1);
    app.setMediaGallery('grid');
    assert.equal(context.localStorage.getItem('tvx-media-gallery'), 'grid');
    assert.equal(calls.length, 2);
    app.setMediaGallery('unknown');
    assert.equal(app.mediaGallery, 'date');
    assert.equal(context.localStorage.getItem('tvx-media-gallery'), 'date');
    const html = pageHtml();
    assert.match(html, /class="nook-theme-tile nook-layout-tile" aria-label="Grid" :aria-checked="mediaGallery === 'grid'" @click="setMediaGallery\('grid'\)"/);
    assert.match(html, /role="radio" class="nook-theme-tile nook-layout-tile" aria-label="Carousel" :aria-checked="mediaGallery === 'carousel'" @click="setMediaGallery\('carousel'\)"/);
    assert.match(html, /role="radio" class="nook-theme-tile nook-layout-tile" aria-label="By post date" :aria-checked="mediaGallery === 'date'" @click="setMediaGallery\('date'\)"/);
});

test('date-based media layout uses the UTC launch day and ignores archive dates', () => {
    const app = immediateComponent(loadScripts(browserContext(), appScripts(), 'tweetApp')());
    app.mediaGallery = 'date';
    const photos = Array(2).fill({type:'photo', width:480, height:480, download:{path:'/media/p.webp'}});
    const hasCarousel = created_at => app.renderMediaGrid(photos, 'feed', {created_at}).includes('media-carousel-track');
    assert.equal(hasCarousel('2026-07-09T23:59:59.999Z'), false);
    assert.equal(hasCarousel('2026-07-10T00:00:00Z'), true);
    assert.equal(hasCarousel('2026-07-09T20:00:00-04:00'), true);
    assert.equal(hasCarousel('2026-07-10T00:59:59+01:00'), false);
    assert.equal(hasCarousel('Fri Jul 10 00:00:00 +0000 2026'), true);
    for (const created of [undefined, '', 'unknown', null]) assert.equal(hasCarousel(created), false);
    assert.equal(app.useCarouselForTweet({created_at:'2020-01-01T00:00:00Z', synced_at:'2026-10-20T00:00:00Z'}), false);
    assert.equal(app.useCarouselForTweet({synced_at:'2026-10-20T00:00:00Z'}), false);
    const single = app.renderMediaGrid(photos.slice(0, 1), 'feed', {created_at:'2020-01-01'});
    assert.equal(app.renderMediaGrid(photos.slice(0, 1), 'feed', {created_at:'2026-10-20'}), single);
    app.mediaGallery = 'carousel';
    assert.equal(hasCarousel('2020-01-01T00:00:00Z'), true);
    app.mediaGallery = 'grid';
    assert.equal(hasCarousel('2026-10-20T00:00:00Z'), false);
});

test('quoted and reposted media use their original posting dates independently', () => {
    const app = immediateComponent(loadScripts(browserContext(), appScripts(), 'tweetApp')());
    app.mediaGallery = 'date';
    const photos = Array(2).fill({type:'photo', width:480, height:480, download:{path:'/media/p.webp'}});
    const parent = {tweet_id:'1', text:'New quote', created_at:'2026-10-20T00:00:00Z', media:photos,
        quoted_tweet:{tweet_id:'2', text:'Old photos', created_at:'2020-01-01T00:00:00Z', media:photos}};
    assert.match(app.renderMediaGrid(parent.media, 'detail', parent), /media-carousel-track/);
    assert.doesNotMatch(app.renderQuoteCard({...parent, media:[]}), /media-carousel-track/);
    parent.quoted_tweet.created_at = '2026-07-10T00:00:00Z';
    assert.match(app.renderQuoteCard({...parent, media:[]}), /media-carousel-track/);
    const repost = {tweet_id:'3', text:'', author:{}, media:[], created_at:parent.created_at,
        retweeted_tweet:{tweet_id:'4', text:'Original', author:{}, media:photos, created_at:'2020-01-01T00:00:00Z'}};
    assert.equal(app.useCarouselForTweet(repost), false);
    assert.doesNotMatch(app.renderFeedCard(repost), /media-carousel-track/);
    delete repost.retweeted_tweet.created_at;
    assert.doesNotMatch(app.renderFeedCard(repost), /media-carousel-track/, 'an undated original must not borrow its newer repost date');
    repost.retweeted_tweet.created_at = '2026-10-01T00:00:00Z';
    repost.created_at = '2020-01-01T00:00:00Z';
    assert.equal(app.useCarouselForTweet(repost), true);
});

test('carousel uses shared heights, native pair packing, and independent quoted proportions', () => {
    const app = immediateComponent(loadScripts(browserContext(), appScripts(), 'tweetApp')());
    const portrait = {type:'photo', width:360, height:640};
    const landscape = {type:'photo', width:640, height:360};
    const square = {type:'photo', width:480, height:480};
    const panorama = {type:'photo', width:1000, height:160};
    assert.equal(app.mediaCarouselLayout([portrait, landscape]).height,
        `calc((100cqw - 4px) / ${9 / 16 + 16 / 9})`);
    assert.equal(app.mediaCarouselLayout([square, square]).height, 'calc((100cqw - 4px) / 2)');
    assert.match(app.mediaCarouselLayout([landscape, landscape]).height, /^max\(68cqw,/);
    assert.match(app.mediaCarouselLayout([portrait, landscape, square], 'quote').height, /^min\(66cqw, max\(57\.8cqw,/);
    assert.match(app.mediaCarouselLayout([square, square, square], 'quote').height, /\/ 1\.67\)/);
    assert.equal(app.mediaCarouselLayout([portrait, panorama]).maxAspect, 9 / 4);
    assert.equal(app.mediaCarouselLayout([portrait, panorama]).height, 'calc((100cqw - 20px) / 2.8125)');
    assert.ok(app.mediaCarouselLayout([portrait, portrait, portrait], 'quote').height.startsWith('min(66cqw,'));
    assert.ok(app.mediaCarouselLayout([portrait, portrait, portrait]).height.includes(String(1.67 * 9 / 16)));
    assert.ok(Number.isFinite(app.mediaCarouselLayout([{}, {}]).maxAspect));
});

test('phone layout follows the X app: strip heights, dates, large link cards, compact nested quotes', () => {
    const context = browserContext();
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    const portrait = {type:'photo', width:360, height:640};
    const landscape = {type:'photo', width:640, height:360};
    assert.equal(app.mediaCarouselLayout([portrait, landscape, landscape]).appHeight,
        `clamp(68cqw, calc(59.5cqw / ${9 / 16}), 100cqw)`);
    const pair = app.mediaCarouselLayout([portrait, landscape]);
    assert.equal(pair.appHeight, pair.height);
    assert.equal(app.mediaCarouselLayout([portrait, portrait, portrait], 'quote').appHeight, null);

    assert.equal(app.formatAppDate(new Date(Date.now() - 3 * 86400e3 - 5000).toISOString()), '3d');
    assert.equal(app.formatAppDate(new Date(Date.now() - 2 * 3600e3 - 5000).toISOString()), '2h');
    assert.equal(app.dateLabel('2024-01-05T12:00:00Z'),
        '<span class="date-web">Jan 5, 2024</span><span class="date-app">1/5/24</span>');
    assert.match(app.dateLabel('2024-01-05T12:00:00Z', true), /<span class="date-app">[^<]+ · 1\/5\/24<\/span>/);

    const html = app.renderCard({card: {
        type: 'summary_large_image', title: 'Headline <b>', description: null, domain: 'example.com',
        url: null, image: '/api/v1/tweets/1/media/link-card%3Aab',
    }});
    assert.match(html, /class="link-card link-card-large /);
    assert.match(html, /<span class="link-card-overlay-title">Headline &lt;b&gt;<\/span><\/div>/);
    assert.match(html, /<div class="link-card-from">From example\.com<\/div>/);

    const outer = {quoted_tweet: {quoted_tweet: {tweet_id: '3', text: 'Nested'}, media: [{type: 'photo'}]}};
    assert.equal(app.isMediaQuotingMedia(outer), false);
    context.matchMedia = query => ({matches: query === '(max-width: 640px)'});
    assert.equal(app.isMediaQuotingMedia(outer), true);
    assert.equal(app.isMediaQuotingMedia({...outer, quoted_tweet: {}}), false);
    // A nested quote that can't be shown takes no card's place.
    const unavailable = {...outer.quoted_tweet, quoted_tweet: {tweet_id: '3', placeholder: true}};
    assert.equal(app.isMediaQuotingMedia({quoted_tweet: unavailable}), false);
});

test('phone carousel scrolls freely by touch and its padding opens the post', () => {
    const css = pageCss();
    // pointer-events: none on a scroller stops iOS touch scrolling even when its children accept touches.
    assert.doesNotMatch(css, /\.media-carousel-track \{ pointer-events: none; \}/);
    // Its padding opens the post, so it keeps the post's pointer cursor.
    assert.doesNotMatch(css.match(/\.media-carousel-track \{[^}]*\}/)[0], /cursor/);
    assert.match(css, /@media \(max-width: 640px\)[\s\S]*\.media-carousel-track \{\s*scroll-snap-type: none;\s*\}/);
    assert.match(css, /@media \(hover: none\) \{\s*\.media-carousel-arrow \{ display: none; \}/);

    const app = immediateComponent(loadScripts(browserContext(), appScripts(), 'tweetApp')());
    const opened = [];
    app.openThread = id => opened.push(id);
    const node = (classes, dataset = {}, parentElement = null) => ({
        tagName: 'DIV', dataset, parentElement,
        classList: {contains: name => classes.includes(name)},
        closest(selector) {
            const matches = (el, part) => part === '[data-lightbox-media]'
                ? 'lightboxMedia' in el.dataset : el.classList.contains(part.slice(1));
            for (let el = this; el; el = el.parentElement) {
                if (selector.split(',').some(part => matches(el, part.trim()))) return el;
            }
            return null;
        },
    });
    // The feed's markup: the carousel carries the lightbox data inside the media wrapper.
    const list = node([]);
    const card = node([], {action: 'thread', threadId: '7'}, list);
    const media = node([], {action: 'media'}, card);
    const carousel = node(['media-carousel'], {action: 'stop', lightboxMedia: '[]'}, media);
    const track = node(['media-carousel-track'], {}, node(['media-carousel-nav'], {}, carousel));
    const item = node(['media-carousel-item'], {}, track);
    const click = target => {
        let stopped = false;
        app.handleFeedClick({target, stopPropagation: () => { stopped = true; }}, list);
        return stopped;
    };
    assert.equal(click(track), false);
    assert.deepEqual(opened, ['7']);
    assert.equal(click(item), true);
    assert.deepEqual(opened, ['7']);

    // A quoted carousel bleeds into the quote's padding, which opens the quote.
    const quote = node(['quote-card'], {action: 'quote', threadId: '9'}, card);
    const quoteMedia = node(['quote-media'], {action: 'stop'}, quote);
    const quoteCarousel = node(['media-carousel'], {action: 'stop', lightboxMedia: '[]'}, quoteMedia);
    const quoteTrack = node(['media-carousel-track'], {}, node(['media-carousel-nav'], {}, quoteCarousel));
    const quoteItem = node(['media-carousel-item'], {}, quoteTrack);
    assert.equal(click(quoteTrack), true);
    assert.deepEqual(opened, ['7', '9']);
    assert.equal(click(quoteItem), true);
    assert.deepEqual(opened, ['7', '9']);

    // Thread views wrap x-html media in stopMediaClick, which lets the same gaps through.
    const stops = target => {
        let stopped = false;
        app.stopMediaClick({target, stopPropagation: () => { stopped = true; }});
        return stopped;
    };
    assert.equal(stops(track), false);
    assert.equal(stops(item), true);
    assert.equal(stops(node([], {}, media)), true);
    const html = pageHtml();
    assert.doesNotMatch(html, /x-html="[^"]*renderMediaGrid\([^"]*"[^>]*@click\.stop/);
    assert.doesNotMatch(html, /renderMediaGrid\([^"]*"[^>]*\$event\.stopPropagation\(\)/);
    // Alpine binds handlers inside x-html, so the carousel itself must not stop clicks.
    app.mediaGallery = 'carousel';
    const photos = Array(2).fill({type: 'photo', width: 480, height: 480, download: {path: '/media/p.webp'}});
    const strip = app.renderMediaGrid(photos, 'feed', null);
    assert.match(strip, /media-carousel-track/);
    assert.doesNotMatch(strip.match(/<div class="media-carousel [^>]*>/)[0], /@click/);
});

test('phone avatar shrinks to clear a scrolled carousel and restores at the first photo', () => {
    const context = browserContext();
    context.window.matchMedia = query => ({matches: query.includes('(max-width: 640px)')});
    const app = loadScripts(context, appScripts(), 'window');
    const avatar = (() => {
        const classes = new Set(['avatar']);
        const props = {};
        return {
            offsetHeight: 48, props, classes,
            getBoundingClientRect: () => ({top: 159}),
            classList: {contains: name => classes.has(name), toggle: (name, on) => on ? classes.add(name) : classes.delete(name)},
            style: {setProperty: (name, value) => { props[name] = value; }, getPropertyValue: name => props[name] || ''},
        };
    })();
    const buttons = {'.media-carousel-previous': {}, '.media-carousel-next': {}};
    const track = (stripTop, quote = false) => ({
        scrollLeft: 0, scrollWidth: 900, clientWidth: 430,
        firstElementChild: {getBoundingClientRect: () => ({top: stripTop})},
        parentElement: {querySelector: selector => buttons[selector]},
        closest: selector => selector === '.quote-card' ? (quote ? {} : null)
            : {querySelector: () => avatar},
    });
    const strip = track(199);
    strip.scrollLeft = 40;
    app.tweetNookGalleryScroll(strip);
    assert.equal(avatar.classes.has('avatar-yield'), true);
    assert.equal(avatar.props['--avatar-yield-scale'], (34 / 48).toFixed(3), 'X: strip top - avatar top - 6pt');
    assert.equal(avatar.props['--avatar-yield-shift'], `${(18 - 34 / 2).toFixed(2)}px`, 'centered 18pt below the resting top');
    strip.scrollLeft = 0;
    app.tweetNookGalleryScroll(strip);
    assert.equal(avatar.classes.has('avatar-yield'), false);

    const low = track(260);
    low.scrollLeft = 40;
    delete avatar.props['--avatar-yield-scale'];
    app.tweetNookGalleryScroll(low);
    assert.equal(avatar.props['--avatar-yield-scale'], '1.000');
    assert.equal(avatar.classes.has('avatar-yield'), false, 'strips 54pt or more below the avatar leave it alone');
    const quoted = track(199, true);
    quoted.scrollLeft = 40;
    app.tweetNookGalleryScroll(quoted);
    assert.equal(avatar.classes.has('avatar-yield'), false, 'quoted strips stay inside their card');

    const dots = [0, 1, 2, 3].map(() => {
        const props = {};
        return {props, style: {setProperty: (name, value) => { props[name] = value; }}};
    });
    const dotted = track(207);
    dotted.parentElement.parentElement = {querySelector: selector =>
        selector === ':scope > .media-carousel-dots' ? {children: dots} : null};
    dotted.scrollLeft = 470 * 1.5 / 3;  // halfway between the second and third photo
    app.tweetNookGalleryScroll(dotted);
    assert.deepEqual(dots.map(dot => dot.props['--dot-active']), ['0.000', '0.500', '0.500', '0.000']);

    const css = pageCss();
    assert.match(css, /\.avatar\.avatar-yield \{\s*transform: translateY\(var\(--avatar-yield-shift, 0\)\) scale\(var\(--avatar-yield-scale, 1\)\);/);
    assert.match(css, /\.feed-card \[data-action="media"\] > \.mt-3 \{\s*margin-top: 8px;/);
    assert.match(css, /\.media-carousel-dots > span \{\s*width: calc\(12px \+ 10px \* var\(--dot-active, 0\)\);/);
    assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{[^}]*\.thread-row > \.avatar \{\s*transition: transform 160ms ease;/);
});

test('optional carousel preserves original indices, placeholders, GIFs, and single-media markup', () => {
    const context = browserContext();
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    const photo = {type:'photo', width:360, height:640, download:{path:'/media/p.webp'}};
    const gif = {type:'animated_gif', width:480, height:480, download:{path:'/media/g.mp4'}};
    const video = {type:'video', width:640, height:360, download:{path:'/media/v.mp4'}};
    const missing = {type:'photo', width:480, height:480};
    const single = app.renderMediaGrid([photo]);
    const original = app.renderMediaGrid([photo, video]);
    app.mediaGallery = 'carousel';
    assert.equal(app.renderMediaGrid([photo]), single);
    const html = app.renderMediaGrid([missing, photo, gif, video]);
    assert.equal((html.match(/class="media-carousel-item"/g) || []).length, 4);
    assert.doesNotMatch(html, /media-carousel-dots/);
    const dotted = app.renderMediaGrid([photo, gif, video], 'feed', null, {indicator: true});
    assert.match(dotted, /<div class="media-carousel-dots" aria-hidden="true"><span style="--dot-active: 1"><\/span>(<span style="--dot-active: 0"><\/span>){2}<\/div><div class="media-carousel-nav">/);
    assert.doesNotMatch(app.renderMediaGrid([photo, gif], 'detail', null, {indicator: true}), /media-carousel-dots/);
    assert.ok(html.includes('Media not downloaded'));
    assert.match(html, /tweetNookOpenLightbox\(this, 0\)/);
    assert.match(html, /tweetNookOpenGif\(event, this, 1\)/);
    assert.match(html, /data-video-custom/);
    assert.match(html, /aria-label="Media 4 of 4"/);
    assert.match(html, /M12\.957 4\.54L20\.414 12/, 'use the native arrow with a stem');
    app.mediaGallery = 'grid';
    assert.equal(app.renderMediaGrid([photo, video]), original);
    assert.doesNotMatch(app.renderMediaGrid([photo, gif, video, missing]), /media-carousel/);
});

test('large photo galleries follow the layout preference and keep all photos in the lightbox', () => {
    const context = browserContext();
    const { tweetApp, tweetNookLightboxMedia } = loadScripts(context, appScripts(), '({tweetApp, tweetNookLightboxMedia})');
    const app = immediateComponent(tweetApp());
    const photo = n => ({type:'photo', width:480, height:480, download:{path:`/media/p${n}.jpg`}});
    const photos = Array.from({length: 8}, (_, i) => photo(i + 1));
    const old = {created_at:'2020-01-01T00:00:00Z'};
    const recent = {created_at:'2026-07-10T00:00:00Z'};
    for (const style of ['grid', 'date', 'carousel']) {
        app.mediaGallery = style;
        for (const context of ['feed', 'quote', 'detail']) {
            for (const tweet of [old, recent]) {
                const markup = app.renderMediaGrid(photos, context, tweet);
                const carousel = style === 'carousel' || (style === 'date' && tweet === recent);
                assert.equal(markup.includes('media-carousel-track'), carousel, `${style} ${context} ${tweet.created_at}`);
                assert.match(markup, /tweetNookOpenLightbox\(this, 7\)/);
                const [gallery] = parseFakeHTML(markup);
                const holder = gallery.hasAttribute('data-lightbox-media') ? gallery : gallery.querySelector('[data-lightbox-media]');
                assert.deepEqual(tweetNookLightboxMedia(holder).map(item => item.src), photos.map(item => item.download.path));
                if (carousel) {
                    assert.match(markup, /aria-label="Media 8 of 8"/);
                    assert.doesNotMatch(markup, /media-photo-grid-more/);
                } else {
                    const [grid] = parseFakeHTML(markup);
                    assert.equal(grid.children.length, 8);
                    assert.equal(grid.children.filter(tile => tile.hasAttribute('hidden')).length, 2);
                    assert.equal(grid.children[5].querySelector('button').getAttribute('aria-label'), 'Show 2 more photos');
                }
            }
        }
    }
    app.mediaGallery = 'grid';
    assert.match(app.renderMediaGrid(photos.slice(0, 4)), /grid-cols-2 grid-rows-2/);
    assert.match(app.renderMediaGrid(photos.slice(0, 5)), /data-five-photos/);
    assert.doesNotMatch(app.renderMediaGrid(photos.slice(0, 6)), /data-five-photos|media-photo-grid-more/);
    for (const type of ['video', 'animated_gif']) {
        assert.match(app.renderMediaGrid([...photos.slice(0, 4), {type}]), /media-carousel-track/);
    }
    const missing = {type: 'photo'};
    const markup = app.renderMediaGrid([...photos.slice(0, 5), missing, photos[6]]);
    assert.match(markup, /Show 1 more photo/);
    assert.match(markup, /tweetNookOpenLightbox\(this, 5\)/);
});

run();
