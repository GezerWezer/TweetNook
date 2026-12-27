'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { appScripts, appScriptsWith, pageHtml } = require('./page_scripts.cjs');
const {
    ROOT,
    browserContext,
    immediateComponent,
    loadScripts,
    test,
    run,
} = require('./web_harness.cjs');

// The settings as the server keeps them: each request is recorded, and its changes come back saved.
function taggingApp(saved = {}) {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScriptsWith('settings.js'), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const server = {
        values: {
            enabled: true, api_key: '********', api_mode: 'free', model: 'gemini-3.6-flash', thinking_level: 'high',
            google_search: false, processing_tier: 'standard', free_batch_size: 20, daily_spend_limit_usd: null,
            unlimited_spend: false, tagging_context: [], additional_instructions: null, ...saved,
        },
        sent: [],
        refuse: '',
        // What the server makes of the values it is sent, when it doesn't keep them as they are.
        normalize: values => values,
    };
    const reply = (ok, body) => ({ ok, async json() { return JSON.parse(JSON.stringify(body)); } });
    context.fetch = async (url, options = {}) => {
        if (url !== '/api/automated-tagging') return reply(false, {});
        if (options.method === 'PUT') {
            const { values } = JSON.parse(options.body);
            server.sent.push(values);
            await server.answered;
            if (server.refuse) return reply(false, { detail: { message: server.refuse } });
            Object.assign(server.values, server.normalize(values));
        }
        return reply(true, { installed: true, values: server.values, accounting: {} });
    };
    return { app, server, context };
}
const immediate = () => new Promise(resolve => setImmediate(resolve));
// Plain copies, since the page's own objects come from another realm.
const plain = value => JSON.parse(JSON.stringify(value));
const field = (value, valid = true) => ({ value, checkValidity: () => valid });

test('automated tagging is an add-on with its own page, shown only where its package is installed', () => {
    const html = pageHtml();
    const page = fs.readFileSync(path.join(ROOT, 'tweetnook/web/fragments/settings/automated-tagging.html'), 'utf8');
    assert.match(html, /data-addon="automated-tagging" x-show="automatedTaggingInstalled"/);
    assert.doesNotMatch(html, /pip install 'tweetnook\[automated-tagging\]'/);
    assert.match(page, /x-show="settingsTab === 'addons' && nookAddon === 'automated-tagging'"/);
    // Dropdowns are the shared listbox (nookSelect), never native selects.
    assert.doesNotMatch(page, /<select\b/);
    // Every setting it had is still there.
    for (const key of [
        'enabled', 'api_key', 'model', 'thinking_level', 'processing_tier', 'google_search',
        'free_batch_size', 'free_rpm', 'free_rpd', 'unknown_billing_policy', 'unknown_request_reserve_usd',
        'max_unknown_requests_per_day', 'search_unknown_policy', 'max_unknown_search_requests',
    ]) assert.ok(page.includes(`automatedTagging.${key}`), key);
    assert.match(page, /setAutomatedTaggingApiMode\(/);
    assert.match(page, /setAutomatedTaggingSpendAmount\(\$event\.target\)/);
    assert.match(page, /@click="openAutomatedTaggingSpendHistory\(\)"/);
    assert.match(html, /automatedTaggingSpendChartData\(\)/);
    assert.match(html, /automatedTaggingSpendModels\(\)/);
});

test('a spend limit is typed for a period and saved as a day\'s', async () => {
    const { app, server } = taggingApp({ api_mode: 'paid', daily_spend_limit_usd: 2 });
    await app.fetchAutomatedTagging();
    assert.equal(app.automatedTaggingSpendAmount, 2);
    app.setAutomatedTaggingSpendPeriod('week');
    assert.equal(app.automatedTaggingSpendAmount, 14);
    assert.deepEqual(server.sent, [], 'the period only changes how the limit reads');

    app.setAutomatedTaggingSpendAmount(field('21'));
    await immediate();
    assert.deepEqual(server.sent, [{ daily_spend_limit_usd: 3, unlimited_spend: false }]);
    app.setAutomatedTaggingSpendPeriod('month');
    assert.equal(app.automatedTaggingSpendAmount, 90);

    // 5 a week is 0.714286 a day, which mustn't come back as 5.000002.
    app.setAutomatedTaggingSpendPeriod('week');
    app.setAutomatedTaggingSpendAmount(field('5'));
    await immediate();
    assert.equal(app.automatedTaggingSpendAmount, 5);
    assert.deepEqual(server.sent.at(-1), { daily_spend_limit_usd: 0.714286, unlimited_spend: false });
    app.setAutomatedTaggingSpendPeriod('day');
    assert.equal(app.automatedTaggingSpendAmount, 0.71);
    app.setAutomatedTaggingSpendPeriod('week');
    assert.equal(app.automatedTaggingSpendAmount, 5);

    const negative = field('-1', false);
    app.setAutomatedTaggingSpendAmount(negative);
    assert.equal(negative.value, 5);
    assert.equal(server.sent.length, 2);
});

test('automated tagging spend history summarizes ranges, chart groups, and models', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.automatedTaggingAccounting = {
        spend_history: [
            { date: '2026-08-14', estimated_cost_usd: '0.001', requests: 1 },
            { date: '2026-08-15', estimated_cost_usd: '0.029', requests: 2 },
        ],
        lifetime_spend_history: [
            { date: '2026-07-01', interval: 'month', estimated_cost_usd: '0.20', requests: 5 },
            { date: '2026-08-01', interval: 'month', estimated_cost_usd: '0.30', requests: 6 },
        ],
        models: {
            'gemini-flash': { estimated_cost_usd: '0.01', requests: 4 },
            'gemini-pro': { estimated_cost_usd: '0.02', requests: 1 },
        },
        tweet_types: {
            text_only: {
                estimated_cost_usd: '0.01', requests: 2, priced_requests: 2,
                tweets: 4, priced_tweets: 4, media_items: 0,
            },
            video: {
                estimated_cost_usd: '0.02', requests: 1, priced_requests: 1,
                tweets: 1, priced_tweets: 1, media_items: 2, video_items: 2,
            },
        },
    };
    app.automatedTaggingSpendRange = '7d';

    assert.equal(app.automatedTaggingSpendRangeDays(), 7);
    assert.equal(app.automatedTaggingSpendRangeTotal(), 0.03);
    assert.equal(app.automatedTaggingSpendRangeRequests(), 3);
    assert.equal(app.automatedTaggingSpendChartData().length, 2);
    assert.equal(app.automatedTaggingSpendBarHeight(app.automatedTaggingSpendChartData()[1]), '100%');
    assert.equal(app.automatedTaggingSpendModels()[0].model, 'gemini-pro');
    assert.equal(app.automatedTaggingSpendTweetTypes()[0].label, 'Text only');
    assert.equal(app.automatedTaggingSpendTweetTypes()[0].average_tweet_usd, 0.0025);
    assert.equal(app.automatedTaggingSpendTweetTypes()[1].average_request_usd, 0.02);
    assert.equal(app.automatedTaggingTweetTypeMediaLabel(app.automatedTaggingSpendTweetTypes()[1]), '2 videos');
    assert.equal(app.formatAutomatedTaggingUsd(0.001), '$0.0010');
    assert.equal(app.formatAutomatedTaggingSpendDate('2026-08-15'), 'Aug 15');
    assert.match(app.automatedTaggingSpendBarLabel(app.automatedTaggingSpendChartData()[0]), /\$0\.0010 across 1 requests/);

    app.automatedTaggingSpendRange = 'lifetime';
    assert.equal(app.automatedTaggingSpendRangeDays(), null);
    assert.equal(app.automatedTaggingSpendRangeTotal(), 0.5);
    assert.equal(app.automatedTaggingSpendRangeRequests(), 11);
    assert.equal(app.automatedTaggingSpendChartData()[0].interval, 'month');
    assert.equal(app.formatAutomatedTaggingSpendDate('2026-08-01', true, true), 'Aug 2026');
    assert.match(app.automatedTaggingSpendBarLabel(app.automatedTaggingSpendChartData()[0]), /Jul 2026/);

    let closeFocused = false;
    let buttonFocused = false;
    app.$refs = {
        automatedTaggingSpendClose: { focus() { closeFocused = true; } },
        automatedTaggingSpendButton: { focus() { buttonFocused = true; } },
    };
    app.openAutomatedTaggingSpendHistory();
    assert.equal(app.showAutomatedTaggingSpendModal, true);
    assert.equal(app.automatedTaggingSpendRange, '30d');
    assert.equal(closeFocused, true);
    app.closeAutomatedTaggingSpendHistory();
    assert.equal(app.showAutomatedTaggingSpendModal, false);
    assert.equal(buttonFocused, true);
});

test('settings save as they change, one request at a time and only what changed', async () => {
    const { app, server } = taggingApp();
    await app.fetchAutomatedTagging();
    let answer;
    server.answered = new Promise(resolve => { answer = resolve; });

    app.changeAutomatedTagging({ thinking_level: 'low' });
    app.changeAutomatedTagging({ free_batch_size: 5 });
    app.changeAutomatedTagging({ free_batch_size: 8 });
    await immediate();
    assert.deepEqual(server.sent, [{ thinking_level: 'low' }]);
    assert.equal(app.automatedTagging.free_batch_size, 8, 'the page shows the choice at once');
    answer();
    await immediate();
    assert.deepEqual(server.sent, [{ thinking_level: 'low' }, { free_batch_size: 8 }]);
    assert.equal(app.automatedTagging.free_batch_size, 8);
    assert.equal(app.settingsSaved, true);
});

test('a refused setting goes back to the saved one and says why', async () => {
    const { app, server } = taggingApp();
    await app.fetchAutomatedTagging();
    server.refuse = 'The disk is full';
    await app.changeAutomatedTagging({ thinking_level: 'low' });
    assert.equal(app.automatedTagging.thinking_level, 'high');
    assert.equal(app.automatedTaggingError, 'The disk is full');
    assert.equal(app.automatedTaggingSaving, false);

    server.refuse = '';
    await app.changeAutomatedTagging({ thinking_level: 'medium' });
    assert.equal(app.automatedTaggingError, '');
    assert.equal(server.values.thinking_level, 'medium');
});

test('Paid waits for a spend limit while other settings still save', async () => {
    const { app, server } = taggingApp();
    await app.fetchAutomatedTagging();
    app.setAutomatedTaggingApiMode('paid');
    await immediate();
    assert.equal(app.automatedTaggingNeedsLimit(), true);
    assert.deepEqual(server.sent, [], 'the server refuses Paid without a limit');

    await app.changeAutomatedTagging({ thinking_level: 'low' });
    assert.deepEqual(server.sent, [{ thinking_level: 'low' }]);
    assert.equal(app.automatedTagging.api_mode, 'paid', 'a save meanwhile leaves the choice on the page');

    app.setAutomatedTaggingSpendAmount(field('5'));
    await immediate();
    assert.deepEqual(server.sent.at(-1), {
        api_mode: 'paid', google_search: true, daily_spend_limit_usd: 5, unlimited_spend: false,
    });
    assert.equal(app.automatedTaggingNeedsLimit(), false);
});

test('an unusable number puts the saved one back', async () => {
    const { app, server } = taggingApp();
    await app.fetchAutomatedTagging();
    for (const input of [field(''), field('99', false)]) {
        app.changeAutomatedTaggingNumber('free_batch_size', input);
        assert.equal(input.value, 20);
    }
    app.changeAutomatedTaggingNumber('free_batch_size', field('20'));
    assert.deepEqual(server.sent, []);
    server.normalize = () => ({ free_batch_size: 10 });
    app.changeAutomatedTaggingNumber('free_batch_size', field('12'));
    assert.deepEqual(server.sent, [{ free_batch_size: 12 }]);
    await immediate();
    assert.equal(app.automatedTagging.free_batch_size, 10, 'the page shows what was saved');
});

test('models load on request, and the one in use is never swapped for another', async () => {
    const { app, server, context } = taggingApp({ model: 'gemini-old' });
    await app.fetchAutomatedTagging();
    assert.deepEqual(plain(app.automatedTaggingModelOptions()), [
        { value: 'gemini-old', label: 'gemini-old' }, { value: 'refresh', label: 'Load more models…' },
    ]);
    const asked = [];
    context.fetch = async (url, options) => {
        asked.push([`${options.method} ${url}`, JSON.parse(options.body)]);
        return { ok: true, async json() { return { models: [{ id: 'gemini-new', name: 'Gemini New' }] }; } };
    };
    await app.chooseAutomatedTaggingModel('refresh');
    assert.deepEqual(asked, [['POST /api/automated-tagging/models', { api_key: '********', api_mode: 'free', processing_tier: 'standard' }]]);
    assert.deepEqual(plain(app.automatedTaggingModelOptions()).map(option => option.value), ['gemini-old', 'gemini-new', 'refresh']);
    assert.equal(app.automatedTagging.model, 'gemini-old');
    assert.deepEqual(server.sent, []);
});

test('subjects are added on Enter or a comma, without repeats, and removed one at a time', async () => {
    const { app, server } = taggingApp({ tagging_context: ['Deadlock'] });
    await app.fetchAutomatedTagging();
    const press = async (text, key) => {
        let prevented = false;
        app.automatedTaggingContextInput = text;
        app.handleAutomatedTaggingContextKeydown({ key, preventDefault() { prevented = true; } });
        await immediate();
        return prevented;
    };
    assert.equal(await press('Guilty Gear', 'Enter'), true);
    assert.equal(await press('Rust', ','), true);
    assert.equal(app.automatedTaggingContextInput, '');
    assert.equal(await press('Rus', 't'), false);
    assert.deepEqual(server.values.tagging_context, ['Deadlock', 'Guilty Gear', 'Rust']);

    await press('rust', 'Enter');
    assert.equal(server.sent.length, 2, 'a repeat has nothing to save');
    app.removeAutomatedTaggingContext('Deadlock');
    await immediate();
    assert.deepEqual(server.values.tagging_context, ['Guilty Gear', 'Rust']);
});

test('instructions are lines of one text: added, edited, and removed by emptying them', async () => {
    const { app, server } = taggingApp({ additional_instructions: 'Tag the game' });
    await app.fetchAutomatedTagging();
    app.automatedTaggingInstructionInput = 'Skip memes';
    app.addAutomatedTaggingInstruction();
    await immediate();
    assert.equal(server.values.additional_instructions, 'Tag the game\nSkip memes');
    assert.equal(app.automatedTaggingInstructionInput, '');
    app.editAutomatedTaggingInstruction(0, 'Tag the studio');
    await immediate();
    assert.equal(server.values.additional_instructions, 'Tag the studio\nSkip memes');
    app.editAutomatedTaggingInstruction(0, '');
    app.editAutomatedTaggingInstruction(0, '');
    await immediate();
    assert.equal(server.values.additional_instructions, null);

    // The server takes 4,000 characters in all. What doesn't fit stays where it was typed.
    const sent = server.sent.length;
    app.automatedTaggingInstructionInput = 'x'.repeat(4001);
    app.addAutomatedTaggingInstruction();
    assert.equal(app.automatedTaggingInstructionInput.length, 4001);
    assert.match(app.automatedTaggingError, /4,000 characters/);
    assert.equal(server.sent.length, sent);
});

test('a test run looks the tweet up first and stops when it is not in the archive', async () => {
    const { app, context } = taggingApp();
    await app.fetchAutomatedTagging();
    const asked = [];
    let found = [];
    context.fetch = async (url, { method = 'GET', body } = {}) => {
        const route = `${method} ${url}`;
        asked.push(body ? [route, JSON.parse(body)] : [route]);
        const answers = {
            'GET /api/automated-tagging/tweets?q=123': { tweets: found },
            'POST /api/automated-tagging/test': { success: true, result: { tags: ['maps'] } },
        };
        return { ok: route in answers, async json() { return answers[route] || { detail: { message: `No ${route}` } }; } };
    };
    app.automatedTaggingTweetId = 'abc';
    await app.runAutomatedTaggingTest();
    assert.match(app.automatedTaggingTestError, /numeric ID/);
    assert.deepEqual(asked, []);

    app.automatedTaggingTweetId = ' 123 ';
    await app.runAutomatedTaggingTest();
    assert.match(app.automatedTaggingTestError, /No archived tweet/);
    assert.deepEqual(asked, [['GET /api/automated-tagging/tweets?q=123']]);

    asked.length = 0;
    found = [{ tweet_id: '123', text: 'A map' }];
    await app.runAutomatedTaggingTest();
    assert.equal(app.automatedTaggingTestError, '');
    assert.equal(app.automatedTaggingTestTweet.tweet_id, '123');
    assert.deepEqual(plain(app.automatedTaggingTestResult.result.tags), ['maps']);
    assert.deepEqual(asked, [
        ['GET /api/automated-tagging/tweets?q=123'],
        ['POST /api/automated-tagging/test', { tweet_id: '123', values: plain(app.automatedTagging) }],
    ]);
});

test('loading tagging settings never discovers provider models implicitly', async () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScriptsWith('settings.js'), '({ tweetApp })');
    const component = immediateComponent(tweetApp());
    let requests = 0;
    context.fetch = async url => {
        assert.equal(url, '/api/automated-tagging');
        requests++;
        return { ok: true, json: async () => ({ installed: true, values: {
            ...component.automatedTagging, api_key: 'test-key',
        }, accounting: {} }) };
    };
    let modelRequests = 0;
    component.loadAutomatedTaggingModels = async () => { modelRequests++; };
    await component.fetchAutomatedTagging();
    assert.equal(requests, 1);
    assert.equal(modelRequests, 0);
});

run();
