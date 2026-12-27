'use strict';

// Search URLs and the list each history entry records: links, Back and Forward.

const assert = require('node:assert/strict');
const { appScripts } = require('./page_scripts.cjs');
const { FakeElement, browserContext, feedListApp, immediateComponent, loadScripts, test, run } = require('./web_harness.cjs');

const flush = () => new Promise(resolve => setImmediate(resolve));

// Gives a context a working history stack: back() and forward() move through the entries
// and dispatch popstate, as a browser does. Entries are cloned the way a browser stores them.
function withHistory(context) {
    const { location } = context;
    const entries = [{ state: null, url: location.pathname + location.search }];
    let index = 0;
    const visit = url => {
        const { pathname, search } = new URL(url, location.origin);
        Object.assign(location, { pathname, search });
    };
    const go = async step => {
        index += step;
        visit(entries[index].url);
        await context.window.dispatchEvent({ type: 'popstate', state: entries[index].state });
        await flush();
    };
    context.history = {
        get state() { return entries[index].state; },
        replaceState(state, _title, url) {
            entries[index] = { state: structuredClone(state), url };
            visit(url);
        },
        pushState(state, _title, url) {
            entries.splice(++index, Infinity, { state: structuredClone(state), url });
            visit(url);
        },
        back: () => go(-1),
        forward: () => go(1),
    };
    return { entries, url: () => location.pathname + location.search, back: () => go(-1) };
}

// An app on a loaded default feed whose server names each post after its list:
// "cats/all/newest#1", with a second page.
async function searchApp({ splitPanel = true } = {}) {
    const context = browserContext();
    const history = withHistory(context);
    const requests = [];
    context.fetch = async url => {
        requests.push(url);
        const { pathname, searchParams } = new URL(url, 'http://localhost');
        const answer = data => ({ ok: true, status: 200, json: async () => data });
        const thread = /\/tweets\/(\d+)\/thread$/.exec(pathname);
        if (thread) return answer({ main: { tweet_id: thread[1] }, parents: [], replies: [] });
        if (pathname !== '/api/v1/tweets') return { ok: false, status: 404, json: async () => ({}) };
        const name = [searchParams.get('q') || '', searchParams.get('collection'), searchParams.get('sort')].join('/');
        const second = searchParams.get('cursor') === 'c1';
        return answer({
            tweets: [{ tweet_id: `${name}#${second ? 2 : 1}` }],
            next_cursor: second ? null : 'c1',
            total: second ? null : 2,
        });
    };
    const { app, list } = feedListApp(context);
    app.$refs.detailPanel = { scrollTop: 0 };
    app.renderFeedCard = tweet => `<article class="feed-card" data-tweet-id="${tweet.tweet_id}" data-thread-id="${tweet.tweet_id}"></article>`;
    app.archiveResourcesLoaded = true;
    app.splitPanel = splitPanel;
    app.listenForNavigation();
    await app.fetchTweets();
    const submit = async query => {
        app.searchQuery = query;
        await app.search();
    };
    const shown = () => Array.from(app.tweets, tweet => tweet.tweet_id);
    return { app, context, history, list, requests, submit, shown };
}

test('search links name the query, and the collection and order only when they are not the default', () => {
    const app = immediateComponent(loadScripts(browserContext(), appScripts(), 'tweetApp')());
    const parse = url => {
        const { pathname, search } = new URL(url, 'http://localhost');
        const list = app.parseList({ pathname, search });
        return list && { ...list };
    };
    for (const [url, list] of [
        ['/', { query: '', collection: 'likes', sort: 'liked_latest', seed: null, title: '' }],
        ['/search?q=cats', { query: 'cats', collection: 'all', sort: 'newest', seed: null, title: '' }],
        ['/search?q=cats&collection=likes', { query: 'cats', collection: 'likes', sort: 'liked_latest', seed: null, title: '' }],
        ['/search?q=cats&collection=likes&sort=newest', { query: 'cats', collection: 'likes', sort: 'newest', seed: null, title: '' }],
        ['/search?q=cats&sort=default', { query: 'cats', collection: 'all', sort: 'default', seed: null, title: '' }],
        ['/search?q=1+OR+2&title=Cats+%26+dogs', { query: '1 OR 2', collection: 'all', sort: 'newest', seed: null, title: 'Cats & dogs' }],
        ['/search?q=tag%3A%22a+%26+b%22+%23x+%F0%9F%90%88', { query: 'tag:"a & b" #x 🐈', collection: 'all', sort: 'newest', seed: null, title: '' }],
    ]) {
        assert.deepEqual(parse(url), list, url);
        assert.equal(app.listUrl(list), url);
        assert.equal(app.parseRoute(new URL(url, 'http://localhost').pathname).viewMode, 'list');
    }
    // Links are typed and edited by hand, so anything unknown falls back.
    assert.deepEqual(parse('/search?q=+cats+&collection=nope&sort=nope'), parse('/search?q=cats'));
    assert.deepEqual(parse('/search?q=cats&collection=bookmarks&sort=liked_latest').sort, 'newest', 'only likes have a like order');
    assert.deepEqual(parse('/search?q=+&collection=bookmarks'), parse('/'));
    assert.deepEqual(parse('/search'), parse('/'));
    assert.deepEqual(parse('/search?title=Cats'), parse('/'), 'only a search has a title');
    assert.equal(parse(`/search?q=cats&title=+a%0A++b${'c'.repeat(100)}`).title, `a b${'c'.repeat(77)}`);
    assert.equal(parse('/post/123?q=cats'), null, 'a post link names no list');
    assert.equal(app.parseRoute('/search/other'), null);
});

test('search links work under the demo base path', () => {
    const context = browserContext('/demo/search?q=cats');
    context.window.TWEETNOOK_DEMO = true;
    context.window.TWEETNOOK_DEMO_BASE = '/demo/';
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    assert.equal(app.parseList(context.location).query, 'cats');
    app.setActiveList(app.parseList(context.location));
    assert.equal(app.routeUrl({ viewMode: 'list' }), '/demo/search?q=cats');
    app.setActiveList(app.feedListFor({}));
    assert.equal(app.routeUrl({ viewMode: 'list' }), '/demo/');
});

test('opening a search link fills the search box and loads that search', () => {
    const context = browserContext('/search?q=from%3Aalice&collection=bookmarks');
    const requests = [];
    context.fetch = url => { requests.push(url); return new Promise(() => {}); };
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    app.fetchSetup = async () => {};
    app.fetchNotices = async () => {};
    app.fetchActivityStatus = async () => {};
    app.initApp();

    assert.equal(app.searchQuery, 'from:alice');
    assert.equal(app.collectionFilter, 'bookmarks');
    assert.equal(app.sortOrder, 'newest');
    assert.ok(requests.includes('/api/v1/tweets?collection=bookmarks&sort=newest&q=from%3Aalice&cursor='));
    assert.deepEqual(context.__state.historyCalls.map(call => call[0]), ['replace']);
    assert.equal(context.location.pathname + context.location.search, '/search?q=from%3Aalice&collection=bookmarks');
});

test("a link's title stands for its query until the query is edited", async () => {
    const { app, history, submit } = await searchApp();
    app.setActiveList(app.parseList({ pathname: '/search', search: '?q=1+OR+2&title=Cats' }));
    app.pushRoute({ viewMode: 'list' });
    assert.equal(app.searchTitle, 'Cats');

    // Another order is the same search.
    await app.selectFeedOption('sort', 'oldest');
    await flush();
    assert.equal(history.url(), '/search?q=1+OR+2&sort=oldest&title=Cats');

    app.searchQuery = '1 OR 2 OR 3';
    assert.equal(app.searchTitle, '');
    await submit('1 OR 2 OR 3');
    assert.equal(history.url(), '/search?q=1+OR+2+OR+3&sort=oldest');
    await history.back();
    assert.equal(app.searchTitle, 'Cats', 'Back returns to the titled search');
});

test('each search gets a history entry, and Back and Forward return to it with every page loaded', async () => {
    const { app, context, history, requests, submit, shown } = await searchApp();
    await app.loadMore();
    assert.deepEqual(shown(), ['/likes/liked_latest#1', '/likes/liked_latest#2']);

    await submit('cats');
    assert.equal(history.url(), '/search?q=cats&collection=likes');
    // Another tab or order is the same search, so it updates the entry.
    await app.selectFeedOption('collection', 'all');
    await flush();
    assert.equal(history.url(), '/search?q=cats');
    await app.selectFeedOption('sort', 'oldest');
    await flush();
    assert.equal(history.url(), '/search?q=cats&sort=oldest');
    await submit('cats');
    assert.equal(history.entries.length, 2, 'repeating a search adds nothing');
    await app.loadMore();
    assert.deepEqual(shown(), ['cats/all/oldest#1', 'cats/all/oldest#2']);
    await submit('dogs');
    assert.deepEqual(history.entries.map(entry => entry.url), ['/', '/search?q=cats&sort=oldest', '/search?q=dogs&sort=oldest']);

    const asked = requests.length;
    await app.goBack();
    await flush();
    assert.equal(history.url(), '/search?q=cats&sort=oldest');
    assert.deepEqual(shown(), ['cats/all/oldest#1', 'cats/all/oldest#2']);
    assert.equal(app.searchQuery, 'cats');
    assert.equal(app.hasMore, false);
    await app.goBack();
    await flush();
    assert.equal(history.url(), '/');
    assert.deepEqual(shown(), ['/likes/liked_latest#1', '/likes/liked_latest#2'], 'the second page is still loaded');
    assert.deepEqual([app.searchQuery, app.collectionFilter, app.sortOrder], ['', 'likes', 'liked_latest']);
    assert.equal(app.hasMore, false);
    assert.equal(app.total, 2);
    assert.equal(app.navigationDepth, 0);
    await context.history.forward();
    assert.equal(history.url(), '/search?q=cats&sort=oldest');
    assert.deepEqual(shown(), ['cats/all/oldest#1', 'cats/all/oldest#2']);
    assert.deepEqual([app.searchQuery, app.collectionFilter, app.sortOrder], ['cats', 'all', 'oldest']);
    assert.equal(app.hasMore, false);
    await context.history.forward();
    assert.deepEqual(shown(), ['dogs/all/oldest#1']);
    assert.equal(app.hasMore, true, 'a list left after its first page still has the rest');
    assert.equal(requests.length, asked, 'returning asks the server for nothing');
    await app.loadMore();
    assert.deepEqual(shown(), ['dogs/all/oldest#1', 'dogs/all/oldest#2']);
    assert.equal(requests.length, asked + 1);

    // An archive change drops the kept lists, so the entry loads afresh.
    app.discardCachedPages();
    await app.applyRoute({ viewMode: 'list' }, { list: app.feedListFor({ query: 'cats', sort: 'oldest' }) });
    assert.equal(requests.length, asked + 2);
});

test('a search made from a post returns to the post over the list it was opened from', async () => {
    for (const splitPanel of [true, false]) {
        const { app, context, history, submit, shown } = await searchApp({ splitPanel });
        const post = () => (splitPanel ? app.panelThreadData : app.viewMode === 'thread' && app.threadData)?.main?.tweet_id;
        await submit('cats');
        await app.openThread('42');
        await submit('dogs');
        assert.deepEqual(history.entries.map(entry => entry.url), [
            '/', '/search?q=cats&collection=likes', '/post/42', '/search?q=dogs&collection=likes',
        ]);
        assert.equal(app.viewMode, 'list');
        assert.equal(app.panelMode, null);

        await context.history.back();
        assert.equal(history.url(), '/post/42');
        assert.equal(post(), '42');
        assert.deepEqual(shown(), ['cats/likes/liked_latest#1']);
        assert.equal(app.searchQuery, 'cats');
        await context.history.back();
        assert.equal(app.viewMode, 'list');
        assert.equal(app.panelMode, null);
        assert.deepEqual(shown(), ['cats/likes/liked_latest#1']);
        await context.history.forward();
        await context.history.forward();
        assert.equal(app.viewMode, 'list');
        assert.deepEqual(shown(), ['dogs/likes/liked_latest#1']);
    }
});

test('text still being typed is neither submitted by a refresh nor lost by closing a post', async () => {
    const { app, context, history, requests, submit } = await searchApp();
    await submit('cats');
    app.searchQuery = 'cats and do';
    await app.fetchTweets();
    assert.match(requests.at(-1), /&q=cats&cursor=$/);
    assert.equal(history.url(), '/search?q=cats&collection=likes');
    await app.openThread('42');
    await context.history.back();
    assert.equal(app.searchQuery, 'cats and do');
});

test('a random list keeps its shuffle when a post or another search is closed', async () => {
    const { app, context, requests, submit } = await searchApp();
    // Seeds are Math.random() of 2^31.
    const draws = [0.25, 0.5, 0.75];
    context.Math = Object.assign(Object.create(Math), { random: () => draws.shift() });
    app.selectFeedOption('sort', 'random');
    await flush();
    const seed = app.randomSeed;
    assert.equal(seed, 536870912);
    const askedSeed = () => new URL(requests.at(-1), 'http://localhost').searchParams.get('random_seed');
    assert.equal(askedSeed(), String(seed));
    const asked = requests.filter(url => url.includes('/tweets?')).length;
    await app.openThread('42');
    await context.history.back();
    assert.equal(app.randomSeed, seed);
    assert.equal(requests.filter(url => url.includes('/tweets?')).length, asked);
    await submit('cats');
    assert.equal(app.randomSeed, 1073741824);
    assert.equal(askedSeed(), '1073741824');
    await context.history.back();
    assert.equal(app.randomSeed, seed);
    await app.loadMore();
    assert.match(requests.at(-1), /&cursor=c1/);
    assert.equal(askedSeed(), String(seed), 'the next page continues the shuffle on screen');
});

test('Back returns to the post the reader was on, wherever it now stands in the list', async () => {
    const { app, context, list, submit } = await searchApp();
    await app.loadMore();
    const place = (card, top) => { card.rect = { top, bottom: top + 400, left: 0, right: 600, width: 600, height: 400 }; };
    place(list.children[0], -900);
    place(list.children[1], -120);
    list.children[1].rect.height = 640;
    for (const card of list.children) card.computedStyle = { paddingTop: '12px', paddingBottom: '8px' };
    context.window.scrollY = 5000;
    await submit('cats');

    // The window was narrowed meanwhile, so the post is 300px from where it was at 5000.
    const render = app.renderFeedList.bind(app);
    app.renderFeedList = (...args) => {
        render(...args);
        place(list.children[0], -700);
        if (list.children[1]) place(list.children[1], 180);
    };
    context.window.scrollTo = (_x, y) => { context.window.scrollY = y; context.__state.scrollCalls.push([0, y]); };
    await context.history.back();
    assert.ok(context.__state.scrollCalls.some(call => call[1] === 5000));
    assert.equal(context.__state.scrollCalls.at(-1)[1], 5300);
    assert.deepEqual(
        Array.from(list.children, card => card.style.containIntrinsicSize), ['auto 400px', 'auto 640px'],
        'each card holds the height it had until it paints',
    );
});

test('history can store the list although Alpine wraps it in a proxy', () => {
    const app = immediateComponent(loadScripts(browserContext(), appScripts(), 'tweetApp')());
    app.activeList = new Proxy(app.activeList, {});
    assert.throws(() => structuredClone(app.activeList), { name: 'DataCloneError' });
    assert.deepEqual(
        structuredClone(app.historyStateForRoute({ viewMode: 'thread', tweetId: '1' })).list,
        { query: '', collection: 'likes', sort: 'liked_latest', seed: null, title: '' },
    );
});

run();
