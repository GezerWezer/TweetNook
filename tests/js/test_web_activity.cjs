'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { appScripts, appScriptsWith, pageHtml } = require('./page_scripts.cjs');
const {
    JS_DIR,
    browserContext,
    immediateComponent,
    loadScripts,
    nookMergeScope,
    serverRun,
    serverStatus,
    statusFetch,
    test,
    run,
} = require('./web_harness.cjs');

test('activity updates retain unchanged rows and handle removal, cancellation, and new runs', async () => {
    const context = browserContext();
    let data = serverStatus({
        run: serverRun({
            run_id: 'one', active_step: 'media',
            steps: [
                {key: 'media', state: 'active', completed: 1, total: 10, counters: 'old', metrics: {downloaded: 1, failed: 1}},
                {key: 'articles', state: 'pending', completed: 0, total: 10},
            ],
            issues: [{level: 'warning', message: 'Retry', count: 1}],
        }),
    });
    context.fetch = statusFetch(() => data);
    const {tweetApp} = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    await app.fetchActivityStatus();
    const original = app.activity;
    const steps = original.progress.steps;
    const media = steps[0];
    const articles = steps[1];
    const metrics = media.metrics;
    const issues = original.progress.issues;
    await app.fetchActivityStatus();
    assert.equal(app.activity, original);
    assert.equal(app.activity.progress.steps, steps);
    assert.equal(app.activity.progress.steps[0], media);
    assert.equal(app.activity.progress.issues, issues);

    const sent = data.run.progress;
    sent.steps[0].completed = 2;
    sent.steps[0].metrics.downloaded = 2;
    delete sent.steps[0].metrics.failed;
    delete sent.steps[0].counters;
    sent.issues[0].count = 2;
    await app.fetchActivityStatus();
    assert.equal(app.activity.progress.steps[0], media);
    assert.equal(app.activity.progress.steps[1], articles);
    assert.equal(media.completed, 2);
    assert.equal(media.metrics, metrics);
    assert.equal(metrics.downloaded, 2);
    assert.equal(Object.hasOwn(metrics, 'failed'), false);
    assert.equal(Object.hasOwn(media, 'counters'), false);
    assert.equal(issues[0].count, 2);

    sent.steps[0].metrics = null;
    await app.fetchActivityStatus();
    assert.equal(media.metrics, null);
    sent.steps.reverse();
    await app.fetchActivityStatus();
    assert.deepEqual(Array.from(app.activity.progress.steps, step => step.key), ['articles', 'media']);
    sent.steps.push({key: 'tag', state: 'pending'});
    await app.fetchActivityStatus();
    assert.equal(app.activity.progress.steps.length, 3);

    data = {...data, run: null, last_run: {...data.run, state: 'stopped'}};
    sent.steps[1].state = 'failed';
    app.activityError = 'Temporary connection failure';
    await app.fetchActivityStatus();
    assert.equal(app.activity, null);
    assert.equal(app.activityError, null);
    assert.equal(app.activitySegmentState(app.lastActivity.progress.steps[1]), 'cancelled');
    const finished = app.lastActivity;
    await app.fetchActivityStatus();
    assert.equal(app.lastActivity, finished);

    data = {...data, run: serverRun({run_id: 'two', steps: [{key: 'prepare', state: 'active'}]}), last_run: null};
    await app.fetchActivityStatus();
    assert.equal(app.activity.run_id, 'two');
    assert.equal(app.activity.state, 'running');
});

test('activity requests coalesce and superseded responses cannot revive a finished run', async () => {
    const context = browserContext();
    const requests = [];
    context.fetch = (_url, {signal}) => new Promise(resolve => requests.push({resolve, signal}));
    const {tweetApp} = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const older = app.fetchActivityStatus();
    const shared = app.fetchActivityStatus();
    assert.equal(requests.length, 1);
    const newer = app.fetchActivityStatus(true);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].signal.aborted, true);
    requests[1].resolve({ok: true, json: async () => serverStatus({last_run: serverRun({run_id: 'one', state: 'succeeded'})})});
    await newer;
    const finished = app.lastActivity;
    // Ignore abort on purpose: late response/body completion must still be harmless.
    requests[0].resolve({ok: true, json: async () => serverStatus({run: serverRun({run_id: 'one', steps: [{key: 'media', state: 'active', completed: 100}]})})});
    await Promise.all([older, shared]);
    assert.equal(app.activity, null);
    assert.equal(app.lastActivity, finished);
    assert.equal(app.activityError, null);
});

test('activity request timeout releases the request and a successful retry clears its error', async () => {
    const context = browserContext();
    let timeout;
    context.setTimeout = (callback, delay) => { assert.equal(delay, 10000); timeout = callback; return 1; };
    context.clearTimeout = () => {};
    context.fetch = (_url, {signal}) => new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')), {once: true});
    });
    const {tweetApp} = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const request = app.fetchActivityStatus();
    timeout();
    await request;
    assert.equal(app.activityError, 'Activity status request timed out');
    context.fetch = statusFetch(() => serverStatus());
    await app.fetchActivityStatus();
    assert.equal(app.activityError, null);
});

test('activity polling adapts to idle and visibility while its elapsed clock stays independent', async () => {
    const context = browserContext();
    const timers = new Map();
    const intervals = new Map();
    let nextId = 0;
    let now = 100000;
    context.Date = class extends Date { static now() { return now; } };
    context.setTimeout = (callback, delay) => { const id = ++nextId; timers.set(id, {callback, delay}); return id; };
    context.clearTimeout = id => timers.delete(id);
    context.setInterval = (callback, delay) => { const id = ++nextId; intervals.set(id, {callback, delay}); return id; };
    context.clearInterval = id => intervals.delete(id);
    let requests = 0;
    let data = serverStatus({run: serverRun({run_id: 'one', started_at: '1970-01-01T00:01:30.000Z'})});
    const answer = statusFetch(() => data);
    context.fetch = async url => {
        if (url === '/api/v1/status') requests++;
        return answer(url);
    };
    const {tweetApp, nookSyncPanel} = loadScripts(context, appScriptsWith('header.js'), '({tweetApp, nookSyncPanel})');
    const app = immediateComponent(tweetApp());
    app.startActivityPolling();
    app.startActivityPolling();
    await app.fetchActivityStatus();
    assert.equal(requests, 1);
    assert.equal(intervals.size, 1);
    assert.deepEqual([...timers.values()].map(timer => timer.delay), [1000]);
    const original = app.activity;
    now = 101000;
    [...intervals.values()][0].callback();
    assert.equal(app.activityNowSeconds, 101);
    assert.equal(app.activity, original);
    // The run started 90 seconds in, and the panel's own time moves with the clock.
    const panel = nookMergeScope(app, nookSyncPanel());
    assert.equal(panel.headTime(), '00:11');
    now = 155000;
    [...intervals.values()][0].callback();
    assert.equal(panel.headTime(), '01:05');

    data = serverStatus({last_run: serverRun({run_id: 'one', state: 'succeeded'})});
    await app.fetchActivityStatus();
    assert.deepEqual([...timers.values()].map(timer => timer.delay), [5000]);
    context.document.hidden = true;
    context.__state.events.get('document:visibilitychange')();
    assert.equal(timers.size, 0);
    now = 156000;
    [...intervals.values()][0].callback();
    assert.equal(app.activityNowSeconds, 155, 'the clock stands still while the tab is hidden');
    context.document.hidden = false;
    context.__state.events.get('document:visibilitychange')();
    await app.fetchActivityStatus();
    assert.equal(requests, 3);
    assert.equal(app.activityNowSeconds, 156);
    app.destroy();
    assert.equal(timers.size, 0);
    assert.equal(intervals.size, 0);
    assert.equal(context.__state.events.has('document:visibilitychange'), false);
    assert.equal(context.__state.events.has('focus'), false);
});

test('incomplete enrichment starts the fixed Web action, refreshes status and can stop it', async () => {
    const context = browserContext();
    const requests = [];
    context.fetch = async (url, options = {}) => {
        requests.push([url, options.method || 'GET']);
        if (url === '/api/jobs/enrich/run') {
            return {ok: true, json: async () => ({run: serverRun({run_id: 'run-1', job: 'enrich', command: 'tweetnook import enrich'})})};
        }
        if (url === '/api/activity/runs/run-1/stop') return {ok: true, json: async () => ({run: serverRun({run_id: 'run-1', job: 'enrich'})})};
        throw new Error(`unexpected request: ${url}`);
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.archiveReady = true;
    let activityRefreshes = 0;
    app.fetchActivityStatus = async force => { assert.equal(force, true); activityRefreshes++; };

    await app.startActivity('enrich');

    assert.deepEqual(requests, [['/api/jobs/enrich/run', 'POST']]);
    assert.equal(activityRefreshes, 1);
    // Before status reports the run, Stop uses the run the start answered with.
    await app.stopActivity();
    assert.deepEqual(requests.at(-1), ['/api/activity/runs/run-1/stop', 'POST']);
    assert.equal(activityRefreshes, 2);
    const html = pageHtml();
    assert.match(html, /Continue enrichment/);
});

test('a refused start or stop and a failed run list stay on screen through the next status update', async () => {
    const context = browserContext();
    const refusals = {
        '/api/jobs/enrich/run': 'Another TweetNook command is using the archive.',
        '/api/activity/runs/run-1/stop': 'That run has already finished.',
    };
    context.fetch = async url => {
        if (url === '/api/v1/status') return {ok: true, json: async () => serverStatus()};
        if (url === '/api/v1/runs?limit=100') return {ok: false, json: async () => ({})};
        if (refusals[url]) return {ok: false, json: async () => ({detail: {code: 'conflict', message: refusals[url]}})};
        return {ok: true, json: async () => ({jobs: [], runs_this_week: 0})};
    };
    const { tweetApp, nookSyncPanel } = loadScripts(context, appScriptsWith('header.js'), '({tweetApp, nookSyncPanel})');
    const app = immediateComponent(tweetApp());
    app.archiveReady = true;
    app.setupForced = false;

    await app.startActivity('enrich');
    await app.fetchActivityStatus(true);
    assert.equal(app.activityStartError, refusals['/api/jobs/enrich/run']);
    assert.equal(app.activityStartPending, false);

    // The panel's component is nested in the app, so its `this` reads both.
    const panel = Object.setPrototypeOf(nookSyncPanel(), app);
    app.activity = serverRun({run_id: 'run-1', job: 'sync'});
    await panel.jobAction({key: 'sync', state: 'running'});
    await app.fetchActivityStatus(true);
    assert.equal(panel.jobError, refusals['/api/activity/runs/run-1/stop']);

    await app.fetchActivityRuns();
    await app.fetchActivityStatus(true);
    assert.equal(app.activityRunsError, 'Could not load activity logs');

    const html = pageHtml();
    assert.match(html, /x-text="activityStartError"[^>]*><\/p>\s*<\/div>/, 'beside Continue enrichment');
    assert.equal(html.match(/x-text="activityStartError"/g).length, 2);
    assert.match(html, /x-text="activityRunsError"/);
    assert.match(html, /!activityRunsLoading && !activityRunsError && !activityRuns\.length/);
});

test("a job's end brings the pending enrichment count with it", async () => {
    const context = browserContext();
    context.fetch = statusFetch(() => serverStatus({
        archive: {state: 'ready', last_synced_at: null, pending_enrichment: 0},
        last_run: serverRun({run_id: 'enrichment', job: 'enrich', command: 'tweetnook import enrich', state: 'succeeded'}),
    }));
    const {tweetApp} = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.setupForced = false;
    app.archiveEnrichmentIncomplete = 10;
    app.activity = serverRun({run_id: 'enrichment', job: 'enrich', command: 'tweetnook import enrich'});
    assert.equal(app.showArchiveEnrichmentReminder, false);
    await app.fetchActivityStatus();
    assert.equal(app.activity, null);
    assert.equal(app.archiveEnrichmentIncomplete, 0);
    assert.equal(app.showArchiveEnrichmentReminder, false);
    app.archiveEnrichmentIncomplete = 2;
    assert.equal(app.showArchiveEnrichmentReminder, true);
    app.activityStartPending = true;
    assert.equal(app.showArchiveEnrichmentReminder, false);
    app.activityStartPending = false;
    // The first sync finishes leftovers once connected, so Setup's wait doesn't nag.
    for (const state of ['waiting_for_setup', 'waiting_for_auth']) {
        app.setupData = {archive: {enrichment_state: state}};
        assert.equal(app.showArchiveEnrichmentReminder, false);
    }
    const html = pageHtml();
    assert.match(html, /x-show="showArchiveEnrichmentReminder"/);
    assert.doesNotMatch(html, /role="status">Archive enrichment is running in the background/);
});

test('schedule settings load, normalize, and save through the activity API', async () => {
    const context = browserContext();
    const requests = [];
    let schedule = {
        configured: true,
        enabled: true,
        description: 'Every week',
        relative: 'in 3 days',
        date: 'Mon, Aug 24 at 9:15 AM',
        config: {
            enabled: true,
            cadence: 'weekly',
            every_hours: 6,
            time: '09:15',
            randomize_time: true,
            random_offset_min_hours: 0,
            random_offset_max_hours: 2,
            weekday: 0,
            day_of_month: 1,
            timezone: 'UTC',
        },
    };
    context.fetch = async (url, options = {}) => {
        assert.equal(url, '/api/activity/schedule');
        requests.push(options);
        if (options.method === 'PUT') {
            const config = JSON.parse(options.body);
            schedule = {
                ...schedule,
                configured: config.enabled,
                enabled: config.enabled,
                description: 'Every month',
                relative: 'in 12 days',
                date: 'Tue, Sep 1 at 4:30 AM',
                config,
            };
        }
        return { ok: true, async json() { return schedule; } };
    };
    const { tweetApp } = loadScripts(context, appScriptsWith('settings.js'), '({tweetApp})');
    const app = immediateComponent(tweetApp());

    await app.fetchScheduleSettings();
    assert.equal(app.scheduleForm.cadence, 'weekly');
    assert.equal(app.scheduleForm.weekday, 0);
    assert.equal(app.scheduleForm.time, '09:15');
    assert.equal(app.scheduleForm.randomize_time, true);
    assert.equal(app.normalizeScheduleConfig({}).randomize_time, true);
    assert.equal(app.normalizeScheduleConfig({ randomize_time: false }).randomize_time, false);
    assert.equal(app.scheduleForm.random_offset_min_hours, 0);
    assert.equal(app.scheduleForm.random_offset_max_hours, 2);
    assert.equal(app.normalizeScheduleConfig({}).random_offset_min_hours, 0);
    assert.equal(app.normalizeScheduleConfig({}).random_offset_max_hours, 2);
    assert.equal(app.scheduleHasChanges(), false);
    assert.ok(app.scheduleTimezoneOptions().some(option => option.value === 'UTC'));
    assert.ok(app.scheduleTimezoneOptions().some(option => option.value === 'America/Detroit'));

    app.scheduleForm.time = '21:45';
    app.scheduleForm.cadence = 'monthly';
    app.scheduleForm.day_of_month = 31;
    app.scheduleForm.randomize_time = true;
    app.scheduleForm.random_offset_min_hours = 0.5;
    app.scheduleForm.random_offset_max_hours = 2;
    assert.equal(app.scheduleHasChanges(), true);
    await app.saveScheduleSettings();

    assert.equal(requests.at(-1).method, 'PUT');
    assert.equal(JSON.parse(requests.at(-1).body).day_of_month, 31);
    assert.equal(JSON.parse(requests.at(-1).body).time, '21:45');
    assert.equal(JSON.parse(requests.at(-1).body).random_offset_min_hours, 0.5);
    assert.equal(app.scheduleSettings.description, 'Every month');
    assert.equal(app.activitySchedule.description, 'Every month');
    assert.equal(app.scheduleSaving, false);
    assert.equal(app.scheduleHasChanges(), false);
});

test('activity issues, stage states, drawer toggling and command labels', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.activity = serverRun({
        steps: [
            { key: 'one', title: 'First step', state: 'complete', summary: 'done' },
            { key: 'three', title: 'Current step', state: 'active', completed: 2, total: 4 },
        ],
        issues: [
            { level: 'warning', message: 'Retrying one item', count: 2 },
            { level: 'error', message: 'One item failed', count: 1 },
        ],
    });

    assert.equal(app.activityIssues().length, 2);
    assert.equal(app.activityIssueCount(), 3);
    assert.equal(app.activitySegmentState(app.activity.progress.steps[1]), 'active');
    app.openActivityDrawer();
    assert.equal(app.activityDrawerOpen, true);
    app.toggleActivityDrawer();
    assert.equal(app.activityDrawerOpen, false);
    assert.equal(app.activityCommandLabel(), 'Archive Sync');

    app.activity.command = 'tweetnook import enrich';
    assert.equal(app.activityCommandLabel(), 'First Sync');
    app.activity.command = 'tweetnook media download';
    assert.equal(app.activityCommandLabel(), 'Media Download');
    app.activity.command = 'tweetnook ocr run';
    assert.equal(app.activityCommandLabel(), 'OCR');
    app.activityStartPending = true;
    app.activityStartingKind = 'enrich';
    assert.equal(app.activityCommandLabel(), 'First Sync');

    app.activity = null;
    app.lastActivity = serverRun({
        run_id: 'stopped', state: 'stopped',
        steps: [{ key: 'three', title: 'Stopped step', state: 'failed', completed: 2, total: 4 }],
    });
    assert.equal(app.activitySegmentState(app.lastActivity.progress.steps[0]), 'cancelled');
});

test('inactive unknown results are interrupted across the drawer and run history', () => {
    const context = browserContext();
    const { tweetApp, nookSyncPanel, nookLogsPage } = loadScripts(context,
        appScriptsWith('header.js', 'settings.js'), '({tweetApp, nookSyncPanel, nookLogsPage})');
    const app = immediateComponent(tweetApp());
    app.lastActivity = serverRun({run_id: 'unknown', state: 'interrupted'});
    const panel = nookMergeScope(app, nookSyncPanel());
    assert.equal(panel.headTitle(), 'Sync interrupted');
    app.lastSyncFormatted = 'Oct 17, 2026';
    assert.equal(app.activityHeaderText(), 'Sync interrupted — open Activity');
    const logs = nookLogsPage();
    assert.equal(logs.statusLabel({state: 'interrupted'}), 'Interrupted');
    assert.equal(logs.statusKind({state: 'interrupted'}), 'failed');
    app.lastActivity.state = 'failed';
    assert.equal(panel.headTitle(), 'Sync failed');
    assert.equal(app.activityHeaderText(), 'Sync failed — open Activity');
    app.lastActivity.state = 'succeeded';
    assert.equal(panel.headTitle(), 'Synced');
    assert.equal(app.activityHeaderText(), 'Synced Oct 17, 2026');
});

test('activity schedule footer separates the day from the emphasized run time', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());

    app.activitySchedule = {
        enabled: true,
        relative: 'daily around 3:00 AM',
        date: 'Tomorrow · browser local time',
        config: { cadence: 'daily', time: '03:00', randomize_time: true },
    };
    assert.equal(app.activityScheduleDayText(), 'Tomorrow');
    assert.equal(app.activityScheduleTimeText(), 'around 3:00 AM');

    app.activitySchedule = {
        enabled: false,
        relative: 'Not scheduled',
        date: 'Enable scheduling in Settings',
        config: {},
    };
    assert.equal(app.activityScheduleDayText(), 'Not scheduled');
    assert.equal(app.activityScheduleTimeText(), '');
});

test('activity run summary turns structured outcomes into analytics-style cards', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.lastActivity = serverRun({
        state: 'succeeded',
        started_at: '2026-12-09T03:00:00.000Z',
        finished_at: '2026-12-09T03:03:00.000Z',
        issues: [{ level: 'warning', message: 'One retry', count: 2 }],
        steps: [
            { key: 'sync:bookmarks:head', metrics: { new_tweets: 12, tweets_seen: 20, pages: 1 } },
            { key: 'sync:likes:head', metrics: { new_tweets: 8, tweets_seen: 20, pages: 1 } },
            { key: 'threads', metrics: { expanded: 6, already_known: 148, failed: 0 } },
            { key: 'resurrection', metrics: { restored: 1, still_unavailable: 15, retry_later: 2, remaining_due: 3 } },
            { key: 'media', metrics: { downloaded: 28, downloaded_bytes: 19503514, already_saved: 4, failed: 0 } },
            { key: 'urls', metrics: { updated: 2, failed: 0 } },
            { key: 'articles', state: 'skipped', metrics: {} },
        ],
    });

    const cards = Object.fromEntries(
        app.activitySummaryMetrics().map(card => [card.key, card]),
    );
    assert.equal(cards['sync:bookmarks'].value, '12');
    assert.equal(cards['sync:bookmarks'].subtitle, '20 checked · 1 page');
    assert.equal(cards['sync:likes'].label, 'New liked tweets');
    assert.equal(cards['sync:likes'].value, '8');
    assert.equal(cards['tweets-checked'].value, '40');
    assert.equal(cards['pages-fetched'].value, '2');
    assert.equal(cards['media-downloaded'].value, '28');
    assert.equal(cards['media-size'].label, 'Media size');
    assert.equal(cards['media-size'].value, '18.6 MiB');
    assert.equal(cards['media-saved'].value, '4');
    assert.equal(cards['media-failed'].value, '0');
    assert.equal(cards.threads.subtitle, 'New context saved');
    assert.equal(cards['threads-skipped'].value, '148');
    assert.equal(cards['threads-skipped'].wide, false);
    assert.equal(cards['threads-failed'].value, '0');
    assert.equal(cards.restored.label, 'Tweets resurrected');
    assert.equal(cards.restored.value, '1');
    assert.equal(cards['still-unavailable'].value, '15');
    assert.equal(cards['still-unavailable'].subtitle, '2 retry later · 3 still due');
    assert.equal(cards['still-unavailable'].wide, true);
    assert.equal(cards['recovery-retries'].value, '2');
    assert.equal(cards['recovery-queue'].value, '3');
    assert.equal(cards.urls.value, '2');
    assert.equal(cards.urls.label, 'Link previews updated');
    assert.equal(cards.urls.wide, true);
    assert.equal(cards['urls-failed'].value, '0');
    assert.equal(cards.articles.subtitle, 'No refresh needed');
    assert.equal(cards['articles-failed'].value, '0');
    assert.equal(cards.duration.value, '03:00');
    assert.equal(cards.issues.value, '2');
    assert.equal(Object.keys(cards).length, 21);

    app.activity = serverRun({ steps: [{ key: 'media', state: 'pending', metrics: {} }] });
    app.lastActivity = null;
    const plannedCards = Object.fromEntries(
        app.activitySummaryMetrics().map(card => [card.key, card]),
    );
    assert.equal(plannedCards['media-downloaded'].value, '—');
    assert.equal(plannedCards['media-size'].value, '—');
    assert.equal(plannedCards['media-saved'].subtitle, 'Available after this stage');
});

test('notification badge counts unread problems and actions use Settings destinations', async () => {
    const context = browserContext();
    const requests = [];
    const inbox = [
        {id: 'a', title: 'Archive setup failed', severity: 'error', dismissed: false, action: 'setup'},
        {id: 'b', title: 'Scheduled sync skipped', severity: 'warning', dismissed: false},
        {id: 'c', title: 'Replay', severity: 'info', dismissed: false},
        {id: 'd', title: 'Media download failed', severity: 'error', dismissed: true},
    ];
    // The server answers a dismissal with the inbox after it.
    context.fetch = async (url, options) => {
        requests.push([url, options.method, options.body]);
        const notices = inbox.map(n => n.id === 'a' ? {...n, dismissed: true} : n);
        return {ok: true, json: async () => ({notices, version: 5})};
    };
    const { tweetApp } = loadScripts(context, appScriptsWith('settings.js'), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.notices = inbox;
    app.noticesVersion = 4;
    assert.equal(app.noticeCount, 3);
    await app.dismissNotices(['a']);
    assert.equal(app.noticeCount, 2);
    assert.deepEqual(requests, [['/api/notices/dismiss', 'POST', '{"ids":["a"]}']]);
    // It carries the version of its own change, so the event that follows fetches nothing.
    assert.equal(app.noticesVersion, 5);
    app.applyNoticesVersion(5);
    assert.equal(requests.length, 1);
    app.openNotice(app.notices[0]);
    assert.equal(app.showSetupModal, true);
    assert.equal(app.showSettingsModal, false);
    app.fetchScheduleSettings = () => { requests.push(['schedule-refresh', 'GET']); };
    app.openNotice({action: 'schedule'});
    assert.equal(app.settingsTab, 'sync');
    app.openNotice({action: 'activity'});
    assert.equal(app.activityDrawerOpen, true);
    const retired = {action: 'agent-tagging', title: 'Automated tagging is being retired', ids: ['e']};
    assert.equal(app.noticeActionLabel(retired), 'Set up agent tagging');
    app.openNotice(retired);
    assert.equal(app.settingsTab, 'addons');
    assert.equal(app.nookAddonRequested, 'agent-tagging');
});

test('notices link to their run log and support bulk dismiss and clearing history', async () => {
    const context = browserContext();
    const requests = [];
    let inbox = [
        {id: 'a', title: 'tweetnook sync', dismissed: false, action: 'activity', run_id: 'run-a'},
        {id: 'b', title: 'Archive setup failed', dismissed: false, action: 'setup', run_id: 'run-b'},
        {id: 'c', title: 'tweetnook media download', dismissed: true, action: 'activity'},
    ];
    let version = 3;
    context.fetch = async (url, options) => {
        requests.push([url, options?.method]);
        if (url === '/api/notices/dismiss-all') inbox = inbox.map(n => ({...n, dismissed: true}));
        if (url === '/api/notices/dismissed') inbox = inbox.filter(n => !n.dismissed);
        if (url.startsWith('/api/notices/')) version++;
        return {ok: true, json: async () => ({runs: [], notices: inbox, version})};
    };
    const { tweetApp, nookNoticeWhen } = loadScripts(context, appScriptsWith('settings.js'), '({tweetApp, nookNoticeWhen})');
    const app = immediateComponent(tweetApp());
    app.openSettings();
    app.notices = inbox;
    app.noticesVersion = version;

    app.openNotice(app.notices[0]);
    assert.equal(app.settingsTab, 'logs');
    assert.equal(app.nookLogOpenRunId, 'run-a');
    assert.equal(app.activityDrawerOpen, false);
    app.openNoticeLog(app.notices[1]);
    assert.equal(app.nookLogOpenRunId, 'run-b');

    await app.dismissAllNotices();
    assert.equal(app.noticeCount, 0);
    await app.clearDismissedNotices();
    assert.deepEqual(app.notices, []);
    assert.deepEqual(requests.filter(([url]) => url.startsWith('/api/notices')), [
        ['/api/notices/dismiss-all', 'POST'],
        ['/api/notices/dismissed', 'DELETE'],
    ]);
    assert.equal(app.noticesVersion, 5);

    // A write's answer older than the list on screen (a notice raised meanwhile, already
    // fetched through its event) doesn't replace it.
    app.notices = [{id: 'seen', dismissed: false}];
    let answer;
    context.fetch = (url, options) => new Promise(resolve => {
        requests.push([url, options?.method, options?.body]);
        answer = body => resolve({ok: true, json: async () => body});
    });
    const dismissing = app.dismissNotices(['seen']);
    assert.deepEqual(requests.at(-1), ['/api/notices/dismiss', 'POST', '{"ids":["seen"]}']);
    app.notices = [{id: 'new', dismissed: false}, {id: 'seen', dismissed: true}];
    app.noticesVersion = 9;
    answer({notices: [{id: 'seen', dismissed: true}], version: 8});
    await dismissing;
    assert.deepEqual(Array.from(app.notices, n => n.id), ['new', 'seen']);
    assert.equal(app.noticesVersion, 9);

    assert.equal(nookNoticeWhen({}), '');
    assert.match(nookNoticeWhen({created_at: new Date().toISOString()}), /^Today, /);
});

test('repeats of a problem share one notification that says what failed', () => {
    const { tweetApp } = loadScripts(browserContext(), appScriptsWith('settings.js'), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const failure = {title: 'tweetnook sync', message: 'X rejected the session.', action: 'activity', dismissed: false};
    // Newest first, as the server lists them.
    app.notices = [
        {...failure, id: 'job-4', run_id: 'run-4'},
        {id: 'skip', title: 'Scheduled sync skipped', message: 'Another job was still running.', action: 'schedule', dismissed: false},
        {...failure, id: 'job-3', run_id: 'run-3'},
        {...failure, id: 'job-2', run_id: 'run-2', message: 'The disk is full.'},
        {...failure, id: 'job-1', run_id: 'run-1', dismissed: true},
    ];
    const shown = dismissed => app.noticeGroups(dismissed).map(n => [app.noticeHeading(n), n.message, n.run_id, [...n.ids]]);
    // The latest run stands for its repeats; another reason, or a dismissed one, stays apart.
    assert.deepEqual(JSON.parse(JSON.stringify(shown(false))), [
        ['Archive sync failed 2 times', 'X rejected the session.', 'run-4', ['job-4', 'job-3']],
        ['Scheduled sync skipped', 'Another job was still running.', null, ['skip']],
        ['Archive sync failed', 'The disk is full.', 'run-2', ['job-2']],
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(shown(true))), [
        ['Archive sync failed', 'X rejected the session.', 'run-1', ['job-1']],
    ]);
    assert.equal(app.noticeCount, 3);

    const label = notice => app.noticeActionLabel(notice);
    assert.equal(label({action: 'activity', run_id: 'run-4'}), 'View log');
    assert.equal(label({action: 'activity'}), 'Open Jobs');
    assert.equal(label({action: 'schedule'}), 'Open Sync');
    assert.equal(label({action: 'setup', run_id: 'run-4'}), 'Open Setup');
});

test('notification list shows times, run logs, bulk actions and folded history', () => {
    const html = pageHtml();
    assert.match(html, /x-show="settingsTab === 'notifications' && noticeCount > 1" @click="dismissAllNotices\(\)">Dismiss all</);
    assert.match(html, /@click="clearDismissedNotices\(\)">Clear dismissed</);
    assert.match(html, /class="nook-notice-time" x-text="nookNoticeWhen\(notice\)"/);
    assert.match(html, /x-show="notice.action !== 'activity' && notice.run_id" @click="openNoticeLog\(notice\)">View log</);
    assert.match(html, /x-data="\{ dismissedOpen: false \}"/);
    assert.match(html, /:aria-expanded="String\(dismissedOpen\)" aria-controls="nook-dismissed-notices"/);
    assert.match(html, /id="nook-dismissed-notices" x-show="dismissedOpen"/);
});

test('notifications live in Settings with unread counts', () => {
    const html = pageHtml();
    const settingsJs = fs.readFileSync(path.join(JS_DIR, 'settings.js'), 'utf8');
    assert.match(html, /id="nook-nav-notifications" :aria-label="noticeCount \? 'Notifications, ' \+ noticeCount \+ ' unread' : 'Notifications'"/);
    assert.match(html, /@click="nookSettingsNavigate\(\$data, 'notifications'\)"/);
    assert.match(settingsJs, /if \(key === 'notifications'\) app\.fetchNotices\(\);/);
    assert.match(settingsJs, /notifications:'Notifications'/);
    assert.match(html, /Settings, \$\{noticeCount\} unread notifications/);
    assert.match(html, /class="nook-nav-count" aria-hidden="true" x-text="noticeCount"/);
    assert.match(html, /class="nook-notice-count" aria-hidden="true" x-text="noticeCount > 9 \? '9\+' : noticeCount"/);
});

test('activity log view follows a running log by byte offset', async () => {
    const context = browserContext();
    const chunks = {
        0: ['tweetnook sync: started\nPrepare: complete · Connected\n', 52],
        52: ['Bookmarks: complete · 1 pages · 3 tweets\n', 94],
        94: ['tweetnook sync: started\n', 24],
    };
    const requests = [];
    context.fetch = async url => {
        requests.push(url);
        const offset = Number(new URL(url, 'http://localhost').searchParams.get('offset'));
        const [text, next] = chunks[offset];
        return { ok: true, async text() { return text; }, headers: { get: name => (name === 'X-Log-Offset' ? String(next) : null) } };
    };
    const { nookLogsPage, nookRunTitle } = loadScripts(context, ['settings.js'], '({nookLogsPage, nookRunTitle})');
    const page = Object.assign(nookLogsPage(), { nookLogLines: null });

    page.nookLogLines = await page.readLog('run/1', 0);
    assert.equal(requests[0], '/api/activity/runs/run%2F1/log?offset=0');
    assert.equal(page.logOffset, 52);
    assert.equal(page.nookLogLines.length, 2);

    page.nookLogLines = await page.readLog('run/1', page.logOffset);
    assert.equal(page.logOffset, 94);
    assert.deepEqual([...page.nookLogLines.map(line => line.index)], [0, 1, 2]);
    assert.match(page.nookLogLines[2].text || JSON.stringify(page.nookLogLines[2]), /Bookmarks/);

    // A log that starts over (the server's offset went backwards) replaces what was shown.
    chunks[94] = ['tweetnook sync: started\n', 24];
    page.nookLogLines = await page.readLog('run/1', page.logOffset);
    assert.equal(page.logOffset, 24);
    assert.equal(page.nookLogLines.length, 1);

    assert.equal(nookRunTitle('tweetnook sync'), 'Archive sync');
    assert.equal(nookRunTitle('tweetnook import x-archive'), 'Archive import');
    assert.equal(nookRunTitle('tweetnook export'), 'Export');
});

test('Download saves the full log from the server, whatever the view shows', async () => {
    const context = browserContext();
    const requests = [];
    context.fetch = async url => {
        requests.push(url);
        return { ok: true, async text() { return 'line one\nWARNING: every occurrence\n\n'; } };
    };
    const { nookLogsPage } = loadScripts(context, ['settings.js'], '({nookLogsPage})');
    const page = Object.assign(nookLogsPage(), { nookLogRun: { run_id: 'run/1' }, verbose: false });
    const saved = [];
    page.saveText = (text, filename) => saved.push([text, filename]);

    await page.download();
    assert.deepEqual(requests, ['/api/activity/runs/run%2F1/log?full=1']);
    assert.deepEqual(saved, [['line one\nWARNING: every occurrence\n', 'run/1.log']]);
    assert.equal(page.downloadFailed, false);

    context.fetch = async () => ({ ok: false, status: 404 });
    await page.download();
    assert.equal(saved.length, 1);
    assert.equal(page.downloadFailed, true);
});

test('Verbose shows the full log, is remembered, and shows only its last lines', async () => {
    const context = browserContext();
    const requests = [];
    let body = '2026-10-17T21:01:16Z tweetnook sync: started\n2026-10-17T21:01:17Z WARNING: URL a.example: ReadTimeout\n';
    context.fetch = async url => {
        requests.push(url);
        if (url.endsWith('/log?full=1')) return { ok: true, async text() { return body; } };
        if (url.includes('/log?offset=')) return { ok: true, async text() { return 'tweetnook sync: started\n'; }, headers: { get: () => '24' } };
        return { ok: true, async json() { return { state: 'succeeded' }; } };
    };
    const { nookLogsPage } = loadScripts(context, ['settings.js'], '({nookLogsPage})');
    const page = Object.assign(nookLogsPage(), { showSettingsModal: true, settingsTab: 'logs', $nextTick() {} });
    assert.equal(page.verbose, false);

    await page.open({ run_id: 'r1' });
    assert.ok(requests.some(url => url.includes('/log?offset=0')));
    assert.equal(page.nookLogLines.length, 1);

    requests.length = 0;
    page.toggleVerbose();
    await page.liveRequest?.promise;
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(requests.includes('/api/activity/runs/r1/log?full=1'));
    assert.equal(page.nookLogLines.length, 2);
    assert.equal(page.countOf('warning'), 1);
    assert.equal(context.localStorage.getItem('tweetnook.logs.verbose'), '1');
    // A page opened later starts in the remembered mode.
    assert.equal(nookLogsPage().verbose, true);

    body = Array.from({ length: 20005 }, (_, index) => `line ${index}`).join('\n');
    const lines = await page.readFullLog('r1');
    assert.equal(page.truncatedLines, 5);
    assert.equal(lines.length, 20000);
    assert.equal(lines[0].text, 'line 5');
    assert.equal(lines[0].index, 0);

    page.toggleVerbose();
    assert.equal(context.localStorage.getItem('tweetnook.logs.verbose'), null);
    assert.equal(page.truncatedLines, 0);
});

test('the Server tab reads the server log while it shows, and Download saves all of it', async () => {
    const context = browserContext(), timers = new Map(), requests = [];
    let nextTimer = 0;
    context.setTimeout = callback => { timers.set(++nextTimer, callback); return nextTimer; };
    context.clearTimeout = timer => timers.delete(timer);
    const today = new Date(), stamp = date => date.toISOString();
    const yesterday = new Date(today.getTime() - 86400000);
    const body = `${stamp(yesterday)} uvicorn: Started server process\n${stamp(today)} WARNING: jobs.scheduler: Skipped the scheduled sync\n`;
    context.fetch = async url => { requests.push(url); return { ok: true, async text() { return body; } }; };
    const page = immediateComponent(loadScripts(context, ['settings.js'], 'nookLogsPage')());
    Object.assign(page, { showSettingsModal: true, settingsTab: 'logs', nookLogRun: null, nookLogLines: null });

    // Activity is the first tab and reads nothing from the server log.
    await page.refreshServer();
    assert.equal(requests.length, 0);
    assert.equal(page.lines(), null);

    page.showView('server');
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(requests, ['/api/activity/server-log']);
    assert.equal(page.lines().length, 2);
    assert.equal(page.countOf('warning'), 1);
    assert.equal(page.timed(), true);
    // A line from another day says which day; today's shows only the time.
    const time = date => date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    assert.equal(page.lines()[0].time, `${yesterday.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time(yesterday)}`);
    assert.equal(page.lines()[1].time, time(today));
    assert.equal(page.dated(), true);
    assert.equal(timers.size, 1);

    const saved = [];
    page.saveText = (text, filename) => saved.push([text, filename]);
    await page.download();
    assert.equal(requests.at(-1), '/api/activity/server-log?full=1');
    assert.equal(saved[0][1], 'tweetnook-server.log');

    // Leaving the tab stops the polling; an open run shows its own log instead.
    page.showView('activity');
    assert.equal(timers.size, 0);
    page.nookLogRun = { run_id: 'r1' }; page.nookLogLines = [];
    assert.deepEqual(page.lines(), []);
});

test('timestamped worker logs show local times', async () => {
    const context = browserContext();
    const { nookLogParse, nookLogsPage } = loadScripts(context, ['settings.js'], '({nookLogParse, nookLogsPage})');
    const stamp = '2026-10-17T21:01:16.123456Z';
    const raw = `${stamp} Media: progress · 47 files\n${stamp} ERROR: Storage is full.\n`;
    const lines = nookLogParse(raw);
    const localTime = new Date(stamp).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'});
    assert.equal(lines[0].time, localTime);
    assert.equal(lines[0].text, 'Media: progress · 47 files');
    assert.equal(lines[0].quiet, true);
    assert.equal(lines[1].tone, 'error');
    assert.equal(lines[1].time, localTime);
    assert.equal(nookLogParse('Older log without a timestamp\n')[0].time, '');
});

test('the first sync keeps its name through enrichment, sync, media and history', () => {
    const context = browserContext();
    const { tweetApp, nookRunTitle } = loadScripts(context, appScriptsWith('settings.js'), '({tweetApp, nookRunTitle})');
    const app = immediateComponent(tweetApp());
    for (const key of ['archive-enrich', 'sync:likes:head', 'media']) {
        app.activity = serverRun({ job: 'enrich', command: 'tweetnook import enrich', steps: [{key, state: 'active'}] });
        assert.equal(app.activityHeaderText(), 'First Sync in progress…');
        assert.equal(nookRunTitle(app.activity.command), 'First sync');
    }
    app.activity = null;
    app.activityStartPending = true;
    app.activityStartingKind = 'enrich';
    assert.equal(app.activityCommandLabel(), 'First Sync');
    assert.equal(nookRunTitle('tweetnook enrich'), 'First sync');
    assert.equal(nookRunTitle('tweetnook rehydrate'), 'Archive enrichment');
    assert.equal(nookRunTitle('tweetnook sync'), 'Archive sync');
});

test('log restoration shares in-flight reads and ignores responses from a replaced log', async () => {
    const context = browserContext(), pending = [], timers = new Map(), watchers = {};
    let nextTimer = 0;
    context.setTimeout = callback => { timers.set(++nextTimer, callback); return nextTimer; };
    context.clearTimeout = timer => timers.delete(timer);
    context.fetch = url => new Promise(resolve => pending.push({url, resolve}));
    const page = immediateComponent(loadScripts(context, ['settings.js'], 'nookLogsPage')());
    Object.assign(page, {showSettingsModal: true, settingsTab: 'logs', activityRuns: []});
    page.$watch = (key, callback) => { watchers[key] = callback; };
    page.init();
    const opening = page.open({run_id: 'old', state: 'running'});
    page.showSettingsModal = false;
    await watchers.showSettingsModal();
    page.showSettingsModal = true;
    const restoring = watchers.showSettingsModal();
    assert.equal(pending.length, 2); // No competing poll while the first request is in flight.
    const switching = page.open({run_id: 'new', state: 'running'});
    // Each read asks for the run's details and its log from where the last one ended.
    const resolve = (start, run, offset, state, text) => {
        assert.deepEqual(pending.slice(start, start + 2).map(request => request.url),
            [`/api/v1/runs/${run}`, `/api/activity/runs/${run}/log?offset=${offset}`]);
        pending[start].resolve({ok: true, json: async () => ({state, summary: `${run} is ${state}`})});
        pending[start + 1].resolve({ok: true, text: async () => text, headers: {get: () => String(text.length)}});
    };
    resolve(2, 'new', 0, 'running', 'New run\n');
    await switching;
    resolve(0, 'old', 0, 'failed', 'Old run failed with a much longer log\n');
    await Promise.all([opening, restoring]);
    assert.equal(page.nookLogRun.run_id, 'new');
    assert.equal(page.nookLogRun.state, 'running');
    assert.equal(page.nookLogRun.summary, 'new is running', "the run's details replace what the list had");
    assert.equal(page.logOffset, 8);
    assert.equal(page.nookLogLines.length, 1);
    assert.equal(page.nookLogLines[0].raw, 'New run');
    assert.equal(timers.size, 1);
    const polling = page.refreshLive('new');
    page.showSettingsModal = false;
    await watchers.showSettingsModal();
    resolve(4, 'new', 8, 'running', '');
    await polling;
    assert.equal(timers.size, 0);
});

test('historical activity on first load does not announce fresh content in demos or archives', async () => {
    for (const isDemo of [true, false]) {
        for (const feedLoaded of [true, false]) {
            const context = browserContext();
            context.window.TWEETNOOK_DEMO = isDemo;
            const history = serverRun({run_id: 'saved-sync', state: 'succeeded',
                steps: [{key: 'sync:likes:head', state: 'complete'}, {key: 'media', state: 'complete'}]});
            let snapshot = history;
            context.fetch = statusFetch(() => serverStatus({last_run: snapshot}));
            const {tweetApp} = loadScripts(context, appScripts(), '({tweetApp})');
            const app = immediateComponent(tweetApp());
            app.archiveReady = true;
            app.tweets = feedLoaded ? [{tweet_id: 'reading'}] : [];
            let feeds = 0;
            app.fetchTweets = async () => { feeds++; };
            await app.fetchActivityStatus();
            assert.equal(app.lastActivity.run_id, 'saved-sync');
            assert.equal(app.feedUpdateAvailable, false, `initial history: demo=${isDemo}, feed=${feedLoaded}`);
            assert.equal(app.feedContentRevision, 0);
            assert.equal(feeds, 0);
            await app.fetchActivityStatus();
            assert.equal(app.feedUpdateAvailable, false);
            // Only a live archive gains content when a different run completes.
            snapshot = {...history, run_id: 'new-sync'};
            await app.fetchActivityStatus();
            assert.equal(app.lastActivity.run_id, 'new-sync');
            assert.equal(app.feedUpdateAvailable, !isDemo);
            assert.equal(app.feedContentRevision, isDemo ? 0 : 1);
            assert.equal(feeds, isDemo || feedLoaded ? 0 : 1);
        }
    }
});

test('a run finishing between initial status polls still announces new content', async () => {
    const context = browserContext();
    let snapshot = null;
    context.fetch = statusFetch(() => serverStatus({last_run: snapshot}));
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    app.archiveReady = true;
    app.tweets = [{tweet_id: 'reading'}];
    await app.fetchActivityStatus();
    assert.equal(app.feedUpdateAvailable, false);
    snapshot = serverRun({run_id: 'new-sync', state: 'succeeded', steps: [{key: 'sync:likes:head', state: 'complete'}]});
    await app.fetchActivityStatus();
    assert.equal(app.feedUpdateAvailable, true);
    assert.equal(app.feedContentRevision, 1);
});

test('a task started before the first status response still announces its saved content', async () => {
    const context = browserContext();
    context.fetch = statusFetch(() => serverStatus({
        last_run: serverRun({run_id: 'requested-sync', state: 'succeeded', steps: [{key: 'sync:likes:head', state: 'complete'}]}),
    }));
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    app.archiveReady = true;
    app.tweets = [{tweet_id: 'reading'}];
    app.activityStartPending = true;
    await app.fetchActivityStatus();
    assert.equal(app.feedUpdateAvailable, true);
    assert.equal(app.feedContentRevision, 1);
});

test('committed content offers a refresh without disturbing a populated feed', async () => {
    const context = browserContext();
    context.fetch = statusFetch(() => serverStatus({
        run: serverRun({run_id: 'sync', steps: [{key: 'sync:likes:head', state: 'complete'}]}),
    }));
    const {tweetApp} = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.archiveReady = true;
    app.tweets = [{tweet_id: 'reading'}];
    let feeds = 0;
    app.fetchTweets = async () => { feeds++; };
    await app.fetchActivityStatus();
    assert.equal(app.feedUpdateAvailable, true);
    assert.equal(feeds, 0);
    assert.equal(app.tweets[0].tweet_id, 'reading');
    const markup = pageHtml();
    assert.match(markup, /x-show="feedUpdateAvailable"[^>]*@click="fetchTweets\(\)"/);
});

run();
