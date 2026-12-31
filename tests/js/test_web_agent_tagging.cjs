'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, browserContext, loadScripts, parseFakeHTML, test, run } = require('./web_harness.cjs');

const FRAGMENT = fs.readFileSync(path.join(ROOT, 'tweetnook/web/fragments/settings/agent-tagging.html'), 'utf8');
// Midday, so a test that says "today" doesn't cross midnight.
const NOW = new Date(2026, 11, 9, 12);

function agentPage(responses, requests) {
    const context = browserContext();
    context.Date = class extends Date {
        constructor(...args) { super(...(args.length ? args : [NOW.getTime()])); }
        static now() { return NOW.getTime(); }
    };
    // The clock's own wording is the header's (header.js).
    context.nookClock = () => '5:13 PM';
    context.fetch = async (url, options = {}) => {
        requests.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
        const [status, body] = await responses.shift();
        return { ok: status < 400, status, json: async () => body };
    };
    const { nookAgentTagging, nookFitText } = loadScripts(
        context, ['core/http.js', 'features/settings-page.js', 'features/mcp-setup.js', 'features/agent-tagging.js'], '({nookAgentTagging, nookFitText})');
    // The page's connection is mcp-setup.js's (test_web_mcp_setup.cjs).
    return { ...nookAgentTagging(), fitText: nookFitText, mcpConnected: () => null, $nextTick: callback => callback() };
}

// The scripts run in their own context, so compare their objects by value.
const plain = value => JSON.parse(JSON.stringify(value));

const PROGRESS = { tagged: 30, claimed: 0, gemini: { kept: 0, queued: 0 } };
const CLEANUP = {
    id: 3,
    created_at: 1_765_000_000,
    client: 'claude-code 2.1',
    state: 'applied',
    undoable: true,
    changes: [
        { number: 1, action: 'merge', tag: 'persona5', into: 'Persona 5', why: 'spelling', posts: 2, undone: false },
        { number: 4, action: 'drop', tag: 'Funny', into: '', why: 'a mood word', posts: 1, undone: false },
        { number: 5, action: 'merge', tag: 'Persona V', into: 'Persona 5', why: 'numeral', posts: 1, undone: false },
    ],
};
const undone = (...numbers) => {
    const changes = CLEANUP.changes.map(change => ({ ...change, undone: numbers.includes(change.number) }));
    const left = changes.some(change => !change.undone);
    return { ...CLEANUP, changes, undoable: left, state: left ? 'applied' : 'undone' };
};

test('the list row says whether an agent is connected or tagging', async () => {
    const requests = [];
    const page = agentPage([[200, PROGRESS], [200, { cleanups: [CLEANUP, { ...CLEANUP, id: 2 }] }]], requests);
    assert.deepEqual(plain(page.agentState()), { kind: '', label: 'Loading…' });
    await page.refreshAgent();

    assert.deepEqual(requests.map(request => request.url), ['/api/agent-tagging/progress', '/api/agent-tagging/cleanups']);
    assert.deepEqual(plain(page.agentState()), { kind: '', label: 'Set up' });
    assert.deepEqual(plain(page.agentCleanups.map(cleanup => cleanup.id)), [3, 2]);

    page.agent = { ...PROGRESS, claimed: 5 };
    assert.deepEqual(plain(page.agentState()), { kind: 'running', label: 'Tagging' });
    // An agent that got through is connected before it tags anything.
    page.agent = { ...PROGRESS, tagged: 0 };
    page.mcpConnected = key => (key === 'tagging' ? { client: 'claude-code 2.1' } : null);
    assert.deepEqual(plain(page.agentState()), { kind: '', label: 'Connected' });
});

test('the page has its connection, the tagging rules tabs and the cleanups, in that order', () => {
    const order = [
        `<template x-if="nookAddon === 'agent-tagging'">`,
        // Set up again, and the app password.
        '<!-- include settings/mcp-password.html -->',
        'x-show="agentGeminiPosts()"',
        '>Tagging rules</h3>',
        'id="nook-agent-tab-prefs"',
        'id="nook-agent-tab-rules"',
        'class="nook-pref-ghosts"',
        'id="nook-agent-panel-rules"',
        '>Cleanups</h3>',
    ].map(text => FRAGMENT.indexOf(text));
    assert.ok(order.every(position => position >= 0), String(order));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
});

test('the row for posts Gemini tagged shows while there are some, and says what Retag and Stop leave', async () => {
    const requests = [];
    const progress = gemini => ({ ...PROGRESS, gemini });
    const page = agentPage([
        [200, progress({ kept: 0, queued: 1240 })],
        [200, progress({ kept: 812, queued: 0 })],
        [503, { detail: { message: 'The archive is busy' } }],
    ], requests);
    assert.equal(page.agentGeminiPosts(), 0, 'nothing shows before the counts are in');
    page.agent = PROGRESS;
    assert.equal(page.agentGeminiPosts(), 0);

    page.agent = progress({ kept: 1240, queued: 0 });
    assert.equal(page.agentGeminiHelp(), '1,240 posts. Retagging replaces their tags, including any you corrected.');
    const retag = page.setAgentRetag(true);
    page.setAgentRetag(true);
    await retag;
    assert.deepEqual(plain(requests), [{ url: '/api/agent-tagging/gemini-posts', method: 'PUT', body: { queued: true } }],
        'a second click while it saves does nothing');
    assert.equal(page.agentGeminiHelp(), '1,240 left to retag. Ask your agent to tag your archive.');

    await page.setAgentRetag(false);
    assert.deepEqual(plain(requests[1].body), { queued: false });
    assert.equal(page.agentGeminiPosts(), 812);

    await page.setAgentRetag(true);
    assert.equal(page.agentRetagError, 'The archive is busy');
    assert.equal(page.agentGeminiPosts(), 812, 'a failed change leaves the row as it stands');
    assert.equal(page.agentRetagBusy, false);

    page.agent = progress({ kept: 1, queued: 0 });
    assert.equal(page.agentGeminiHelp(), '1 post. Retagging replaces its tags, including any you corrected.');
});

test('a closed cleanup says when it ran, who ran it and how much of it stands', () => {
    const page = agentPage([], []);
    const at = date => ({ ...CLEANUP, created_at: date.getTime() / 1000 });
    const yesterday = new Date(NOW);
    yesterday.setDate(yesterday.getDate() - 1);
    assert.equal(page.agentCleanupWhen(at(NOW)), 'Today, 5:13 PM');
    assert.equal(page.agentCleanupWhen(at(yesterday)), 'Yesterday, 5:13 PM');
    assert.match(page.agentCleanupWhen(at(new Date(2025, 11, 6, 12))), /\b6\b.*, 5:13 PM$/);

    assert.equal(page.agentCleanupSummary(CLEANUP), 'Claude Code tidied 3 tags');
    assert.equal(page.agentCleanupSummary({ ...CLEANUP, client: 'codex-mcp-client 0.4' }), 'Codex tidied 3 tags');
    assert.equal(page.agentCleanupSummary({ ...CLEANUP, client: '', changes: CLEANUP.changes.slice(0, 1) }), 'Tidied 1 tag');
    assert.equal(page.agentCleanupSummary(undone(4)), 'Claude Code tidied 3 tags · 1 undone');
    assert.equal(page.agentCleanupSummary(undone(1, 4, 5)), 'Claude Code tidied 3 tags · Undone');
});

test('tags that became the same one share a row, and a dropped tag has its own', () => {
    const page = agentPage([], []);
    const [merged, dropped, ...rest] = plain(page.agentRows(CLEANUP));
    assert.equal(rest.length, 0);
    assert.deepEqual(merged.tags.map(tag => [tag.name, tag.detail]),
        [['persona5', '2 posts · spelling'], ['Persona V', '1 post · numeral']]);
    assert.equal(merged.into, 'Persona 5');
    assert.equal(page.agentRowText(merged), 'persona5, Persona V to Persona 5');
    assert.equal(dropped.into, '');
    assert.equal(page.agentRowText(dropped), 'Funny removed');
    // An old cleanup didn't count its posts.
    assert.equal(page.agentChangeDetail({ ...CLEANUP.changes[1], posts: null }), 'a mood word');
    assert.equal(page.agentChangeDetail({ ...CLEANUP.changes[1], posts: null, why: '' }), '');
});

test('a row can be undone while a tag in it stands, unless its cleanup kept no record', () => {
    const page = agentPage([], []);
    const rows = cleanup => plain(page.agentRows(cleanup).map(row => [row.canUndo, row.undone, row.numbers]));
    assert.deepEqual(rows(CLEANUP), [[true, false, [1, 5]], [true, false, [4]]]);
    assert.deepEqual(rows(undone(1, 4)), [[true, false, [5]], [false, true, []]]);
    assert.deepEqual(rows({ ...CLEANUP, undoable: false }), [[false, false, [1, 5]], [false, false, [4]]]);
    // The button reads its row alone, so an undo reaches it (see agentRows).
    assert.match(FRAGMENT, /x-show="row\.canUndo"/);
});

test('cleanups start closed, and a long one shows its first rows until asked for the rest', () => {
    const page = agentPage([], []);
    assert.deepEqual(plain(page.agentOpenCleanups), []);
    page.toggleAgentCleanup(CLEANUP);
    page.toggleAgentCleanup({ ...CLEANUP, id: 9 });
    assert.deepEqual(plain(page.agentOpenCleanups), [3, 9]);
    page.toggleAgentCleanup(CLEANUP);
    assert.deepEqual(plain(page.agentOpenCleanups), [9]);

    const changes = Array.from({ length: 27 }, (_, index) => ({ ...CLEANUP.changes[1], number: index + 1 }));
    const long = { ...CLEANUP, id: 9, changes };
    assert.equal(page.agentShownRows(long).length, 20);
    assert.equal(page.agentRowsHidden(long), 7);
    assert.equal(page.agentRowsHidden({ ...long, changes: changes.slice(0, 20) }), 0);
    page.agentWholeCleanups = [9];
    assert.equal(page.agentShownRows(long).length, 27);
    assert.equal(page.agentRowsHidden(long), 0);
    assert.equal(page.agentShownRows({ ...long, id: 8 }).length, 20, 'the others stay short');
});

test('undoing a row undoes each tag in it, and Undo all the whole cleanup', async () => {
    const requests = [];
    const page = agentPage([[200, undone(1)], [200, undone(1, 5)], [200, undone(1, 4, 5)]], requests);
    page.agentCleanups = [{ ...CLEANUP, id: 5 }, CLEANUP];
    assert.equal(page.agentCanUndoAll(CLEANUP), true);

    const [row] = page.agentRows(CLEANUP);
    const saving = page.undoAgentCleanup(CLEANUP, row);
    assert.equal(page.agentUndoBusy, page.agentUndoKey(CLEANUP, row));
    await page.undoAgentCleanup(CLEANUP);  // a second click while the first saves does nothing
    await saving;

    const url = '/api/agent-tagging/cleanups/3/undo';
    assert.deepEqual(plain(requests), [{ url, method: 'POST', body: { number: 1 } }, { url, method: 'POST', body: { number: 5 } }]);
    assert.deepEqual(plain(page.agentCleanups.map(cleanup => cleanup.changes.map(change => change.undone))),
        [[false, false, false], [true, false, true]]);
    // The one row left has its own button.
    assert.equal(page.agentCanUndoAll(page.agentCleanups[1]), false);
    assert.equal(page.agentUndoBusy, '');

    await page.undoAgentCleanup(page.agentCleanups[1]);
    assert.deepEqual(plain(requests[2].body), {});
    assert.equal(page.agentCleanups[1].state, 'undone');
    assert.equal(page.agentUndoError, '');
});

test('a refused undo is shown beside how the cleanup stands now', async () => {
    const page = agentPage([
        [409, { detail: { code: 'conflict', message: 'Nothing left to undo: it may have been undone already.' } }],
        [200, PROGRESS],
        [200, { cleanups: [undone(1, 4, 5)] }],
    ], []);
    page.agentCleanups = [CLEANUP];

    await page.undoAgentCleanup(CLEANUP, page.agentRows(CLEANUP)[0]);

    assert.equal(page.agentUndoError, 'Nothing left to undo: it may have been undone already.');
    assert.equal(page.agentCleanups[0].undoable, false);
    assert.equal(page.agentUndoBusy, '');
});

const PREFS_URL = '/api/agent-tagging/preferences';
const texts = page => plain(page.agentPrefs.map(pref => pref.text));
// Leaving a line is a blur, whose field no longer has the focus.
const leave = (page, pref) => page.leaveAgentPref(pref, {});
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
function prefsPage(instructions, saves = [], requests = [], builtInRules = 'Built-in rules text') {
    const page = agentPage([[200, { instructions, built_in_rules: builtInRules }], ...saves], requests);
    // The notes beside the heading clear themselves on a timer nothing here waits for.
    const note = page.noteAgentPreferences;
    page.noteAgentPreferences = function (...args) { note.apply(this, args); clearTimeout(this.agentPrefsTimer); };
    return page;
}

test('preferences and built-in rules load only for their own page, a line each', async () => {
    const requests = [];
    const list = agentPage([[200, PROGRESS], [200, { cleanups: [] }]], requests);
    await list.refreshAgent();
    assert.ok(!requests.some(request => request.url === PREFS_URL));

    const page = prefsPage('- Tag recipes by cuisine.\n\n2. Use F1, not Formula 1\nNo moods', [[200, PROGRESS], [200, { cleanups: [] }]], requests, 'Rule text');
    page.nookAddon = 'agent-tagging';
    await page.refreshAgent();
    assert.equal(requests.filter(request => request.url === PREFS_URL).length, 1);
    assert.deepEqual(texts(page), ['Tag recipes by cuisine.', 'Use F1, not Formula 1', 'No moods'], 'list marks are the page\'s own');
    assert.equal(page.agentBuiltInRules, 'Rule text');
    assert.equal(page.agentPrefCount(), 3);
    assert.equal(page.agentPrefsChanged(), false, 'reading them changes nothing');

    const empty = prefsPage(null);
    await empty.loadAgentPreferences();
    assert.deepEqual(texts(empty), [], 'with none the list is empty so ghost examples show');
    assert.equal(empty.agentPrefsText(), '');
    assert.equal(empty.agentPrefCount(), 0);
});

test('the draft composer adds preferences, edits save on blur, and an emptied list clears them', async () => {
    const requests = [];
    const page = prefsPage(null, [[200, {}], [200, {}], [200, {}]], requests);
    await page.loadAgentPreferences();
    page.leaveAgentPrefDraft({});
    assert.equal(requests.length, 1, 'nothing was typed, so nothing is sent');

    page.agentPrefDraft = '  Use F1. ';
    assert.equal(page.agentPrefsLength(), 7);
    page.commitAgentPrefDraft();
    await settle();
    assert.deepEqual(plain(requests[1]), { url: PREFS_URL, method: 'PUT', body: { instructions: 'Use F1.' } });
    assert.equal(page.agentPrefDraft, '');
    assert.equal(page.agentPrefsNote, 'Saved');

    page.agentPrefDraft = 'No moods';
    assert.equal(page.agentPrefsLength(), 'Use F1.\nNo moods'.length);
    page.leaveAgentPrefDraft({});
    await settle();
    assert.equal(requests[2].body.instructions, 'Use F1.\nNo moods');
    assert.deepEqual(texts(page), ['Use F1.', 'No moods']);

    page.agentPrefs[0].text = page.agentPrefs[1].text = '';
    leave(page, page.agentPrefs[1]);
    await settle();
    assert.equal(requests[3].body.instructions, null);
    assert.deepEqual(texts(page), [''], 'only the left empty line is dropped until the other is left');
    leave(page, page.agentPrefs[0]);
    await settle();
    assert.deepEqual(texts(page), [], 'leaving the last empty line empties the list');

    // Hidden fields keep CSS height instead of locking to 0px, and stray newlines clear cleanly.
    const hidden = { style: {}, scrollHeight: 0, value: '\n' };
    page.fitText(hidden);
    assert.equal(hidden.style.height, '');
    page.agentPrefDraft = '\n';
    page.commitAgentPrefDraft({ focus: false, element: hidden });
    assert.equal(page.agentPrefDraft, '');
    assert.equal(hidden.value, '');
    page.agentPrefDraft = '   ';
    page.leaveAgentPrefDraft(hidden);
    assert.equal(page.agentPrefDraft, '');
});

test('a preference too long for one line is fitted when the page shows it and when its width changes', () => {
    const context = browserContext();
    let resized;
    context.ResizeObserver = class {
        constructor(callback) { resized = width => callback([{ contentRect: { width } }]); }
        observe() {}
    };
    context.requestAnimationFrame = callback => callback();
    const { nookFitOnResize } = loadScripts(context, ['features/settings-page.js'], '({nookFitOnResize})');
    // Alpine shows an element a frame after its text is in, so the first fit finds no height.
    const field = { style: {}, scrollHeight: 0 };
    nookFitOnResize(field);
    resized(0);
    assert.equal(field.style.height || '', '');

    field.scrollHeight = 52;
    resized(522);
    assert.equal(field.style.height, '52px');
    field.scrollHeight = 72;
    resized(300);
    assert.equal(field.style.height, '72px');

    // Its own new height is reported too, at the same width: nothing to fit.
    field.style.height = 'unchanged';
    resized(300);
    assert.equal(field.style.height, 'unchanged');
});

test('Enter splits a line at the cursor, and a pasted list becomes a line each', async () => {
    const page = prefsPage('Tag recipes by cuisine', [[200, {}], [200, {}]]);
    await page.loadAgentPreferences();
    page.splitAgentPref(page.agentPrefs[0], 11);
    assert.deepEqual(texts(page), ['Tag recipes', 'by cuisine']);
    page.splitAgentPref(page.agentPrefs[0], 0);
    assert.deepEqual(texts(page), ['', 'Tag recipes', 'by cuisine'], 'at the start the new line goes above');
    page.splitAgentPref(page.agentPrefs[0], 0);
    assert.equal(page.agentPrefs.length, 3, 'an empty line does not split');

    let prevented = 0;
    const paste = text => ({ clipboardData: { getData: () => text }, preventDefault: () => { prevented++; } });
    page.pasteAgentPrefs(page.agentPrefs[0], paste('one line'));
    assert.equal(prevented, 0, 'one line pastes as usual');
    page.pasteAgentPrefs(page.agentPrefs[0], paste('- No moods\n- Use F1\n'));
    assert.equal(prevented, 1);
    assert.deepEqual(texts(page), ['No moods', 'Use F1', 'Tag recipes', 'by cuisine']);
    await settle();

    page.pasteAgentPrefDraft(paste('1. Keep anime titles\n2. Skip politics'));
    assert.equal(prevented, 2);
    assert.deepEqual(texts(page), ['No moods', 'Use F1', 'Tag recipes', 'by cuisine', 'Keep anime titles', 'Skip politics']);
    await settle();
});

test('the fields call those edits: Enter, a paste, Backspace on an empty line and leaving', async () => {
    const page = prefsPage('Tag recipes\nNo moods', Array.from({ length: 6 }, () => [200, {}]));
    await page.loadAgentPreferences();
    const [line, draft] = parseFakeHTML(FRAGMENT).flatMap(node => node.querySelectorAll?.('textarea') || []);
    // Runs a field's handler as Alpine does, with the page's names and the row's in scope.
    const fire = (field, name, scope = {}) => {
        const names = { $el: { focus() {} }, $event: { preventDefault() {} }, ...scope };
        Function('page', 'names', `with (page) { with (names) { ${field.getAttribute(name)} } }`)(page, names);
        return settle();
    };
    const paste = text => ({ clipboardData: { getData: () => text }, preventDefault() {} });

    await fire(line, '@keydown.enter.prevent', { pref: page.agentPrefs[0], $el: { selectionStart: 3 } });
    assert.deepEqual(texts(page), ['Tag', 'recipes', 'No moods']);
    await fire(line, '@paste', { pref: page.agentPrefs[2], $event: paste('One\nTwo') });
    assert.deepEqual(texts(page), ['Tag', 'recipes', 'No moods', 'One', 'Two']);
    await fire(line, '@keydown.backspace', { pref: page.agentPrefs[1] });
    assert.equal(page.agentPrefs.length, 5, 'a line with text loses a character, not itself');
    page.agentPrefs[1].text = '';
    await fire(line, '@keydown.backspace', { pref: page.agentPrefs[1] });
    assert.deepEqual(texts(page), ['Tag', 'No moods', 'One', 'Two']);
    page.agentPrefs[0].text = ' Tagged ';
    await fire(line, '@blur', { pref: page.agentPrefs[0] });
    assert.equal(page.agentPrefsSaved, 'Tagged\nNo moods\nOne\nTwo');

    page.agentPrefDraft = 'Three';
    await fire(draft, '@keydown.enter.prevent');
    await fire(draft, '@paste', { $event: paste('Four\nFive') });
    page.agentPrefDraft = 'Six';
    await fire(draft, '@blur');
    assert.equal(page.agentPrefsSaved, 'Tagged\nNo moods\nOne\nTwo\nThree\nFour\nFive\nSix');
});

test('a deleted line can be put back where it was', async () => {
    const requests = [];
    const page = prefsPage('One\nTwo\nThree', [[200, {}], [200, {}]], requests);
    await page.loadAgentPreferences();
    page.removeAgentPref(page.agentPrefs[1]);
    await settle();
    assert.deepEqual(texts(page), ['One', 'Three']);
    assert.equal(page.agentPrefsNote, 'Removed', 'saving it leaves Undo in place');
    assert.equal(requests[1].body.instructions, 'One\nThree');
    page.restoreAgentPref();
    await settle();
    assert.deepEqual(texts(page), ['One', 'Two', 'Three']);
    assert.equal(requests[2].body.instructions, 'One\nTwo\nThree');
    assert.equal(page.agentPrefRemoved, null);
});

test('an edit made while another saves goes out after it', async () => {
    const requests = [];
    let answer;
    const first = new Promise(resolve => { answer = () => resolve([200, {}]); });
    const page = prefsPage('One', [first, [200, {}]], requests);
    const sent = () => plain(requests.slice(1).map(request => request.body.instructions));
    await page.loadAgentPreferences();
    page.agentPrefs[0].text = 'First';
    const saving = page.saveAgentPreferences();
    page.agentPrefs[0].text = 'Second';
    await page.saveAgentPreferences();
    await settle();
    assert.deepEqual(sent(), ['First'], 'nothing else goes out before the first is answered');
    answer();
    await saving;
    assert.deepEqual(sent(), ['First', 'Second']);
    assert.equal(page.agentPrefsChanged(), false);
});

test('an unsaved edit or draft survives a reload and a refused save', async () => {
    const page = prefsPage('Mine', [
        [200, { instructions: 'Saved by an agent.' }],
        [200, { instructions: 'Saved by an agent.' }],
        [422, { detail: { code: 'invalid', message: 'Too long' } }],
        [200, { instructions: 'Saved by an agent.' }],
    ]);
    await page.loadAgentPreferences();
    page.agentPrefs[0].text = 'My edit';
    await page.loadAgentPreferences();
    assert.deepEqual(texts(page), ['My edit']);

    page.agentPrefs[0].text = 'Mine';
    page.agentPrefDraft = 'Typing a new rule';
    await page.loadAgentPreferences();
    assert.deepEqual(texts(page), ['Mine'], 'an active draft keeps a reload from clobbering the list');
    assert.equal(page.agentPrefDraft, 'Typing a new rule');

    page.agentPrefs[0].text = 'My edit';
    await page.saveAgentPreferences();
    assert.equal(page.agentPrefsError, 'Too long');
    assert.equal(page.agentPrefDraft, 'Typing a new rule', 'a refused save leaves the draft too');
    page.agentPrefDraft = '';
    assert.deepEqual(texts(page), ['My edit']);
    assert.equal(page.agentPrefsSaving, false);
    assert.equal(page.agentPrefsChanged(), true, 'it is still to be saved');

    page.agentPrefs[0].text = 'Mine';
    await page.loadAgentPreferences();
    assert.deepEqual(texts(page), ['Saved by an agent.'], 'with no edit, what an agent saved is shown');
});

run();
