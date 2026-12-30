'use strict';

const assert = require('node:assert/strict');
const { appScripts, pageHtml, pageScripts, readScripts } = require('./page_scripts.cjs');
const {
    WEB_FIXTURE,
    browserContext,
    feedListApp,
    immediateComponent,
    loadScripts,
    nookMergeScope,
    test,
    run,
    pageCss,
} = require('./web_harness.cjs');

test('every clickable byline name in the page opens that author\'s profile card', () => {
    const html = pageHtml();
    const names = html.match(/<span\b[^>]*hover:underline tweet-byline-name[^>]*>/g) || [];
    // Thread replies render outside Alpine; their names open profiles through the reply
    // click handler (see the thread reply rendering test).
    assert.equal(names.length, 6);
    for (const name of names) assert.match(name, /@click\.stop="openProfileCard\(\$event, [\w.]+\)"/);
});

test('reply-recipient links open an anchored profile card without searching', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(
        context,
        appScripts(),
        '({tweetApp})',
    );
    const app = immediateComponent(tweetApp());
    let searches = 0;
    app.searchFrom = () => { searches += 1; };
    const anchor = {
        getBoundingClientRect() {
            return { left: 40, right: 100, top: 20, bottom: 50 };
        },
    };

    app.openUsernameProfileCard({ currentTarget: anchor }, 'reply_target');

    assert.equal(searches, 0);
    assert.equal(app.profileCard.username, 'reply_target');
    assert.equal(app.profileCard.name, 'reply_target');
    assert.equal(app.profileCard.id, 'unknown');
    assert.deepEqual([app.profileCard.x, app.profileCard.y], [40, 58]);
});

test('profile cards show the newest captured profile and cycle through older ones', async () => {
    const context = browserContext();
    const requests = [];
    const pending = [];
    const snapshots = [
        { display_name: 'Alice Renamed', username: 'alice', description: 'New bio', followers_count: 20, following_count: 6, fetched_at: '2026-06-01T00:00:00Z' },
        { display_name: 'Alice', username: 'alice', description: 'Old bio', followers_count: 10, following_count: 5, fetched_at: '2026-01-01T00:00:00Z' },
    ];
    context.fetch = url => {
        requests.push(url);
        const body = url.startsWith('/api/v1/authors?')
            ? { authors: [{ id: '42', username: 'alice', display_name: 'Alice Renamed' }] }
            : { id: '42', username: 'alice', display_name: 'Alice Renamed', snapshots };
        return new Promise(resolve => pending.push(() => resolve({
            ok: true,
            async json() { return body; },
        })));
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const anchor = { getBoundingClientRect: () => ({ left: 0, right: 10, top: 0, bottom: 10 }) };
    const settle = async () => { pending.shift()(); await new Promise(resolve => setTimeout(resolve, 0)); };
    const tweet = {
        author: { id: '42', username: 'alice', display_name: 'Alice', description: 'Tweet bio', followers_count: 1 },
        synced_at: '2025-12-01T00:00:00Z',
    };

    app.openProfileCard({ currentTarget: anchor }, tweet, false, true);
    assert.equal(app.profileCard.description, 'Tweet bio');
    await settle();
    assert.equal(requests[0], '/api/v1/authors/42');
    assert.equal(app.profileCard.name, 'Alice Renamed');
    assert.equal(app.profileCard.description, 'New bio');
    assert.equal(app.profileCard.followersCount, 20);
    assert.equal(app.profileCard.syncDate, '2026-06-01T00:00:00Z');

    app.showProfileSnapshot(1);
    assert.equal(app.profileCard.snapshotIndex, 1);
    assert.equal(app.profileCard.description, 'Old bio');
    assert.equal(app.profileCard.followingCount, 5);
    assert.equal(app.profileCard.syncDate, '2026-01-01T00:00:00Z');
    app.showProfileSnapshot(2);
    assert.equal(app.profileCard.snapshotIndex, 1);

    // Mentions resolve their handle to an ID first, which also gives the card its avatar.
    app.openUsernameProfileCard({ currentTarget: anchor }, 'alice');
    await settle();
    await settle();
    assert.deepEqual(requests.slice(1, 3), ['/api/v1/authors?username=alice&limit=1', '/api/v1/authors/42']);
    assert.equal(app.profileCard.id, '42');
    assert.equal(app.profileCard.description, 'New bio');

    // A post on the page by the mentioned account gives the ID without a lookup. It isn't the
    // first post, and the ID isn't the one just looked up.
    app.tweets = [{ tweet_id: '6', author: { id: '41', username: 'bob' } }, { tweet_id: '7', author: { id: '43', username: 'Carol' } }];
    app.openUsernameProfileCard({ currentTarget: anchor }, 'carol');
    await settle();
    assert.deepEqual(requests.slice(3), ['/api/v1/authors/43']);
    assert.equal(app.profileCard.description, 'New bio');
    app.tweets = [];

    // A response for a card that was replaced or closed is ignored.
    app.openProfileCard({ currentTarget: anchor }, tweet, false, true);
    app.closeProfileCard();
    await settle();
    assert.equal(app.profileCard, null);

    // Profile cards near the bottom open above their anchor, then keep their
    // top while cycling so the arrows stay put, unless they would overflow.
    let cardHeight = 200;
    context.window.innerHeight = 600;
    context.document.getElementById = id => (id === 'profile-card-modal'
        ? { getBoundingClientRect: () => ({ width: 300, height: cardHeight }) }
        : null);
    const lowAnchor = { getBoundingClientRect: () => ({ left: 0, right: 10, top: 500, bottom: 520 }) };
    app.openProfileCard({ currentTarget: lowAnchor }, tweet, false, true);
    assert.equal(app.profileCard.y, 292);
    await settle();
    assert.equal(app.profileCard.y, 292);
    cardHeight = 150;
    app.showProfileSnapshot(1);
    assert.equal(app.profileCard.y, 292);
    cardHeight = 400;
    app.showProfileSnapshot(0);
    assert.equal(app.profileCard.y, 192);

    const html = pageHtml();
    assert.ok(html.includes('@click="showProfileSnapshot(profileCard?.snapshotIndex + 1)"'));
    assert.ok(html.includes('@click="showProfileSnapshot(profileCard?.snapshotIndex - 1)"'));
    assert.ok(html.includes('aria-label="Older profile capture"'));
});

test('analytics uses one cached snapshot and retains it during manual refresh', async () => {
    const context = browserContext();
    const calls = [];
    const generatedAt = new Date().toISOString();
    const snapshot = {
        generated_at: generatedAt,
        age_seconds: 0,
        refreshing: false,
        refresh_failed: false,
        summary: { unique_posts: 12, latest_sync: 'Aug 10, 2026' },
        collections: [{ collection: 'Bookmarks', count: 12 }],
        health: { enrichment: { unavailable: { reasons: [] } } },
        storage: { total_bytes: 42 },
        tags: { unique_tags: 3 },
    };
    context.fetch = async (url, options = {}) => {
        calls.push([url, options]);
        return {
            ok: true,
            status: 200,
            async json() {
                return url === '/api/stats/refresh'
                    ? { ...snapshot, refreshing: true }
                    : snapshot;
            },
        };
    };
    const { tweetApp, statsDialog } = loadScripts(
        context,
        appScripts(),
        '({tweetApp, statsDialog})',
    );
    const app = immediateComponent(tweetApp());
    const watchers = new Map();
    app.$watch = (key, callback) => watchers.set(key, callback);
    const stats = nookMergeScope(app, statsDialog());
    stats.init();
    let polls = 0;
    stats.scheduleStatsRefreshPoll = () => { polls += 1; };

    app.openStatsModal();
    watchers.get('showStatsModal')(app.showStatsModal);
    await new Promise(resolve => setTimeout(resolve, 0));

    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], '/api/stats');
    assert.equal(stats.statsSummary.unique_posts, 12);
    assert.equal(stats.statsCollections[0].collection, 'Bookmarks');
    assert.equal(stats.storageData.total_bytes, 42);
    assert.equal(stats.statsTags.unique_tags, 3);
    assert.equal(stats.loadingStatsSnapshot, false);
    assert.equal(stats.statsAgeLabel(), 'Updated just now');
    // The header's last-sync text belongs to the app, which the dialog updates.
    assert.equal(app.lastSyncFormatted, 'Aug 10, 2026');

    await stats.refreshStats();

    assert.equal(calls[1][0], '/api/stats/refresh');
    assert.equal(calls[1][1].method, 'POST');
    assert.equal(stats.statsSummary.unique_posts, 12);
    assert.equal(stats.statsRefreshing, true);
    assert.equal(stats.statsAgeLabel(), 'Refreshing · updated just now');
    assert.equal(polls, 1);
});

test('analytics loads its report when the dialog first mounts already open', async () => {
    const context = browserContext();
    const calls = [];
    context.fetch = async url => {
        calls.push(url);
        return { ok: true, status: 200, async json() { return { generated_at: '2026-08-10T00:00:00+00:00', summary: { unique_posts: 5 } }; } };
    };
    const { tweetApp, statsDialog } = loadScripts(
        context,
        appScripts(),
        '({tweetApp, statsDialog})',
    );
    const app = immediateComponent(tweetApp());
    app.$watch = () => {};
    // The page mounts the dialog with x-if only once showStatsModal is true, so
    // init runs after the open and its watcher never sees that change.
    app.openStatsModal();
    const stats = nookMergeScope(app, statsDialog());
    stats.init();
    await new Promise(resolve => setTimeout(resolve, 0));

    assert.deepEqual(calls, ['/api/stats']);
    assert.equal(stats.statsSummary.unique_posts, 5);
});

test('closing analytics stops its refresh poll', () => {
    const context = browserContext();
    const cleared = [];
    context.clearTimeout = id => cleared.push(id);
    const { tweetApp, statsDialog } = loadScripts(
        context,
        appScripts(),
        '({tweetApp, statsDialog})',
    );
    const app = immediateComponent(tweetApp());
    const watchers = new Map();
    app.$watch = (key, callback) => watchers.set(key, callback);
    const stats = nookMergeScope(app, statsDialog());
    stats.init();
    app.showStatsModal = true;
    stats.statsRefreshPollTimer = 7;

    app.closeStatsModal();
    watchers.get('showStatsModal')(app.showStatsModal);

    assert.deepEqual(cleared, [7]);
    assert.equal(stats.statsRefreshPollTimer, null);
});

test('analytics refresh polling does not replace an unchanged report', async () => {
    const context = browserContext();
    const calls = [];
    context.fetch = async url => {
        calls.push(url);
        return {
            ok: true,
            async json() {
                return {
                    generated_at: '2026-08-10T00:00:00+00:00',
                    refreshing: true,
                    refresh_failed: false,
                };
            },
        };
    };
    const { tweetApp, statsDialog } = loadScripts(
        context,
        appScripts(),
        '({tweetApp, statsDialog})',
    );
    const app = immediateComponent(tweetApp());
    const stats = nookMergeScope(app, statsDialog());
    const originalSummary = { unique_posts: 12 };
    app.showStatsModal = true;
    stats.statsGeneratedAt = '2026-08-10T00:00:00+00:00';
    stats.statsSummary = originalSummary;
    stats.scheduleStatsRefreshPoll = () => {};

    await stats.pollStatsRefresh();

    assert.deepEqual(calls, ['/api/stats/status']);
    assert.equal(stats.statsSummary, originalSummary);
    assert.equal(stats.statsRefreshing, true);
});

test('analytics suspends only playing videos and resumes them on close', async () => {
    const context = browserContext();
    const playing = {
        paused: false,
        isConnected: true,
        pauseCalls: 0,
        playCalls: 0,
        pause() { this.paused = true; this.pauseCalls += 1; },
        play() { this.paused = false; this.playCalls += 1; return Promise.resolve(); },
    };
    const alreadyPaused = {
        paused: true,
        isConnected: true,
        pauseCalls: 0,
        playCalls: 0,
        pause() { this.pauseCalls += 1; },
        play() { this.playCalls += 1; return Promise.resolve(); },
    };
    context.__state.videos.push(playing, alreadyPaused);
    context.fetch = async () => ({
        ok: true,
        async json() {
            return {
                generated_at: '2026-08-10T00:00:00+00:00',
                refreshing: false,
                refresh_failed: false,
                summary: {}, collections: [], health: {}, storage: {}, tags: {},
            };
        },
    });
    const { tweetApp } = loadScripts(
        context,
        appScripts(),
        '({tweetApp})',
    );
    const app = immediateComponent(tweetApp());

    await app.openStatsModal();
    assert.equal(playing.pauseCalls, 1);
    assert.equal(alreadyPaused.pauseCalls, 0);

    app.closeStatsModal();
    assert.equal(playing.playCalls, 1);
    assert.equal(alreadyPaused.playCalls, 0);
});

test('archive status filters empty reasons and summarizes retry state', () => {
    const context = browserContext();
    const { tweetApp, statsDialog } = loadScripts(
        context,
        appScripts(),
        '({tweetApp, statsDialog})',
    );
    const stats = nookMergeScope(immediateComponent(tweetApp()), statsDialog());
    stats.statsHealth = {
        enrichment: {
            unavailable: {
                reasons: [
                    {
                        reason: 'deleted_by_author',
                        count: 1,
                        percent_of_missing: 33.3,
                        due: 0,
                        delayed: 0,
                        permanent: 1,
                    },
                    {
                        reason: 'unavailable_unknown',
                        count: 2,
                        percent_of_missing: 66.7,
                        due: 1,
                        delayed: 1,
                        permanent: 0,
                    },
                    {
                        reason: 'withheld',
                        count: 0,
                        percent_of_missing: 0,
                        due: 0,
                        delayed: 0,
                        permanent: 0,
                    },
                ],
            },
        },
    };

    assert.deepEqual(
        Array.from(stats.getUnavailableReasons(), item => item.reason),
        ['unavailable_unknown', 'deleted_by_author'],
    );
    assert.deepEqual(
        Array.from(stats.getUnavailableBarReasons(), item => item.reason),
        ['unavailable_unknown', 'deleted_by_author'],
    );
    assert.equal(
        stats.getUnavailableReasonStatus(stats.statsHealth.enrichment.unavailable.reasons[1]),
        '1 due now · 1 scheduled',
    );
    assert.equal(
        stats.getUnavailableReasonStatus(stats.statsHealth.enrichment.unavailable.reasons[0]),
        '1 permanent',
    );

    stats.showEmptyUnavailableReasons = true;
    assert.equal(stats.getUnavailableReasons().length, 3);
    assert.deepEqual(
        Array.from(stats.getUnavailableReasons(), item => item.reason),
        ['unavailable_unknown', 'deleted_by_author', 'withheld'],
    );
    assert.equal(stats.getUnavailableBarReasons().length, 2);
    assert.equal(
        stats.getUnavailableReasonStatus(stats.statsHealth.enrichment.unavailable.reasons[2]),
        'No unavailable tweets',
    );
});

test('switching the storage view shows its rows at once, however quickly it is switched back', () => {
    const { tweetApp, statsDialog } = loadScripts(
        browserContext(),
        appScripts(),
        '({tweetApp, statsDialog})',
    );
    const stats = nookMergeScope(immediateComponent(tweetApp()), statsDialog());
    stats.storageData = {
        simplified_segments: [{ id: 'media', bytes: 9 }],
        segments: [{ id: 'videos', bytes: 6 }, { id: 'photos', bytes: 3 }, { id: 'tags', bytes: 0 }],
    };
    const shown = () => Array.from(stats.getActiveStorageSegments(), segment => segment.id);

    stats.toggleStorageDetailView();
    assert.deepEqual(shown(), ['videos', 'photos']);
    stats.toggleExpandStorage('photos');
    assert.equal(stats.expandedStorageId, 'photos');

    stats.toggleStorageDetailView();
    assert.deepEqual(shown(), ['media']);
    assert.equal(stats.expandedStorageId, null);
});

test('analytics markup exposes the Archive status cards and reason breakdown', () => {
    const html = pageHtml();
    const styles = pageCss();

    assert.match(html, /role="switch"[^>]*:aria-checked="showEmptyUnavailableReasons" @click="showEmptyUnavailableReasons = !showEmptyUnavailableReasons"/);
    assert.match(html, /@click="refreshStats\(\)"/);
    // Both bars are drawn to scale by the sizes themselves.
    assert.match(html, /archive-status-bar-seg" :style="'flex-grow: ' \+ reason\.count"/);
    assert.match(html, /storage-bar-seg" :style="'flex-grow: ' \+ seg\.bytes"/);
    assert.match(html, /@keydown\.window\.escape="closeStatsModal\(\)"/);
    assert.match(html, /@click\.self="closeStatsModal\(\)"/);
    assert.match(html, /@click="closeStatsModal\(\)"/);
    assert.match(html, /x-text="statsAgeLabel\(\)"/);
    assert.match(html, /x-text="statsRefreshing \? 'Refreshing' : 'Refresh'"/);
    assert.match(html, /x-show="statsRefreshing"/);
    assert.match(html, /class="stats-modal-scroll /);
    assert.match(styles, /\.stats-modal-scroll\s*\{[^}]*overscroll-behavior: contain;/s);
});

test('body scroll stays locked until the last open modal closes', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.isMobileViewer = () => false;
    const body = context.document.body;
    body.style.overflow = 'auto';

    for (const [first, second] of [
        ['showStatsModal', 'showSettingsModal'],
        ['showStatsModal', 'showSetupModal'],
        ['showSettingsModal', 'lightboxOpen'],
    ]) {
        app[first] = true;
        app.syncModalScroll();
        app[second] = true;
        app.syncModalScroll();
        app[second] = false;
        app.syncModalScroll();
        assert.equal(body.style.overflow, 'hidden', `${second} closed while ${first} is open`);
        app[first] = false;
        app.syncModalScroll();
        assert.equal(body.style.overflow, 'auto');
    }

    app.isMobileViewer = () => true;
    app.lightboxOpen = true;
    app.syncModalScroll();
    assert.equal(body.style.overflow, 'auto', 'the mobile viewer leaves body overflow alone');
});

test('collection summary labels and links survive a blocked analytics script URL', () => {
    const context = browserContext();
    const allowed = pageScripts().filter(name => !/analytics\.js$/.test(name));
    const { nookCollectionLabel, nookCollectionRange, nookOpenCollection } = loadScripts(
        context,
        allowed,
        '({nookCollectionLabel, nookCollectionRange, nookOpenCollection})',
    );
    const row = { collection: 'Authored Tweets', raw_type: 'tweet', oldest: '-', newest: '-' };
    assert.equal(nookCollectionLabel(row), 'Your tweets');
    assert.equal(nookCollectionLabel({ collection: 'Likes' }), 'Likes');
    assert.equal(nookCollectionRange(row), 'Nothing saved yet');
    const day = { oldest: 'Feb 14, 2026 1:04 pm', newest: 'Feb 14, 2026 4:25 pm' };
    assert.equal(nookCollectionRange(day), 'Feb 14, 2026');
    assert.equal(nookCollectionRange({ ...day, newest: 'Feb 15, 2026 5:01 am' }), 'Feb 14, 2026 – Feb 15, 2026');
    const actions = [];
    context.window.scrollTo = () => {};
    nookOpenCollection({
        closeStatsModal: () => actions.push('closed'),
        selectFeedOption: (...args) => actions.push(args),
    }, row);
    assert.deepEqual(actions, ['closed', ['collection', 'tweets']]);
});

test('reply-recipient markup opens profile cards on every tweet surface', () => {
    const html = pageHtml();

    // Thread replies render recipient lines with the feed's renderer (see the thread reply test).
    assert.equal((html.match(/renderReplyRecipientContent\(/g) || []).length, 8);
    assert.equal((html.match(/threadData\.parents\.length === 0/g) || []).length, 1);
    assert.equal((html.match(/panelThreadData\.parents\.length === 0/g) || []).length, 1);
    // Feed cards and their quotes delegate reply targets (see the feed click test).
    const { app } = feedListApp();
    const card = app.renderFeedCard(JSON.parse(JSON.stringify(WEB_FIXTURE.model[4])));
    assert.match(card, /data-action="reply-profile" data-username="frank">@frank</);
});

test('sync, analytics, and settings live in the top bar on every screen size', () => {
    const html = pageHtml();
    const utilities = html.slice(html.indexOf('<div class="nook-utilities">'), html.indexOf('<nav class="nook-tabs is-fill"'));

    assert.match(utilities, /class="nook-icon-button is-lg nook-activity-button" @click="nookToggleActivity\(\$data, \$el\)" aria-controls="nook-activity-drawer"/);
    assert.match(utilities, /@click="openStatsModal\(\)" aria-label="Analytics"/);
    assert.match(utilities, /@click="openSettings\(\)"/);
    assert.doesNotMatch(utilities, /hidden sm:flex/);
    assert.doesNotMatch(html, /<!-- Stats Button -->|<!-- Settings Button -->/);
    assert.match(html, /<section id="nook-activity-drawer" class="nook-dialog is-floating nook-sync-panel"/);
});

run();
