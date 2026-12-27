'use strict';

// Setup's extras page (features/setup-extras.js): the last, uncounted step after Finish, and
// the pages it opens, which Settings > Add-ons opens too.

const assert = require('node:assert/strict');
const path = require('node:path');
const { appScripts, appScriptsWith } = require('./page_scripts.cjs');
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
    archive: { name: 'tweetnook-archive', path: '/mcp/archive', guide: '/setup/mcp-archive.md', read_only: true },
    tagging: { name: 'tweetnook-tagging', path: '/mcp/tagging', guide: '/setup/mcp-tagging.md', read_only: false },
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
        // The orchestrator's head is a circle; Nook's outline is a path in the text color.
        assert.match(parts.chars, /<circle r="[\d.]+"[^>]* stroke-width="4"/, `the orchestrator is drawn at ${t}ms`);
        assert.match(parts.chars, /<path[^>]* stroke="#eee" stroke-width="4"/, `Nook is drawn at ${t}ms`);
    }
    // A post leaves Nook, turns into a tag beside its subagent, and the tag comes home.
    const at = t => frame(t, colors, styles);
    assert.match(at(1600).props + at(1600).under, /#eee/, 'a post is on its way out');
    assert.match(at(4500).props, /#1d9bf0/, 'the first post has become a tag');
    assert.match(at(4200).fx, /#1d9bf0/, 'action lines mark the change');
    assert.match(at(5800).rails, /#1d9bf0/, 'the tags light their way back');
    // Each loop picks three different ways to think, none a slot's previous one.
    let previous = styles;
    for (let i = 0; i < 50; i++) {
        // Even steps through 0 to 1, so the picks vary the same way every run.
        const next = setupFigureStyles(previous, () => (i % 10) / 10);
        assert.equal(new Set(next).size, 3);
        next.forEach((style, slot) => assert.notEqual(style, previous[slot]));
        previous = next;
    }
});

test('setup finishes in place and refreshes archive resources and progress without reloading', async () => {
    const context = browserContext();
    const requests = [];
    const data = { completed: true, required: false, auth: { verified: true, values: {} },
        web: { password_configured: true }, archive: { ready: true, initialization_mode: 'empty' } };
    context.window.location.reload = () => assert.fail('Setup must not reload');
    let refreshed = true;
    context.fetch = async (url, { method = 'GET' } = {}) => {
        const route = `${method} ${url}`;
        requests.push(route);
        if (route === 'POST /api/setup/complete') {
            data.extras_pending = true;
            return { ok: true, json: async () => ({ completed: true }) };
        }
        if (route === 'POST /api/setup/extras/done') {
            data.extras_pending = false;
            return { ok: true, json: async () => ({ extras_pending: false }) };
        }
        assert.equal(route, 'GET /api/setup');
        // A copy each time, as a server sends one: the page keeps its own state.
        return { ok: refreshed, status: refreshed ? 200 : 503, json: async () => structuredClone(refreshed ? data : {}) };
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
    assert.deepEqual(requests, ['POST /api/setup/complete', 'GET /api/setup']);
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
    assert.equal(requests.at(-1), 'POST /api/setup/extras/done');
    assert.equal(app.setupData.extras_pending, false, 'known before the server is asked again');
    assert.equal(app.setupExtrasVisible, false);
    assert.equal(app.setupCompletionVisible, true);
    app.closeSetup();
    assert.equal(app.showSetupModal, false);
    await app.fetchSetup();
    assert.equal(app.setupCompletionVisible, false, 'polling must not reopen completion');
    assert.equal(app.setupExtrasVisible, false, 'polling must not reopen the extras');

    // The extras stay locked even when the refresh after Finish fails.
    refreshed = false;
    const other = withSetupDialog(context, immediateComponent(tweetApp()));
    other.loadArchiveResources = other.fetchActivityStatus = async () => {};
    other.setupForced = true;
    other.setupPassword = other.setupPasswordConfirm = 'test-secret';
    other.setupData = { web: { password_configured: false } };
    await other.finishSetup();
    assert.equal(other.setupExtrasVisible, true);
    assert.equal(other.setupExtrasLocked(), true);
});

test('a reload before Continue returns to the extras page, and both completion handoffs work', async () => {
    const context = browserContext();
    const data = { completed: true, required: false, extras_pending: true, auth: { verified: false, values: {} }, archive: { ready: true, initialization_mode: 'empty' } };
    context.fetch = async (url, { method = 'GET' } = {}) => {
        const route = `${method} ${url}`;
        if (route === 'POST /api/setup/extras/done') data.extras_pending = false;
        else if (route !== 'GET /api/setup') return { ok: false, status: 404, json: async () => ({}) };
        return { ok: true, json: async () => structuredClone(data) };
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
    assert.equal(app.setupData.extras_pending, false);
    assert.equal(app.setupCompletionVisible, true);
    app.setupCompletionAction();
    assert.equal(app.setupCompletionVisible, false);
    assert.equal(app.setupFlowStep, 2);
    assert.equal(app.setupRerun, true);
    app.closeSetup();
    await app.fetchSetup();
    assert.equal(app.showSetupModal, false, 'polling must not reopen a dismissed completion page');
    data.auth.verified = true;
    await app.fetchSetup();
    app.showSetupCompletion();
    app.setupCompletionAction();
    assert.equal(app.activityDrawerOpen, true);
    assert.equal(app.showSetupModal, false);
    assert.equal(app.setupCompletionVisible, false);
});

test('a failed Continue keeps the extras page open with the error', async () => {
    const context = browserContext();
    context.fetch = async (url, { method = 'GET' } = {}) => {
        assert.equal(`${method} ${url}`, 'POST /api/setup/extras/done');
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

test('OCR says it turns on, not that it downloads, when RapidOCR ships every file', async () => {
    const context = browserContext();
    const model = { name: 'PP-OCRv6', downloaded: false, detector: 'tiny' };
    let ocr = {
        model,
        detectors: [
            { size: 'tiny', label: 'Tiny', model_key: 'model:tiny-small', megabytes: 0, downloaded: false },
            { size: 'medium', label: 'Medium', model_key: 'model:medium-small', megabytes: 62, downloaded: false },
        ],
        packs: [{ key: 'korean', label: 'Korean', megabytes: 13.5, downloaded: false }],
        download: null,
    };
    const running = { finished: 0, done: 0, total: null, running: true, setup: true, error: null };
    let duringRequest;
    context.fetch = async url => {
        if (url === '/api/ocr/setup') {
            duringRequest = app.setupOcrButtonLabel();
            ocr = { ...ocr, download: { ...running, key: 'model:tiny-small', keys: ['model:tiny-small'] } };
        }
        return { ok: true, json: async () => (url === '/api/ocr/languages' ? { languages: [], posts: 0 } : ocr) };
    };
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.setupData = { completed: true, required: false, extras_pending: false, addons: [] };
    assert.equal(app.setupOcrButtonLabel(), 'Turn on', 'before the models load, too');
    app.showSetupExtras();
    await app.loadSetupExtras();
    app.openSetupExtra('ocr');
    await new Promise(resolve => setTimeout(resolve, 0));

    assert.equal(app.setupOcrButtonLabel(), 'Turn on');
    assert.equal(app.setupOcrFooterNote(), 'PP-OCRv6');
    // A language RapidOCR doesn't ship makes it a download, of that language alone.
    app.toggleOcrLanguage({ pack: 'korean' });
    assert.equal(app.setupOcrButtonLabel(), 'Download');
    assert.equal(app.setupOcrFooterNote(), 'PP-OCRv6 · 14 MB');
    app.toggleOcrLanguage({ pack: 'korean' });

    await app.startSetupOcr();
    clearTimeout(app.ocrTimer);
    assert.equal(duringRequest, 'Turning on…');
    assert.equal(app.setupOcrButtonLabel(), 'Turning on…');
    assert.equal(app.setupExtraState('ocr'), 'Turning on…');

    // With Korean after it, the copied model adds nothing to the total.
    ocr = { ...ocr, download: { ...running, key: 'model:tiny-small', keys: ['model:tiny-small', 'korean'] } };
    await app.refreshOcr();
    clearTimeout(app.ocrTimer);
    assert.equal(app.setupOcrButtonLabel(), 'Downloading 0.0/13.5 MB');

    ocr = { ...ocr, download: { ...running, key: 'model:tiny-small', keys: ['model:tiny-small'], running: false, error: 'No space left' } };
    await app.refreshOcr();
    assert.equal(app.setupExtraState('ocr'), 'Couldn’t turn on');
    app.ocrSetupPacks = ['korean'];
    assert.equal(app.setupExtraState('ocr'), 'Download failed');

    app.ocrSetupPacks = [];
    ocr = { ...ocr, model: { ...model, downloaded: true }, download: null };
    await app.refreshOcr();
    assert.equal(app.setupOcrButtonLabel(), 'Turning on…', 'it never offers to turn on what just was');

    // Settings shows a bar only for a size that downloads.
    const switching = key => ({ ...ocr, download: { ...running, key, keys: [key], setup: false } });
    app.ocr = switching('model:tiny-small');
    assert.equal(app.ocrModelCopying(), true);
    app.ocr = switching('model:medium-small');
    assert.equal(app.ocrModelCopying(), false);
    app.ocr = { ...app.ocr, download: null };
    assert.equal(app.ocrModelCopying(), false);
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
        const done = url.match(/^\/api\/setup\/addons\/(.+)\/done$/);
        if (done) {
            addons = [...addons, done[1]];
            return reply({ addons });
        }
        throw new Error(`unexpected ${url}`);
    };
    let addons = [];
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.setupData = { completed: true, required: false, extras_pending: false, addons: [] };
    app.showSetupExtras();
    await app.loadSetupExtras();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(app.showSetupModal, true);
    assert.equal(app.setupStepsVisible, false);
    assert.equal(app.setupWelcomeVisible, false);
    assert.deepEqual(['ocr', 'agent-search', 'agent-tagging'].map(key => app.setupExtraState(key)), ['', '', '']);

    // OCR: one page of languages, ticked from the archive's; Continue downloads them with the model.
    app.openSetupExtra('ocr');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(app.setupExtra, 'ocr');
    assert.equal(app.setupOcrChoosing(), true);
    assert.deepEqual([...app.ocrSetupPacks], ['korean']);
    assert.equal(app.ocrSetupMegabytes(), 36);  // 22 + 13.5, rounded
    assert.equal(app.setupOcrFooterNote(), 'PP-OCRv6 · 36 MB');
    assert.equal(app.setupOcrButtonLabel(), 'Download');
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
    app.openSetupExtra('agent-search');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(app.mcpPassword('search'), 'tn_app_secret');
    assert.match(app.mcpSetupPrompt('search'), /The app password is tn_app_secret\./);
    assert.match(app.mcpSnippets('search').find(snippet => snippet.key === 'claude').text,
        / tweetnook-archive http:\/\/localhost\/mcp\/archive .*Bearer tn_app_secret/);
    assert.equal(app.setupExtraBackLabel(), 'Back');
    app.closeSetupExtra();
    assert.equal(app.setupExtraState('agent-search'), '', 'opening it is not setting it up');
    const before = app.accessData;
    app.accessData = { ...before, mcp: { ...before.mcp, archive: { ...before.mcp.archive, connected: { client: 'codex 1.0' } } } };
    assert.equal(app.setupExtraState('agent-search'), 'Set up', 'an agent getting through is');
    assert.equal(app.setupExtraState('agent-tagging'), '');
    app.accessData = before;
    app.openSetupExtra('agent-search');
    await app.finishSetupAgent();
    assert.equal(app.setupExtra, '', 'Done returns to the list');
    assert.equal(app.setupExtraState('agent-search'), 'Set up');
    assert.equal(app.setupExtraState('agent-tagging'), '', 'each agent is set up on its own');

    // Agent tagging: two explainer pages, then the tagging server's connection, with the
    // read-and-edit app password. Back steps through the pages in reverse.
    app.openSetupExtra('agent-tagging');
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
    assert.deepEqual([app.setupExtra, ...page(), app.setupDirection], ['agent-tagging', 'quirks', true, 'back']);
    app.nextSetupTagging();
    assert.equal(app.setupMcpPage(), 'tagging');
    assert.equal(app.mcpPassword('tagging'), 'tn_editor_secret');
    assert.equal(app.mcpPassword('search'), 'tn_app_secret', 'opening it again keeps the first one');
    assert.match(app.mcpSnippets('tagging').find(snippet => snippet.key === 'claude').text,
        / tweetnook-tagging http:\/\/localhost\/mcp\/tagging .*Bearer tn_editor_secret/);
    await app.finishSetupAgent();
    assert.equal(app.setupExtraState('agent-tagging'), 'Set up');
    assert.deepEqual(requests.filter(request => request.includes('/api/access/app-password')), [
        'POST /api/access/app-password?read_only=true',
        'POST /api/access/app-password?read_only=true',
        'POST /api/access/app-password?read_only=false',
    ], 'only opening a page touches the passwords');
    app.openSetupExtra('agent-tagging');
    assert.deepEqual(page(), ['intro', true], 'opening it again starts at the first explainer');
    app.backFromSetupExtra();
    assert.equal(app.setupExtra, '', 'Back from the explainer returns to the list');

    // Escape inside an extra goes back to the list rather than closing Setup.
    app.openSetupExtra('agent-search');
    app.closeSetup();
    assert.equal(app.setupExtra, '');
    assert.equal(app.showSetupModal, true);
    assert.equal(app.setupExtrasVisible, true);

    await app.continueFromExtras();
    assert.equal(app.setupExtrasVisible, false);
    assert.equal(app.setupCompletionVisible, true);
    assert.equal(app.ocrVisible(), false, 'OCR stops polling once Setup moves on');
    assert.ok(requests.includes('POST /api/ocr/setup'));
    assert.deepEqual(requests.filter(request => request.includes('/addons/')),
        ['POST /api/setup/addons/agent-search/done', 'POST /api/setup/addons/agent-tagging/done']);
});

// Settings > Add-ons opening one extra on its own, as the dialog does once it's shown.
function addonSetup(key, fetch) {
    const context = browserContext();
    const requests = [];
    context.fetch = async (url, options = {}) => {
        requests.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
        const [status, body] = await fetch(url, options) || [200, {}];
        return { ok: status < 400, status, json: async () => body };
    };
    const { tweetApp } = loadScripts(context, appScriptsWith('settings.js'), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    Object.assign(app, { setupData: { completed: true, required: false, extras_pending: false, addons: [] }, showSettingsModal: true, settingsTab: 'addons', nookAddon: '' });
    app.openAddonSetup(key);
    app.openSetupExtra(app.setupAddon);
    const at = () => [app.showSetupModal, app.setupExtra, app.nookAddon];
    return { app, requests, at };
}

test('an add-on\'s setup closes back to Settings, and finishing it opens the add-on\'s page', async () => {
    const { app, requests, at } = addonSetup('agent-tagging', url => {
        if (url.endsWith('/done')) return [200, { addons: ['agent-tagging'] }];
        return url.startsWith('/api/access') ? [200, { password_set: true, app_password: 'tn_editor_secret', mcp: MCP }] : null;
    });
    assert.deepEqual(at(), [true, 'agent-tagging', '']);
    // The dialog's close button leaves, so Back only steps through its pages.
    assert.equal(app.setupExtraBackLabel(), '');
    app.nextSetupTagging();
    assert.equal(app.setupExtraBackLabel(), 'Back');
    app.closeSetup();
    assert.deepEqual(at(), [false, '', ''], 'closing it leaves the list as it was');
    assert.equal(app.showSettingsModal, true);
    assert.ok(!requests.some(request => request.url.endsWith('/done')));

    app.openAddonSetup('agent-tagging');
    app.openSetupExtra(app.setupAddon);
    assert.equal(app.setupTaggingStep, 'intro', 'it starts over');
    // Done is on the page after the two explainers.
    app.nextSetupTagging();
    app.nextSetupTagging();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(app.setupTaggingExplainer(), false);
    assert.equal(app.mcpPassword('tagging'), 'tn_editor_secret');
    await app.finishSetupAgent();
    assert.deepEqual(at(), [false, '', 'agent-tagging']);
    assert.deepEqual([...app.setupData.addons], ['agent-tagging']);
    assert.deepEqual(requests.filter(request => request.url.endsWith('/done')),
        [{ url: '/api/setup/addons/agent-tagging/done', method: 'POST', body: null }]);

    // Setup opened the ordinary way afterwards is its own again.
    app.openSetup();
    assert.equal(app.setupAddon, '');
});

// An install that finished Setup before add-ons existed, opening the page after updating.
function updatedInstall({ saved = true, ...setup } = {}) {
    const context = browserContext();
    const requests = [];
    const data = { completed: true, required: false, extras_pending: false, introduce_addons: true, addons: [],
        automated_tagging: { active: false }, auth: { verified: true, values: {} }, archive: { ready: true }, ...setup };
    context.fetch = async (url, options = {}) => {
        requests.push(`${options.method || 'GET'} ${url}`);
        if (url === '/api/setup/extras/done') {
            if (!saved) return { ok: false, status: 503, json: async () => ({}) };
            data.introduce_addons = false;
        }
        return { ok: true, json: async () => JSON.parse(JSON.stringify(data)) };
    };
    const screen = { width: 1280, pointer: 'fine' };
    context.window.matchMedia = query => ({ matches: [...query.matchAll(/\(([\w-]+): (\w+)\)/g)].every(([, name, value]) => (
        name === 'min-width' ? screen.width >= parseInt(value, 10) : name === 'pointer' && screen.pointer === value)) });
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = withSetupDialog(context, immediateComponent(tweetApp()));
    app.archiveResourcesLoaded = true;
    const dismissals = () => requests.filter(request => request === 'POST /api/setup/extras/done').length;
    return { app, data, dismissals, screen };
}

test('an updated install is shown the add-ons once, in a popup that any close dismisses', async () => {
    const { app, dismissals } = updatedInstall();
    await app.fetchSetup();
    assert.equal(app.showSetupModal, true);
    assert.equal(app.setupUpdate, true);
    assert.equal(app.setupExtrasVisible, true);
    assert.equal(app.setupStepsVisible, false, 'the walkthrough does not start again');
    assert.equal(app.setupExtrasLocked(), false, 'it can be closed');

    // Escape in an add-on's setup goes back to the popup, which is still not dismissed.
    app.openSetupExtra('agent-search');
    app.closeSetup();
    assert.equal(app.setupExtra, '');
    assert.equal(app.showSetupModal, true);
    assert.equal(dismissals(), 0);

    app.closeSetup();
    assert.equal(app.showSetupModal, false);
    assert.equal(app.setupUpdate, false);
    assert.equal(app.setupCompletionVisible, false, 'it does not lead to the completion page');
    assert.equal(dismissals(), 1);
    await app.fetchSetup();
    assert.equal(app.showSetupModal, false);

    // Setup opened later is the ordinary one.
    app.rerunSetup();
    assert.equal(app.setupUpdate, false);
    assert.equal(app.setupStepsVisible, true);
});

test('a dismissal the server could not save keeps the popup closed for this visit', async () => {
    const { app, data, dismissals } = updatedInstall({ saved: false });
    await app.fetchSetup();
    app.closeSetup();
    await app.fetchSetup();
    assert.equal(data.introduce_addons, true);
    assert.equal(dismissals(), 1);
    assert.equal(app.showSetupModal, false);
});

test('the update popup waits for an archive that is still opening', async () => {
    const { app, data } = updatedInstall({ archive: { ready: false } });
    await app.fetchSetup();
    assert.equal(app.showSetupModal, false);
    data.archive.ready = true;
    await app.fetchSetup();
    assert.equal(app.setupUpdate, true);
});

test('the update popup leaves phones, tablets and open Settings alone, and still opens on a desktop', async () => {
    const { app, dismissals, screen } = updatedInstall();
    // Sideways, a phone is as wide as a small window, so its touch screen counts too.
    for (const device of [{ width: 390, pointer: 'coarse' }, { width: 844, pointer: 'coarse' }, { width: 600, pointer: 'fine' }]) {
        Object.assign(screen, device);
        await app.fetchSetup();
        assert.equal(app.showSetupModal, false, JSON.stringify(device));
    }
    assert.equal(dismissals(), 0, 'it is still unseen');
    Object.assign(screen, { width: 1280, pointer: 'fine' });
    app.showSettingsModal = true;
    await app.fetchSetup();
    assert.equal(app.showSettingsModal, true);
    assert.equal(app.showSetupModal, false);
    app.showSettingsModal = false;
    await app.fetchSetup();
    assert.equal(app.setupUpdate, true);
});

test('the update popup tells someone tagging with Gemini to switch, until agent tagging is set up', async () => {
    const using = updatedInstall({ automated_tagging: { active: true } });
    await using.app.fetchSetup();
    assert.equal(using.app.setupTaggingRetired(), true);
    using.app.setupData = { ...using.app.setupData, addons: ['agent-tagging'] };
    assert.equal(using.app.setupTaggingRetired(), false);

    const other = updatedInstall();
    await other.app.fetchSetup();
    assert.equal(other.app.setupTaggingRetired(), false);

    // The walkthrough's own extras page never shows it.
    const walkthrough = updatedInstall({ introduce_addons: false, extras_pending: true, automated_tagging: { active: true } });
    await walkthrough.app.fetchSetup();
    assert.equal(walkthrough.app.setupExtrasVisible, true);
    assert.equal(walkthrough.app.setupTaggingRetired(), false);
});

test('Done that can\'t be saved says so and stays, and one closed meanwhile stays closed', async () => {
    const failed = addonSetup('agent-search', url => (url.endsWith('/done')
        ? [503, { detail: { code: 'unavailable', message: 'Setup could not be saved.' } }] : null));
    await failed.app.finishSetupAgent();
    assert.equal(failed.app.setupError, 'Setup could not be saved.');
    assert.deepEqual(failed.at(), [true, 'agent-search', '']);

    const { app, at } = addonSetup('agent-search', url => (url.endsWith('/done') ? [200, { addons: ['agent-search'] }] : null));
    const saving = app.finishSetupAgent();
    app.closeSetup();
    await saving;
    assert.deepEqual(at(), [false, '', ''], 'its page does not open by itself');
    assert.deepEqual([...app.setupData.addons], ['agent-search'], 'but it is set up');
});

test('setting up agent tagging shows that it turned Gemini off, and a failed save leaves it on', async () => {
    const values = { enabled: true, api_key: '********' };
    let saved = false;
    const { app, requests, at } = addonSetup('agent-tagging', url => {
        if (url === '/api/automated-tagging') return [200, { installed: true, values: { ...values } }];
        if (!url.endsWith('/done')) return null;
        if (!saved) return [503, { detail: 'Setup could not be saved.' }];
        values.enabled = false;
        return [200, { addons: ['agent-tagging'], automated_tagging: { active: false } }];
    });
    app.setupData = { ...app.setupData, automated_tagging: { active: true } };
    await app.fetchAutomatedTagging();
    await app.finishSetupAgent();
    assert.deepEqual(at(), [true, 'agent-tagging', ''], 'the page stays to try again');
    assert.equal(app.setupData.automated_tagging.active, true);

    saved = true;
    await app.finishSetupAgent();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(at(), [false, '', 'agent-tagging']);
    assert.equal(app.setupData.automated_tagging.active, false);
    assert.equal(app.automatedTaggingOriginal.enabled, false);
    assert.equal(app.automatedTagging.enabled, false, 'its page shows the switch off');
    assert.ok(!requests.some(request => request.method === 'PUT'), 'the server turned it off');
});

test('automated tagging\'s setup turns it on with a Gemini key, and keeps a refused key to correct', async () => {
    let refuse = true;
    const values = { enabled: false, api_key: '' };
    const { app, requests, at } = addonSetup('automated-tagging', (url, options) => {
        if (url !== '/api/automated-tagging') return null;
        if (options.method !== 'PUT') return [200, { installed: true, values: { ...values } }];
        if (refuse) return [422, { detail: { code: 'invalid', message: 'That key was refused.' } }];
        Object.assign(values, JSON.parse(options.body).values, { api_key: '********' });
        return [200, { installed: true, values: { ...values } }];
    });
    const puts = () => requests.filter(request => request.method === 'PUT');
    await app.finishSetupGemini();
    assert.equal(puts().length, 0, 'there is no key to save yet');
    app.setupGeminiKey = ' made-up-key ';
    await app.finishSetupGemini();
    assert.equal(app.setupGeminiError, 'That key was refused.');
    assert.equal(app.setupGeminiKey, ' made-up-key ', 'the key stays to be corrected');
    assert.deepEqual(at(), [true, 'automated-tagging', '']);

    refuse = false;
    await app.finishSetupGemini();
    assert.deepEqual(puts().at(-1).body, { values: { enabled: true, api_key: 'made-up-key' } });
    assert.deepEqual({ ...app.automatedTaggingOriginal }, { enabled: true, api_key: '********' }, 'the add-on now shows as on');
    assert.equal(app.setupGeminiKey, '', 'the page does not keep it');
    assert.deepEqual(at(), [false, '', 'automated-tagging']);
});

run();
