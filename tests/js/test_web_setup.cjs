'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { appScripts, appScriptsWith, pageHtml, pageScripts, readScripts } = require('./page_scripts.cjs');
const {
    JS_DIR,
    ROOT,
    browserContext,
    immediateComponent,
    loadScripts,
    nookIdleAnims,
    nookScripts,
    preloadNook,
    withSetupDialog,
    test,
    run,
    pageCss,
    serverStatus,
} = require('./web_harness.cjs');

test('setup polling keeps unchanged status objects and updates only what changed', async () => {
    const context = browserContext();
    const status = () => ({ required: false, completed: true, web: { password_configured: true },
        auth: { configured: true, verified: true, values: { auth_token: '', ct0: '', user_id: '' } },
        archive: { ready: true, pending_enrichment: 3, warnings: ['a'] } });
    let next = status();
    context.fetch = async () => ({ ok: true, json: async () => next });
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    app.archiveResourcesLoaded = true;
    await app.fetchSetup();
    const first = app.setupData;
    const archive = first.archive;
    next = status();
    await app.fetchSetup();
    assert.equal(app.setupData, first);
    assert.equal(app.setupData.archive, archive);
    next = status();
    next.archive.pending_enrichment = 0;
    next.archive.warnings = [];
    await app.fetchSetup();
    assert.equal(app.setupData.archive, archive);
    assert.equal(app.setupData.archive.pending_enrichment, 0);
    assert.deepEqual(Array.from(app.setupData.archive.warnings), []);
});

test('replay setup saves an empty cookie as a disconnected account and can reconnect', async () => {
    const context = browserContext();
    context.setTimeout = callback => { callback(); return 0; };
    let auth = { configured: true, verified: true, values: { auth_token: '********', ct0: '********', user_id: '' } };
    const requests = [];
    const dev = { tools: true, replay: { connected: true } };
    context.fetch = async (url, options = {}) => {
        if (url === '/api/setup/auth') {
            const values = JSON.parse(options.body);
            requests.push(values);
            const connected = !!(values.auth_token?.trim() && values.ct0?.trim());
            auth = { configured: connected, verified: connected, values };
            return { ok: true, async json() { return auth; } };
        }
        assert.equal(url, '/api/setup');
        return { ok: true, async json() { return { auth, dev, archive: { ready: false } }; } };
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    await app.fetchSetup();
    app.setupFlowStep = 2;
    app.setupAuth.ct0 = '  ';
    app.editSetupAuth();
    assert.equal(await app.saveSetupAuth(), true);
    assert.equal(requests.length, 1);
    assert.equal(app.setupData.auth.verified, false);
    assert.equal(app.setupSkipAuth, true);
    assert.equal(app.setupAuthResult.success, true);
    assert.equal(app.setupAuthResult.message, 'No Twitter/X account connected.');
    assert.equal(app.setupFlowStep, 3);

    app.setupFlowStep = 2;
    app.setupAuth.auth_token = 'offline';
    app.setupAuth.ct0 = 'anything';
    app.editSetupAuth();
    assert.equal(await app.saveSetupAuth(), true);
    assert.equal(requests.length, 2);
    assert.equal(app.setupData.auth.verified, true);
    assert.equal(app.setupSkipAuth, false);
    assert.equal(app.setupAuthResult.success, true);
    assert.equal(app.setupFlowStep, 3);
});

test('setup validates before saving auth then uploads, imports, and confirms archive clearing', async () => {
    const context = browserContext();
    const requests = [];
    let authVerified = false;
    let archive = {
        uploaded: false,
        filename: null,
        size: null,
        imported: false,
        enriched: false,
        pending_enrichment: 0,
        warnings: ['A Twitter/X archive has not been imported yet.'],
    };
    context.fetch = async (url, options = {}) => {
        requests.push([url, options.method || 'GET']);
        if (url === '/api/setup' && !options.method) {
            return { ok: true, async json() { return {
                auth: { configured: true, verified: authVerified, values: { auth_token: '********', ct0: '********', user_id: '42' } },
                archive,
            }; } };
        }
        if (url === '/api/setup/auth') {
            authVerified = true;
            return { ok: true, async json() { return {
                configured: true,
                verified: true,
                values: { auth_token: '********', ct0: '********', user_id: '42' },
            }; } };
        }
        if (url === '/api/setup/archive' && options.method === 'DELETE') {
            archive = { ...archive, uploaded: false, filename: null, size: null };
            return { ok: true, async json() { return archive; } };
        }
        if (url === '/api/setup/archive/import') {
            return { ok: true, async json() { return { started: true }; } };
        }
        if (url === '/api/v1/status') return { ok: true, async json() { return serverStatus(); } };
        if (url === '/api/activity/schedule') return { ok: true, async json() { return {}; } };
        throw new Error(`unexpected request: ${url}`);
    };
    // Archive uploads go through XHR so the file row can report progress.
    context.XMLHttpRequest = class {
        constructor() { this.upload = {}; }
        open(method, url) { requests.push([url, method]); }
        setRequestHeader() {}
        send(file) {
            this.upload.onprogress({ loaded: file.size / 2, total: file.size });
            archive = { ...archive, uploaded: true, filename: 'archive.zip', size: file.size };
            this.status = 200;
            this.responseText = JSON.stringify(archive);
            this.onload();
        }
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));

    await app.fetchSetup();
    assert.equal(app.setupAuth.auth_token, '********');
    assert.equal(app.setupArchiveStatus, 'none');
    assert.equal(app.setupArchiveAction.label, 'Start import');
    assert.equal(app.setupArchiveAction.disabled, true);
    app.setupFlowStep = 2;
    assert.equal(app.setupAuthNeedsTest, true);
    const authDelays = [];
    context.setTimeout = (callback, delay) => {
        authDelays.push(delay);
        callback();
        return 0;
    };
    await app.saveSetupAuth();
    assert.equal(app.setupAuthResult.success, true);
    assert.deepEqual(authDelays, [1000]);
    assert.equal(app.setupFlowStep, 3);
    assert.equal(requests.filter(([url]) => url === '/api/setup/auth').length, 1);
    // A verified, unedited connection continues without another probe.
    app.goToSetupStep(2);
    assert.equal(app.setupAuthNeedsTest, false);
    await app.saveSetupAuth();
    assert.equal(app.setupFlowStep, 3);
    assert.equal(requests.filter(([url]) => url === '/api/setup/auth').length, 1);
    app.editSetupAuth();
    assert.equal(app.setupAuthNeedsTest, true);

    await app.uploadSetupArchive({ target: { files: [{ name: 'notes.txt', size: 4 }], value: 'notes.txt' } });
    assert.match(app.setupArchiveError, /not a \.zip file/);
    assert.equal(requests.some(([url, method]) => url === '/api/setup/archive' && method === 'PUT'), false);

    await app.uploadSetupArchive({
        target: { files: [{ name: 'archive.zip', size: 2048 }], value: 'archive.zip' },
    });
    assert.equal(app.setupData.archive.uploaded, true);
    assert.equal(app.setupArchiveError, '');
    assert.equal(app.setupUploading, false);
    assert.equal(app.setupArchiveStatus, 'staged');
    assert.equal(app.setupArchiveAction.label, 'Start import');
    assert.equal(app.setupArchiveAction.disabled, false);
    assert.equal(app.formatSetupBytes(2048), '2.00 KiB');

    app.showSetupModal = true;
    app.setupFlowStep = 1;
    await app.importSetupArchive();
    assert.equal(app.activityDrawerOpen, false);
    assert.equal(app.showSetupModal, true);
    assert.equal(app.setupFlowStep, 2);
    assert.equal(app.setupDirection, 'forward');
    app.goToSetupStep(1);
    assert.equal(app.setupDirection, 'back');
    app.goToSetupStep(2);

    const confirmations = [];
    app.askSetupConfirm = async options => { confirmations.push(options); return false; };
    await app.clearSetupArchive();
    assert.equal(app.setupData.archive.uploaded, true);
    assert.equal(confirmations[0].destructive, true);
    app.askSetupConfirm = async () => true;
    await app.clearSetupArchive();
    assert.equal(app.setupData.archive.uploaded, false);
    assert.ok(requests.some(([url, method]) => url === '/api/setup/archive' && method === 'DELETE'));
});

test('setup archive choices stay reversible until Setup finishes', async () => {
    const context = browserContext();
    const requests = [];
    let archive = { ready: false, database_exists: false, uploaded: false, initialization_mode: null, initialization_state: 'missing', legacy_migration_available: true };
    context.fetch = async (url, options = {}) => {
        requests.push([url, options.method || 'GET']);
        if (url === '/api/setup/archive/empty') {
            archive = { ...archive, ready: true, database_exists: true, initialization_mode: 'empty', initialization_state: 'complete' };
            return { ok: true, async json() { return {}; } };
        }
        if (url === '/api/setup/complete') return { ok: true, async json() { return { completed: true, reload: false }; } };
        throw new Error(`unexpected request: ${url}`);
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.setupData = { archive, auth: { verified: false }, web: { password_configured: true } };
    app.fetchSetup = async () => {};
    app.fetchActivityStatus = async () => {};

    assert.equal(app.setupArchiveStatus, 'none');
    assert.equal(app.setupArchiveAction.disabled, true);

    // Choosing an empty archive only selects it; nothing is created yet.
    app.chooseSetupArchive('empty');
    assert.equal(app.setupArchiveStatus, 'empty-selected');
    assert.equal(app.setupArchiveAction.label, 'Continue');
    assert.equal(app.setupArchiveStatusText, '', 'selecting adds no line, so the layout stays put');
    // Continue confirms the choice; declining stays on step 1.
    const confirms = [];
    app.askSetupConfirm = async options => { confirms.push(options.title); return confirms.length > 1; };
    await app.setupArchiveAction.run();
    assert.equal(app.setupFlowStep, 1);
    await app.setupArchiveAction.run();
    assert.equal(app.setupFlowStep, 2);
    assert.deepEqual(confirms, ['Start with an empty archive?', 'Start with an empty archive?']);
    assert.equal(requests.length, 0);

    // Going back, the choice can be switched or undone.
    app.goToSetupStep(1);
    app.chooseSetupArchive('migration');
    assert.equal(app.setupArchiveAction.label, 'Start migration');
    app.chooseSetupArchive('migration');
    assert.equal(app.setupArchiveStatus, 'none');

    // The empty archive is created as part of finishing.
    app.chooseSetupArchive('empty');
    app.setupSkipAuth = true;
    await app.finishSetup();
    assert.deepEqual(requests.map(([url]) => url), ['/api/setup/archive/empty', '/api/setup/complete']);
    assert.equal(app.setupArchiveChoice, null);
});

test('first-run setup resumes at the first unfinished step after a reload', async () => {
    let auth = { verified: false, configured: false, values: { auth_token: '', ct0: '', user_id: '' } };
    let archive = { ready: false, uploaded: false, initialization_mode: null };
    const load = async () => {
        const context = browserContext();
        context.fetch = async () => ({ ok: true, async json() { return { required: true, completed: false, web: {}, auth, archive }; } });
        const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
        const app = withSetupDialog(context, immediateComponent(tweetApp()));
        await app.fetchSetup();
        return app;
    };
    assert.equal((await load()).setupFlowStep, 1);
    archive = { ...archive, ready: true, initialization_mode: 'import' };
    assert.equal((await load()).setupFlowStep, 2);
    auth = { ...auth, verified: true };
    const app = await load();
    assert.equal(app.setupFlowStep, 3);
    // Later polls do not move someone who went back.
    app.goToSetupStep(1);
    await app.fetchSetup();
    assert.equal(app.setupFlowStep, 1);
});

test('setup schedule step saves through Setup before the scheduler starts', async () => {
    const context = browserContext();
    const requests = [];
    context.fetch = async (url, options = {}) => {
        requests.push([url, options.method || 'GET', options.body ? JSON.parse(options.body) : null]);
        if (url === '/api/setup/schedule' && !options.method) {
            return { ok: true, async json() { return { config: { enabled: false, cadence: 'daily', time: '03:00' }, collections: ['bookmarks'] }; } };
        }
        if (url === '/api/setup/schedule') {
            const body = JSON.parse(options.body);
            return { ok: true, async json() { return { config: body.schedule, collections: body.collections }; } };
        }
        throw new Error(`unexpected request: ${url}`);
    };
    const { tweetApp, nookToggleSyncCollection, nookScheduleHeadline } = loadScripts(
        context, appScriptsWith('header.js', 'settings.js'), '({tweetApp, nookToggleSyncCollection, nookScheduleHeadline})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.setupData = { completed: false, archive: {}, auth: { verified: false }, web: {} };
    app.showSetupModal = true;
    app.setupFlowStep = 3;

    await app.loadSetupSchedule();
    assert.equal(app.scheduleForm.enabled, false);
    assert.deepEqual([...app.nookSyncCollections], ['bookmarks']);
    // The simple step states the default without the random start window.
    assert.equal(app.setupScheduleSummary, 'Off. When on, syncs every day at 3:00 AM.');

    // What to sync stays local until Continue; the gated config API is not called.
    await nookToggleSyncCollection(app, 'tweets');
    assert.deepEqual([...app.nookSyncCollections], ['bookmarks', 'tweets']);
    app.scheduleForm.enabled = true;
    app.scheduleForm.randomize_time = true;
    app.scheduleForm.random_offset_max_hours = 2;
    assert.equal(app.setupScheduleSummary, 'Syncs every day at 3:00 AM.');
    assert.match(nookScheduleHeadline(app), /later/, 'Settings still describes the random start');

    await app.saveSetupSchedule();
    const saved = requests.at(-1);
    assert.deepEqual([saved[0], saved[1]], ['/api/setup/schedule', 'PUT']);
    assert.equal(saved[2].schedule.enabled, true);
    assert.deepEqual(saved[2].collections, ['bookmarks', 'tweets']);
    assert.equal(requests.some(([url]) => url === '/api/config'), false);
    assert.equal(app.setupFlowStep, 4);
    assert.equal(app.scheduleHasChanges(), false);

    // Setup has four steps.
    app.goToSetupStep(5);
    assert.equal(app.setupFlowStep, 4);
});

test('setup replay source connects, toggles placeholder media, and disconnects', async () => {
    const context = browserContext();
    const requests = [];
    let skipQuotes = false, skipPreviews = false;
    const replay = (connected, placeholder = true) => ({
        tools: true,
        replay: connected
            ? { connected: true, url: 'http://192.168.1.20:8000', password: '********', placeholder_media: placeholder, skip_quote_expansion: skipQuotes, skip_link_previews: skipPreviews,
                status: { bookmarks_pages: 3, likes_pages: 2, thread_captures: 9 } }
            : { connected: false, url: null, password: null, placeholder_media: true, status: null },
    });
    let fail = true;
    context.fetch = async (url, options = {}) => {
        const body = options.body ? JSON.parse(options.body) : undefined;
        requests.push([url, options.method, body]);
        if (url === '/api/setup/replay' && options.method === 'PUT') {
            if (fail) return { ok: false, async json() { return { detail: { code: 'invalid_request', message: 'The replay source rejected the password (its Web password).' } }; } };
            skipQuotes = body.skip_quote_expansion;
            skipPreviews = body.skip_link_previews;
            return { ok: true, async json() { return replay(true, body.placeholder_media); } };
        }
        if (url === '/api/setup/replay/placeholder-media') return { ok: true, async json() { return replay(true, body.placeholder_media); } };
        if (url === '/api/setup/replay/skip-link-previews') {
            skipPreviews = body.skip_link_previews;
            return {ok: true, json: async () => replay(true)};
        }
        if (url === '/api/setup/replay/skip-quote-expansion') {
            skipQuotes = body.skip_quote_expansion;
            return {ok: true, async json() { return replay(true); }};
        }
        if (url === '/api/setup/replay' && options.method === 'DELETE') return { ok: true, async json() { return replay(false); } };
        throw new Error(`unexpected request: ${url}`);
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.setupData = { dev: replay(false), archive: {}, auth: {} };

    assert.equal(app.setupReplayConnected, false);
    await app.connectSetupReplay();
    assert.equal(requests.length, 0, 'an empty address sends nothing');

    // Before connecting, the checkbox only changes what will be sent.
    await app.setSetupReplayPlaceholder(false);
    assert.equal(app.setupReplayPlaceholder, false);
    assert.equal(requests.length, 0);

    assert.equal(app.setupReplaySkipPreviews, false);
    await app.setSetupReplaySkipPreviews(true);
    assert.equal(app.setupReplaySkipPreviews, true);
    assert.equal(app.setupReplaySkipQuotes, false);
    await app.setSetupReplaySkipQuotes(true);
    assert.equal(app.setupReplaySkipQuotes, true);
    assert.equal(requests.length, 0);

    app.setupReplayForm.url = ' 192.168.1.20:8000 ';
    app.setupReplayForm.password = 'secret';
    await app.connectSetupReplay();
    assert.match(app.setupReplayError, /rejected the password/);
    assert.equal(app.setupReplayConnected, false);
    assert.equal(app.setupReplayForm.password, 'secret', 'a failed test keeps the typed password');

    fail = false;
    await app.connectSetupReplay();
    assert.deepEqual(requests.at(-1), ['/api/setup/replay', 'PUT', { url: '192.168.1.20:8000', password: 'secret', placeholder_media: false, skip_quote_expansion: true, skip_link_previews: true }]);
    assert.equal(app.setupReplayConnected, true);
    assert.equal(app.setupReplayError, '');
    assert.equal(app.setupReplayForm.password, '');
    assert.equal(app.setupReplaySummary, 'Connected to http://192.168.1.20:8000. It can replay 3 bookmark pages, 2 like pages, 9 threads.');

    // Once connected, the checkbox saves straight away.
    await app.setSetupReplayPlaceholder(true);
    assert.deepEqual(requests.at(-1), ['/api/setup/replay/placeholder-media', 'PUT', { placeholder_media: true }]);
    assert.equal(app.setupReplayPlaceholder, true);
    assert.equal(app.setupReplaySkipQuotes, true);
    await app.setSetupReplaySkipQuotes(false);
    assert.deepEqual(requests.at(-1), ['/api/setup/replay/skip-quote-expansion', 'PUT', {skip_quote_expansion: false}]);
    assert.equal(app.setupReplaySkipPreviews, true);
    await app.setSetupReplaySkipPreviews(false);
    assert.deepEqual(requests.at(-1), ['/api/setup/replay/skip-link-previews', 'PUT', {skip_link_previews: false}]);
    assert.equal(app.setupReplaySkipPreviews, false);
    assert.equal(app.setupReplaySkipQuotes, false);
    const markup = pageHtml();
    assert.match(markup, /Use placeholder media[\s\S]*Skip quote expansion during sync[\s\S]*setSetupReplaySkipQuotes/);

    await app.disconnectSetupReplay();
    assert.equal(app.setupReplayConnected, false);
    assert.equal(app.setupReplayForm.url, 'http://192.168.1.20:8000', 'the address is kept for reconnecting');
});

test('setup password step validates matching passwords before finishing', async () => {
    const context = browserContext();
    const bodies = [];
    context.fetch = async (url, options = {}) => {
        assert.equal(url, '/api/setup/complete');
        bodies.push(JSON.parse(options.body));
        return { ok: true, async json() { return { completed: true, reload: false }; } };
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.setupData = { web: { password_configured: false }, archive: {}, auth: {} };

    assert.equal(app.setupCanFinish, false);
    app.setupPassword = 'secret-1';
    app.setupPasswordConfirm = 'secret';
    assert.equal(app.setupPasswordMismatch, false, 'a prefix still being typed is not an error');
    assert.equal(app.setupCanFinish, false);
    app.setupPasswordConfirm = 'secret-2';
    assert.equal(app.setupPasswordMismatch, true);
    await app.finishSetup();
    assert.equal(bodies.length, 0);

    app.setupPasswordConfirm = 'secret-1';
    assert.equal(app.setupCanFinish, true);
    await app.finishSetup();
    assert.deepEqual(bodies, [{ skip_auth: false, password: 'secret-1', confirm_password: 'secret-1' }]);

    // An existing password may be kept by leaving both fields empty.
    app.setupData.web.password_configured = true;
    assert.equal(app.setupCanFinish, true);

    // No password is an explicit choice; typed passwords are not sent with it.
    app.setupData.web = { password_configured: false };
    app.setupPassword = 'secret-1';
    app.setupPasswordConfirm = 'other';
    app.setupNoPassword = true;
    assert.equal(app.setupCanFinish, true);
    assert.match(app.setupNoPasswordWarning, /other devices on your network/);
    app.setupData.web = { password_configured: true };
    assert.match(app.setupNoPasswordWarning, /other devices on your network.*current password is removed/);
    // Finishing without a password asks first; declining sends nothing.
    const sent = bodies.length;
    app.askSetupConfirm = async options => { assert.equal(options.body, app.setupNoPasswordWarning); return false; };
    await app.finishSetup();
    assert.equal(bodies.length, sent);
    app.askSetupConfirm = async () => true;
    await app.finishSetup();
    assert.deepEqual(bodies.at(-1), { skip_auth: false, no_password: true });
});

test('setup cookie help loads the generated guide and opens on the current browser', async () => {
    const context = browserContext();
    const help = JSON.parse(fs.readFileSync(path.join(ROOT, 'tweetnook/web/static/setup-help.json'), 'utf8'));
    let loads = 0;
    context.fetch = async url => {
        assert.equal(url, '/static/setup-help.json');
        loads++;
        return { ok: true, async json() { return help; } };
    };
    context.navigator = { ...(context.navigator || {}), userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15' };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));

    await app.openSetupHelp();
    assert.equal(app.setupHelpOpen, true);
    assert.equal(app.setupHelp.browsers[app.setupHelpBrowser].name, 'Safari');
    assert.equal(app.setupHelpDefaultBrowser('Mozilla/5.0 Firefox/131.0'), help.browsers.findIndex(b => b.name === 'Firefox'));
    assert.equal(app.setupHelpDefaultBrowser('Mozilla/5.0 Chrome/129.0 Safari/537.36'), 0);
    assert.equal(app.setupHelpTabLabel(help.browsers[0]), 'Chrome');
    assert.equal(app.setupHelpAlsoFor(help.browsers[0]), 'Also for Chromium, Helium, Microsoft Edge, Opera, Brave.');
    assert.equal(app.setupHelpAlsoFor({ name: 'Safari' }), '');

    // Escape closes the help sheet before it would close Setup.
    app.showSetupModal = true;
    app.closeSetup();
    assert.equal(app.setupHelpOpen, false);
    assert.equal(app.showSetupModal, true);
    await app.openSetupHelp();
    assert.equal(loads, 1, 'the guide is fetched once');
});

test('setup uses a dedicated responsive X-style modal shell', () => {
    const html = pageHtml();
    const css = pageCss();
    const js = readScripts(pageScripts());
    const settingsMarkup = html.slice(html.indexOf('<!-- Settings Modal'), html.indexOf('<!-- Setup Modal -->'));
    const settingsJs = fs.readFileSync(path.join(JS_DIR, 'settings.js'), 'utf8');
    const setupMarkup = html.slice(html.indexOf('<!-- Setup Modal -->'), html.indexOf('<!-- Automated Tagging Spend History Modal -->'));

    assert.match(settingsMarkup, /x-show="showSettingsModal"/);
    assert.match(settingsMarkup, /@click="nookSettingsNavigate\(\$data, 'setup'\)"/);
    assert.match(settingsJs, /if \(key === 'setup' && !app\.isDemo\) app\.fetchSetup\(\);/);
    assert.match(settingsMarkup, /@click="rerunSetup\(\)"/);
    assert.match(setupMarkup, /x-show="showSetupModal"/);
    assert.match(setupMarkup, /class="setup-desktop-required" role="note"/);
    assert.match(setupMarkup, /class="setup-desktop-required-nook"[\s\S]*?x-init="nookSetupMountDesktop\(\$el, showSetupModal\)"/);
    assert.match(setupMarkup, /x-show="setupStepsVisible && setupFlowStep === 1"\s*:class="setupDirection === 'back' \? 'slide-back' : 'slide-forward'"\s*x-transition:enter="setup-flow-enter"/);
    assert.doesNotMatch(setupMarkup, /class="setup-desktop-required-icon"/);
    assert.match(setupMarkup, /@click="clearSetupArchive\(\)"/);
    assert.match(setupMarkup, /@click="goToSetupStep\(setupFlowStep - 1\)"/);
    assert.match(setupMarkup, /class="setup-modal-footer"/);
    // The replay source section only appears with developer tools, and replay mode is always labelled.
    assert.match(setupMarkup, /<section class="setup-options setup-replay" x-show="setupData\.dev\?\.tools"/);
    assert.match(setupMarkup, /x-show="setupReplayConnected"[^>]*class="nook-demo-badge setup-replay-badge">Replay mode</);
    assert.match(html, /x-show="setupReplayConnected" x-cloak class="nook-demo-badge"[^>]*>Replay mode</);
    // Going back to step 1 after an earlier choice still offers an archive upload.
    assert.match(setupMarkup, /class="setup-upload-zone" x-show="!setupUploading && !setupData\.archive\.uploaded && setupArchiveStatus !== 'importing'"/);
    assert.doesNotMatch(setupMarkup, /<details/);
    assert.doesNotMatch(js, /alert\(error\.message\)|confirm\('Clear the uploaded/);
    assert.match(setupMarkup, /@click="if \(!setupAuthSuccessPending\) saveSetupAuth\(\)" :disabled="setupSavingAuth"/);
    assert.match(css, /@media \(max-width: 767px\)[\s\S]*?\.setup-modal-progress,[\s\S]*?\.setup-modal-content\s*\{ display: none !important; \}/);
    assert.match(js, /openSetup\(\)\s*\{[\s\S]*?this\.showSetupModal = true;[\s\S]*?this\.showSettingsModal = false;/);
    assert.match(js, /openSettings\(\)\s*\{[\s\S]*?this\.showSetupModal = false;[\s\S]*?this\.showSettingsModal = true;/);
});

test('first-run gating loads archive resources only after completion and preserves edited cookies during polling', async () => {
    const context = browserContext();
    let required = true, ready = false;
    context.fetch = async (url) => {
        assert.equal(url, '/api/setup');
        return { ok: true, async json() { return {
            required, completed: !required, web: {password_configured: !required},
            auth: {configured: false, verified: false, values: {auth_token: '', ct0: '', user_id: ''}},
            archive: {ready, uploaded: false},
        }; } };
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    const calls = [];
    for (const method of ['fetchTweets', 'fetchGlobalTags', 'fetchAutomatedTagging']) app[method] = async () => calls.push(method);
    let appliedDeepLinks = 0;
    app.splitPanel = false;
    app.pendingRoute = { viewMode: 'thread', tweetId: '123' };
    app.pendingRouteState = { viewMode: 'thread', tweetId: '123', tweetNookDepth: 0 };
    app.showFullThread = async tweetId => {
        assert.equal(tweetId, '123');
        appliedDeepLinks++;
    };
    await app.fetchSetup();
    assert.equal(app.setupForced, true);
    assert.equal(app.showSetupModal, true);
    assert.equal(app.showSettingsModal, false);
    app.closeSetup();
    assert.equal(app.showSetupModal, true);
    app.setupAuth.auth_token = 'edited';
    ready = true;
    await app.fetchSetup();
    assert.equal(app.setupAuth.auth_token, 'edited');
    assert.deepEqual(calls, []);
    required = false;
    await app.fetchSetup();
    assert.deepEqual(calls, ['fetchTweets', 'fetchAutomatedTagging']);
    assert.equal(appliedDeepLinks, 1);
    await app.fetchSetup();
    assert.equal(calls.length, 2, 'archive resources load once');
    assert.equal(appliedDeepLinks, 1);
    const before = JSON.stringify(app.setupData);
    app.rerunSetup();
    assert.equal(app.setupFlowStep, 1);
    assert.equal(app.setupRerun, true);
    assert.equal(app.settingsTab, 'setup');
    assert.equal(app.showSettingsModal, false);
    assert.equal(app.showSetupModal, true);
    assert.equal(JSON.stringify(app.setupData), before);
    app.closeSetup();
    assert.equal(app.showSetupModal, false);
});

test('Settings and Setup stay above an expanded activity drawer', () => {
    const html = pageHtml();
    const headerCss = fs.readFileSync(path.join(ROOT, 'tweetnook/web/static/css/header.css'), 'utf8');
    const settingsCss = fs.readFileSync(path.join(ROOT, 'tweetnook/web/static/css/settings.css'), 'utf8');
    const zIndex = (css, selector) => Number(css.match(new RegExp(`${selector.replace('.', '\\.')}\\s*\\{[^}]*z-index:\\s*(\\d+)`))?.[1]);

    assert.match(html, /class="nook-backdrop nook-settings-backdrop"/);
    assert.match(html, /class="nook-backdrop settings-modal-backdrop fixed inset-0 z-\[100\]/);
    assert.equal(zIndex(settingsCss, '.nook-settings-backdrop'), 100);
    assert.ok(zIndex(headerCss, '.nook-sync-panel') < 100);
});

test('legacy setup reload queues completion without flashing it before navigation', async () => {
    const context = browserContext();
    let reloaded = false;
    context.window.location = {reload() { reloaded = true; }};
    context.fetch = async (url, options) => {
        assert.equal(url, '/api/setup/complete');
        assert.deepEqual(JSON.parse(options.body), {password: 'test-secret', confirm_password: 'test-secret', skip_auth: true});
        return {ok: true, async json() {return {completed: true, reload: true};}};
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.setupForced = true;
    app.setupSkipAuth = true;
    app.setupPassword = app.setupPasswordConfirm = 'test-secret';
    app.setupData = {web: {password_configured: false}};
    await app.finishSetup();
    assert.equal(reloaded, true);
    assert.equal(app.setupForced, false);
    assert.equal(app.setupPassword, '');
    assert.equal(context.sessionStorage.getItem('tweetnook.setup-completion'), 'pending');
    assert.equal(app.setupCompletionVisible, false);
    assert.equal(app.setupFlowStep, 1, 'the explanation is separate from the counted steps');
});

test('setup finishes in place and refreshes archive resources and progress without reloading', async () => {
    const context = browserContext();
    const requests = [];
    const data = { completed: true, required: false, auth: { verified: true, values: {} },
        web: { password_configured: true }, archive: { ready: true, initialization_mode: 'empty' } };
    context.sessionStorage.setItem = () => { throw new Error('Storage disabled'); };
    context.window.location.reload = () => assert.fail('Setup must not reload');
    context.fetch = async (url) => {
        requests.push(url);
        if (url === '/api/setup/complete') return { ok: true, json: async () => ({ completed: true, reload: false }) };
        assert.equal(url, '/api/setup');
        return { ok: true, json: async () => data };
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.setupForced = true;
    app.setupPassword = app.setupPasswordConfirm = 'test-secret';
    app.setupData = { web: { password_configured: false } };
    let resources = 0, progress = 0;
    app.loadArchiveResources = async () => { resources++; };
    app.fetchActivityStatus = async () => { progress++; };
    await app.finishSetup();
    assert.deepEqual(requests, ['/api/setup/complete', '/api/setup']);
    assert.equal(resources, 1);
    assert.equal(progress, 1);
    assert.equal(app.setupFinishing, false);
    assert.equal(app.setupExtrasVisible, true, 'Finish leads to the extras first');
    assert.equal(app.setupCompletionVisible, false);
    assert.equal(app.showSetupModal, true);
    assert.equal(app.setupForced, false);
    assert.equal(app.archiveReady, true);
    assert.equal(app.setupData.web.password_configured, true);
    assert.equal(app.setupPassword, '');
    assert.equal(app.setupPasswordConfirm, '');
    app.continueFromExtras();
    assert.equal(app.setupExtrasVisible, false);
    assert.equal(app.setupCompletionVisible, true);
    app.closeSetup();
    assert.equal(app.showSetupModal, false);
    await app.fetchSetup();
    assert.equal(app.setupCompletionVisible, false, 'polling must not reopen completion');
    assert.equal(app.setupExtrasVisible, false, 'polling must not reopen the extras');
});

test('setup completion survives the password reload once and supports both real handoffs', async () => {
    const context = browserContext();
    const data = { completed: true, required: false, auth: { verified: false, values: {} }, archive: { ready: true, initialization_mode: 'empty' } };
    context.fetch = async () => ({ ok: true, json: async () => data });
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.archiveResourcesLoaded = true;
    context.sessionStorage.setItem('tweetnook.setup-completion', 'pending');
    await app.fetchSetup();
    assert.equal(app.setupExtrasVisible, true, 'the reload resumes on the extras page');
    assert.equal(app.showSetupModal, true);
    assert.equal(app.setupForced, false);
    assert.equal(context.sessionStorage.getItem('tweetnook.setup-completion'), null);
    app.continueFromExtras();
    assert.equal(app.setupCompletionVisible, true);
    app.setupCompletionAction();
    assert.equal(app.setupCompletionVisible, false);
    assert.equal(app.setupFlowStep, 2);
    assert.equal(app.setupRerun, true);
    app.closeSetup();
    await app.fetchSetup();
    assert.equal(app.showSetupModal, false, 'polling must not reopen a dismissed completion page');
    data.auth.verified = true;
    app.showSetupCompletion();
    app.setupCompletionAction();
    assert.equal(app.activityDrawerOpen, true);
    assert.equal(app.showSetupModal, false);
    assert.equal(app.setupCompletionVisible, false);
});

test('failed setup completion neither reloads nor queues the explanation', async () => {
    const context = browserContext();
    context.fetch = async () => ({ ok: false, json: async () => ({ detail: { code: 'conflict', message: 'Cannot finish' } }) });
    let reloads = 0;
    context.window.location.reload = () => reloads++;
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.setupData = { web: { password_configured: true } };
    app.setupForced = true;
    await app.finishSetup();
    assert.equal(app.setupError, 'Cannot finish');
    assert.equal(app.setupCompletionVisible, false);
    assert.equal(app.setupForced, true);
    assert.equal(reloads, 0);
    assert.equal(context.sessionStorage.getItem('tweetnook.setup-completion'), null);
});

test('transient setup poll errors clear on recovery without wiping finish errors or misaligning Nook', async () => {
    const context = browserContext();
    let mode = 'offline';
    const status = {
        required: false,
        completed: true,
        web: { password_configured: true },
        auth: { configured: true, verified: true, values: { auth_token: '', ct0: '', user_id: '' } },
        archive: { ready: true },
    };
    context.fetch = async () => {
        if (mode === 'offline') throw new TypeError('Failed to fetch');
        if (mode === 'http') return { ok: false, status: 500, json: async () => ({}) };
        return { ok: true, json: async () => status };
    };
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    app.archiveResourcesLoaded = true;
    await app.fetchSetup();
    assert.equal(app.setupError, 'Failed to fetch');
    mode = 'ok';
    await app.fetchSetup();
    assert.equal(app.setupError, '', 'network failure should clear once polling succeeds');
    mode = 'http';
    await app.fetchSetup();
    assert.equal(app.setupError, 'Could not load setup');
    mode = 'ok';
    await app.fetchSetup();
    assert.equal(app.setupError, '', 'HTTP failure should clear once polling succeeds');
    app.setupError = 'Cannot finish';
    await app.fetchSetup();
    assert.equal(app.setupError, 'Cannot finish', 'successful poll must not clear an unrelated error');
    const html = pageHtml();
    assert.ok(html.indexOf('class="setup-flow-error"') < html.indexOf('class="setup-modal-content'),
        'setup-flow-error must sit outside .setup-modal-inner so it cannot shift titles away from .setup-nook');
});

test('setup still shows its extras before reloading when browser storage is disabled', async () => {
    const context = browserContext();
    context.sessionStorage.setItem = () => { throw new Error('Storage disabled'); };
    context.fetch = async () => ({ ok: true, json: async () => ({ completed: true, reload: true }) });
    let reloads = 0;
    context.window.location.reload = () => reloads++;
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.setupData = { web: { password_configured: true } };
    await app.finishSetup();
    assert.equal(app.setupExtrasVisible, true);
    assert.equal(reloads, 0);
    app.closeSetup();
    assert.equal(reloads, 1);
});

test('each extra opens from the list and returns to it showing its state, then Continue completes', async () => {
    const context = browserContext();
    const requests = [];
    let ocr = {
        model: { name: 'PP-OCRv6', downloaded: false, detector: 'tiny' },
        detectors: [{ size: 'tiny', label: 'Tiny', model_key: 'model:tiny-small', megabytes: 22, downloaded: false }],
        packs: [{ key: 'korean', label: 'Korean', megabytes: 13.5, downloaded: false }],
        download: null,
        coverage: {},
    };
    let access = { password_set: true, app_password: null, read_only_app_password: null };
    context.fetch = async (url, options = {}) => {
        requests.push(`${options.method || 'GET'} ${url}`);
        const reply = body => ({ ok: true, json: async () => body });
        if (url === '/api/ocr') return reply(ocr);
        if (url === '/api/ocr/languages') {
            return reply({ posts: 55, languages: [
                { name: 'English', pack: null, posts: 40, suggested: true },
                { name: 'Korean', pack: 'korean', posts: 15, suggested: true },
            ] });
        }
        if (url === '/api/ocr/setup') {
            assert.deepEqual(JSON.parse(options.body), { detector: 'tiny', packs: ['korean'] });
            ocr = { ...ocr, download: { key: 'model:tiny-small', keys: ['model:tiny-small', 'korean'], finished: 0, done: 9e6, total: 22e6, running: true, setup: true, error: null } };
            return reply({ download: ocr.download });
        }
        if (url === '/api/access') return reply(access);
        if (url === '/api/access/app-password?read_only=true') {
            access = { ...access, read_only_app_password: { created_at: '2026-12-15T10:00:00Z' } };
            return reply({ ...access, new_app_password: 'tn_app_secret' });
        }
        throw new Error(`unexpected ${url}`);
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.showSetupExtras();
    await app.loadSetupExtras();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(app.showSetupModal, true);
    assert.equal(app.setupStepsVisible, false);
    assert.equal(app.setupWelcomeVisible, false);
    assert.deepEqual(['ocr', 'agent'].map(key => app.setupExtraState(key)), ['', '']);

    // OCR: one page of languages, ticked from the archive's; Continue downloads them with the model.
    app.openSetupExtra('ocr');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(app.setupExtra, 'ocr');
    assert.equal(app.setupOcrChoosing(), true);
    assert.deepEqual([...app.ocrSetupPacks], ['korean']);
    assert.equal(app.ocrSetupMegabytes(), 36);  // 22 + 13.5, rounded
    assert.match(app.setupOcrNote(), /^36 MB download\. Reading starts with the next sync\./);
    assert.equal(app.setupOcrButtonLabel(), 'Continue');
    await app.startSetupOcr();
    clearTimeout(app.ocrTimer);
    // The page stays while it downloads, counting the whole download: the model's 9 of 22 MB,
    // with Korean's estimated 13.5 MB still to come.
    assert.equal(app.setupExtra, 'ocr');
    assert.equal(app.setupOcrDownloading, true);
    assert.equal(app.setupOcrButtonLabel(), 'Downloading 9.0/35.5 MB');
    assert.match(app.setupOcrNote(), /^Reading starts with the next sync\./, 'the button counts the download');
    assert.equal(app.ocrLanguageLocked({ pack: 'korean' }), true, 'the languages wait for the download');
    // Korean next, its real size known: 22 MB done before it, then 5 of its 12.
    ocr = { ...ocr, download: { ...ocr.download, key: 'korean', finished: 22e6, done: 5e6, total: 12e6 } };
    await app.refreshOcr();
    clearTimeout(app.ocrTimer);
    assert.equal(app.setupOcrButtonLabel(), 'Downloading 27.0/34.0 MB');
    assert.equal(app.setupExtraState('ocr'), 'Downloading · 79%');
    // Once it's in, the page returns to the list, which shows it set up.
    ocr = { ...ocr, model: { ...ocr.model, downloaded: true }, download: { ...ocr.download, running: false, done: 12e6 } };
    await app.refreshOcr();
    clearTimeout(app.ocrTimer);
    assert.equal(app.setupOcrDownloading, false);
    assert.equal(app.setupExtra, '', 'a finished download returns to the list');
    assert.equal(app.setupExtraDone('ocr'), true);

    // Agent: a read-only app password, shown once.
    app.openSetupExtra('agent');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(app.setupAgentHasPassword(), false);
    await app.generateAppPassword();
    assert.equal(app.accessNewAppPassword, 'tn_app_secret');
    assert.match(app.accessSnippets().find(snippet => snippet.key === 'claude').text, /Bearer tn_app_secret/);
    app.closeSetupExtra();
    assert.equal(app.accessNewAppPassword, '', 'coming back forgets the app password');
    assert.equal(app.setupExtraState('agent'), 'Set up');

    // Escape inside an extra goes back to the list rather than closing Setup.
    app.openSetupExtra('agent');
    app.closeSetup();
    assert.equal(app.setupExtra, '');
    assert.equal(app.showSetupModal, true);
    assert.equal(app.setupExtrasVisible, true);

    app.continueFromExtras();
    assert.equal(app.setupExtrasVisible, false);
    assert.equal(app.setupCompletionVisible, true);
    assert.equal(app.ocrVisible(), false, 'OCR stops polling once Setup moves on');
    assert.ok(requests.includes('POST /api/ocr/setup'));
});

test('setup completion explains import with enrichment, media, sync and skipped steps', () => {
    const context = browserContext();
    const { nookSetupCompletion } = loadScripts(context, ['setup-completion.js'], '({nookSetupCompletion})');
    const describe = (archive, extra = {}) => nookSetupCompletion({ setupData: {
        archive, auth: { verified: true }, schedule: { enabled: false, collections: ['bookmarks', 'likes'] },
    }, ...extra });
    const imported = { initialization_mode: 'import', initialization_state: 'complete', imported: true };
    const importing = describe({ ...imported, initialization_state: 'running', media_state: 'waiting_for_import' });
    assert.equal(importing.stages.map(stage => stage.key).join(','), 'import,media,sync');
    assert.equal(importing.stages.map(stage => stage.state).join(','), 'active,queued,queued');
    assert.match(importing.stages[0].description, /fill in missing text/);
    assert.match(importing.stages[1].icon, /data-icon="photo"/);
    const mediaInImport = describe({ ...imported, initialization_state: 'running', media_state: 'running' });
    assert.equal(mediaInImport.stages.map(stage => stage.state).join(','), 'done,active,queued');
    const media = describe({ ...imported, media_state: 'running', followup_state: 'waiting_for_worker' },
        { activity: { job: 'media', state: 'running' } });
    assert.equal(media.stages.map(stage => stage.state).join(','), 'done,active,queued');
    assert.match(media.note, /Media is downloading; the first sync follows automatically/);
    assert.match(media.time, /hours or potentially days.*limits/);
    assert.match(media.usability, /until the first sync finishes/);
    const queued = describe({ ...imported, media_state: 'queued' }, { lastActivity: { job: 'enrich', state: 'succeeded' } });
    assert.equal(queued.stages[2].state, 'queued', 'an older first sync must not complete a new import');
    const syncing = describe({ ...imported, media_state: 'complete', followup_state: 'running' },
        { activity: { job: 'enrich', state: 'running' } });
    assert.equal(syncing.stages.map(stage => stage.state).join(','), 'done,done,active');
    const failed = describe({ ...imported, media_state: 'complete', followup_state: 'failed',
        warnings: ['Storage is full. Free disk space, then resume.'] },
    { lastActivity: { job: 'enrich', state: 'failed' } });
    assert.equal(failed.stages.at(-1).state, 'attention');
    assert.match(failed.note, /Storage is full/);
    const done = describe({ ...imported, media_state: 'complete', followup_state: 'complete' },
        { lastActivity: { job: 'enrich', state: 'succeeded' } });
    assert.equal(done.stages.map(stage => stage.state).join(','), 'done,done,done');
    const mediaFailed = describe({ ...imported, media_state: 'failed' });
    assert.equal(mediaFailed.stages[1].state, 'attention');
    assert.match(mediaFailed.note, /Download media again/);
    const stoppedMediaImport = describe({ ...imported, media_state: 'failed', followup_state: 'failed',
        warnings: ['Storage is full. Free disk space, then run Sync now to resume.'] },
    { lastActivity: { job: 'import', state: 'failed' } });
    assert.equal(stoppedMediaImport.stages.map(stage => stage.state).join(','), 'done,attention,attention');
    assert.match(stoppedMediaImport.note, /Storage is full.*Sync now/);
    const importFailed = describe({ ...imported, initialization_state: 'failed' });
    assert.equal(importFailed.stages[0].state, 'attention');
    // Import, enrichment and media need no account; only the first sync waits for one.
    const offline = describe({}, { setupData: { auth: { verified: false }, archive: { ...imported, media_state: 'running' } } });
    assert.equal(offline.needsConnection, true);
    assert.equal(offline.stages.map(stage => stage.state).join(','), 'done,active,connection');
    assert.match(offline.note, /first sync starts once you connect X/);
    const manual = describe({ initialization_mode: 'empty' });
    assert.equal(manual.stages.length, 1);
    assert.equal(manual.stages[0].label, 'Not started');
    assert.match(manual.note, /Nothing is running/);
    const scheduled = describe({}, { setupData: { auth: { verified: true }, archive: { initialization_mode: 'empty' }, schedule: { enabled: true, collections: ['tweets'] } } });
    assert.equal(scheduled.stages[0].label, 'Scheduled');
    assert.match(scheduled.stages[0].description, /authored posts/);
    assert.doesNotMatch(scheduled.stages[0].description, /bookmarks/);
    const migration = describe({ initialization_mode: 'migration', initialization_state: 'complete' });
    assert.equal(migration.stages.map(stage => stage.title).join(','), 'Migration,First sync');
});

test('a first feed page is shown without waiting for Setup status', async () => {
    const start = async status => {
        const context = browserContext();
        context.fetch = url => (url.startsWith('/api/v1/tweets?')
            ? Promise.resolve({ ok: status === 200, status, json: async () => ({ tweets: [] }) })
            : new Promise(() => {}));
        const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
        app.fetchNotices = async () => {};
        app.fetchActivityStatus = async () => {};
        let loads = 0;
        app.loadArchiveResources = async () => { loads++; };
        app.initApp();
        await new Promise(resolve => setImmediate(resolve));
        return { app, loads };
    };
    const ready = await start(200);
    assert.equal(ready.app.archiveReady, true);
    assert.equal(ready.app.setupForced, false);
    assert.equal(ready.loads, 1);
    const gated = await start(409);
    assert.notEqual(gated.app.archiveReady, true, 'Setup status still decides when the server refuses');
    assert.equal(gated.loads, 0);
});

test('a failed archive upgrade replaces the initializing message', () => {
    const app = immediateComponent(loadScripts(browserContext(), appScripts(), 'tweetApp')());
    const upgrade_error = 'Upgrading the archive needs about 2.7 GB of free disk space.';
    app.setupData = {archive: {upgrade_error, followup_state: 'failed', ready: false}};
    assert.equal(app.setupProgressMessage, upgrade_error);
    const html = pageHtml();
    assert.match(html, /upgrade_error \? 'Archive upgrade needs attention'/);
    assert.match(html, /x-if="!setupData\?\.archive\?\.upgrade_error"[\s\S]*Open Setup/);
});

test('setup polls fill an unset archive ID without replacing a user entry', async () => {
    const context = browserContext();
    context.fetch = async () => ({ok: true, json: async () => ({
        required: true, auth: {values: {user_id: '4242'}}, archive: {ready: true},
    })});
    const {tweetApp} = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.setupAuth = {auth_token: 'synthetic', ct0: 'synthetic', user_id: ''};
    await app.fetchSetup();
    assert.equal(app.setupAuth.user_id, '4242');
    app.setupAuth.user_id = '5151';
    await app.fetchSetup();
    assert.equal(app.setupAuth.user_id, '5151');
    const markup = pageHtml();
    assert.match(markup, /Settings<\/h2><span x-show="isDemo" x-cloak/);
    assert.doesNotMatch(markup, /Filled from your imported archive when available/);
});

test('Nook player frameMix and idle tracking drive single-bundle or fallback loading', async () => {
    const context = browserContext();
    const { NookRig, NookPlayer, NOOK_ANIMS } = loadScripts(
        context,
        nookScripts(['shy-wave-simple', 'setup-desktop', 'working-turbo', 'sad-lonely']),
        '({ NookRig, NookPlayer, NOOK_ANIMS })',
    );
    const player = NookPlayer.create({ rig: NookRig, anims: NOOK_ANIMS });
    assert.equal(player.isIdle(), true);
    assert.equal(player.frameMix(0).neutral, true);

    player.play('shy-wave-simple', { now: 0, from: 'start', blend: 0 });
    assert.equal(player.isIdle(), false);
    assert.ok(player.remainingMs(100) > 0);
    const midMix = player.frameMix(300, player.colors);
    assert.equal(NookPlayer.renderMix(midMix, player.colors, NookRig), player.frame(300, player.colors));
    player.frameMix(NOOK_ANIMS['shy-wave-simple'].duration + 10);
    assert.equal(player.isIdle(), true);
    assert.equal(player.remainingMs(NOOK_ANIMS['shy-wave-simple'].duration + 10), 0);

    const desktopAnim = NOOK_ANIMS['setup-desktop'];
    const desktopNeutral = NookRig.composeSvg({ colors: player.colors, clipId: 'c-setup-desktop' });
    assert.equal(desktopAnim.render(0, player.colors, NookRig), desktopNeutral);
    assert.equal(desktopAnim.render(desktopAnim.duration, player.colors, NookRig), desktopNeutral);
    assert.equal(desktopAnim.render(660, player.colors, NookRig), desktopAnim.render(4260, player.colors, NookRig));

    player.play('sad-lonely', { now: 0, from: 'start', blend: 0 });
    // The slump shrinks Nook through the body's zoom, which blends with the rest of the pose.
    const sadMix = player.frameMix(950, player.colors);
    assert.ok(sadMix.body.zoom < 1);

    player.play('working-turbo', { now: 0, loop: true, from: 'start', blend: 0 });
    player.frameMix(10000);
    assert.equal(player.isIdle(), false);
    assert.equal(player.remainingMs(10000), 0);

    const testLoad = async bundled => {
        const ctx = browserContext();
        const appended = [];
        const fetched = [];
        const baseQuerySelector = ctx.document.querySelector.bind(ctx.document);
        ctx.document.querySelector = selector => {
            const pack = /^meta\[name="nook-pack-(\w+)"\]$/.exec(selector);
            return pack ? (bundled && { content: `/static/js/nook-${pack[1]}.min.js?v=0123456789abcdef` }) : baseQuerySelector(selector);
        };
        ctx.document.head.appendChild = node => {
            appended.push(node.async === false ? node.src : `async ${node.src}`);
            node.onload();
        };
        ctx.fetch = async url => {
            fetched.push(url);
            return { ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(JS_DIR, 'nook/packs.json'), 'utf8')) };
        };
        const { nookLoad } = loadScripts(ctx, ['features/nook-loader.js'], '({ nookLoad })');
        await nookLoad('setup');
        // A second host shares core and shared, so only its own pack is new.
        await nookLoad('sync');
        return { appended, fetched };
    };
    const bundled = await testLoad(true);
    assert.deepEqual(bundled.appended, ['core', 'shared', 'setup', 'sync'].map(name => `/static/js/nook-${name}.min.js?v=0123456789abcdef`));
    assert.deepEqual(bundled.fetched, []);
    // Unbundled, each pack's engine, family files and modules load in order, from one manifest.
    const packs = JSON.parse(fs.readFileSync(path.join(JS_DIR, 'nook/packs.json'), 'utf8'));
    const sources = name => [
        ...(packs[name].engine || []).map(file => `/static/js/nook/${file}.js`),
        ...packs[name].families.map(family => `/static/js/nook/anims/families/${family}.js`),
        ...packs[name].anims.map(anim => `/static/js/nook/anims/${anim}.js`),
    ];
    const unbundled = await testLoad(false);
    assert.deepEqual(unbundled.appended, ['core', 'shared', 'setup', 'sync'].flatMap(sources));
    assert.deepEqual(unbundled.fetched, ['/static/js/nook/packs.json']);
    assert.ok(unbundled.appended.indexOf('/static/js/nook/rig.js') < unbundled.appended.indexOf('/static/js/nook/anims/families/importing.js'));
});

const flush = () => new Promise(resolve => setImmediate(resolve));

// A Setup Nook in a stub DOM, with only the named animations loaded.
function makeNookContext(mobileMatches, ids = ['shy-wave-simple', 'setup-desktop'], { reduced = false, motion = null } = {}) {
    const ctx = browserContext();
    if (motion) ctx.localStorage.setItem('tvx-nook-motion', motion);
    const listeners = {};
    const makeSvg = () => ({
        attributes: {},
        parentElement: { classList: { toggle() {}, remove() {}, add() {} } },
        ownerDocument: null,
        setAttribute(k, v) { this.attributes[k] = v; },
        removeAttribute(k) { delete this.attributes[k]; },
        replaceChildren(...children) { this.children = children; },
    });
    const svgNode = tag => ({
        tag,
        attributes: {},
        children: [],
        setAttribute(k, v) { this.attributes[k] = v; },
        removeAttribute(k) { delete this.attributes[k]; },
        appendChild(c) { this.children.push(c); return c; },
        append(...cs) { this.children.push(...cs); },
        set innerHTML(v) { this._html = v; },
    });
    ctx.performance = { now: () => 100 };
    ctx.getComputedStyle = () => ({ getPropertyValue: name => ({ '--dialog-bg': '#000', '--text-primary': '#fff', '--accent-color': '#1d9bf0' }[name] || '') });
    ctx.window.matchMedia = query => ({
        matches: query === '(max-width: 767px)' ? mobileMatches : query === '(prefers-reduced-motion: reduce)' && reduced,
        addEventListener(type, fn) { (listeners[query] ||= []).push(fn); },
    });
    ctx.document.createElementNS = (_, tag) => svgNode(tag);
    preloadNook(ctx);
    const loaded = loadScripts(
        ctx,
        [...nookScripts([...new Set([...nookIdleAnims(), ...ids])]), 'features/nook-loader.js', 'features/nook-motion.js', 'features/nook-idle.js', 'features/setup-nook.js'],
        '({ NookRig, NookPlayer, NookSvg, NOOK_ANIMS, nookSetup, nookSetupMount, nookSetupMountDesktop, nookSetupCue })',
    );
    Object.assign(ctx.window, {
        NookRig: loaded.NookRig,
        NookPlayer: loaded.NookPlayer,
        NookSvg: loaded.NookSvg,
        NOOK_ANIMS: loaded.NOOK_ANIMS,
    });
    const mainSvg = makeSvg();
    const desktopSvg = makeSvg();
    mainSvg.ownerDocument = desktopSvg.ownerDocument = ctx.document;
    return { ...loaded, ctx, mainSvg, desktopSvg };
}

test('welcome dismissal flips setupStepsVisible for step 1 entrance and mobile setup plays setup-desktop', async () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.setupData = { completed: false, required: true, web: { password_configured: false }, auth: { verified: false, values: {} }, archive: {} };
    app.setupForced = true;
    app.setupFlowStep = 1;
    assert.equal(app.setupWelcomeVisible, true);
    assert.equal(app.setupStepsVisible, false);
    app.setupWelcomeDismissed = true;
    assert.equal(app.setupWelcomeVisible, false);
    assert.equal(app.setupStepsVisible, true);


    const desktopView = makeNookContext(false);
    desktopView.nookSetupMountDesktop(desktopView.desktopSvg, false);
    desktopView.nookSetupMount(desktopView.mainSvg, true);
    desktopView.nookSetupCue('open');
    await flush();
    assert.equal(desktopView.nookSetup.describe(), 'shy-wave-simple');

    const mobileView = makeNookContext(true);
    mobileView.nookSetupMountDesktop(mobileView.desktopSvg, true);
    mobileView.nookSetupCue('open');
    await flush();
    assert.equal(mobileView.nookSetup.describe(), 'setup-desktop (loop)');
    assert.equal(mobileView.desktopSvg.attributes.viewBox, '0 -14 32 46');
});

test('the welcome page runs into the first step only while Nook animates', async () => {
    // A dock whose animations never finish, so the run starts and then holds.
    const stage = view => {
        const shell = { getBoundingClientRect: () => ({ left: 0, right: 600, top: 0, width: 600, height: 400 }) };
        Object.assign(view.mainSvg.parentElement, {
            animate: () => ({ finished: new Promise(() => {}), cancel() {} }),
            getBoundingClientRect: () => ({ left: 260, right: 340, top: 100, width: 80, height: 80 }),
            closest: () => shell,
        });
    };
    const leave = async options => {
        const view = makeNookContext(false, ['shy-wave-simple', 'setup-title-run'], options);
        view.nookSetupMount(view.mainSvg, true);
        await flush();
        stage(view);
        let opened = false;
        view.nookSetup.leaveWelcome(() => { opened = true; });
        const playing = view.nookSetup.describe();
        // Closing Setup stops a still Nook's blinks, which would otherwise outlive the test.
        view.nookSetup.setActive(false);
        return { opened, playing };
    };

    assert.deepEqual(await leave({}), { opened: false, playing: 'setup-title-run (loop)' });
    assert.equal((await leave({ reduced: true })).opened, true, 'reduced motion skips the run');
    assert.equal((await leave({ motion: 'still' })).opened, true, 'a Nook chosen still skips the run');
    assert.deepEqual(await leave({ reduced: true, motion: 'animate' }), { opened: false, playing: 'setup-title-run (loop)' }, 'animating overrides reduced motion');
});

test('Nook drops its eye cover when a secret is shown and still bonks at mismatched passwords', async () => {
    const view = makeNookContext(false, ['setup-privacy-cover', 'error-bonk']);
    view.nookSetupMount(view.mainSvg, true);
    await flush();
    view.nookSetupCue('secret-hidden');
    assert.equal(view.nookSetup.describe(), 'setup-privacy-cover (loop)');
    view.nookSetupCue('secret-shown');
    assert.ok(nookIdleAnims().includes(view.nookSetup.describe()), 'a shown secret plays no animation of its own, only an idle fidget');
    // Leaving the fields with the password still shown and mismatched waits out the grace, then bonks.
    const realSetTimeout = view.ctx.setTimeout;
    let pending = null;
    view.ctx.setTimeout = (fn, ms) => { if (ms === 1600) { pending = fn; return 1; } return realSetTimeout(fn, ms); };
    view.nookSetupCue('secret-left', true);
    assert.ok(pending, 'leaving the secret fields starts the grace timer');
    pending();
    assert.equal(view.nookSetup.describe(), 'error-bonk');
});

test('Nook follows the completion stages without a stamp between them and spirals when one fails', async () => {
    const stages = (...states) => ['import', 'media', 'sync'].map((key, i) => ({ key, state: states[i] }));
    const view = makeNookContext(false, ['syncing-conveyor-loop', 'syncing-pages-pile', 'confused-spiral']);
    view.nookSetupMount(view.mainSvg, true);
    await flush();
    const importing = makeNookContext(false, ['importing-unpack']);
    importing.nookSetupMount(importing.mainSvg, true);
    await flush();
    importing.nookSetupCue('stages', stages('active', 'pending', 'pending'));
    assert.equal(importing.nookSetup.describe(), 'importing-unpack (loop)');
    view.nookSetupCue('stages', stages('done', 'active', 'pending'));
    assert.equal(view.nookSetup.describe(), 'syncing-conveyor-loop (loop)');
    // Media finishing hands straight over to the first sync's page pile.
    view.nookSetupCue('stages', stages('done', 'done', 'active'));
    assert.equal(view.nookSetup.describe(), 'syncing-pages-pile (loop)');
    view.nookSetupCue('stages', stages('done', 'done', 'attention'));
    assert.equal(view.nookSetup.describe(), 'confused-spiral');
});

test('Nook celebrates when the last stage finishes and stays out of its loop afterwards', async () => {
    const stages = (...states) => ['import', 'media', 'sync'].map((key, i) => ({ key, state: states[i] }));
    const view = makeNookContext(false, ['syncing-pages-pile', 'celebrating-proud']);
    const frames = [];
    view.ctx.requestAnimationFrame = fn => frames.push(fn);
    view.nookSetupMount(view.mainSvg, true);
    await flush();
    view.nookSetupCue('stages', stages('done', 'done', 'active'));
    assert.equal(view.nookSetup.describe(), 'syncing-pages-pile (loop)');
    view.nookSetupCue('stages', stages('done', 'done', 'done'));
    assert.equal(view.nookSetup.describe(), 'celebrating-proud');
    // Run frames past the celebration's end, which is where Nook picks what plays next.
    for (const t of [20000, 20100, 20200]) {
        view.ctx.performance.now = () => t;
        frames.splice(0).forEach(fn => fn(t));
    }
    assert.notEqual(view.nookSetup.describe(), 'syncing-pages-pile (loop)');
});

run();
