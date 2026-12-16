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

run();
