'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { appScripts, appScriptsWith, pageHtml } = require('./page_scripts.cjs');
const {
    FakeElement,
    ROOT,
    browserContext,
    dispatchFeed,
    immediateComponent,
    loadScripts,
    nookMergeScope,
    test,
    run,
    serverRun,
    serverStatus,
    withSetupDialog,
} = require('./web_harness.cjs');

test('activity drawer loads any pipeline and starts production jobs', async () => {
    const context = browserContext();
    const calls = [];
    let active = true;
    let stopped = false;
    const schedule = { configured: false, enabled: false, relative: 'Not configured', date: 'Use cron or a service timer' };
    context.fetch = async (url, options = {}) => {
        calls.push([url, options.method || 'GET']);
        if (url === '/api/jobs/enrich/run') {
            active = true;
            stopped = false;
            return { ok: true, json: async () => ({ run: serverRun({ run_id: 'active-run', job: 'enrich', command: 'tweetnook import enrich' }) }) };
        }
        if (url === '/api/activity/runs/active-run/stop') {
            active = false;
            stopped = true;
            return { ok: true, json: async () => ({ run: serverRun({ run_id: 'active-run', job: 'enrich', command: 'tweetnook import enrich' }) }) };
        }
        if (url === '/api/activity/schedule') return { ok: true, json: async () => schedule };
        assert.equal(url, '/api/v1/status');
        return {
            ok: true,
            json: async () => serverStatus(active ? {
                run: serverRun({
                    run_id: 'active-run',
                    job: 'enrich',
                    command: 'tweetnook import enrich',
                    started_at: new Date().toISOString(),
                    active_step: 'enrich',
                    steps: [{ key: 'enrich', state: 'active', completed: 5, total: 10 }],
                }),
            } : {
                last_run: serverRun({
                    run_id: 'active-run',
                    job: 'enrich',
                    command: 'tweetnook import enrich',
                    state: stopped ? 'stopped' : 'succeeded',
                    finished_at: new Date().toISOString(),
                    steps: [{
                        key: 'enrich',
                        state: stopped ? 'failed' : 'complete',
                        completed: stopped ? 5 : 10,
                        total: 10,
                    }],
                }),
            }),
        };
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());

    await app.fetchActivityStatus();
    assert.equal(app.activity.command, 'tweetnook import enrich');

    active = false;
    await app.fetchActivityStatus();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(app.activity, null);
    assert.equal(app.lastActivity.command, 'tweetnook import enrich');
    assert.equal(app.activitySchedule.relative, 'Not configured');
    assert.equal(calls.filter(([url]) => url === '/api/activity/schedule').length, 1, 'an unchanged schedule is fetched once');
    await app.startActivity('enrich');
    assert.ok(calls.some(([url, method]) => url === '/api/jobs/enrich/run' && method === 'POST'));
    assert.equal(app.activityStartPending, false);
    assert.equal(app.activityStartingKind, null);
    assert.equal(app.activity.command, 'tweetnook import enrich');
    await app.stopActivity();
    assert.ok(calls.some(([url, method]) => url === '/api/activity/runs/active-run/stop' && method === 'POST'));
    assert.equal(app.activity, null);
    assert.equal(app.activitySegmentState(app.lastActivity.progress.steps[0]), 'cancelled');
});

test('what to sync is the server sync.collections setting, shared by the sync panel and Settings', async () => {
    const context = browserContext();
    const requests = [];
    let saved = ['likes'];
    let failNext = false;
    context.fetch = async (url, options = {}) => {
        requests.push([url, options.method || 'GET', options.body ? JSON.parse(options.body) : null]);
        if (options.method === 'POST') {
            if (failNext) { failNext = false; return { ok: false, async json() { return {}; } }; }
            saved = JSON.parse(options.body).changes['sync.collections'];
        }
        return { ok: true, async json() { return { values: { sync: { collections: saved } }, explicit: ['sync.collections'] }; } };
    };
    const { nookLoadSyncCollections, nookToggleSyncCollection, nookSyncCollectionsLabel } = loadScripts(
        context, ['features/settings-page.js', 'header.js'], '({nookLoadSyncCollections, nookToggleSyncCollection, nookSyncCollectionsLabel})',
    );
    const app = { nookSyncCollections: ['bookmarks', 'likes'], configExplicit: [] };

    await nookLoadSyncCollections(app);
    assert.deepEqual([...app.nookSyncCollections], ['likes']);
    assert.equal(nookSyncCollectionsLabel(app), 'Likes');

    // Choices save right away, in the canonical order. Restoring the defaults resets them too.
    await nookToggleSyncCollection(app, 'tweets');
    await nookToggleSyncCollection(app, 'bookmarks');
    assert.deepEqual(requests.at(-1), ['/api/config', 'POST', { changes: { 'sync.collections': ['bookmarks', 'likes', 'tweets'] } }]);
    assert.deepEqual([...app.nookSyncCollections], ['bookmarks', 'likes', 'tweets']);
    assert.deepEqual([...app.configExplicit], ['sync.collections']);
    assert.equal(app.settingsSaved, true);
    assert.equal(nookSyncCollectionsLabel(app), 'Bookmarks, likes and your tweets');

    // A failed save puts the previous choice back.
    failNext = true;
    await nookToggleSyncCollection(app, 'likes');
    assert.deepEqual([...app.nookSyncCollections], ['bookmarks', 'likes', 'tweets']);

    // The last collection can't be turned off.
    app.nookSyncCollections = ['likes'];
    const before = requests.length;
    await nookToggleSyncCollection(app, 'likes');
    assert.equal(requests.length, before);
    assert.deepEqual([...app.nookSyncCollections], ['likes']);
});

function jobsSheetFixture() {
    const context = browserContext();
    context.window.innerWidth = 390;
    context.window.innerHeight = 844;
    const timers = new Map();
    let timerId = 0;
    context.setTimeout = callback => { timers.set(++timerId, callback); return timerId; };
    context.clearTimeout = id => timers.delete(id);
    context.document.documentElement.classList = new FakeElement('html').classList;
    const panel = new FakeElement('section').cloneNode();
    panel.offsetHeight = 600;
    panel.scrollTop = 0;
    const body = new FakeElement('button');
    const handle = new FakeElement('div', [['class', 'cs-grab']]);
    const input = new FakeElement('input');
    panel.append([body, handle, input]);
    const app = {activityDrawerOpen: true};
    const sheet = loadScripts(context, ['header.js'], 'nookJobsSheet')(panel, app);
    const touch = (type, x, y, at, target = body, count = 1) => {
        const event = {type, target, timeStamp: at, cancelable: true, defaultPrevented: false,
            touches: Array.from({length: count}, () => ({clientX: x, clientY: y})),
            preventDefault() { this.defaultPrevented = true; }};
        if (type === 'touchmove') context.__state.events.get('document:touchmove')(event);
        else panel.listeners.find(listener => listener.type === type).listener(event);
        return event;
    };
    return {context, panel, body, handle, input, app, sheet, touch, timers};
}

test('phone jobs sheet locks the feed, follows a drag across content and dismisses on distance or a flick', () => {
    const fixture = jobsSheetFixture();
    const {context, panel, app, sheet, touch, timers} = fixture;
    assert.ok(context.document.documentElement.classList.contains('nook-jobs-open'));
    assert.equal(touch('touchmove', 10, 200, 0, new FakeElement('div')).defaultPrevented, true);

    touch('touchstart', 100, 100, 0);
    assert.equal(touch('touchmove', 102, 150, 100).defaultPrevented, true);
    assert.equal(panel.style.getPropertyValue('--cs-sheet-y'), '50px');
    touch('touchend', 102, 150, 250);
    assert.equal(app.activityDrawerOpen, true); // Short, slow drag returns to rest.
    assert.equal(panel.style.getPropertyValue('--cs-sheet-y'), '');
    for (const callback of [...timers.values()]) callback();
    assert.equal(panel.style.animation, 'none'); // Settling must not replay the opening slide.

    touch('touchstart', 100, 100, 300);
    touch('touchmove', 102, 130, 340);
    touch('touchend', 102, 130, 350);
    assert.equal(app.activityDrawerOpen, false); // A short deliberate flick closes it.
    sheet.sync();
    assert.equal(context.document.documentElement.classList.contains('nook-jobs-open'), false);
    assert.equal(panel.style.getPropertyValue('--cs-sheet-y'), '30px'); // Leave animation starts at the finger.

    app.activityDrawerOpen = true;
    sheet.sync();
    assert.equal(timers.size, 0); // Reopening cancels stale close cleanup.
    assert.equal(panel.style.getPropertyValue('--cs-sheet-y'), '');
    touch('touchstart', 100, 100, 400);
    touch('touchmove', 100, 240, 1000);
    touch('touchend', 100, 240, 1200);
    assert.equal(app.activityDrawerOpen, false); // Slow long drag also closes.
    sheet.destroy();
    assert.equal(context.__state.events.has('document:touchmove'), false);
});

test('phone jobs gestures preserve content scrolling, tabs and editors and recover from cancellation and resize', () => {
    const {context, panel, handle, input, app, sheet, touch} = jobsSheetFixture();
    panel.scrollTop = 80;
    touch('touchstart', 100, 100, 0);
    assert.equal(touch('touchmove', 100, 200, 100).defaultPrevented, false);
    assert.equal(panel.style.getPropertyValue('--cs-sheet-y'), '');
    panel.scrollTop = 0;
    touch('touchstart', 100, 100, 200);
    assert.equal(touch('touchmove', 100, 50, 300).defaultPrevented, false); // Scroll down into the sheet.
    touch('touchstart', 100, 100, 400);
    assert.equal(touch('touchmove', 160, 104, 450).defaultPrevented, false); // Horizontal tabs.
    assert.equal(touch('touchmove', 170, 200, 500).defaultPrevented, false);
    touch('touchstart', 100, 100, 600, input);
    assert.equal(touch('touchmove', 100, 200, 700, input).defaultPrevented, false);

    panel.scrollTop = 80;
    touch('touchstart', 100, 100, 800, handle);
    assert.equal(touch('touchmove', 100, 250, 900, handle).defaultPrevented, true);
    touch('touchcancel', 100, 250, 910, handle);
    assert.equal(app.activityDrawerOpen, true); // OS interruptions never dismiss.
    assert.equal(panel.style.getPropertyValue('--cs-sheet-y'), '');
    const click = dispatchFeed(panel, 'click', handle, {stopImmediatePropagation() { this.propagationStopped = true; }});
    assert.equal(click.defaultPrevented, true); // A drag must not activate a job button.
    touch('touchstart', 100, 100, 1000);
    const freshClick = dispatchFeed(panel, 'click', handle);
    assert.equal(freshClick.defaultPrevented, false);
    panel.scrollTop = 0;
    touch('touchstart', 100, 100, 1010);
    touch('touchmove', 100, 250, 1020);
    touch('touchstart', 100, 250, 1030, handle, 2);
    assert.equal(panel.style.getPropertyValue('--cs-sheet-y'), '');
    assert.equal(app.activityDrawerOpen, true); // A second finger cancels instead of stranding a dragged sheet.

    context.window.innerWidth = 1280;
    context.__state.events.get('resize')();
    assert.equal(context.document.documentElement.classList.contains('nook-jobs-open'), false);
    touch('touchstart', 100, 100, 1100);
    assert.equal(touch('touchmove', 100, 300, 1200).defaultPrevented, false);
    context.window.innerWidth = 390;
    context.__state.events.get('resize')();
    assert.ok(context.document.documentElement.classList.contains('nook-jobs-open'));
    sheet.destroy();
    assert.equal(context.document.documentElement.classList.contains('nook-jobs-open'), false);
});

test('phone Jobs anchor follows the locked viewport and releases its scroll listener on teardown', () => {
    const {context, app, sheet} = jobsSheetFixture();
    const offset = () => context.__state.cssProperties.get('--nook-jobs-page-top');
    const bleed = () => context.__state.cssProperties.get('--nook-jobs-bottom-bleed');
    context.window.innerHeight = 714;
    context.window.outerHeight = 874;
    context.window.scrollY = 500;
    sheet.sync();
    assert.equal(offset(), '500px');
    assert.equal(bleed(), '160px');
    context.window.scrollY = 520;
    context.__state.events.get('scroll')();
    assert.equal(offset(), '520px'); // Browser adjustments keep the sheet at the visible page edge.
    app.activityDrawerOpen = false;
    sheet.sync();
    context.window.scrollY = 900;
    context.window.outerHeight = 714;
    context.__state.events.get('scroll')();
    assert.equal(offset(), '520px'); // Keep the closing sheet in place through its leave animation.
    assert.equal(bleed(), '160px');
    app.activityDrawerOpen = true;
    context.window.innerWidth = 1280;
    sheet.sync();
    assert.equal(offset(), '520px');
    context.window.innerWidth = 390;
    context.__state.events.get('resize')();
    assert.equal(offset(), '900px');
    assert.equal(bleed(), '0px');
    context.window.outerHeight = 650;
    sheet.sync();
    assert.equal(bleed(), '0px'); // Never shrink the sheet if the browser reports a smaller outer window.
    context.window.outerHeight = undefined;
    context.window.screen = {height: 874};
    sheet.sync();
    assert.equal(bleed(), '160px');
    sheet.destroy();
    assert.equal(offset(), undefined);
    assert.equal(bleed(), undefined);
    assert.equal(context.__state.events.has('scroll'), false);
});

test('closing jobs restores focus without moving the feed', () => {
    const context = browserContext(), options = [];
    context.document.querySelector = selector => selector === '.nook-activity-button' ? {focus: value => options.push(value)} : null;
    const close = loadScripts(context, ['header.js'], 'nookCloseActivity');
    const app = {activityDrawerOpen: true};
    close(app);
    assert.equal(app.activityDrawerOpen, false);
    assert.equal(options[0].preventScroll, true);
});

test('Jobs browser tint follows the shaded theme and restores on close, resize and teardown', () => {
    const {context, panel, sheet} = jobsSheetFixture();
    sheet.destroy();
    const app = loadScripts(context, appScripts(), 'tweetApp')();
    app.activityDrawerOpen = true;
    const mobileSheet = vm.runInContext('nookJobsSheet', context)(panel, app);
    app.applyTheme('classic-dark');
    assert.equal(context.__state.themeColor.content, '#242d34');
    assert.equal(context.document.documentElement.style.backgroundColor, '#242d34');
    assert.equal(context.document.body.style.backgroundColor, '#242d34');
    app.applyTheme('classic-light');
    assert.equal(context.__state.themeColor.content, '#bdc6cd');
    app.activityDrawerOpen = false;
    mobileSheet.sync();
    assert.equal(context.__state.themeColor.content, '#ffffff');
    app.activityDrawerOpen = true;
    mobileSheet.sync();
    assert.equal(context.__state.themeColor.content, '#bdc6cd');
    context.window.innerWidth = 641;
    mobileSheet.sync();
    assert.equal(context.__state.themeColor.content, '#ffffff');
    context.window.innerWidth = 390;
    mobileSheet.sync();
    mobileSheet.destroy();
    assert.equal(context.__state.themeColor.content, '#ffffff');
    const css = fs.readFileSync(path.join(ROOT, 'tweetnook/web/static/css/header.css'), 'utf8');
    const html = pageHtml();
    assert.match(html, /class="nook-sync-scrim"[^>]*><\/div>\s*<div class="nook-sync-edge" aria-hidden="true"><\/div>/);
    assert.match(html, /class="nook-sync-scrim" x-cloak x-show="activityDrawerOpen \|\| activityShadeProgress"/);
    assert.match(css, /\.nook-sync-scrim \{[^}]*opacity: 0;/);
    assert.doesNotMatch(html, /class="nook-sync-scrim"[^>]*x-transition/);
    const edgeRule = css.match(/\.nook-sync-edge \{([^}]*position: fixed;[^}]+)\}/)[1];
    const height = Number(edgeRule.match(/height: (\d+)px/)[1]);
    const padding = Number(edgeRule.match(/padding-bottom: (\d+)px/)[1]);
    assert.ok(height > 10, 'Safari ignores background colours on surfaces at or below 10px');
    assert.equal(height - padding, 1, 'the sampling surface must not cover header text');
    assert.match(edgeRule, /box-sizing: border-box;/);
    assert.match(edgeRule, /background-clip: content-box;/);
    assert.match(edgeRule, /background-color: var\(--bg-primary/);
    const anchorRule = css.match(/\.nook-sync-anchor \{([^}]*position: absolute;[^}]+)\}/)[1];
    assert.ok(Number(edgeRule.match(/z-index: (\d+)/)[1]) > Number(anchorRule.match(/z-index: (\d+)/)[1]),
        'the transparent sheet anchor must not intercept Safari top-edge sampling');
    assert.match(anchorRule, /overflow: hidden;/); // Clip motion at the end of the sheet's toolbar extension.
    assert.doesNotMatch(css, /\.nook-sync-scrim::before/);
});

test('Jobs shade and tint share one animation value through close reversal and theme changes', () => {
    const {context, panel, sheet} = jobsSheetFixture();
    sheet.destroy();
    const query = context.document.querySelector, scrim = {style: {}}, edge = {style: {}}, frames = new Map();
    let frameId = 0, clock = 0;
    context.document.querySelector = selector => selector === '.nook-sync-scrim' ? scrim : selector === '.nook-sync-edge' ? edge : query(selector);
    context.performance = {now: () => clock};
    context.requestAnimationFrame = callback => { frames.set(++frameId, callback); return frameId; };
    context.cancelAnimationFrame = id => frames.delete(id);
    const app = loadScripts(context, appScripts(), 'tweetApp')();
    app.applyTheme('classic-dark');
    app.activityDrawerOpen = true;
    const mobileSheet = vm.runInContext('nookJobsSheet', context)(panel, app);
    const sample = (now, expected) => {
        clock = now;
        const [id, callback] = frames.entries().next().value;
        frames.delete(id);
        callback(clock);
        assert.equal(app.activityShadeProgress, expected);
        assert.equal(Number(scrim.style.opacity), expected);
        assert.equal(edge.style.backgroundColor, context.__state.themeColor.content);
        assert.equal(context.document.body.style.backgroundColor, expected ? edge.style.backgroundColor : '');
        assert.equal(context.document.documentElement.style.backgroundColor, expected ? edge.style.backgroundColor : '');
        assert.equal(context.__state.cssProperties.has('--nook-jobs-shade-progress'), false);
        assert.equal(context.__state.cssProperties.has('--nook-jobs-edge-color'), false);
    };
    sample(0, 0);
    sample(55, .15625);
    assert.equal(context.__state.themeColor.content, '#060708');
    sample(110, .5);
    assert.equal(context.__state.themeColor.content, '#12161a');
    app.applyTheme('classic-light');
    assert.equal(context.__state.themeColor.content, '#dee2e6'); // Keep the current fade fraction.
    app.applyTheme('classic-dark');
    sample(220, 1);
    assert.equal(frames.size, 0);
    app.activityDrawerOpen = false;
    mobileSheet.sync();
    assert.equal(app.activityShadeProgress, 1); // No jump at the start of closing.
    sample(330, .5);
    assert.ok(context.document.documentElement.classList.contains('nook-jobs-shading'));
    app.activityDrawerOpen = true;
    mobileSheet.sync();
    assert.equal(frames.size, 1);
    sample(385, .75);
    sample(440, 1);
    app.activityDrawerOpen = false;
    mobileSheet.sync();
    sample(550, .5);
    sample(660, 0);
    assert.equal(frames.size, 0);
    assert.equal(context.__state.themeColor.content, '#000000');
    assert.equal(context.document.documentElement.classList.contains('nook-jobs-shading'), false);
    context.window.matchMedia = () => ({matches: true});
    app.activityDrawerOpen = true;
    mobileSheet.sync();
    assert.equal(app.activityShadeProgress, 1); // Reduced motion changes both surfaces immediately.
    assert.equal(frames.size, 0);
    context.window.matchMedia = () => ({matches: false});
    app.activityDrawerOpen = false;
    mobileSheet.sync();
    mobileSheet.destroy();
    assert.equal(frames.size, 0);
});

// The panel with its init() run, and settle() to call the watchers whose expression changed, as Alpine would.
function watchedJobsPanel({ open = false } = {}) {
    const context = browserContext();
    context.ResizeObserver = class { observe() {} disconnect() {} };
    const intervals = [];
    context.setInterval = (callback, delay) => { intervals.push(delay); return intervals.length; };
    // The drawer's Nook animation also follows it open and closed.
    context.requestAnimationFrame = () => 0;
    context.cancelAnimationFrame = () => {};
    const { tweetApp, nookSyncPanel } = loadScripts(context, appScriptsWith('header.js'), '({tweetApp, nookSyncPanel})');
    vm.runInContext('nookJobsSheet = () => ({sync() {}, destroy() {}})', context);
    const app = immediateComponent(tweetApp());
    app.activityDrawerOpen = open;
    const panel = nookMergeScope(app, nookSyncPanel()), watchers = [];
    panel.$root = {};
    panel.$nextTick = () => {};
    panel.$watch = (expression, callback) => watchers.push({expression, callback});
    const seen = { loads: 0, intervals };
    panel.loadJobs = async () => { seen.loads++; };
    panel.revealStepTab = () => {};
    panel.init();
    const evaluate = expression => new Function('scope', `with (scope) { return (${expression}); }`)(panel);
    for (const watcher of watchers) watcher.value = evaluate(watcher.expression);
    const settle = () => {
        for (const watcher of watchers) {
            const value = evaluate(watcher.expression);
            const before = watcher.value;
            if (value !== before) { watcher.value = value; watcher.callback(value, before); }
        }
    };
    return { app, seen, settle };
}

test('an open Jobs drawer reloads when status changes its rows, not on a timer', () => {
    const { app, seen, settle } = watchedJobsPanel();
    const status = (queue, nextRun = null) => {
        app.serverStatus = serverStatus({queue: queue.map((job, index) => ({job, origin: 'web', position: index + 1, queued_at: null, retry_at: null, removable: true})),
            schedule: {enabled: Boolean(nextRun), next_run_at: nextRun}});
        settle();
    };
    status([]);
    assert.equal(seen.loads, 0, 'a closed drawer loads nothing');
    app.activityDrawerOpen = true;
    settle();
    assert.equal(seen.loads, 1, 'opening loads the rows once');
    assert.deepEqual(seen.intervals.filter(delay => delay >= 1000), [], 'no reload timer');
    status([]);
    assert.equal(seen.loads, 1, 'an unchanged status does not reload');
    status(['check']);
    assert.equal(seen.loads, 2, 'a queued job reloads');
    status(['check'], '2026-12-10T03:00:00Z');
    assert.equal(seen.loads, 3, 'a schedule change reloads');
    const runs = run_id => {
        app.activity = run_id ? serverRun({ run_id, state: 'running', steps: [{ key: 'likes', state: 'active' }] }) : null;
        settle();
        return seen.loads;
    };
    assert.equal(runs('one'), 4, 'a job starting reloads');
    assert.equal(runs('one'), 4, 'its progress does not');
    assert.equal(runs(null), 5, 'a job finishing reloads');
    let expected = 5;
    for (const dialog of ['showSettingsModal', 'showSetupModal']) {
        app[dialog] = true;
        settle();
        assert.equal(seen.loads, expected);
        app[dialog] = false;
        settle();
        assert.equal(seen.loads, ++expected, `closing ${dialog} reloads what can run`);
    }
    app.activityDrawerOpen = false;
    settle();
    status([]);
    runs('two');
    assert.equal(seen.loads, expected, 'a closed drawer stays quiet');
    // The panel mounts as the drawer first opens, too late to see it change.
    const mounted = watchedJobsPanel({ open: true });
    mounted.settle();
    assert.equal(mounted.seen.loads, 1);
});

test('Jobs keeps stage details and tab selection together through live stage gaps', () => {
    const context = browserContext();
    context.ResizeObserver = class { observe() {} disconnect() {} };
    const { tweetApp, nookSyncPanel } = loadScripts(context, appScriptsWith('header.js'), '({tweetApp, nookSyncPanel})');
    vm.runInContext('nookJobsSheet = () => ({sync() {}, destroy() {}})', context);
    const app = immediateComponent(tweetApp());
    const panel = nookMergeScope(app, nookSyncPanel()), watchers = new Map();
    panel.$root = {};
    panel.$watch = (key, callback) => watchers.set(key, callback);
    panel.init();
    const keys = ['sync:bookmarks:head', 'threads', 'articles', 'media'];
    const snapshot = (index, state, runId = 'sync-one') => serverRun({
        run_id: runId,
        steps: keys.map((key, i) => ({
            key, title: key, state: i < index ? 'complete' : i === index ? state : 'pending',
            summary: 'Finished.', activity: 'Working',
        })),
    });
    const apply = data => {
        const before = app.activity && JSON.parse(JSON.stringify(app.activity));
        app.applyActivityStatus(data);
        watchers.get('activity')(app.activity, before);
    };
    const show = (index, state, runId) => apply(serverStatus({run: snapshot(index, state, runId)}));
    const assertStep = (index, state) => {
        assert.equal(panel.focusIndex(), index);
        assert.equal(panel.selectedStep().key, keys[index]);
        assert.equal(panel.detail().state, state);
        assert.notEqual(panel.caption().detailLabel, 'Run result');
    };

    // A starting run has no active stage yet; its selected tab still owns the details.
    show(-1, 'pending');
    assertStep(0, 'pending');
    for (let index = 0; index < keys.length; index++) {
        show(index, 'active');
        assertStep(index, 'active');
        show(index, 'complete');
        assertStep(index, 'complete');
        // Other stages can be skipped while the next worker is preparing.
        if (index === 1) {
            const gap = snapshot(index, 'complete');
            gap.progress.steps[2].state = 'skipped';
            apply(serverStatus({run: gap}));
            assertStep(index, 'complete');
        }
    }
    // The header names the live stage and carries only what its hidden caption row held.
    const timed = snapshot(1, 'active');
    timed.progress.steps[1].eta_seconds = 300;
    apply(serverStatus({run: timed}));
    assert.equal(panel.headTitle(), 'Expand conversations');
    assert.equal(panel.headLine(), 'Finding replies and quotes for saved posts.');
    assert.equal(panel.headEta(), '~5m left');
    assert.equal(panel.captionShown(), false);
    // Another tab gets its own caption; the header stays on the live stage.
    panel.pick(0);
    assert.equal(panel.captionShown(), true);
    assert.equal(panel.headTitle(), 'Expand conversations');
    panel.pick(null);
    show(3, 'complete');
    // Inspecting another stage persists across the gap, then follows newly active work.
    panel.pick(0);
    show(3, 'complete');
    assertStep(0, 'complete');
    show(2, 'active');
    assertStep(2, 'active');
    for (const state of ['failed', 'cancelled', 'skipped']) {
        show(2, state);
        assertStep(2, state);
    }
    // A queued run using the same stage key must clear the previous manual selection.
    panel.pick(0);
    show(2, 'active', 'sync-two');
    assertStep(2, 'active');
    show(2, 'complete', 'sync-two');
    assertStep(2, 'complete');
    for (const result of ['succeeded', 'failed']) {
        apply(serverStatus({last_run: {...snapshot(4, 'complete', 'sync-two'), state: result}}));
        assert.equal(panel.focusIndex(), null);
        assert.equal(panel.selectedStep(), null);
        assert.equal(panel.caption().detailLabel, 'Run result');
        assert.equal(panel.headLine(), '');
        assert.equal(panel.headEta(), '');
        assert.equal(panel.captionShown(), true);
        panel.pick(2);
        assertStep(2, 'complete');
        panel.pick(null);
    }
    // A later run with no active stage cannot inherit a prior run's remembered stage.
    show(-1, 'pending', 'sync-three');
    assertStep(0, 'pending');
    panel.destroy();
});

test('sync panel shows paused and skipped reasons, new tweets, and the server schedule label', () => {
    const context = browserContext();
    const { tweetApp, nookSyncPanel } = loadScripts(context, appScriptsWith('header.js'), '({tweetApp, nookSyncPanel})');
    const app = immediateComponent(tweetApp());
    const panel = nookMergeScope(app, nookSyncPanel());

    const paused = { key: 'tagging', title: 'Automated tags', state: 'failed', paused: true, reason: 'daily spend limit reached', summary: 'Stopped at the spend limit' };
    assert.equal(panel.stepState(paused), 'paused');
    assert.equal(panel.stepStateLabel(paused), 'paused');
    assert.equal(panel.describe(paused).left, 'Tag saved posts');
    assert.equal(panel.describe(paused).right, 'Paused');
    assert.equal(panel.describe(paused).status, 'daily spend limit reached');

    const failed = { key: 'media', title: 'Media', state: 'failed', summary: 'Disk full', reason: null };
    assert.equal(panel.describe(failed).danger, true);
    assert.equal(panel.describe(failed).status, 'Disk full');

    const skipped = { key: 'articles', title: 'Articles', state: 'skipped', reason: 'no article rows requiring refresh', summary: 'skipped due to no article rows requiring refresh' };
    assert.equal(panel.describe(skipped).status, 'No article rows requiring refresh');

    app.activity = null;
    app.lastActivity = serverRun({
        run_id: 'one', state: 'succeeded', finished_at: '2026-12-09T03:01:40.000Z',
        steps: [
            { key: 'sync:bookmarks:head', title: 'Bookmarks', state: 'complete', metrics: { new_tweets: 2 } },
            { key: 'sync:tweets:head', title: 'Your tweets', state: 'complete', metrics: { new_tweets: 1 } },
        ],
    });
    assert.equal(panel.caption().left, '2 bookmarks and 1 tweet added');

    app.activitySchedule = { configured: true, label: 'Daily at 3:00 AM', description: 'Every day · randomized delay' };
    assert.equal(panel.scheduleLabel(), 'Daily at 3:00 AM');
    app.activitySchedule = { configured: false, label: 'Daily at 3:00 AM' };
    assert.equal(panel.scheduleLabel(), 'Scheduled syncs off');
});

test('jobs panel starts every job on the internal routes and lists the jobs again after', async () => {
    const context = browserContext();
    const calls = [];
    const answers = {
        'GET /api/jobs': {jobs: [{key: 'import'}, {key: 'sync'}], runs_this_week: 4},
        'POST /api/jobs/import/run': {run: null, queue: null},
        'POST /api/jobs/sync/run': {run: null, queue: null},
    };
    context.fetch = async (url, {method = 'GET', body} = {}) => {
        const route = `${method} ${url}`;
        calls.push([route, body && JSON.parse(body)]);
        return {ok: route in answers, json: async () => answers[route] || {detail: {message: `No ${route}`}}};
    };
    const { nookSyncPanel } = loadScripts(context, appScriptsWith('header.js'), '({nookSyncPanel})');
    const panel = nookSyncPanel();
    panel.fetchActivityStatus = async () => {};
    await panel.loadJobs();
    assert.equal(panel.jobsWeekRuns, 4);
    assert.equal(await panel.runJob('import', {offline: true}), true);
    assert.equal(await panel.runJob('sync', {media: false}), true);
    assert.deepEqual(calls, [
        ['GET /api/jobs', undefined],
        ['POST /api/jobs/import/run', {options: {offline: true}}],
        ['GET /api/jobs', undefined],
        ['POST /api/jobs/sync/run', {options: {media: false}}],
        ['GET /api/jobs', undefined],
    ]);
});

test('the archive import runs only once an archive is staged, from its options page', async () => {
    const context = browserContext();
    const calls = [], uploads = [];
    let staged = { uploaded: false };
    context.fetch = async (url, { method = 'GET', body, headers } = {}) => {
        const route = `${method} ${url}`;
        calls.push([route, body && JSON.parse(body), headers?.['Content-Type']]);
        const answers = {
            'GET /api/jobs': { jobs: [{ key: 'import', name: 'Import X archive', available: true, state: 'never',
                defaults: { offline: false }, options: [{ key: 'archive', kind: 'archive' }, { key: 'offline', kind: 'flag' }] }] },
            'GET /api/setup': { completed: true, archive: { ready: true, ...staged } },
            'POST /api/jobs/import/run': { run: null, queue: null },
        };
        return { ok: route in answers, status: route in answers ? 200 : 404, json: async () => answers[route] || {} };
    };
    context.XMLHttpRequest = class {
        constructor() { this.upload = {}; }
        open(method, url) { this.route = `${method} ${url}`; }
        send(file) { uploads.push({ request: this, route: this.route, file }); }
    };
    const { tweetApp, nookSyncPanel } = loadScripts(context, appScriptsWith('header.js'), '({tweetApp, nookSyncPanel})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    const panel = nookMergeScope(app, nookSyncPanel());
    panel.fetchActivityStatus = async () => {};
    panel.$root = new FakeElement('div');
    const settle = () => new Promise(resolve => setImmediate(resolve));
    await panel.loadJobs();
    calls.length = 0;

    // Its row opens the options rather than starting it.
    panel.jobAction(panel.jobs[0]);
    await settle();
    assert.equal(panel.view, 'options');
    assert.ok(!calls.some(([route]) => route.startsWith('POST')));
    assert.equal(panel.archiveLabel(), 'No archive chosen');
    assert.equal(panel.optRunDisabled(), true);

    const file = { name: 'x.zip', size: 2048 };
    panel.uploadArchive(file);
    assert.deepEqual(uploads.map(({ route, file: sent }) => [route, sent]), [['PUT /api/setup/archive', file]]);
    const { request } = uploads[0];
    request.upload.onprogress({ lengthComputable: true, loaded: 512, total: 2048 });
    assert.equal(panel.archiveLabel(), 'Uploading… 25%');
    assert.equal(panel.optRunDisabled(), true);
    Object.assign(request, { status: 413, responseText: '{"detail":{"message":"That archive is too large."}}' });
    request.onload();
    assert.equal(panel.jobError, 'That archive is too large.');
    assert.equal(panel.optRunDisabled(), true, 'a refused archive is not staged');

    panel.uploadArchive(file);
    Object.assign(uploads[1].request, { status: 200, responseText: '{"uploaded":true,"filename":"x.zip","size":2048}' });
    uploads[1].request.onload();
    assert.equal(panel.archiveLabel(), 'x.zip · 2.00 KiB');
    assert.equal(panel.optRunDisabled(), false);
    panel.optToggle({ key: 'offline' });
    calls.length = 0;
    await panel.runOptions();
    assert.deepEqual(calls, [
        ['POST /api/jobs/import/run', { options: { offline: true } }, 'application/json'],
        ['GET /api/jobs', undefined, undefined],
    ]);
    assert.equal(panel.view, 'main');
});

test('jobs panel retains import and enrichment results and keeps them selectable', () => {
    const context = browserContext();
    const { tweetApp, nookSyncPanel } = loadScripts(context, appScriptsWith('header.js'), '({tweetApp, nookSyncPanel})');
    for (const key of ['import', 'enrich']) {
        for (const result of ['succeeded', 'failed', 'interrupted']) {
            const success = result === 'succeeded';
            const app = immediateComponent(tweetApp());
            const panel = nookMergeScope(app, nookSyncPanel());
            const title = `tweetnook import ${key === 'import' ? 'x-archive' : 'enrich'}`;
            const snapshot = serverRun({
                run_id: `${key}-run`, job: key, command: title, state: result,
                started_at: '2026-12-09T03:01:40.000Z', finished_at: '2026-12-09T03:03:20.000Z',
                summary: success ? '12 posts enriched' : 'Replay source unavailable',
                steps: [{key: 'archive-enrich', title: 'Enrichment', state: success ? 'complete' : 'failed', reason: success ? null : 'Replay source unavailable'}],
            });
            panel.jobs = [
                {key: 'sync', command: 'tweetnook sync', name: 'Sync', scheduled: true, state: 'never'},
                {key, command: title, name: key === 'import' ? 'Import X archive' : 'First sync', scheduled: false, state: 'running'},
                {key: 'media', command: 'tweetnook media download', name: 'Download media', scheduled: false, state: 'never'},
            ];
            app.activity = {...snapshot, state: 'running'};
            assert.equal(panel.shownKey(), key);
            assert.equal(panel.live(), true);
            assert.equal(panel.runningKey(), key);
            // Completion arrives through activity before the Jobs request finishes.
            app.lastActivity = snapshot;
            app.activity = null;
            assert.equal(panel.shownKey(), key);
            assert.equal(panel.displayActivity.run_id, snapshot.run_id);
            panel.jobs[1] = {...panel.jobs[1], state: success ? 'succeeded' : 'failed', last_run: snapshot};
            assert.equal(panel.displayActivity.run_id, snapshot.run_id);
            assert.equal(panel.steps()[0].key, 'archive-enrich');
            assert.equal(panel.headTitle(), `${key === 'import' ? 'Import' : 'First sync'} ${{succeeded: 'finished', failed: 'failed', interrupted: 'interrupted'}[result]}`);
            assert.equal(panel.overview().status, success ? 'All steps finished.' : snapshot.summary);
            assert.ok(!/Sync|Nothing new/.test(panel.overview().left));
            assert.equal(panel.onDemandShown().length, success ? 0 : 1);
            assert.equal(panel.isFocused(panel.jobs[1]), true);
            // A following Setup job must not erase the import's retained details.
            const media = serverRun({run_id: 'media-run', job: 'media', command: 'tweetnook media download', state: 'succeeded',
                started_at: '2026-12-09T03:05:00.000Z', finished_at: '2026-12-09T03:06:40.000Z'});
            panel.jobs[2] = {...panel.jobs[2], state: 'succeeded', last_run: media};
            app.lastActivity = media;
            panel.focus(key);
            assert.equal(panel.displayActivity.run_id, snapshot.run_id);
            assert.equal(panel.caption().status, success ? 'All steps finished.' : snapshot.summary);
            app.lastActivity = null; // Reload: only persisted Jobs data remains.
            panel.focusKey = null;
            assert.equal(panel.shownKey(), success ? 'media' : key);
            snapshot.state = 'stopped';
            panel.focus(key);
            assert.equal(panel.headTitle(), `${key === 'import' ? 'Import' : 'First sync'} stopped`);
            panel.focusKey = null;
            assert.equal(panel.shownKey(), 'media');
            panel.jobs[1] = {...panel.jobs[1], last_run: null, state: 'never'};
            panel.focus(key);
            assert.match(panel.overview().left, /hasn’t run yet/);
            assert.equal(panel.onDemandShown().length, 0);
            panel.moreOpen = true;
            // First sync leaves the list when there is nothing for it to do.
            assert.deepEqual(Array.from(panel.onDemandShown(), job => job.key), key === 'import' ? ['import', 'media'] : ['media']);
        }
    }
});

test('collapsed On demand shows running, queued and failed jobs and expands to all run options', () => {
    const context = browserContext();
    const { tweetApp, nookSyncPanel } = loadScripts(context, appScriptsWith('header.js'), '({tweetApp, nookSyncPanel})');
    const panel = nookMergeScope(immediateComponent(tweetApp()), nookSyncPanel());
    panel.jobs = [
        {key: 'sync', scheduled: true, state: 'failed'},
        {key: 'threads', state: 'succeeded', last_run: serverRun({job: 'threads', state: 'succeeded', issues: [{message: 'One post unavailable'}]})},
        {key: 'media', state: 'failed', last_run: serverRun({job: 'media', state: 'failed'})},
        {key: 'urls', state: 'never'},
        {key: 'articles', state: 'running', last_run: serverRun({job: 'articles', state: 'failed'})},
        {key: 'enrich', state: 'queued', last_run: serverRun({job: 'enrich', state: 'failed'})},
        {key: 'resurrection', state: 'in_sync'},
        {key: 'import', state: 'stopped', last_run: serverRun({job: 'import', state: 'stopped'})},
        {key: 'rehydrate', state: 'interrupted', last_run: serverRun({job: 'rehydrate', state: 'interrupted'})},
    ];
    assert.deepEqual(Array.from(panel.onDemandShown(), job => job.key), ['media', 'articles', 'enrich']);
    assert.equal(panel.moreLabel(), '5 more');
    panel.moreOpen = true;
    assert.deepEqual(Array.from(panel.onDemandShown(), job => job.key), panel.jobs.slice(1).map(job => job.key));
    assert.equal(panel.moreLabel(), 'Show less');
    panel.moreOpen = false;
    // Jobs that have ended without failing leave the list again.
    for (const job of panel.jobs.slice(1)) job.state = 'succeeded';
    assert.equal(panel.onDemandShown().length, 0);
    assert.equal(panel.moreLabel(), '7 more');
});

test('an import and the first sync after it say what runs now and what comes next', () => {
    const context = browserContext();
    const { tweetApp, nookSyncPanel } = loadScripts(context, appScriptsWith('header.js'), '({tweetApp, nookSyncPanel})');
    const app = immediateComponent(tweetApp());
    const panel = nookMergeScope(app, nookSyncPanel());
    const row = fields => ({ available: true, scheduled: false, last_run: null, next_run_at: null, ...fields });
    const sync = row({ key: 'sync', name: 'Sync', scheduled: true, state: 'never' });
    const imported = row({ key: 'import', name: 'Import X archive', state: 'running' });
    const first = row({ key: 'enrich', name: 'First sync', state: 'queued', queue: { removable: false } });
    panel.jobs = [sync, imported, first];
    const step = (key, state, fields = {}) => ({ key, title: key, state, total: 1, completed: 0, ...fields });

    app.activity = serverRun({ job: 'import', command: 'tweetnook import x-archive', steps: [
        step('archive-likes', 'active', { total: 400, completed: 10, counters: '10 imported', activity: 'Importing liked tweet 1681541604568600582' }),
    ] });
    assert.equal(panel.headTitle(), 'Import your likes');
    assert.equal(panel.headLine(), 'Saving the posts you’ve liked.');
    assert.equal(panel.detail().status, 'Saving likes');
    assert.equal(panel.jobSub(first), 'Starts after Import X archive');
    assert.equal(panel.jobNext(first), 'Next');
    assert.deepEqual(Array.from(panel.onDemandShown(), job => job.key), ['import', 'enrich']);

    // The worker has started but reported no steps: nothing about X or the account.
    app.activity = serverRun({ run_id: 'first', job: 'enrich', command: 'tweetnook import enrich', summary: 'Starting worker process', steps: [] });
    // The job list still calls it queued until its next refresh.
    assert.equal(panel.jobSub(first), 'Starting');
    first.state = 'running';
    sync.state = 'in_sync';
    assert.equal(panel.headTitle(), 'First sync');
    assert.equal(panel.caption().left, 'Getting ready…');
    assert.deepEqual(Array.from(panel.detail().slots, slot => slot.label), ['Starting']);
    assert.equal(panel.jobSub(sync), 'Part of First sync');
    assert.equal(panel.jobNext(sync), 'Now');
    assert.equal(panel.jobActionDisabled(sync), true);

    // Enrichment's outcomes, without the queue totals its summary keeps for the log.
    const enriched = step('archive-enrich', 'complete', { total: 400, completed: 400,
        counters: '400 checked · 342 enriched · 57 unavailable · 1 transient',
        summary: '342 enriched (0 via FxTwitter) · 57 unavailable · 1 transient · 0 pending untouched · 1 due · 0 delayed' });
    app.activity = serverRun({ run_id: 'first', job: 'enrich', command: 'tweetnook import enrich', steps: [enriched] });
    panel.pick(0);
    assert.deepEqual(Array.from(panel.detail().slots, slot => `${slot.value} ${slot.label}`), ['342 Enriched', '57 Unavailable', '1 Will retry']);

    // Sync's own job never ran, but the first sync collected everything it would.
    app.activity = null;
    sync.state = 'never';
    assert.equal(panel.jobSub(sync), 'Never run');
    const finished = new Date();
    finished.setDate(finished.getDate() - 1);
    first.last_run = serverRun({ job: 'enrich', state: 'succeeded', finished_at: finished.toISOString() });
    assert.equal(panel.jobSub(sync), 'Yesterday · First sync finished');

    first.state = 'succeeded';
    const checked = 'Every imported post has been checked for missing details.';
    const firstRun = added => serverRun({ job: 'enrich', state: 'succeeded', finished_at: finished.toISOString(),
        summary: checked, steps: [step('sync:likes', 'complete', { metrics: { new_tweets: added } })] });
    first.last_run = firstRun(1200);
    panel.focusKey = 'enrich';
    panel.pick(null);
    assert.equal(panel.headTitle(), 'First sync finished');
    assert.equal(panel.caption().sub, 'First sync finished.');
    assert.equal(panel.caption().left, '1,200 likes added');
    // With nothing added, the run's own summary says what it did instead.
    first.last_run = firstRun(0);
    assert.equal(panel.caption().left, checked);

    imported.state = 'succeeded';
    // It is the import's second half, so with nothing to do it isn't offered as a job.
    const listed = () => { panel.moreOpen = true; return Array.from(panel.onDemandJobs(), job => job.key); };
    for (const state of ['never', 'succeeded', 'stopped']) {
        first.state = state;
        assert.deepEqual(listed(), ['import'], state);
    }
    panel.moreOpen = false;
    assert.equal(panel.moreLabel(), '1 more');
    // A failed one stays in view until it, or a later Sync, finishes.
    first.last_run = serverRun({ job: 'enrich', state: 'failed', started_at: finished.toISOString(), finished_at: finished.toISOString() });
    for (const state of ['failed', 'interrupted']) {
        first.state = state;
        assert.deepEqual(Array.from(panel.onDemandShown(), job => job.key), ['enrich'], state);
    }
    const syncRun = (state, at) => serverRun({ job: 'sync', state, started_at: new Date(at).toISOString(), finished_at: new Date(at).toISOString() });
    sync.last_run = syncRun('succeeded', finished.getTime() - 60000);
    assert.deepEqual(listed(), ['import', 'enrich']);
    sync.last_run = syncRun('failed', finished.getTime() + 60000);
    assert.deepEqual(listed(), ['import', 'enrich']);
    sync.last_run = syncRun('succeeded', finished.getTime() + 60000);
    assert.deepEqual(listed(), ['import']);
    // "Continue enrichment" starts it before the job list catches up.
    app.activity = serverRun({ run_id: 'again', job: 'enrich', command: 'tweetnook import enrich', steps: [] });
    assert.deepEqual(listed(), ['import', 'enrich']);
});

test('job rows, run history and Logs read run states and ISO times', () => {
    const context = browserContext();
    const { tweetApp, nookSyncPanel, nookLogsPage, NOOK_JOB_ICONS } = loadScripts(context,
        appScriptsWith('header.js', 'settings.js'), '({tweetApp, nookSyncPanel, nookLogsPage, NOOK_JOB_ICONS})');
    const app = immediateComponent(tweetApp());
    const panel = nookMergeScope(app, nookSyncPanel());
    // Noon yesterday, local time, so the label doesn't depend on when the test runs.
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(12, 0, 0, 0);
    const started = yesterday.toISOString();
    const finished = new Date(yesterday.getTime() + 42600).toISOString();
    const ran = (fields = {}) => serverRun({ job: 'media', command: 'tweetnook media download', state: 'succeeded', started_at: started, finished_at: finished, ...fields });
    panel.jobs = [
        { key: 'sync', name: 'Sync', scheduled: true, available: true, state: 'never', with_sync: false, next_run_at: null, last_run: null },
        { key: 'media', name: 'Download media', scheduled: false, available: true, state: 'succeeded', with_sync: true, next_run_at: null, last_run: ran() },
        { key: 'urls', name: 'Refresh link previews', scheduled: false, available: true, state: 'failed', with_sync: false, next_run_at: null,
            last_run: ran({ job: 'urls', state: 'failed', summary: 'Network unreachable.' }) },
        { key: 'import', name: 'Import X archive', scheduled: false, available: true, state: 'stopped', with_sync: false, next_run_at: null,
            last_run: ran({ job: 'import', state: 'stopped' }) },
    ];
    const [sync, media, urls, imported] = panel.jobs;

    assert.equal(panel.jobSub(sync), 'Never run');
    assert.equal(panel.jobSub(media), 'Yesterday · Finished');
    assert.equal(panel.jobSub(urls), 'Yesterday · Network unreachable');
    assert.equal(panel.jobSub(imported), 'Yesterday · Stopped');
    assert.equal(panel.jobNext(sync), 'Off');
    assert.equal(panel.jobNext(media), 'With sync');
    assert.equal(panel.jobNext(urls), '');
    assert.equal(panel.jobNext({ ...urls, state: 'queued', queue: { position: 1, retry_at: null } }), 'Next');
    assert.match(panel.jobNext({ ...urls, state: 'queued', queue: { position: null, retry_at: started } }), /^\d{1,2}:\d{2}/);
    assert.match(panel.jobNext({ ...sync, next_run_at: new Date(Date.now() + 3600000).toISOString() }), /^\d{1,2}:\d{2}/);

    // A running job's row says who started it, from status.
    app.activity = serverRun({ job: 'media', origin: 'schedule', started_at: started });
    assert.match(panel.startedBy(), /^Scheduled · \d{1,2}:\d{2}/);
    assert.equal(panel.runningKey(), 'media');

    // History rows: a run outside the jobs list keeps its command's name.
    const migrate = ran({ job: null, command: 'tweetnook migrate', summary: '' });
    assert.equal(panel.runName(media.last_run), 'Download media');
    assert.equal(panel.runName(migrate), 'migrate');
    assert.equal(panel.runGlyph(media.last_run), NOOK_JOB_ICONS.media);
    assert.equal(panel.runGlyph(urls.last_run), NOOK_JOB_ICONS.failed);
    assert.equal(panel.runGlyph(migrate), NOOK_JOB_ICONS.history);
    assert.equal(panel.runTone(urls.last_run), 'is-danger');
    assert.equal(panel.runTone(imported.last_run), '');
    assert.equal(panel.runResult(urls.last_run), 'Network unreachable.');
    assert.deepEqual(['running', 'stopped', 'succeeded', 'failed', 'interrupted'].map(state => panel.runResult(ran({ state, summary: '' }))),
        ['Running', 'Stopped', 'Finished', 'Failed', 'Interrupted']);
    assert.equal(panel.runDuration(media.last_run), '43s');
    assert.equal(panel.runDuration(ran({ state: 'running', finished_at: null })), '');

    const logs = nookLogsPage();
    assert.deepEqual(['succeeded', 'failed', 'interrupted', 'stopped', 'running'].map(state => logs.statusLabel({ state })),
        ['Completed', 'Failed', 'Interrupted', 'Stopped', 'Running']);
    assert.equal(logs.statusKind({ state: 'succeeded' }), 'ok');
    assert.equal(logs.durationLabel(media.last_run), '43s');
    assert.equal(logs.durationLabel(ran({ state: 'running', finished_at: null })), '');
    assert.match(logs.whenLabel(started), /^Yesterday, /);
});

test('sync panel labels unknown progress without fabricated fractions and animates active work', () => {
    const context = browserContext();
    const { tweetApp, nookSyncPanel, nookSyncBreakdown } = loadScripts(context, appScriptsWith('header.js'), '({tweetApp, nookSyncPanel, nookSyncBreakdown})');
    const panel = nookMergeScope(immediateComponent(tweetApp()), nookSyncPanel());
    const step = { state: 'active', title: 'Bookmarks', activity: 'Fetching page 3', completed: 3, total: 4, show_progress: false };

    // Timeline page totals are placeholders even when positive.
    assert.equal(panel.indeterminate(step), true);
    assert.equal(panel.describe(step).right, 'Page 3');
    assert.equal(panel.describe(step).status, 'Fetching page 3');

    step.activity = 'Downloading media';
    step.show_progress = true;
    assert.equal(panel.indeterminate(step), false);
    assert.equal(panel.describe(step).right, '3 / 4');
    for (const total of [undefined, null, 0, -1, 'unknown', Infinity]) {
        step.total = total;
        assert.equal(panel.indeterminate(step), true);
        assert.equal(panel.describe(step).right, 'Working');
    }

    step.show_progress = false;
    for (const state of ['pending', 'complete', 'skipped', 'failed', 'cancelled']) {
        step.state = state;
        assert.equal(panel.indeterminate(step), false);
        const breakdown = nookSyncBreakdown({ state, stats: [], total: 0 });
        assert.ok(breakdown.bars.every(bar => !bar.kind.includes('is-indeterminate')));
    }
    step.state = 'failed';
    step.paused = true;
    assert.equal(panel.indeterminate(step), false);
    assert.equal(panel.describe(step).right, 'Paused');

    const active = nookSyncBreakdown({ state: 'active', stats: [], total: 0 });
    assert.deepEqual(Array.from(active.bars, bar => ({ ...bar })), [{ kind: 'done is-indeterminate', width: 30 }]);

    const html = pageHtml();
    const css = fs.readFileSync(path.join(ROOT, 'tweetnook', 'web', 'static', 'css', 'controls.css'), 'utf8');
    assert.match(html, /class="nook-tab is-sm cs-step-tab"[^\n]*stepState\(steps\(\)\[index\]\)/);
    assert.match(html, /class="nook-meter-part" :class="`is-\$\{part.kind\}[^"]*" :style="`width:\$\{part.width\}%`"/);
    assert.match(css, /\.nook-meter-part\.is-indeterminate \{[^}]*animation:nook-meter-bounce[^}]*infinite alternate/);
    assert.match(css, /@keyframes nook-meter-bounce \{[^\n]*translateX\(233\.333333%\)/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^\n]*\.nook-meter-part\.is-indeterminate \{ animation:none;/);
});

test('segmented sync bar fills whole cells and keeps a block for small counts', () => {
    const { nookSyncBreakdown } = loadScripts(browserContext(), ['header.js'], '({nookSyncBreakdown})');
    const cellsFor = model => Array.from(nookSyncBreakdown(model).cells, cell => cell.kind);
    const runs = cells => cells.reduce((out, kind) => {
        if (out.length && out[out.length - 1][0] === kind) out[out.length - 1][1] += 1;
        else out.push([kind, 1]);
        return out;
    }, []);

    // 47% saved, 9% known, 1% failed of 32 cells: parts end at cells 15, 18 and 18,
    // but the single failure still gets its own block.
    const mixed = cellsFor({ state: 'active', total: 100, stats: [{ num: 47, label: 'posts saved' }, { num: 9, label: 'already known' }, { num: 1, label: 'failed' }] });
    assert.deepEqual(runs(mixed), [['done', 15], ['neutral', 3], ['failed', 1], ['empty', 13]]);
    // 199 saved and 1 failed of 200: saved rounds to all 32 cells, but the failure
    // still takes the last one.
    assert.deepEqual(runs(cellsFor({ state: 'complete', total: 200, stats: [{ num: 199, label: 'posts saved' }, { num: 1, label: 'failed' }] })), [['done', 31], ['failed', 1]]);
    // 97 saved, 2 known, 1 failed of 100: known rounds to 32 too, so each later part keeps one.
    assert.deepEqual(runs(cellsFor({ state: 'complete', total: 100, stats: [{ num: 97, label: 'posts saved' }, { num: 2, label: 'already known' }, { num: 1, label: 'failed' }] })), [['done', 30], ['neutral', 1], ['failed', 1]]);
    assert.deepEqual(runs(cellsFor({ state: 'complete', total: 10, stats: [{ num: 10, label: 'posts saved' }] })), [['done', 32]]);
    assert.deepEqual(runs(cellsFor({ state: 'active', stats: [], total: 0 })), [['sweep', 32]]);
    assert.deepEqual(runs(cellsFor({ state: 'pending', stats: [], total: 0 })), [['empty', 32]]);

    assert.match(pageHtml(), /class="nook-meter-cell" :class="`is-\$\{cell.kind\}[^"]*" :style="`--i:\$\{cellIndex\}`"/);
});

test('sync breakdown gives each outcome its own stat and folds only what cannot fit', () => {
    const { nookSyncBreakdown } = loadScripts(browserContext(), ['header.js'], '({nookSyncBreakdown})');
    const check = (state, counts) => nookSyncBreakdown({ state, total: 113, stats: Object.entries(counts).map(([label, num]) => ({ value: num.toLocaleString(), label, num })) });
    const labels = breakdown => Array.from(breakdown.slots, slot => slot.label);
    const barSlots = breakdown => Array.from(breakdown.bars, bar => breakdown.slots[bar.slot]?.label ?? null);

    // Six outcomes, the empty "to recheck" included, and 40 still to check: "remaining"
    // gives way, since the bar's empty end already shows it.
    const running = check('active', { 'still on X': 61, restored: 1, unavailable: 8, 'to recheck': 0, protected: 2, failed: 1 });
    assert.deepEqual(labels(running), ['Still on X', 'Restored', 'Unavailable', 'To recheck', 'Protected', 'Failed']);
    assert.equal(running.slots[3].value, '0');
    assert.deepEqual(Array.from(running.slots, slot => slot.tone ?? null), [null, 0, 1, 2, 3, null]);
    assert.deepEqual(barSlots(running), ['Still on X', 'Restored', 'Unavailable', 'Protected', 'Failed']);
    assert.deepEqual(Array.from(running.bars, bar => bar.tone), [0, 0, 1, 3, 0]);

    // Room to spare keeps "remaining".
    const early = check('active', { 'still on X': 20, unavailable: 2, failed: 0 });
    assert.deepEqual(labels(early), ['Still on X', 'Unavailable', 'Failed', 'Remaining']);
    assert.equal(early.slots[3].value, '91');

    // Four grey outcomes each get their own shade, so neighbouring segments stay apart.
    const finished = check('complete', { 'still on X': 98, restored: 1, unavailable: 9, 'to recheck': 1, protected: 3, failed: 1 });
    assert.deepEqual(labels(finished), ['Still on X', 'Restored', 'Unavailable', 'To recheck', 'Protected', 'Failed']);
    assert.deepEqual(Array.from(finished.bars, bar => bar.tone), [0, 0, 1, 2, 3, 0]);

    // Seven outcomes: the two smallest grey ones share one "other" stat and its tooltip
    // names them; both of their bar segments point at it.
    const crowded = check('active', { 'still on X': 61, restored: 1, unavailable: 8, 'to recheck': 3, protected: 2, skipped: 5, failed: 1 });
    assert.deepEqual(labels(crowded), ['Still on X', 'Unavailable', 'To recheck', 'Skipped', 'Other', 'Failed']);
    assert.equal(crowded.slots[4].value, '3');
    assert.equal(crowded.slots[4].title, '1 restored, 2 protected');
    assert.deepEqual(barSlots(crowded), ['Still on X', 'Other', 'Unavailable', 'To recheck', 'Other', 'Skipped', 'Failed']);

    // A stopped step keeps one row of four so its reason has room.
    const stopped = check('failed', { 'still on X': 61, unavailable: 8, 'to recheck': 3, protected: 2, failed: 1 });
    assert.deepEqual(labels(stopped), ['Still on X', 'Unavailable', 'Other', 'Failed']);
    assert.equal(stopped.slots[2].title, '3 to recheck, 2 protected');

    // Conversations skips already-known posts outside its 7 candidates: they get a stat
    // but no bar segment, so the 7 expanded fill the bar.
    const threads = nookSyncBreakdown({ key: 'threads', state: 'complete', total: 7, stats: [{ value: '7', label: 'expanded', num: 7 }, { value: '150', label: 'skipped', num: 150 }, { value: '0', label: 'failed', num: 0 }] });
    assert.deepEqual(labels(threads), ['Expanded', 'Failed', 'Skipped']);
    assert.deepEqual(Array.from(threads.bars, bar => [bar.kind, bar.width]), [['done', 100]]);
    // Only stats with a bar segment light up: not the zero failures, not the skipped aside.
    assert.deepEqual(Array.from(threads.slots, slot => slot.lit), [true, false, false]);

    const html = pageHtml();
    assert.match(html, /class="bd-stats" :class="\{ 'is-grid': detail\(\)\.slots\.length > 4,/);
    assert.match(html, /class="bd-stats".*@mousemove="hoverStats\(\$event\)" @mouseleave="unhover\(\)"/);
    // Alpine writes the number 0 as an empty attribute, which would leave the first stat and
    // its segment unpickable, so slots are bound as strings.
    assert.match(html, /class="bd-stat"[^>]*:data-slot="slot\.lit \? String\(slot\.slot\) : ''"/);
    assert.match(html, /class="bd-bar-hit" @mousemove="hoverBar\(\$event\)" @mouseleave="unhover\(\)"/);
    assert.match(html, /class="nook-meter-part"[^>]*:data-slot="part\.slot == null \? '' : String\(part\.slot\)"/);
    assert.match(html, /class="nook-meter-cell"[^>]*:data-slot="cell\.slot == null \? '' : String\(cell\.slot\)"/);

    // 2 still unavailable beside 0 restored, 0 to retry and 1 still due is an outcome, not
    // a total that happens to be one off.
    const retry = nookSyncBreakdown({ state: 'complete', total: 2, stats: [['restored', 0], ['still unavailable', 2], ['retry later', 0], ['still due', 1]].map(([label, num]) => ({ value: String(num), label, num })) });
    assert.deepEqual(labels(retry), ['Restored', 'Still unavailable', 'Retry later', 'Still due']);
    // X login lookups count 2 checked beside 1 still due, which they never looked up.
    const lookups = nookSyncBreakdown({ state: 'complete', total: 2, stats: [['checked', 2], ['restored', 0], ['still unavailable', 2], ['retry later', 0], ['still due', 1]].map(([label, num]) => ({ value: String(num), label, num })) });
    assert.deepEqual(labels(lookups), ['Restored', 'Still unavailable', 'Retry later', 'Still due']);
    // A large count one off the rest is still their total.
    const checked = nookSyncBreakdown({ state: 'complete', total: 120, stats: [['checked', 120], ['enriched', 100], ['unavailable', 19]].map(([label, num]) => ({ value: String(num), label, num })) });
    assert.deepEqual(labels(checked), ['Enriched', 'Unavailable']);
});

test('OCR step reads its outcomes as separate stats with its own copy', () => {
    const { nookSyncBreakdown, nookSyncStats, nookSyncStepCopy } = loadScripts(browserContext(), ['header.js'], '({nookSyncBreakdown, nookSyncStats, nookSyncStepCopy})');
    // The counters ocr_archive.pipeline_outcomes reports: 217 + 40 + 2 of 16,563 files.
    const running = nookSyncBreakdown({ key: 'ocr', state: 'active', total: 16563, stats: nookSyncStats('217 with text · 40 no text · 2 failed') });
    assert.deepEqual(Array.from(running.slots, slot => [slot.label, slot.value, slot.kind]), [
        ['With text', '217', 'done'], ['No text', '40', 'neutral'], ['Failed', '2', 'failed'], ['Remaining', '16,304', 'rest'],
    ]);
    assert.deepEqual(Array.from(running.bars, bar => bar.kind), ['done', 'neutral', 'failed']);
    assert.equal(nookSyncStepCopy({ key: 'ocr', title: 'OCR' }, 'active').title, 'Read text in images');
    assert.equal(nookSyncStepCopy({ key: 'ocr', title: 'OCR' }, 'active').explanation, 'Reading text in images and videos.');
});

test('OCR heads its run with what it found, not the terminal summary', () => {
    const context = browserContext();
    const { tweetApp, nookSyncPanel } = loadScripts(context, appScriptsWith('header.js'), '({tweetApp, nookSyncPanel})');
    const app = immediateComponent(tweetApp());
    const panel = nookMergeScope(app, nookSyncPanel());
    const run = step => serverRun({
        run_id: 'ocr-run', job: 'ocr', command: 'tweetnook ocr run', state: 'succeeded',
        started_at: '2026-12-18T18:11:34.000Z', finished_at: '2026-12-18T18:12:48.000Z',
        summary: 'ocr: 0 images, 14 videos (274 frames), 8 with text, 0 failed, 72s',
        steps: [{key: 'ocr', title: 'OCR', ...step}],
    });
    const headline = step => {
        app.lastActivity = run(step);
        panel.jobs = [{key: 'ocr', command: 'tweetnook ocr run', name: 'OCR', scheduled: false, state: 'succeeded', last_run: app.lastActivity}];
        panel.focus('ocr');
        return panel.overview().left;
    };
    // 8 + 6 + 0 files read.
    assert.equal(headline({state: 'complete', summary: '8 with text · 6 no text · 0 failed'}), 'Found text in 8 of 14 files');
    assert.equal(headline({state: 'complete', summary: '1,200 with text · 3,000 no text · 2 failed'}), 'Found text in 1,200 of 4,202 files');
    assert.equal(headline({state: 'complete', summary: '0 with text · 1 no text · 0 failed'}), 'No text in 1 file');
    // Without a summary, the step's counters say it.
    assert.equal(headline({state: 'complete', counters: '3 with text · 2 no text · 1 failed'}), 'Found text in 3 of 6 files');
    assert.equal(headline({state: 'skipped', reason: 'nothing to read'}), 'Nothing new to read');
    // Without outcomes, the run's own summary still shows.
    assert.equal(headline({state: 'complete'}), 'ocr: 0 images, 14 videos (274 frames), 8 with text, 0 failed, 72s');
});

test('stat highlight survives the gap between items and the bar picks the nearest segment', () => {
    const context = browserContext(), timers = [];
    const { tweetApp, nookSyncPanel } = loadScripts(context, appScriptsWith('header.js'), '({tweetApp, nookSyncPanel})');
    context.setTimeout = callback => timers.push(callback);
    context.clearTimeout = id => { if (id) timers[id - 1] = null; };
    const flush = () => timers.splice(0).forEach(callback => callback?.());
    const panel = nookMergeScope(immediateComponent(tweetApp()), nookSyncPanel());

    panel.hover(2);
    panel.unhover();
    assert.equal(panel.hotSlot, 2);
    panel.hover(3);
    flush();
    assert.equal(panel.hotSlot, 3);
    panel.unhover();
    flush();
    assert.equal(panel.hotSlot, null);

    // Segments at 0-50 and 52-80 px, then an empty stretch with no stat.
    const part = (left, right, slot) => ({ dataset: { slot }, getBoundingClientRect: () => ({ left, right, width: right - left }) });
    const bar = { querySelectorAll: () => [part(0, 50, '0'), part(52, 80, '1'), part(80, 100, ''), part(0, 0, '4')] };
    const at = clientX => { panel.hoverBar({ currentTarget: bar, clientX }); return panel.hotSlot; };
    assert.deepEqual([at(51), at(60), at(90), at(150)], [0, 1, null, null]);

    // Stats at 0-60 and 76-130 px on one row; the second has no bar segment.
    const stat = (left, right, slot) => ({ tagName: 'LI', dataset: { slot }, getBoundingClientRect: () => ({ left, right, top: 0, bottom: 36 }) });
    const stats = { children: [stat(0, 60, '0'), stat(76, 130, '')] };
    const over = (clientX, clientY = 10) => { panel.hover(5); panel.hoverStats({ currentTarget: stats, clientX, clientY }); flush(); return panel.hotSlot; };
    // The gap goes to the nearer stat, a stat with no segment clears, and far past the last
    // stat the highlight is let go.
    assert.deepEqual([over(30), over(67), over(100), over(200)], [0, 0, null, null]);
});

run();
