'use strict';

const assert = require('node:assert/strict');
const { appScripts, pageHtml } = require('./page_scripts.cjs');
const {
    WEB_FIXTURE,
    browserContext,
    dispatchFeed,
    feedListApp,
    immediateComponent,
    loadScripts,
    serverRun,
    serverStatus,
    test,
    run,
    pageCss,
} = require('./web_harness.cjs');

test('tweet fetching encodes search state, hydrates pagination, appends, and reports errors', async () => {
    const context = browserContext();
    const calls = [];
    let responseData = {
        tweets: [{ tweet_id: '1' }],
        next_cursor: 'c1',
        total: 5,
    };
    context.fetch = async url => {
        calls.push(url);
        return {
            ok: true,
            status: 200,
            async json() {
                return responseData;
            },
        };
    };
    const { tweetApp } = loadScripts(
        context,
        appScripts(),
        '({tweetApp})',
    );
    const app = immediateComponent(tweetApp());
    app.collectionFilter = 'likes';
    app.sortOrder = 'default';
    app.searchQuery = 'from:alice night sky';

    await app.search();
    assert.equal(
        calls[0],
        '/api/v1/tweets?collection=likes&sort=default&q=from%3Aalice%20night%20sky&cursor=',
    );
    assert.deepEqual(Array.from(app.tweets, tweet => tweet.tweet_id), ['1']);
    assert.equal(app.total, 5);
    assert.equal(app.hasMore, true);
    assert.equal(app.loading, false);
    app.total = null;
    assert.equal(app.resultCountLabel(), 'Counting… Results');
    app.total = 3482;
    assert.equal(app.resultCountLabel(), '3,482 Results');

    responseData = { tweets: [{ tweet_id: '2' }], next_cursor: null, total: null };
    // The draft in the editor does not describe the page on screen.
    app.searchQuery = '';
    assert.equal(app.resultCountLabel(), '3,482 Results');
    await app.fetchTweets(true);
    assert.equal(calls[1], '/api/v1/tweets?collection=likes&sort=default&q=from%3Aalice%20night%20sky&cursor=c1');
    assert.equal(app.total, 3482, 'a continuation page leaves the total to the first');
    assert.deepEqual(Array.from(app.tweets, tweet => tweet.tweet_id), ['1', '2']);
    assert.equal(app.hasMore, false);
    assert.equal(app.loadingMore, false);

    context.fetch = async () => ({
        ok: false,
        status: 503,
        async json() {
            return { detail: { code: 'unavailable', message: 'temporarily unavailable' } };
        },
    });
    await app.fetchTweets();
    assert.equal(app.error, 'temporarily unavailable');
    assert.deepEqual(Array.from(app.tweets), []);
});

test('text counts arrive independently, survive append, and ignore an older search', async () => {
    const context = browserContext();
    const counts = [];
    context.fetch = async (url, options) => {
        if (url.startsWith('/api/v1/tweets/count?')) {
            return new Promise(resolve => counts.push({url, options, resolve}));
        }
        return {ok: true, status: 200, json: async () => ({
            tweets: [{tweet_id: url.endsWith('cursor=c1') ? '2' : '1'}],
            next_cursor: 'c1', total: null,
        })};
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.searchQuery = 'gif is:reply';
    await app.search();
    assert.equal(app.loading, false);
    assert.equal(app.tweets.length, 1);
    assert.equal(app.total, null);
    assert.equal(counts[0].url, '/api/v1/tweets/count?collection=likes&q=gif%20is%3Areply');
    counts[0].resolve({ok: true, json: async () => ({total: 42})});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(app.resultCountLabel(), '42 Results');
    await app.fetchTweets(true);
    assert.equal(app.total, 42);
    assert.equal(counts.length, 1);

    await app.fetchTweets();
    app.searchQuery = 'cats';
    await app.search();
    assert.equal(counts[1].options.signal.aborted, true);
    counts[2].resolve({ok: true, json: async () => ({total: 8})});
    counts[1].resolve({ok: true, json: async () => ({total: 99})});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(app.total, 8);

    await app.fetchTweets();
    counts[3].resolve({ok: false, json: async () => ({detail: {code: 'error', message: 'failed'}})});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(app.resultCountLabel(), 'Count unavailable · Results');
    assert.equal(app.tweets.length, 1);
});

test('a complete first text page supplies its own count, including zero', async () => {
    const context = browserContext();
    let tweets = [{tweet_id: '1'}];
    const calls = [];
    context.fetch = async url => {
        calls.push(url);
        return {ok: true, status: 200, json: async () => ({tweets, next_cursor: null, total: null})};
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.searchQuery = 'gif is:reply';
    await app.search();
    assert.equal(app.resultCountLabel(), '1 Result');
    tweets = [];
    await app.fetchTweets();
    assert.equal(app.resultCountLabel(), '0 Results');
    // The one count asked for is of descriptions, which the empty page may offer.
    const counts = calls.filter(url => url.includes('/count?'));
    assert.deepEqual(counts, ['/api/v1/tweets/count?collection=likes&q=gif%20is%3Areply%20in%3Adescription']);
});

test('a search that finds nothing offers the descriptions it would match', async () => {
    const context = browserContext();
    const calls = [];
    let counted = { ok: true, status: 200, json: async () => ({ total: 12 }) };
    context.fetch = async url => {
        calls.push(url);
        if (url.includes('/count?')) return counted;
        return { ok: true, status: 200, json: async () => ({ tweets: [], next_cursor: null, total: null }) };
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.collectionFilter = 'all';
    app.sortOrder = 'newest';
    app.searchQuery = 'red bike';
    await app.search();
    await new Promise(resolve => setTimeout(resolve));
    assert.equal(app.loading, false);
    assert.equal(calls[1], '/api/v1/tweets/count?collection=all&q=red%20bike%20in%3Adescription');
    assert.equal(app.descriptionMatches, 12);

    await app.searchDescriptions();
    assert.equal(app.searchQuery, 'red bike in:description');
    assert.match(calls[2], /q=red%20bike%20in%3Adescription&cursor=$/);

    // An archive the status says has no descriptions isn't asked about them.
    const asked = calls.length;
    app.serverStatus = { archive: { empty_filters: ['in:description'] } };
    app.searchQuery = 'red car';
    await app.search();
    await new Promise(resolve => setTimeout(resolve));
    assert.equal(calls.length, asked + 1);
    assert.equal(app.descriptionMatches, 0);
    app.serverStatus = null;

    // A search in: can't be added to, such as one that excludes descriptions, offers nothing.
    counted = { ok: false, status: 400, json: async () => ({ detail: { code: 'invalid_query' } }) };
    app.searchQuery = 'bike -in:description';
    await app.search();
    await new Promise(resolve => setTimeout(resolve));
    assert.equal(app.descriptionMatches, 0);
    assert.ok(pageHtml().includes('x-show="descriptionMatches"'));
});

test('collection counts use the singular and stay put while a search is being typed', () => {
    const { app } = feedListApp();
    app.searchQuery = 'draft';
    for (const [collection, noun] of [['all', 'Tweet'], ['tweets', 'Tweet'], ['likes', 'Like'], ['bookmarks', 'Bookmark']]) {
        app.collectionFilter = collection;
        app.total = 1;
        assert.equal(app.resultCountLabel(), '1 ' + noun);
        app.total = 2;
        assert.equal(app.resultCountLabel(), '2 ' + noun + 's');
    }
});

test('feed cursors survive retries and ignore duplicate membership results', async () => {
    const context = browserContext();
    const calls = [];
    const response = data => ({ok: true, status: 200, json: async () => data});
    let fail = false;
    context.fetch = async url => {
        calls.push(url);
        if (fail) throw new Error('offline');
        return response(calls.length === 1
            ? {tweets: [{tweet_id: '1'}], next_cursor: 'cursor/+=', total: null}
            : {tweets: [{tweet_id: '1'}, {tweet_id: '2'}], next_cursor: null, total: null});
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    await app.fetchTweets();
    fail = true;
    await app.loadMore();
    assert.equal(app.nextCursor, 'cursor/+=');
    assert.equal(app.hasMore, true);
    assert.equal(app.loadingMore, false);
    fail = false;
    await app.loadMore();
    assert.equal(calls[1], calls[2]);
    assert.match(calls[2], /&cursor=cursor%2F%2B%3D$/);
    assert.equal(app.nextCursor, null);
    assert.deepEqual(Array.from(app.tweets, tweet => tweet.tweet_id), ['1', '2']);
});

test('feed ignores stale responses and stops at the last page', async () => {
    const context = browserContext();
    const pending = [];
    context.fetch = url => new Promise(resolve => pending.push({url, resolve}));
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const first = app.fetchTweets();
    app.searchQuery = 'new query';
    const second = app.fetchTweets();
    const resolve = (index, data) => pending[index].resolve({ok: true, status: 200, json: async () => data});
    resolve(0, {tweets: [{tweet_id: 'old'}], next_cursor: null, total: 1});
    await first;
    assert.equal(app.loading, true);
    assert.equal(app.tweets.length, 0);
    resolve(1, {tweets: [{tweet_id: 'new'}], next_cursor: 'n1', total: 2});
    await second;
    assert.equal(app.loading, false);
    assert.equal(app.hasMore, true);
    assert.deepEqual(Array.from(app.tweets, tweet => tweet.tweet_id), ['new']);
    const more = app.loadMore();
    assert.match(pending[2].url, /&cursor=n1$/);
    resolve(2, {tweets: [{tweet_id: 'next'}], next_cursor: null, total: null});
    await more;
    assert.equal(app.hasMore, false);
});

test('a fast reader asks for pages that cover its travel while one loads', async () => {
    const context = browserContext();
    const urls = [];
    context.fetch = url => {
        urls.push(url);
        return Promise.resolve({ok: true, status: 200, json: async () => (
            {tweets: [], total: null, next_cursor: 'c'})});
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    let speed = 0;
    app.feedScrollSpeed = () => speed;
    // 20 cards in 10000 px: 500 px a card.
    app.tweets = Array.from({length: 20}, (_, index) => ({tweet_id: `t${index}`}));
    context.document.documentElement.scrollHeight = 10000;
    // 400 ms of travel: 0 and 10 px/ms need fewer than the default 20 posts, 50 px/ms
    // covers 20000 px (40 cards), 100 px/ms 80 cards, and 1000 px/ms is capped at 100.
    const limits = [0, 10, 50, 100, 1000].map(value => {
        speed = value;
        return app.feedPageLimit();
    });
    assert.deepEqual(limits, [20, 20, 40, 80, 100]);

    speed = 50;
    app.nextCursor = 'c1';
    await app.fetchTweets(true);
    assert.match(urls[0], /&cursor=c1&limit=40$/, 'a continuation page asks for the larger page');
    app.tweets = Array.from({length: 20}, (_, index) => ({tweet_id: `t${index}`}));
    await app.fetchTweets();
    assert.doesNotMatch(urls[1], /limit=/, 'a first page keeps the default size');
    speed = 0;
    app.nextCursor = 'c2';
    await app.fetchTweets(true);
    assert.doesNotMatch(urls[2], /limit=/, 'a reader standing still keeps the default size');
});

test('each appended page asks the sentinel observer for its current state again', async () => {
    const context = browserContext();
    const pending = [];
    context.fetch = url => new Promise(resolve => pending.push({url, resolve}));
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const sentinel = {};
    app.$refs.feedSentinel = sentinel;
    const page = (n, more = true) => ({ok: true, status: 200, json: async () => (
        {tweets: [{tweet_id: `t${n}`}], next_cursor: more ? `c${n}` : null, total: null})});

    const first = app.fetchTweets();
    pending[0].resolve(page(1));
    await first;
    const [observer] = context.intersectionObservers;
    assert.equal(observer.options.rootMargin, '0px 0px 1200px 0px');
    assert.deepEqual(observer.observed, [sentinel]);
    const calls = [];
    const observe = observer.observe.bind(observer);
    const unobserve = observer.unobserve.bind(observer);
    observer.observe = node => { calls.push(['observe', node]); observe(node); };
    observer.unobserve = node => { calls.push(['unobserve', node]); unobserve(node); };

    // Entering the margin loads the next page; reports while it loads start nothing more.
    observer.callback([{ isIntersecting: false }, { isIntersecting: true }]);
    assert.equal(pending.length, 2);
    assert.match(pending[1].url, /&cursor=c1$/);
    observer.callback([{ isIntersecting: true }]);
    assert.equal(pending.length, 2);

    // Once the page lands, the sentinel is observed anew, so a sentinel that never left
    // the margin is reported again instead of stalling the list.
    const second = app.loadMore() || Promise.resolve();
    pending[1].resolve(page(2));
    await second;
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(calls, [['unobserve', sentinel], ['observe', sentinel]]);
    observer.callback([{ isIntersecting: true }]);
    assert.equal(pending.length, 3);
    assert.match(pending[2].url, /&cursor=c2$/);
    observer.callback([{ isIntersecting: false }]);
    assert.equal(pending.length, 3);
});

test('expired like cursor reloads the list once with a fresh cursor', async () => {
    const context = browserContext();
    const calls = [];
    context.fetch = async url => {
        calls.push(url);
        const expired = calls.length === 2;
        return {ok: !expired, status: expired ? 409 : 200, json: async () => expired
            ? {detail: {code: 'cursor_expired', message: 'Like order changed.'}}
            : {tweets: [{tweet_id: String(calls.length)}], next_cursor: 'next', total: 30}};
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    await app.fetchTweets();
    await app.loadMore();
    assert.equal(calls.length, 3);
    assert.match(calls[2], /&cursor=$/);
    assert.equal(app.nextCursor, 'next');
    assert.equal(app.error, null);
    assert.equal(app.loading, false);
    assert.equal(app.loadingMore, false);
    assert.deepEqual(Array.from(app.tweets, tweet => tweet.tweet_id), ['3']);
});

test('random feeds keep one seed across pages and rotate it for a new search', async () => {
    const context = browserContext();
    context.Math = Object.create(Math);
    context.Math.random = () => 0.5;
    const calls = [];
    context.fetch = async url => {
        calls.push(url);
        return {
            ok: true,
            status: 200,
            async json() {
                return { tweets: [], next_cursor: null, total: 0 };
            },
        };
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.sortOrder = 'random';
    app.randomSeed = 12345;

    await app.fetchTweets();
    await app.fetchTweets(true);
    assert.match(calls[0], /random_seed=12345/);
    assert.match(calls[1], /random_seed=12345/);

    app.fetchTweets = () => {};
    app.search();
    assert.notEqual(app.randomSeed, 12345);
});

test('like order is exposed for Likes, preserved during search, and reset on collection change', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const requests = [];
    app.fetchTweets = () => requests.push([app.collectionFilter, app.sortOrder]);
    for (const sort of ['liked_latest', 'liked_earliest']) {
        app.collectionFilter = 'likes';
        app.sortOrder = sort;
        app.searchQuery = 'needle';
        app.search();
        assert.deepEqual(requests.at(-1), ['likes', sort]);
        app.collectionFilter = 'bookmarks';
        app.search();
        assert.deepEqual(requests.at(-1), ['bookmarks', 'newest']);
    }
    app.collectionFilter = 'likes';
    app.searchQuery = '';
    assert.equal(
        JSON.stringify(app.feedOptions('sort').slice(0, 2).map(option => [option.value, option.label])),
        JSON.stringify([
            ['liked_latest', 'Recently liked'],
            ['liked_earliest', 'Earliest liked'],
        ]),
    );
    const html = pageHtml();
    assert.match(html, /x-for="option in feedOptions\('collection'\)"/);
    assert.match(html, /x-for="\(option, index\) in feedOptions\('sort'\)"/);
});

test('feed menus retain null focus transitions and close when focus moves outside', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const html = pageHtml();
    const expression = html.match(/x-ref="feedMenus"[^>]*@focusout="([^"]+)"/)[1];
    const handleFocusOut = new Function('$el', '$event', 'closeFeedMenu', expression);
    const inside = {};
    const outside = {};
    const container = { contains: target => target === inside };
    app.$refs = { feedMenus: { querySelectorAll: () => [] } };
    for (const kind of ['collection', 'sort']) {
        app.openFeedMenu(kind, { focus() {} });
        for (const relatedTarget of [null, inside]) {
            handleFocusOut(container, { relatedTarget }, () => app.closeFeedMenu());
            assert.equal(app.feedMenu, kind);
        }
        handleFocusOut(container, { relatedTarget: outside }, () => app.closeFeedMenu());
        assert.equal(app.feedMenu, null);
    }
});

test('list searching, incremental loading, and back-to-top obey state guards', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(
        context,
        appScripts(),
        '({tweetApp})',
    );
    const app = immediateComponent(tweetApp());
    let fetches = 0;
    app.fetchTweets = append => {
        fetches += append ? 10 : 1;
    };

    app.searchQuery = '';
    app.sortOrder = 'default';
    app.search();
    assert.equal(app.sortOrder, 'liked_latest');
    assert.equal(fetches, 1);

    app.loading = false;
    app.loadingMore = false;
    app.hasMore = true;
    app.loadMore();
    assert.equal(fetches, 11);
    app.hasMore = false;
    app.loadMore();
    assert.equal(fetches, 11);

    const html = pageHtml();
    assert.match(html, /x-show="!loading && hasMore"/);

    app.scrollToTop();
    const scrollOptions = context.__state.scrollCalls.at(-1)[0];
    assert.equal(scrollOptions.top, 0);
    assert.equal(scrollOptions.behavior, 'smooth');

    context.window.matchMedia = query => ({ matches: query === '(prefers-reduced-motion: reduce)' });
    app.scrollToTop();
    const reducedScroll = context.__state.scrollCalls.at(-1)[0];
    assert.equal(reducedScroll.top, 0);
    assert.equal(reducedScroll.behavior, 'instant');
});

test('feeds reuse recent first pages and keep the old list while loading', async () => {
    const context = browserContext();
    const requests = [];
    const pending = new Map();
    context.fetch = url => {
        requests.push(url);
        return new Promise(resolve => pending.set(url, data => resolve({ ok: true, status: 200, json: async () => data })));
    };
    let idle = null;
    context.requestIdleCallback = callback => { idle = callback; };
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    const page = ids => ({ tweets: ids.map(tweet_id => ({ tweet_id })), next_cursor: null, total: ids.length });
    const likes = '/api/v1/tweets?collection=likes&sort=liked_latest&cursor=';
    const all = '/api/v1/tweets?collection=all&sort=newest&cursor=';

    // A startup request made alongside setup is reused by the first load.
    app.requestFeedPage(likes, { speculative: true });
    const first = app.fetchTweets();
    pending.get(likes)(page(['L1']));
    await first;
    assert.deepEqual(requests, [likes]);
    assert.deepEqual(Array.from(app.tweets, tweet => tweet.tweet_id), ['L1']);

    // Loading a list prefetches nothing; pointing at another tab fetches that tab's first page
    // once, and the tab on screen or an unknown one fetches nothing.
    assert.equal(idle, null);
    app.prefetchFeedTab('likes');
    app.prefetchFeedTab('nope');
    assert.deepEqual(requests, [likes]);
    app.prefetchFeedTab('all');
    app.prefetchFeedTab('all');
    assert.deepEqual(requests, [likes, all]);

    app.collectionFilter = 'all';
    app.sortOrder = 'newest';
    const switching = app.fetchTweets();
    assert.equal(app.loading, true);
    assert.deepEqual(Array.from(app.tweets, tweet => tweet.tweet_id), ['L1']);
    pending.get(all)(page(['A1']));
    await switching;
    assert.deepEqual(Array.from(app.tweets, tweet => tweet.tweet_id), ['A1']);

    // Returning to a recent list renders it at once, without a request or loading state.
    app.collectionFilter = 'likes';
    app.sortOrder = 'liked_latest';
    const back = app.fetchTweets();
    assert.equal(app.loading, false);
    await back;
    assert.equal(requests.length, 2);
    assert.deepEqual(Array.from(app.tweets, tweet => tweet.tweet_id), ['L1']);

    // A finished job invalidates cached lists.
    app.activity = { run_id: 'sync' };
    context.fetch = async url => {
        requests.push(url);
        return { ok: true, status: 200, json: async () => (url === '/api/v1/status' ? serverStatus() : page(['A2'])) };
    };
    app.scheduleActivityPoll = () => {};
    await app.fetchActivityStatus(true);
    app.collectionFilter = 'all';
    app.sortOrder = 'newest';
    await app.fetchTweets();
    assert.equal(requests.at(-1), all);
    assert.deepEqual(Array.from(app.tweets, tweet => tweet.tweet_id), ['A2']);
});

test('feed layout hooks load early and skip off-screen work', () => {
    const html = pageHtml();
    const css = pageCss();
    // The feed's own observer watches the sentinel (continueFeedPrefetch), not x-intersect.
    assert.ok(html.includes('<div x-show="!loading && hasMore" x-ref="feedSentinel" class='));
    assert.equal((html.match(/x-intersect\.margin\.600px="if\(!(panelQ|q)uotesLoadingMore/g) || []).length, 2);
    assert.ok(html.includes(`<div x-ref="feedList" :class="{ 'feed-refreshing': loading && tweets.length > 0 }"></div>`));
    // The shared menu sits outside the cards, so every card can skip off-screen work.
    assert.match(css, /\n\.feed-card \{\s*content-visibility: auto;/);
    assert.doesNotMatch(css + html, /feed-card-active/);
});

test("Setup's state is polled only while Setup is open or its archive isn't ready", () => {
    const context = browserContext();
    const intervals = [];
    context.setInterval = (callback, delay) => intervals.push({ callback, delay });
    let now = 1_000_000;
    context.Date = class extends Date { static now() { return now; } };
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    let polls = 0, notices = 0;
    app.fetchSetup = async () => { polls++; };
    app.fetchNotices = async () => { notices++; };
    app.fetchActivityStatus = async () => {};
    app.startActivityPolling = () => {};
    app.initApp();
    const tick = () => { now += 3000; intervals.find(interval => interval.delay === 3000).callback(); };
    const start = polls, startNotices = notices;
    tick();
    assert.equal(polls, start + 1, 'unfinished Setup polls every tick');
    Object.assign(app, { setupData: { completed: true }, setupForced: false, archiveReady: true, showSetupModal: false });
    // A running job no longer polls Setup: status says when the job starts and ends.
    app.activity = { run_id: 'r1' };
    for (let i = 0; i < 40; i++) tick();
    assert.equal(polls, start + 1, 'a finished Setup is not polled');
    app.showSetupModal = true;
    tick();
    assert.equal(polls, start + 2, 'an open Setup dialog polls');
    app.showSetupModal = false;
    app.archiveReady = false;
    tick();
    assert.equal(polls, start + 3, 'an archive being prepared polls');
    // Without the event stream, notices are checked once a minute.
    assert.equal(notices, startNotices + 2);
});

test('status polling pauses in hidden tabs', () => {
    const context = browserContext();
    const intervals = [];
    context.setInterval = (callback, delay) => intervals.push({ callback, delay });
    let now = 1_000_000;
    context.Date = class extends Date { static now() { return now; } };
    context.document.hidden = true;
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    let setups = 0, notices = 0;
    app.fetchSetup = async () => { setups++; };
    app.fetchNotices = async () => { notices++; };
    app.fetchActivityStatus = async () => {};
    // The harness keeps one listener per event; the activity poller has its own.
    app.startActivityPolling = () => {};
    app.initApp();
    const before = [setups, notices];
    // Past the minute that notices wait for, so both are due.
    now += 61_000;
    const poll = intervals.find(interval => interval.delay === 3000).callback;
    poll();
    assert.deepEqual([setups, notices], before);
    context.document.hidden = false;
    poll();
    assert.deepEqual([setups, notices], [before[0] + 1, before[1] + 1], 'and catches up once it shows');
});

test('feed list replaces pages, appends only new tweets, and ignores stale responses', async () => {
    const context = browserContext();
    const pending = [];
    context.fetch = url => new Promise(resolve => pending.push({ url, resolve }));
    const { app, list } = feedListApp(context);
    const tweet = id => ({ tweet_id: id, text: `Tweet ${id}`, author: { id: '1', username: 'a', display_name: 'A' } });
    const respond = (index, data) => pending[index].resolve({ ok: true, status: 200, json: async () => data });
    const ids = () => list.children.map(card => card.dataset.tweetId);

    const first = app.fetchTweets();
    respond(0, { tweets: [tweet('1'), tweet('2')], next_cursor: 'c', total: 4 });
    await first;
    assert.deepEqual(ids(), ['1', '2']);
    const firstCard = list.children[0];

    const more = app.loadMore();
    respond(1, { tweets: [tweet('2'), tweet('3')], next_cursor: null, total: null });
    await more;
    assert.deepEqual(ids(), ['1', '2', '3']);
    assert.equal(list.children[0], firstCard, 'appending keeps existing cards');
    assert.deepEqual(Array.from(app.tweets, item => item.tweet_id), ids());

    // A superseded request renders nothing; the newer list replaces the old one.
    const stale = app.fetchTweets();
    app.searchQuery = 'new';
    const fresh = app.fetchTweets();
    assert.deepEqual(ids(), ['1', '2', '3'], 'the previous list stays while loading');
    respond(2, { tweets: [tweet('old')], next_cursor: null, total: 1 });
    await stale;
    assert.deepEqual(ids(), ['1', '2', '3']);
    respond(3, { tweets: [tweet('9')], next_cursor: null, total: 1 });
    await fresh;
    assert.deepEqual(ids(), ['9']);

    // A failed list clears the cards along with the data.
    context.fetch = async () => ({ ok: false, status: 500, json: async () => ({ detail: { code: 'error', message: 'down' } }) });
    app.searchQuery = 'broken';
    await app.fetchTweets();
    assert.equal(app.error, 'down');
    assert.deepEqual(ids(), []);
});

test('an appended page goes in a few cards per frame and holds the loader until the last', async () => {
    const context = browserContext();
    const frames = [];
    context.requestAnimationFrame = callback => frames.push(callback);
    const pending = [];
    context.fetch = url => new Promise(resolve => pending.push({ url, resolve }));
    const { app, list } = feedListApp(context);
    const tweet = id => ({ tweet_id: id, text: `Tweet ${id}`, author: { id: '1', username: 'a', display_name: 'A' } });
    const respond = (index, tweets, more = true) => pending[index].resolve({ ok: true, status: 200,
        json: async () => ({ tweets, next_cursor: more ? `c${index}` : null, total: null }) });
    const ids = () => list.children.map(card => card.dataset.tweetId);
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    const runFrame = async () => { const due = frames.splice(0); due.forEach(callback => callback()); await settle(); };

    const first = app.fetchTweets();
    respond(0, [tweet('1')]);
    await first;
    assert.deepEqual(ids(), ['1']);

    // Twelve new cards: five now, five next frame, the last two the frame after.
    const page = Array.from({ length: 12 }, (_, index) => tweet(String(index + 2)));
    const more = app.loadMore();
    respond(1, page);
    await settle();
    assert.equal(ids().length, 6);
    assert.equal(app.tweets.length, 13, 'the data holds the whole page from the start');
    assert.equal(app.loadingMore, true);
    assert.equal(app.loadMore(), undefined, 'no other page starts mid-insert');
    assert.equal(pending.length, 2);
    // A post removed between frames is not inserted.
    app.tweets = app.tweets.filter(item => item.tweet_id !== '9');
    await runFrame();
    assert.deepEqual(ids(), ['1', '2', '3', '4', '5', '6', '7', '8', '10', '11']);
    assert.equal(app.loadingMore, true);
    await runFrame();
    await more;
    assert.deepEqual(ids(), ['1', '2', '3', '4', '5', '6', '7', '8', '10', '11', '12', '13']);
    assert.equal(app.loadingMore, false);
    assert.equal(app.nextCursor, 'c1');

    // A newer list abandons the rest of a page that is still going in.
    const next = app.loadMore();
    respond(2, Array.from({ length: 10 }, (_, index) => tweet(`n${index}`)));
    await settle();
    assert.equal(ids().length, 17);
    app.searchQuery = 'new';
    const fresh = app.fetchTweets();
    await runFrame();
    await next;
    assert.equal(ids().length, 17, 'no more cards from the abandoned page');
    assert.equal(app.nextCursor, null, 'the abandoned page does not advance the cursor');
    respond(3, [tweet('fresh')], false);
    await fresh;
    assert.deepEqual(ids(), ['fresh']);
});

test('distant feed cards give way to placeholders and return with their scroll and video positions', () => {
    const context = browserContext();
    const { app, list } = feedListApp(context);
    // Each card carries a carousel and a player, the state a fresh render would lose.
    app.renderFeedCard = tweet => `<div class="feed-card" data-tweet-id="${tweet.tweet_id}"><div class="media-carousel-track"></div><video src="/media/${tweet.tweet_id}.mp4"></video></div>`;
    app.tweets = ['1', '2', '3'].map(id => ({ tweet_id: id }));
    app.renderFeedList(app.tweets);
    const evict = context.intersectionObservers.find(observer => observer.options.rootMargin === '6000px 0px');
    const restore = context.intersectionObservers.find(observer => observer.options.rootMargin === '3000px 0px');
    assert.deepEqual(evict.observed, list.children);
    const timers = [];
    context.setTimeout = (callback, delay) => timers.push({ callback, delay });

    const [first, second, third] = list.children;
    for (const card of list.children) {
        card.rect = { top: -9000, bottom: -8680, height: 320 };
        card.computedStyle = { paddingTop: '12px', paddingBottom: '12px', borderTopWidth: '0px', borderBottomWidth: '1px' };
        card.querySelector('video').paused = true;
    }
    first.querySelector('.media-carousel-track').scrollLeft = 240;
    first.querySelector('video').currentTime = 7.5;
    // A card with an open menu stays, and so does every card under a conversation.
    app.tweetMenuOpen = 'list:2';
    evict.callback([first, second].map(target => ({ target, isIntersecting: false })));
    assert.deepEqual(list.children.map(child => child.getAttribute('class')), ['feed-card-placeholder', 'feed-card', 'feed-card']);
    const placeholder = list.children[0];
    assert.equal(placeholder.dataset.tweetId, '1');
    assert.equal(placeholder.getAttribute('style'), 'height: 320px');
    assert.deepEqual(restore.observed, [placeholder]);
    assert.deepEqual(evict.observed, [second, third]);
    app.viewMode = 'thread';
    evict.callback([{ target: third, isIntersecting: false }]);
    assert.equal(list.children[2], third);

    // Held cards are observed again later, which reports where they are by then.
    assert.deepEqual(timers.map(timer => timer.delay), [2000]);
    evict.observed = [];
    timers[0].callback();
    assert.deepEqual(evict.observed, [second, third]);

    app.viewMode = 'list';
    // Here the card renders afresh, which is what has to carry its positions over.
    app.dropPooledFeedCards();
    restore.callback([{ target: placeholder, isIntersecting: true }]);
    const returned = list.children[0];
    assert.notEqual(returned, first);
    assert.equal(returned.dataset.tweetId, '1');
    assert.equal(returned.querySelector('.media-carousel-track').scrollLeft, 240);
    assert.equal(returned.querySelector('video').currentTime, 7.5);
    assert.equal(returned.style.containIntrinsicSize, 'auto 295px');
    assert.deepEqual(restore.observed, []);
    assert.ok(evict.observed.includes(returned));

    // A post removed from the list while it was away leaves no gap.
    evict.callback([{ target: third, isIntersecting: false }]);
    app.tweets = app.tweets.filter(tweet => tweet.tweet_id !== '3');
    restore.callback([{ target: list.children[2], isIntersecting: true }]);
    assert.deepEqual(list.children.map(child => child.dataset.tweetId), ['1', '2']);
    // Restoring looks posts up by id: appended pages and edits in place are seen.
    app.tweets = [...app.tweets, { tweet_id: '4' }];
    app.tweets[0].hidden = true;
    assert.equal(app.feedTweetById('4').tweet_id, '4');
    assert.equal(app.feedTweetById(1).hidden, true);
    assert.equal(app.feedTweetById('3'), null);

    // A full render starts both observers over with the new cards.
    evict.callback([{ target: list.children[1], isIntersecting: false }]);
    app.renderFeedList(app.tweets);
    assert.deepEqual(restore.observed, []);
    assert.deepEqual(evict.observed, list.children);
});

test('rebuilt feed cards restore expanded photo galleries independently', () => {
    const context = browserContext();
    const { app, list } = feedListApp(context);
    const photos = Array.from({length: 8}, (_, i) => ({type: 'photo', download: {path: `/media/p${i}.jpg`}}));
    app.mediaGallery = 'grid';
    app.tweets = [
        { tweet_id: '1', text: 'Photos', media: photos },
        { tweet_id: '2', text: 'Quote', quoted_tweet: { tweet_id: '20', text: 'Quoted photos', media: photos } },
        { tweet_id: '3', text: 'Collapsed', media: photos },
    ];
    app.renderFeedList(app.tweets);
    const original = list.children;
    for (const card of original.slice(0, 2)) {
        context.window.tweetNookExpandPhotoGrid(card.querySelector('.media-photo-grid-more'));
    }
    for (const card of original) card.rect = { top: -9000, bottom: -8600, height: 400 };
    const evict = context.intersectionObservers.find(observer => observer.options.rootMargin === '6000px 0px');
    const restore = context.intersectionObservers.find(observer => observer.options.rootMargin === '3000px 0px');
    evict.callback(original.map(target => ({target, isIntersecting: false})));
    app.dropPooledFeedCards();
    restore.callback(list.children.map(target => ({target, isIntersecting: true})));

    for (const [i, card] of list.children.entries()) {
        assert.notEqual(card, original[i]);
        const grid = card.querySelector('.media-photo-grid');
        assert.equal(grid.classList.contains('is-expanded'), i < 2);
        assert.equal(grid.children.filter(tile => tile.hasAttribute('hidden')).length, i < 2 ? 0 : 2);
        assert.equal(Boolean(grid.querySelector('.media-photo-grid-more')), i === 2);
        assert.equal(Boolean(grid.querySelector('img[inert]')), i === 2);
    }
});

test('profile search replaces feed cards after its Alpine template closes', async () => {
    const context = browserContext();
    const pending = [];
    context.fetch = url => new Promise(resolve => pending.push({ url, resolve }));
    const { app, list } = feedListApp(context);
    const tweet = (id, username) => ({
        tweet_id: id, text: `Tweet ${id}`,
        author: { id: username, username, display_name: username },
    });
    const original = [tweet('1', 'alice'), tweet('2', 'bob')];
    app.tweets = original;
    app.renderFeedList(original);
    app.profileCard = { username: 'bob' };
    let searched;
    const fetchTweets = app.fetchTweets;
    app.fetchTweets = () => (searched = fetchTweets.call(app));

    app.searchFrom(app.profileCard.username);
    app.closeProfileCard();
    // Alpine resolves magic refs through the initiating element. Removing the
    // profile's x-if template leaves the async search with an empty refs scope.
    app.$refs = {};
    assert.match(pending[0].url, /q=from%3Abob/);
    pending[0].resolve({ ok: true, status: 200, json: async () => ({
        tweets: [tweet('2', 'bob')], next_cursor: null, total: 1,
    }) });
    await searched;

    assert.equal(app.profileCard, null);
    assert.equal(app.searchQuery, 'from:bob');
    assert.equal(app.total, 1);
    assert.deepEqual(list.children.map(card => card.dataset.tweetId), ['2']);
    assert.deepEqual(Array.from(app.tweets, item => item.tweet_id), ['2']);
});

test('feed clicks are delegated by data-action like the per-card handlers', () => {
    const { app, list } = feedListApp();
    const opened = [];
    const profiles = [];
    app.openThread = id => opened.push(id);
    app.openProfileCard = (event, tweet, isQt, useClickedAnchor) => profiles.push({ anchor: event.currentTarget, tweet, useClickedAnchor });
    app.tweets = WEB_FIXTURE.model.map(tweet => JSON.parse(JSON.stringify(tweet)));
    app.tweets.splice(1, 2);  // one copy of each shape; list ids must be unique
    app.renderFeedList(app.tweets);
    const [quoted, retweet, legacy, tombstoneQuote] = list.children;
    const click = target => dispatchFeed(list, 'click', target);

    // The card body opens the displayed tweet and lets the click reach the document.
    let event = click(quoted.querySelector('[data-action="text"]'));
    assert.deepEqual(opened, ['100']);
    assert.equal(event.propagationStopped, false);
    click(retweet.querySelector('.tweet-byline-detail'));
    assert.equal(opened.at(-1), '300');
    click(quoted.querySelector('.group .tweet-icon'));  // action bar icons open the thread as before
    assert.equal(opened.at(-1), '100');

    // The quote opens the quoted thread, including from its text.
    event = click(quoted.querySelector('[data-action="quote"] .tweet-byline-name'));
    assert.equal(opened.at(-1), '200');
    assert.equal(event.propagationStopped, true);
    click(legacy.querySelector('[data-action="quote"] [data-action="text"]'));
    assert.equal(opened.at(-1), '401');
    const openedCount = opened.length;

    // Links, media, link cards, notes, dates, and tombstone quotes never open a thread.
    for (const target of [
        quoted.querySelector('[data-action="text"] a'),
        quoted.querySelector('a.mt-3 div'),
        quoted.querySelector('img.cursor-pointer'),
        quoted.querySelector('.roll-item'),
        quoted.querySelector('[data-action="quote"] .community-note-quote span'),
        tombstoneQuote.querySelector('.post-placeholder-quote'),
        retweet.querySelector('[data-action="stop"] .tweet-poll-label'),
        quoted.querySelector('a[title="Open on Twitter/X"] .tweet-icon'),
    ]) {
        assert.ok(target, 'target exists');
        event = click(target);
        assert.equal(event.propagationStopped, true);
    }
    assert.equal(opened.length, openedCount);

    // Avatar and name open the profile card for the displayed tweet.
    event = click(retweet.querySelector('.avatar-initial'));
    assert.equal(profiles.at(-1).anchor, retweet.querySelector('.avatar'));
    assert.equal(profiles.at(-1).tweet.author.username, 'erin');
    assert.equal(event.propagationStopped, true);
    click(quoted.querySelector('.tweet-byline-name'));
    assert.equal(profiles.at(-1).anchor, quoted.querySelector('.tweet-byline-name'));
    assert.equal(profiles.at(-1).tweet.tweet_id, '100');

    // Reply targets anchor the card at the clicked name.
    click(legacy.querySelector('[data-action="reply-profile"]'));
    assert.equal(profiles.at(-1).anchor, legacy.querySelector('[data-action="reply-profile"]'));
    assert.equal(profiles.at(-1).tweet.author.username, 'frank');
    assert.equal(profiles.at(-1).useClickedAnchor, true);

    // Mentions anchor at the card avatar through the text element; hashtags search.
    const textElement = quoted.querySelector('[data-action="text"]');
    event = click(quoted.querySelector('.mention'));
    assert.equal(profiles.at(-1).anchor, textElement);
    assert.equal(profiles.at(-1).tweet.author.username, 'bob');
    assert.equal(event.propagationStopped, true);
    let searched = null;
    app.search = () => { searched = app.searchQuery; };
    click(quoted.querySelector('.hashtag'));
    assert.equal(searched, '#tag');
    assert.equal(opened.length, openedCount);
});

test('committed collection stages refresh an empty feed and its count while media still runs', async () => {
    const context = browserContext();
    let committed = false, feeds = 0;
    context.fetch = async url => {
        if (url === '/api/v1/status') return {ok: true, json: async () => serverStatus({
            run: serverRun({run_id: 'first-sync', steps: [
                {key: 'sync:bookmarks:head', state: 'complete'},
                {key: 'media', state: 'active'},
            ]}),
        })};
        if (url === '/api/activity/schedule') return {ok: false, json: async () => ({})};
        assert.match(url, /^\/api\/v1\/tweets\?/);
        feeds++;
        return {ok: true, json: async () => ({
            tweets: committed ? [{tweet_id: 'saved'}] : [], total: committed ? 227 : 0, next_cursor: null,
        })};
    };
    const {tweetApp} = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.archiveReady = true;
    app.collectionFilter = 'bookmarks';
    app.renderFeedList = () => {};
    app.scheduleFeedPrefetch = () => {};
    await app.fetchTweets();
    assert.equal(app.total, 0);
    app.activity = serverRun({run_id: 'first-sync', steps: [{key: 'sync:bookmarks:head', state: 'active'}]});
    committed = true;
    await app.fetchActivityStatus();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(app.total, 227);
    assert.equal(app.tweets[0].tweet_id, 'saved');
    assert.equal(app.activity.progress.steps[1].state, 'active');
    assert.equal(app.feedUpdateAvailable, false);
    assert.equal(feeds, 2);
    await app.fetchActivityStatus();
    assert.equal(feeds, 2); // Identical polls do not keep refreshing the feed.
});

test('an evicted card returns as the same node until something could change its markup', () => {
    const context = browserContext();
    const { app, list } = feedListApp(context);
    let renders = 0;
    app.renderFeedCard = tweet => {
        renders += 1;
        return `<div class="feed-card" data-tweet-id="${tweet.tweet_id}"><p>${tweet.label}</p>${tweet.video ? '<video src="/media/v.mp4"></video>' : ''}</div>`;
    };
    app.tweets = [{ tweet_id: '1', label: 'one' }, { tweet_id: '2', label: 'two', video: true }];
    app.renderFeedList(app.tweets);
    const evict = context.intersectionObservers.find(observer => observer.options.rootMargin === '6000px 0px');
    const restore = context.intersectionObservers.find(observer => observer.options.rootMargin === '3000px 0px');
    const away = index => {
        const card = list.children[index];
        card.querySelectorAll('video').forEach(video => { video.paused = true; });
        card.rect = { top: -9000, bottom: -8680, height: 320 };
        evict.callback([{ target: card, isIntersecting: false }]);
        assert.equal(list.children[index].getAttribute('class'), 'feed-card-placeholder');
        return card;
    };
    const back = index => {
        restore.callback([{ target: list.children[index], isIntersecting: true }]);
        return list.children[index];
    };

    const first = away(0);
    first.setAttribute('data-loaded', 'kept');
    renders = 0;
    const returned = back(0);
    assert.equal(returned, first, 'an unchanged card is reattached, not parsed again');
    assert.equal(renders, 0, 'a reattached card is not rendered to check it');
    assert.equal(returned.getAttribute('data-loaded'), 'kept', 'state added after render survives');
    assert.ok(evict.observed.includes(returned));

    away(0);
    app.updateLoadedTweet('1', tweet => { tweet.label = 'edited'; });
    const edited = back(0);
    assert.notEqual(edited, first, 'a card whose post was edited renders afresh');
    assert.equal(edited.querySelector('p').textContent, 'edited');

    away(0);
    app.tweets = [{ tweet_id: '1', label: 'reloaded' }, app.tweets[1]];
    assert.equal(back(0).querySelector('p').textContent, 'reloaded', 'a reloaded post renders afresh');

    const beforeExpand = away(0);
    app.expandFeedText('quoted-id');
    assert.notEqual(back(0), beforeExpand, 'expanding text anywhere drops detached cards');

    const desktop = away(0);
    const phone = app.isPhoneLayout();
    app.isPhoneLayout = () => !phone;
    assert.notEqual(back(0), desktop, 'a card left in another layout renders afresh');

    // A detached player releases its source; prefetching the returned card restores it.
    list.children[1].querySelector('video').currentTime = 4;
    const video = away(1);
    const player = video.querySelector('video');
    assert.equal(player.getAttribute('src'), null, 'a pooled player holds no source');
    player.currentTime = 0;
    assert.equal(back(1), video, 'a card with video is reattached too');
    app.prefetchMedia(video, false);
    assert.equal(player.getAttribute('src'), '/media/v.mp4');
    assert.equal(player.currentTime, 4, 'the restored source resumes where it was');

    // A decoder kept for audio permission can't be released, so its card isn't kept.
    app.releaseVideoResource = () => {};
    const audible = away(1);
    assert.notEqual(back(1), audible, 'a card whose player keeps its source renders afresh');
});

// A clock the page reads through Date.now(), and scroll events at a steady speed.
function fastScrollContext() {
    const context = browserContext();
    const clock = { now: 0 };
    context.Date = class extends Date { static now() { return clock.now; } };
    const frames = [];
    context.requestAnimationFrame = callback => frames.push(callback);
    context.window.innerHeight = 800;
    context.document.documentElement.scrollHeight = 5000;
    // Scrolls in 16 ms steps at `speed` px/ms, then runs the frames that queued.
    const scroll = (speed, steps = 8) => {
        const listener = context.__state.events.get('scroll');
        for (let step = 0; step < steps; step += 1) {
            clock.now += 16;
            context.window.scrollY += speed * 16;
            listener();
        }
        frames.splice(0).forEach(callback => callback());
    };
    return { context, clock, frames, scroll };
}

test('a fast reader gets the next page before the sentinel margin and the page ten cards a frame', async () => {
    const { context, frames, scroll } = fastScrollContext();
    const pending = [];
    context.fetch = url => new Promise(resolve => pending.push({ url, resolve }));
    const { app, list } = feedListApp(context);
    app.$refs.feedSentinel = {};
    const tweet = id => ({ tweet_id: id, text: `Tweet ${id}`, author: { id: '1', username: 'a', display_name: 'A' } });
    const respond = (index, tweets) => pending[index].resolve({ ok: true, status: 200,
        json: async () => ({ tweets, total: null, next_cursor: `c${index}` }) });
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));

    const first = app.fetchTweets();
    respond(0, [tweet('1')]);
    await first;
    await settle();

    // Reading speed: 2000 px from the end is outside the sentinel's 1200 px, and the
    // speed covers far less than that while a page loads.
    context.window.scrollY = 2000 - 0.5 * 16 * 8;
    scroll(0.5);
    assert.equal(pending.length, 1, 'a slow reader waits for the sentinel');

    // 20 px/ms covers the remaining 2000 px in a tenth of a second.
    context.window.scrollY = 2200 - 20 * 16 * 8;
    scroll(20);
    assert.equal(pending.length, 2, 'the page is asked for while the end is still 2000 px away');
    assert.match(pending[1].url, /&cursor=c0$/);

    // The reader reaches the end before five cards a frame could fill the screen.
    context.window.scrollY = 4000;
    respond(1, Array.from({ length: 12 }, (_, index) => tweet(String(index + 2))));
    await settle();
    assert.equal(list.children.length, 11, 'ten cards go in without waiting for a frame');
    assert.equal(frames.length, 1);
    frames.splice(0).forEach(callback => callback());
    await settle();
    assert.equal(list.children.length, 13, 'the rest goes in on the next frame');
    // Still racing toward the end, the reader needs the next page now, not after the
    // sentinel is observed again on a later frame.
    assert.equal(pending.length, 3);
    assert.match(pending[2].url, /&cursor=c1$/);
});

test('while scrolling fast, cards ahead are restored, drawn and kept past the eviction margin', () => {
    const { context, clock, scroll } = fastScrollContext();
    const { app, list } = feedListApp(context);
    app.renderFeedCard = tweet => `<div class="feed-card" data-tweet-id="${tweet.tweet_id}"></div>`;
    app.tweets = ['1', '2', '3', '4'].map(id => ({ tweet_id: id }));
    app.renderFeedList(app.tweets);
    app.watchFeedScroll();
    const evict = context.intersectionObservers.find(observer => observer.options.rootMargin === '6000px 0px');
    const timers = [];
    context.setTimeout = (callback, delay) => timers.push({ callback, delay });
    const place = (element, top) => { element.rect = { top, bottom: top + 400, height: 400 }; };
    const [above, onScreen, near, far] = list.children;
    [[above, -9000], [onScreen, 100], [near, 3000], [far, 9000]].forEach(([card, top]) => place(card, top));

    // Scrolling up fast: the card far above is where the reader is heading.
    scroll(-50);
    evict.callback([above, far].map(target => ({ target, isIntersecting: false })));
    assert.deepEqual(list.children.map(child => child.getAttribute('class')),
        ['feed-card', 'feed-card', 'feed-card', 'feed-card-placeholder'], 'the card behind goes, the one ahead stays');
    const placeholder = list.children[3];

    // Scrolling down fast: the placeholder within this frame's lead comes back drawn.
    place(placeholder, 2500);
    scroll(50);
    const restored = list.children[3];
    assert.equal(restored.getAttribute('class'), 'feed-card');
    assert.equal(restored.style.contentVisibility, 'visible', 'a restored card ahead is drawn at once');
    assert.equal(near.style.contentVisibility, 'visible', 'a card within the lead is drawn before it arrives');
    assert.equal(above.style.contentVisibility, undefined, 'nothing behind the reader is drawn');

    // Once the reader stops, the kept card is checked again and leaves.
    clock.now += 1000;
    evict.observed = [];
    timers.find(timer => timer.delay === 2000).callback();
    assert.deepEqual(evict.observed, [above]);
    evict.callback([{ target: above, isIntersecting: false }]);
    assert.equal(list.children[0].getAttribute('class'), 'feed-card-placeholder');
});

run();
