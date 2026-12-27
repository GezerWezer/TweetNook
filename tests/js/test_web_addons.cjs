'use strict';

// Settings > Add-ons' list (features/addons.js): each row's state, and whether it opens the
// add-on's setup or its page. The setups themselves are in test_web_setup_extras.cjs.

const assert = require('node:assert/strict');
const { pageHtml } = require('./page_scripts.cjs');
const { browserContext, immediateComponent, loadScripts, parseFakeHTML, test, run } = require('./web_harness.cjs');

const plain = value => JSON.parse(JSON.stringify(value));
const OCR = { model: { downloaded: false, detector: 'tiny' }, detectors: [], packs: [], download: null, coverage: {} };
const AGENT = { tagged: 0, left: 10, claimed: 0 };
const KEYS = ['ocr', 'automated-tagging', 'agent-search', 'agent-tagging'];

// The page over the app's fields it reads; `state` is what the server has answered so far.
function addonsPage(state = {}) {
    const context = browserContext();
    const { nookAddonsPage } = loadScripts(context,
        ['core/http.js', 'features/agent-tagging.js', 'features/addons.js'], '({nookAddonsPage})');
    const page = immediateComponent(nookAddonsPage());
    const opened = [];
    Object.assign(page, {
        showSettingsModal: true, showSetupModal: false, settingsTab: 'addons', nookAddon: '', nookAddonRequested: '', activity: null,
        setupData: null, automatedTaggingInstalled: false, automatedTaggingOriginal: null,
        openAddonSetup: key => opened.push(key), fetchAutomatedTagging: async () => {}, fetchSetup: async () => {},
        // The connections are mcp-setup.js's; `connected` names the servers an agent has reached.
        accessData: null, accessError: '', connected: [], loadMcpAccess: async () => {},
        mcpConnected(server) { return this.accessData && this.connected.includes(server) ? { client: 'codex 1.0' } : null; },
        ...state,
    });
    return { page, opened, context };
}

const NOTHING_SET_UP = {
    ocr: OCR, agent: AGENT, setupData: { addons: [] }, accessData: {},
    automatedTaggingInstalled: true, automatedTaggingOriginal: { enabled: false, api_key: '' },
};
const ALL_SET_UP = {
    ocr: { ...OCR, model: { downloaded: true, detector: 'tiny' } }, agent: AGENT,
    setupData: { addons: ['agent-search', 'agent-tagging'] }, accessData: {},
    automatedTaggingInstalled: true, automatedTaggingOriginal: { enabled: true, api_key: '********' },
};

test('the four add-ons are listed, each with its state', () => {
    const rows = [...pageHtml().matchAll(/data-addon="([^"]+)"[^>]* @click="open\('([^']+)'\)"/g)];
    assert.deepEqual(rows.map(row => row[1]), KEYS);
    assert.deepEqual(rows.map(row => row[2]), KEYS);
    // Each row shows its own state.
    const list = parseFakeHTML(pageHtml()).flatMap(node => node.querySelectorAll?.('button[data-addon]') || []);
    assert.deepEqual(list.map(row => row.dataset.addon), KEYS);
    for (const row of list) {
        const bound = row.querySelectorAll('[x-text]').map(element => element.getAttribute('x-text'));
        assert.deepEqual(bound, [`addonState('${row.dataset.addon}').label`]);
    }

    const labels = state => { const { page } = addonsPage(state); return KEYS.map(key => page.addonState(key).label); };
    assert.deepEqual(labels({}), ['Loading…', 'Loading…', 'Loading…', 'Loading…']);
    assert.deepEqual(labels(NOTHING_SET_UP), ['Not set up', 'Not set up', 'Not set up', 'Not set up']);
    assert.deepEqual(labels(ALL_SET_UP), ['Set up', 'On', 'Set up', 'Set up']);
    assert.deepEqual(labels({ ...ALL_SET_UP, connected: ['search', 'tagging'] }), ['Set up', 'On', 'Connected', 'Connected']);
});

test('work under way shows on its row', () => {
    const { page } = addonsPage(ALL_SET_UP);
    page.activity = { command: 'tweetnook ocr run' };
    assert.deepEqual(plain(page.addonState('ocr')), { kind: 'running', label: 'Reading' });
    page.activity = null;
    page.ocr = { ...OCR, download: { running: true, setup: true, key: 'model' } };
    assert.deepEqual(plain(page.addonState('ocr')), { kind: 'running', label: 'Setting up' });
    page.agent = { ...AGENT, claimed: 5 };
    assert.deepEqual(plain(page.addonState('agent-tagging')), { kind: 'running', label: 'Tagging' });
    page.automatedTaggingOriginal = { enabled: false, api_key: '********' };
    assert.equal(page.addonState('automated-tagging').label, 'Off', 'turned off is still set up');
});

test('an add-on opens its setup until that is done, then its page', async () => {
    const before = addonsPage(NOTHING_SET_UP);
    for (const key of KEYS) await before.page.open(key);
    assert.deepEqual(before.opened, KEYS);
    assert.equal(before.page.nookAddon, '', 'the list stays under the setup');

    const after = addonsPage(ALL_SET_UP);
    for (const key of KEYS) {
        await after.page.open(key);
        assert.equal(after.page.nookAddon, key);
    }
    assert.deepEqual(after.opened, []);
});

test('what counts as set up is what each add-on needs to work', () => {
    const setUp = (key, state) => addonsPage({ ...NOTHING_SET_UP, ...state }).page.setUp(key);
    const downloaded = { downloaded: true, detector: 'tiny' };
    assert.equal(setUp('ocr', { ocr: { ...OCR, model: downloaded } }), true);
    assert.equal(setUp('ocr', { ocr: { ...OCR, model: downloaded, download: { running: true, setup: true } } }), false,
        'the languages are still downloading');
    const key = { enabled: true, api_key: '********' };
    assert.equal(setUp('automated-tagging', { automatedTaggingOriginal: key }), true);
    // An agent connected before its setup was recorded has tagged, or is tagging.
    assert.equal(setUp('agent-tagging', { agent: { ...AGENT, tagged: 3 } }), true);
    assert.equal(setUp('agent-tagging', { agent: { ...AGENT, claimed: 3 } }), true);
    assert.equal(setUp('agent-tagging', { agent: { ...AGENT, gemini: { kept: 3, queued: 0 } } }), false,
        'Gemini tagging posts sets up no agent');
    assert.equal(setUp('agent-search', { agent: { ...AGENT, tagged: 3 } }), false, 'tagging says nothing about search');
    // One that got through is set up even if nobody pressed Done.
    assert.equal(setUp('agent-search', { connected: ['search'] }), true);
    assert.equal(setUp('agent-tagging', { connected: ['search'] }), false);
    assert.equal(setUp('agent-tagging', { connected: ['tagging'] }), true);
    // Until the connections are in, a row can't tell; without them, it goes by the rest.
    assert.equal(setUp('agent-search', { accessData: null }), null);
    assert.equal(setUp('agent-search', { accessData: null, accessError: 'Offline' }), false);
});

test('a row clicked before its state is in waits for it, and stays put if that fails', async () => {
    const { page, opened } = addonsPage();
    page.fetchSetup = async () => { page.setupData = { addons: ['agent-search'] }; };
    page.refreshAgent = async () => { page.agent = AGENT; };
    await page.open('agent-search');
    assert.equal(page.nookAddon, 'agent-search');
    assert.deepEqual(opened, []);

    const offline = addonsPage();
    offline.page.refreshOcr = async () => { offline.page.ocrError = 'Could not load OCR settings'; };
    await offline.page.open('ocr');
    assert.equal(offline.page.nookAddon, '');
    assert.deepEqual(offline.opened, []);
});

test('without its package, automated tagging opens nothing, even from an old link', async () => {
    const { page, opened } = addonsPage({ ...ALL_SET_UP, automatedTaggingInstalled: false });
    await page.open('automated-tagging');
    assert.equal(page.nookAddon, '');
    assert.deepEqual(opened, []);
});

test("OCR's page asks only for its models, and never counts the archive's languages", async () => {
    const requests = [];
    const { page, context } = addonsPage(ALL_SET_UP);
    context.fetch = async url => { requests.push(url); return { ok: true, json: async () => ALL_SET_UP.ocr }; };
    await page.refreshOcr();
    page.nookAddon = 'ocr';
    await page.refreshOcr();
    assert.deepEqual(requests, ['/api/ocr', '/api/ocr']);
});

test('a link from elsewhere opens an add-on the way its row does, once', async () => {
    const { page, opened } = addonsPage({ ...NOTHING_SET_UP, nookAddonRequested: 'agent-search' });
    const settle = () => new Promise(resolve => setImmediate(resolve));
    page.openRequested();
    await settle();
    assert.deepEqual(opened, ['agent-search']);
    assert.equal(page.nookAddonRequested, '');
    page.openRequested();
    await settle();
    assert.deepEqual(opened, ['agent-search']);
});

run();
