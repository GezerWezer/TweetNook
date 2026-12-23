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

const STATUS = { tagged: 30, left: 10, claimed: 0, audited: 4, new_tags_since_cleanup: 120, pending_plan: true };
const PLAN = {
    id: 3,
    created_at: 1_765_000_000,
    client: 'claude-code 2.1',
    state: 'pending',
    changes: [
        { action: 'merge', tag: 'persona5', into: 'Persona 5', why: 'spelling', posts: 2 },
        { action: 'drop', tag: 'Funny', into: '', why: 'a mood word', posts: 1 },
    ],
};

test('the row and progress say where a run stands', async () => {
    const page = agentPage([[200, STATUS], [200, { plans: [PLAN, { ...PLAN, id: 2, state: 'applied' }] }]], []);
    assert.deepEqual(plain(page.agentState()), { kind: 'loading', label: 'Loading…' });
    await page.refreshAgent();

    assert.deepEqual(plain(page.agentState()), { kind: 'setup', label: 'Plan to review' });
    assert.equal(page.agentSummary(), '30 of 40 posts tagged');
    assert.equal(page.agentPercent(), 75);
    assert.equal(page.agentDetail(), '4 audited · 120 new tags since the last cleanup');
    assert.deepEqual(plain(page.agentPlans.map(plan => plan.id)), [3]);

    page.agent = { ...STATUS, pending_plan: false, claimed: 5 };
    assert.deepEqual(plain(page.agentState()), { kind: 'running', label: 'Tagging' });
    page.agent = { ...STATUS, pending_plan: false, tagged: 0 };
    assert.deepEqual(plain(page.agentState()), { kind: 'off', label: 'Not connected' });
});

test('changes read as what they do', () => {
    const page = agentPage([], []);
    assert.equal(page.agentChangeText(PLAN.changes[0]), 'Merge persona5 → Persona 5 (2 posts)');
    assert.equal(page.agentChangeText(PLAN.changes[1]), 'Drop Funny (1 post)');
});

test('applying sends the changes the owner unticked as skipped', async () => {
    const requests = [];
    const page = agentPage([
        [200, { outcome: ['1. skipped by the owner', '2. dropped Funny'] }],
        [200, { ...STATUS, pending_plan: false }],
        [200, { plans: [] }],
    ], requests);
    page.agentToggle(PLAN, 1, false);
    assert.equal(page.agentIncluded(PLAN, 1), false);
    assert.equal(page.agentApplyCount(PLAN), 1);

    await page.decideAgentPlan(PLAN, 'apply');

    assert.deepEqual(requests[0], { url: '/api/agent-tagging/cleanup-plans/3/apply', method: 'POST', body: { skip: [1] } });
    assert.deepEqual(plain(page.agentOutcome), { plan: 3, lines: ['1. skipped by the owner', '2. dropped Funny'] });
    assert.deepEqual(plain(page.agentSkipped), {});
    assert.equal(page.agentError, '');
});

test('a refused decision is shown and leaves the plan in place', async () => {
    const page = agentPage([
        [409, { detail: { code: 'conflict', message: 'the plan is already applied' } }],
        [200, STATUS],
        [200, { plans: [PLAN] }],
    ], []);

    await page.decideAgentPlan(PLAN, 'dismiss');

    assert.equal(page.agentError, 'the plan is already applied');
    assert.equal(page.agentOutcome, null);
    assert.deepEqual(plain(page.agentPlans.map(plan => plan.id)), [3]);
});

const PREFS = { instructions: 'Tag recipes by cuisine.', default_rules: 'Built-in rules' };
const PREFS_URL = '/api/agent-tagging/preferences';

test('preferences load with the built-in rules only on their own page', async () => {
    const requests = [];
    const page = agentPage([[200, STATUS], [200, { plans: [] }]], requests);
    await page.refreshAgent();
    assert.ok(!requests.some(request => request.url === PREFS_URL));

    const opened = agentPage([[200, PREFS], [200, STATUS], [200, { plans: [] }]], requests);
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
