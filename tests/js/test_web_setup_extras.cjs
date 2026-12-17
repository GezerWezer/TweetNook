'use strict';

// Setup's extras page (features/setup-extras.js): the last, uncounted step after Finish, and
// the OCR and agent pages it opens.

const assert = require('node:assert/strict');
const path = require('node:path');
const { appScripts } = require('./page_scripts.cjs');
const {
    JS_DIR,
    browserContext,
    immediateComponent,
    loadScripts,
    withSetupDialog,
    test,
    run,
} = require('./web_harness.cjs');

const MCP = {
    proxy_version: '0.15.2',
    archive: { name: 'tweetnook-archive', path: '/mcp/archive', guide: '/setup/mcp-archive.md', token_variable: 'TWEETNOOK_ARCHIVE_TOKEN', read_only: true },
    tagging: { name: 'tweetnook-tagging', path: '/mcp/tagging', guide: '/setup/mcp-tagging.md', token_variable: 'TWEETNOOK_TAGGING_TOKEN', read_only: false },
};

test('agent tagging\'s animation draws every layer with Nook\'s rig across its loop', () => {
    const rig = require(path.join(JS_DIR, 'nook', 'rig.js'));
    const context = browserContext();
    const { setupFigureRenderer, setupFigureStyles, SETUP_FIGURE } = loadScripts(context,
        ['features/setup-tagging-figure.js'], '({ setupFigureRenderer, setupFigureStyles, SETUP_FIGURE })');
    const frame = setupFigureRenderer(rig);
    const colors = { bg: '#000', surface: '#111', text: '#eee', muted: '#777', rail: '#333', accent: '#1d9bf0', light: false,
        mix: (from, to, t) => `mix(${from},${to},${t.toFixed(2)})` };
    const styles = setupFigureStyles(null);
    assert.equal(new Set(styles).size, 3);
    for (let t = 0; t < SETUP_FIGURE.DURATION; t += 40) {
        const parts = frame(t, colors, styles);
        assert.deepEqual(Object.keys(parts), ['rails', 'belt', 'win', 'under', 'chars', 'props', 'fx']);
        for (const [name, markup] of Object.entries(parts)) {
            assert.doesNotMatch(markup, /NaN|undefined|Infinity/, `${name} at ${t}ms`);
        }
        assert.match(parts.chars, /stroke-width="4"/, `Nook and the orchestrator are drawn at ${t}ms`);
    }
    // A post leaves Nook, turns into a tag beside its subagent, and the tag comes home.
    const at = t => frame(t, colors, styles);
    assert.match(at(1600).props + at(1600).under, /#eee/, 'a post is on its way out');
    assert.match(at(4500).props, /#1d9bf0/, 'the first post has become a tag');
    assert.match(at(4200).fx, /#1d9bf0/, 'action lines mark the change');
    assert.match(at(5800).rails, /#1d9bf0/, 'the tags light their way back');
    // Each loop picks three different ways to think, none a slot's previous one.
    for (let i = 0; i < 50; i++) {
        const next = setupFigureStyles(styles);
        assert.equal(new Set(next).size, 3);
        next.forEach((style, slot) => assert.notEqual(style, styles[slot]));
    }
});

test('setup finishes in place and refreshes archive resources and progress without reloading', async () => {
    const context = browserContext();
    const requests = [];
    const data = { completed: true, required: false, auth: { verified: true, values: {} },
        web: { password_configured: true }, archive: { ready: true, initialization_mode: 'empty' } };
    context.window.location.reload = () => assert.fail('Setup must not reload');
    context.fetch = async (url) => {
        requests.push(url);
        if (url === '/api/setup/complete') {
            data.extras_pending = true;
            return { ok: true, json: async () => ({ completed: true, reload: false }) };
        }
        if (url === '/api/setup/extras/done') {
            data.extras_pending = false;
            return { ok: true, json: async () => ({ extras_pending: false }) };
        }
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
    // The extras page is Setup's last step: it can't be closed until the user moves past it.
    assert.equal(app.setupExtrasLocked(), true);
    app.closeSetup();
    assert.equal(app.showSetupModal, true, 'Escape leaves the extras page open');
    assert.equal(app.setupExtrasVisible, true);
    await app.continueFromExtras();
    assert.equal(requests.at(-1), '/api/setup/extras/done');
    assert.equal(app.setupExtrasVisible, false);
    assert.equal(app.setupCompletionVisible, true);
    app.closeSetup();
    assert.equal(app.showSetupModal, false);
    await app.fetchSetup();
    assert.equal(app.setupCompletionVisible, false, 'polling must not reopen completion');
    assert.equal(app.setupExtrasVisible, false, 'polling must not reopen the extras');
});

test('a reload before Continue returns to the extras page, and both completion handoffs work', async () => {
    const context = browserContext();
    const data = { completed: true, required: false, extras_pending: true, auth: { verified: false, values: {} }, archive: { ready: true, initialization_mode: 'empty' } };
    context.fetch = async (url) => {
        if (url === '/api/setup/extras/done') data.extras_pending = false;
        return { ok: true, json: async () => data };
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.archiveResourcesLoaded = true;
    await app.fetchSetup();
    assert.equal(app.setupExtrasVisible, true, 'the reload resumes on the extras page');
    assert.equal(app.showSetupModal, true);
    assert.equal(app.setupForced, false);
    assert.equal(app.setupExtrasLocked(), true);
    await app.continueFromExtras();
    assert.equal(data.extras_pending, false);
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

test('a failed Continue keeps the extras page open with the error', async () => {
    const context = browserContext();
    context.fetch = async (url) => {
        assert.equal(url, '/api/setup/extras/done');
        return { ok: false, json: async () => ({ detail: { code: 'unavailable', message: 'Setup could not be saved. Check available storage and retry.' } }) };
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.setupData = { completed: true, required: false, extras_pending: true };
    app.showSetupExtras();
    await app.continueFromExtras();
    assert.equal(app.setupError, 'Setup could not be saved. Check available storage and retry.');
    assert.equal(app.setupExtrasVisible, true);
    assert.equal(app.setupCompletionVisible, false);
    assert.equal(app.setupExtrasLocked(), true);
});

test('each extra opens from the list and returns to it showing its state, then Continue completes', async () => {
    const context = browserContext();
    context.navigator = { ...context.navigator, clipboard: { writeText: async () => {} } };
    const requests = [];
    let ocr = {
        model: { name: 'PP-OCRv6', downloaded: false, detector: 'tiny' },
        detectors: [{ size: 'tiny', label: 'Tiny', model_key: 'model:tiny-small', megabytes: 22, downloaded: false }],
        packs: [{ key: 'korean', label: 'Korean', megabytes: 13.5, downloaded: false }],
        download: null,
        coverage: {},
    };
    let access = { password_set: true, app_password: null, read_only_app_password: null,
        network_url: null, mcp: MCP };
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
        if (url === '/api/access/app-password?read_only=true') {
            access = { ...access, read_only_app_password: access.read_only_app_password || 'tn_app_secret' };
            return reply(access);
        }
        if (url === '/api/access/app-password?read_only=false') {
            access = { ...access, app_password: access.app_password || 'tn_editor_secret' };
            return reply(access);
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
    assert.deepEqual(['ocr', 'agent', 'tagging'].map(key => app.setupExtraState(key)), ['', '', '']);

    // OCR: one page of languages, ticked from the archive's; Continue downloads them with the model.
    app.openSetupExtra('ocr');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(app.setupExtra, 'ocr');
    assert.equal(app.setupOcrChoosing(), true);
    assert.deepEqual([...app.ocrSetupPacks], ['korean']);
    assert.equal(app.ocrSetupMegabytes(), 36);  // 22 + 13.5, rounded
    assert.equal(app.setupOcrFooterNote(), 'PP-OCRv6 · 36 MB');
    assert.equal(app.setupOcrButtonLabel(), 'Set up');
    await app.startSetupOcr();
    clearTimeout(app.ocrTimer);
    // The page stays while it downloads, counting the whole download: the model's 9 of 22 MB,
    // with Korean's estimated 13.5 MB still to come.
    assert.equal(app.setupExtra, 'ocr');
    assert.equal(app.setupOcrDownloading, true);
    assert.equal(app.setupOcrButtonLabel(), 'Downloading 9.0/35.5 MB');
    assert.equal(app.setupOcrFooterNote(), 'PP-OCRv6', 'the button counts the download while it runs');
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

    // Agent: opening it makes the read-only app password, which the prompt and every client's
    // configuration carry.
    app.openSetupExtra('agent');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(app.mcpPassword('setup'), 'tn_app_secret');
    assert.match(app.mcpSetupPrompt('setup'), /The app password is tn_app_secret\./);
    assert.match(app.mcpSnippets('setup').find(snippet => snippet.key === 'claude').text,
        / tweetnook-archive http:\/\/localhost\/mcp\/archive .*Bearer tn_app_secret/);
    app.closeSetupExtra();
    assert.equal(app.setupExtraState('agent'), '', 'opening it is not setting it up');
    app.openSetupExtra('agent');
    await new Promise(resolve => setTimeout(resolve, 0));
    await app.copyMcpText('setup', 'prompt', app.mcpSetupPrompt('setup'));
    app.closeSetupExtra();
    assert.equal(app.setupExtraState('agent'), 'Set up', 'copying the prompt sets it up');
    assert.equal(app.setupExtraState('tagging'), '', 'the read-only password sets up search only');

    // Agent tagging: two explainer pages, then the tagging server's connection, with the
    // read-and-edit app password. Back steps through the pages in reverse.
    app.openSetupExtra('tagging');
    await new Promise(resolve => setTimeout(resolve, 0));
    const page = () => [app.setupTaggingStep, app.setupTaggingExplainer()];
    assert.deepEqual(page(), ['intro', true]);
    assert.equal(app.setupTaggingFigurePlaying(), false, 'the animation plays on the quirks page only');
    app.nextSetupTagging();
    assert.deepEqual(page(), ['quirks', true]);
    // The quirks page's animation is Nook's, so it follows Nook's motion choice: shown unless
    // Nook is kept still, by Appearance or by a device that reduces motion while matching it.
    const figure = (mode, reduced) => {
        Object.assign(app, { nookMotionMode: mode, nookMotionReduced: reduced });
        return [app.setupTaggingFigureShown(), app.setupTaggingFigurePlaying()];
    };
    assert.deepEqual(figure('system', false), [true, true]);
    assert.deepEqual(figure('system', true), [false, false]);
    assert.deepEqual(figure('animate', true), [true, true]);
    assert.deepEqual(figure('still', false), [false, false]);
    figure('system', false);
    app.nextSetupTagging();
    assert.deepEqual(page(), ['connect', false]);
    assert.equal(app.setupTaggingFigurePlaying(), false);
    app.backFromSetupExtra();
    assert.deepEqual([app.setupExtra, ...page(), app.setupDirection], ['tagging', 'quirks', true, 'back']);
    app.nextSetupTagging();
    assert.equal(app.setupMcpPage(), 'setupTagging');
    assert.equal(app.mcpPassword('setupTagging'), 'tn_editor_secret');
    assert.equal(app.mcpPassword('setup'), 'tn_app_secret', 'opening it again keeps the first one');
    assert.match(app.mcpSnippets('setupTagging').find(snippet => snippet.key === 'claude').text,
        / tweetnook-tagging http:\/\/localhost\/mcp\/tagging .*Bearer tn_editor_secret/);
    await app.copyMcpText('setupTagging', 'claude', app.mcpSnippets('setupTagging')[0].text);
    app.closeSetupExtra();
    assert.equal(app.setupExtraState('tagging'), 'Set up', 'copying a configuration sets it up');
    assert.deepEqual(requests.filter(request => request.includes('/api/access')), [
        'POST /api/access/app-password?read_only=true',
        'POST /api/access/app-password?read_only=true',
        'POST /api/access/app-password?read_only=false',
    ], 'only opening a page touches the passwords');
    app.openSetupExtra('tagging');
    assert.deepEqual(page(), ['intro', true], 'opening it again starts at the first explainer');
    app.backFromSetupExtra();
    assert.equal(app.setupExtra, '', 'Back from the explainer returns to the list');

    // Escape inside an extra goes back to the list rather than closing Setup.
    app.openSetupExtra('agent');
    app.closeSetup();
    assert.equal(app.setupExtra, '');
    assert.equal(app.showSetupModal, true);
    assert.equal(app.setupExtrasVisible, true);

    await app.continueFromExtras();
    assert.equal(app.setupExtrasVisible, false);
    assert.equal(app.setupCompletionVisible, true);
    assert.equal(app.ocrVisible(), false, 'OCR stops polling once Setup moves on');
    assert.ok(requests.includes('POST /api/ocr/setup'));
});

run();
