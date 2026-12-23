'use strict';

const assert = require('node:assert/strict');
const { browserContext, loadScripts, test, run } = require('./web_harness.cjs');

function agentPage(responses, requests) {
    const context = browserContext();
    context.fetch = async (url, options = {}) => {
        requests.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
        const [status, body] = responses.shift();
        return { ok: status < 400, status, json: async () => body };
    };
    const { nookAgentTagging } = loadScripts(
        context, ['core/http.js', 'features/agent-tagging.js'], '({nookAgentTagging})');
    // The page's connection is mcp-setup.js's (test_web_mcp_setup.cjs).
    return { ...nookAgentTagging(), loadMcpAccess: async () => {} };
}

// The scripts run in their own context, so compare their objects by value.
const plain = value => JSON.parse(JSON.stringify(value));

const STATUS = { tagged: 30, left: 10, claimed: 0, audited: 4, new_tags_since_cleanup: 120 };
const CLEANUP = {
    id: 3,
    created_at: 1_765_000_000,
    client: 'claude-code 2.1',
    state: 'applied',
    undoable: true,
    changes: [
        { number: 1, action: 'merge', tag: 'persona5', into: 'Persona 5', why: 'spelling', posts: 2, undone: false },
        { number: 4, action: 'drop', tag: 'Funny', into: '', why: 'a mood word', posts: 1, undone: false },
    ],
};
const undone = (...numbers) => {
    const changes = CLEANUP.changes.map(change => ({ ...change, undone: numbers.includes(change.number) }));
    const left = changes.some(change => !change.undone);
    return { ...CLEANUP, changes, undoable: left, state: left ? 'applied' : 'undone' };
};

test('the row and progress say where a run stands', async () => {
    const requests = [];
    const page = agentPage([[200, STATUS], [200, { cleanups: [CLEANUP, { ...CLEANUP, id: 2 }] }]], requests);
    assert.deepEqual(plain(page.agentState()), { kind: 'loading', label: 'Loading…' });
    await page.refreshAgent();

    assert.deepEqual(requests.map(request => request.url), ['/api/agent-tagging/status', '/api/agent-tagging/cleanups']);
    assert.deepEqual(plain(page.agentState()), { kind: 'ready', label: '30 tagged' });
    assert.equal(page.agentSummary(), '30 of 40 posts tagged');
    assert.equal(page.agentPercent(), 75);
    assert.equal(page.agentDetail(), '4 audited · 120 new tags since the last cleanup');
    assert.deepEqual(plain(page.agentCleanups.map(cleanup => cleanup.id)), [3, 2]);

    page.agent = { ...STATUS, claimed: 5 };
    assert.deepEqual(plain(page.agentState()), { kind: 'running', label: 'Tagging' });
    page.agent = { ...STATUS, tagged: 0 };
    assert.deepEqual(plain(page.agentState()), { kind: 'off', label: 'Not connected' });
});

test('a cleanup and its changes read as what they did', () => {
    const page = agentPage([], []);
    const day = new Date(CLEANUP.created_at * 1000).toLocaleDateString();
    assert.equal(page.agentCleanupHeading(CLEANUP), `Cleaned by claude-code 2.1 on ${day}: 2 changes`);
    assert.equal(page.agentCleanupHeading({ ...CLEANUP, client: '', changes: [CLEANUP.changes[0]] }), `Cleaned on ${day}: 1 change`);
    assert.equal(page.agentChangeText(CLEANUP.changes[0]), 'Merge persona5 → Persona 5 (2 posts)');
    assert.equal(page.agentChangeText(CLEANUP.changes[1]), 'Drop Funny (1 post)');
    assert.equal(page.agentChangeText({ ...CLEANUP.changes[1], posts: null }), 'Drop Funny');
});

test('undoing one change, then the rest, shows how the cleanup stands', async () => {
    const requests = [];
    const page = agentPage([[200, undone(4)], [200, undone(1, 4)]], requests);
    page.agentCleanups = [{ ...CLEANUP, id: 5 }, CLEANUP];
    assert.equal(page.agentCanUndoAll(CLEANUP), true);

    const saving = page.undoAgentCleanup(CLEANUP, 4);
    assert.equal(page.agentUndoBusy, page.agentUndoKey(CLEANUP, 4));
    await page.undoAgentCleanup(CLEANUP);  // a second click while the first saves does nothing
    await saving;

    assert.deepEqual(plain(requests), [{ url: '/api/agent-tagging/cleanups/3/undo', method: 'POST', body: { number: 4 } }]);
    assert.deepEqual(plain(page.agentCleanups.map(cleanup => cleanup.changes.map(change => change.undone))), [[false, false], [false, true]]);
    // The one change left has its own button.
    assert.equal(page.agentCanUndoAll(page.agentCleanups[1]), false);
    assert.equal(page.agentUndoBusy, '');

    await page.undoAgentCleanup(page.agentCleanups[1]);
    assert.deepEqual(plain(requests[1].body), {});
    assert.equal(page.agentCleanups[1].state, 'undone');
    assert.equal(page.agentCanUndoAll(page.agentCleanups[1]), false);
    assert.equal(page.agentUndoError, '');
});

test('a refused undo is shown beside how the cleanup stands now', async () => {
    const page = agentPage([
        [409, { detail: { code: 'conflict', message: 'Nothing left to undo: it may have been undone already.' } }],
        [200, STATUS],
        [200, { cleanups: [undone(1, 4)] }],
    ], []);
    page.agentCleanups = [CLEANUP];

    await page.undoAgentCleanup(CLEANUP, 1);

    assert.equal(page.agentUndoError, 'Nothing left to undo: it may have been undone already.');
    assert.equal(page.agentCleanups[0].undoable, false);
    assert.equal(page.agentUndoBusy, '');
});

const PREFS = { instructions: 'Tag recipes by cuisine.', default_rules: 'Built-in rules' };
const PREFS_URL = '/api/agent-tagging/preferences';

test('preferences load with the built-in rules only on their own page', async () => {
    const requests = [];
    const page = agentPage([[200, STATUS], [200, { cleanups: [] }]], requests);
    await page.refreshAgent();
    assert.ok(!requests.some(request => request.url === PREFS_URL));

    const opened = agentPage([[200, PREFS], [200, STATUS], [200, { cleanups: [] }]], requests);
    opened.nookAddon = 'agent-tagging';
    await opened.refreshAgent();
    assert.equal(requests.filter(request => request.url === PREFS_URL).length, 1);
    assert.deepEqual(plain(opened.agentPrefs), { instructions: 'Tag recipes by cuisine.', rules: 'Built-in rules' });
    assert.equal(opened.agentPrefsDraft, 'Tag recipes by cuisine.');
    assert.equal(opened.agentPrefsDirty(), false);
});

test('editing, saving and clearing preferences', async () => {
    const requests = [];
    const page = agentPage([
        [200, { ...PREFS, instructions: null }],
        [200, { instructions: 'Use F1.' }],
        [200, { instructions: null }],
    ], requests);
    await page.loadAgentPreferences();
    assert.equal(page.agentPrefsDraft, '');
    await page.saveAgentPreferences();
    assert.equal(requests.length, 1, 'nothing changed, so nothing is sent');

    page.agentPrefsDraft = '  Use F1.\n';
    assert.equal(page.agentPrefsState(), 'Unsaved changes');
    await page.saveAgentPreferences();
    assert.deepEqual(requests[1], { url: PREFS_URL, method: 'PUT', body: { instructions: 'Use F1.' } });
    assert.equal(page.agentPrefsDraft, 'Use F1.');
    assert.equal(page.agentPrefsState(), 'Saved');
    assert.equal(page.agentPrefs.rules, 'Built-in rules');

    // Clearing only empties the box, so it can be taken back until it is saved.
    page.clearAgentPreferences();
    assert.equal(page.agentPrefsDirty(), true);
    page.resetAgentPreferences();
    assert.equal(page.agentPrefsDraft, 'Use F1.');
    page.clearAgentPreferences();
    await page.saveAgentPreferences();
    assert.deepEqual(requests[2].body, { instructions: null });
    assert.equal(page.agentPrefs.instructions, '');
});

test('the built-in rules are shown without the line breaks they are sent with', async () => {
    const page = agentPage([[200, { instructions: null, default_rules: 'One long\nparagraph.\n\nTag\n- An item\n  that goes on.\n- Another.\n' }]], []);
    await page.loadAgentPreferences();
    assert.equal(page.agentPrefs.rules, 'One long paragraph.\n\nTag\n- An item that goes on.\n- Another.');
});

test('an unsaved edit survives a reload and a refused save', async () => {
    const page = agentPage([
        [200, PREFS],
        [200, { ...PREFS, instructions: 'Saved by an agent.' }],
        [422, { detail: { code: 'invalid', message: 'Too long' } }],
    ], []);
    await page.loadAgentPreferences();
    page.agentPrefsDraft = 'My edit';
    await page.loadAgentPreferences();
    assert.equal(page.agentPrefsDraft, 'My edit');
    assert.equal(page.agentPrefs.instructions, 'Saved by an agent.');

    await page.saveAgentPreferences();
    assert.equal(page.agentPrefsError, 'Too long');
    assert.equal(page.agentPrefsDraft, 'My edit');
    assert.equal(page.agentPrefsBusy, false);
    assert.equal(page.agentPrefs.instructions, 'Saved by an agent.');
});

run();
