'use strict';

// Connecting an AI client to an MCP server (features/mcp-setup.js): the archive's and tagging's,
// each on its page in Setup, with its app password on the add-on's page in Settings.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pageHtml } = require('./page_scripts.cjs');
const { ROOT, browserContext, loadScripts, parseFakeHTML, test, run } = require('./web_harness.cjs');

const MCP = {
    proxy_version: '9.8.7',
    archive: { name: 'tweetnook-archive', path: '/mcp/archive', guide: '/setup/mcp-archive.md', read_only: true },
    tagging: { name: 'tweetnook-tagging', path: '/mcp/tagging', guide: '/setup/mcp-tagging.md', read_only: false },
};
const ACCESS = { password_set: true, app_password: 'tn_editor', read_only_app_password: 'tn_reader', host: '0.0.0.0', port: 8000, network_url: 'http://192.0.2.7:8000', mcp: MCP };

function mcpApp({ origin = 'http://nook.lan:8000', responses = [], requests = [] } = {}) {
    const context = browserContext();
    // The time's own wording is the Jobs panel's (header.js).
    context.nookJobWhen = at => (at === 5_000_000 ? 'Yesterday' : `at ${at}`);
    const url = new URL(origin);
    Object.assign(context.location, { origin, hostname: url.hostname, protocol: url.protocol });
    context.fetch = async (path, options = {}) => {
        requests.push(`${options.method || 'GET'} ${path}`);
        const [status, body] = responses.shift();
        return { ok: status < 400, status, json: async () => body };
    };
    const scripts = loadScripts(context, ['core/http.js', 'features/access.js', 'features/mcp-setup.js'],
        '({accessMethods, mcpSetupMethods, nookMcpSnippets, nookMcpLocalHost, nookMcpClientName})');
    const app = Object.defineProperties({}, {
        ...Object.getOwnPropertyDescriptors(scripts.accessMethods()),
        ...Object.getOwnPropertyDescriptors(scripts.mcpSetupMethods()),
    });
    app.accessData = { ...ACCESS };
    return { app, context, scripts };
}

test('each page connects to its own server with its own app password', () => {
    const { app } = mcpApp();

    assert.equal(app.mcpEndpoint('search'), 'http://nook.lan:8000/mcp/archive');
    assert.equal(app.mcpEndpoint('tagging'), 'http://nook.lan:8000/mcp/tagging');
    assert.equal(app.mcpPasswordLabel('search'), 'Read-only app password');
    assert.equal(app.mcpPassword('search'), 'tn_reader');
    assert.equal(app.mcpPasswordLabel('tagging'), 'Read-and-edit app password');
    assert.equal(app.mcpPassword('tagging'), 'tn_editor');
});

test('opening a page makes its server\'s password, and regenerating replaces only that one', async () => {
    const requests = [];
    const { app } = mcpApp({
        requests,
        responses: [
            [200, { ...ACCESS, read_only_app_password: null }],
            [200, { ...ACCESS }],
            [200, { ...ACCESS, read_only_app_password: 'tn_reader_2' }],
        ],
    });
    app.accessData = null;

    await app.openMcpAccess('tagging');
    assert.equal(app.mcpPassword('tagging'), 'tn_editor');
    assert.equal(app.mcpPassword('search'), '');
    await app.openMcpAccess('search');
    assert.equal(app.mcpPassword('search'), 'tn_reader');
    await app.regenerateMcpPassword('search');
    assert.equal(app.mcpPassword('search'), 'tn_reader_2');
    assert.equal(app.mcpPassword('tagging'), 'tn_editor');
    assert.equal(app.accessBusy, '');

    assert.deepEqual(requests, [
        'POST /api/access/app-password?read_only=false',
        'POST /api/access/app-password?read_only=true',
        'POST /api/access/app-password?read_only=true&replace=true',
    ]);
});

test('the setup prompt points to the guide and always carries the password', () => {
    const { app } = mcpApp();

    // The guide holds the steps and the check, so the prompt is only what the agent needs to
    // reach it; a network address needs no caveat about where it works.
    assert.equal(app.mcpSetupPrompt('tagging'), [
        'Set up the "tweetnook-tagging" MCP connection to my TweetNook archive by following its setup guide.',
        'Endpoint: http://nook.lan:8000/mcp/tagging\nSetup guide: http://nook.lan:8000/setup/mcp-tagging.md',
        "The app password is tn_editor. Don't repeat it back to me.",
    ].join('\n\n'));
    assert.match(app.mcpSetupPrompt('search'), /The app password is tn_reader\./);

    // Manual setup is each client's configuration; the prompt has its own button.
    assert.deepEqual(Array.from(app.mcpSnippets('tagging'), snippet => snippet.key), ['claude', 'codex', 'desktop', 'json']);

    // Until the page has its password there is nothing to copy.
    app.accessData = { ...ACCESS, app_password: null };
    assert.equal(app.mcpSetupPrompt('tagging'), '');
    assert.equal(app.mcpSnippets('tagging').length, 0);
});

test('manual configuration names the connection, its endpoint and the pinned proxy', () => {
    const { scripts } = mcpApp();
    const archive = scripts.nookMcpSnippets('http://nook.lan:8000', MCP, 'archive', 'tn_reader');
    assert.deepEqual(Array.from(archive, snippet => snippet.key), ['claude', 'codex', 'desktop', 'json', 'curl']);
    for (const { text } of archive) assert.match(text, /tn_reader/);
    assert.equal(archive[0].text,
        'claude mcp add --transport http --scope user tweetnook-archive http://nook.lan:8000/mcp/archive --header "Authorization: Bearer tn_reader"');
    assert.equal(archive[1].text, [
        '[mcp_servers.tweetnook-archive]',
        'url = "http://nook.lan:8000/mcp/archive"',
        'http_headers = { Authorization = "Bearer tn_reader" }',
        'tool_timeout_sec = 120',
    ].join('\n'));
    const desktop = JSON.parse(archive[2].text).mcpServers['tweetnook-archive'];
    assert.match(desktop.command, /uvx$/);
    assert.deepEqual(Array.from(desktop.args), ['mcp-proxy==9.8.7', '--transport', 'streamablehttp',
        '--headers', 'X-TweetNook-Client', 'Claude Desktop', 'http://nook.lan:8000/mcp/archive']);
    assert.equal(desktop.env.API_ACCESS_TOKEN, 'tn_reader');
    assert.deepEqual(JSON.parse(archive[3].text), { mcpServers: { 'tweetnook-archive': {
        type: 'http', url: 'http://nook.lan:8000/mcp/archive', headers: { Authorization: 'Bearer tn_reader' },
    } } });
    assert.equal(archive[4].text, 'curl -H "Authorization: Bearer tn_reader" http://nook.lan:8000/api/v1/status');

    // Tagging's password is for agents, not scripts.
    const tagging = scripts.nookMcpSnippets('http://nook.lan:8000', MCP, 'tagging', 'tn_editor');
    assert.deepEqual(Array.from(tagging, snippet => snippet.key), ['claude', 'codex', 'desktop', 'json']);
    for (const { text } of tagging) {
        assert.match(text, /tn_editor/);
        assert.match(text, /tweetnook-tagging/);
        assert.match(text, /http:\/\/nook\.lan:8000\/mcp\/tagging/);
    }
});

test('a localhost page offers the network address, and plain HTTP is called out off this device', () => {
    const { scripts } = mcpApp();
    for (const host of ['localhost', '127.0.0.1', '127.1.2.3', '[::1]', 'nook.localhost']) {
        assert.equal(scripts.nookMcpLocalHost(host), true, host);
    }
    for (const host of ['nook.lan', '192.168.1.4', '[2001:db8::1]', 'localhost.example.com']) {
        assert.equal(scripts.nookMcpLocalHost(host), false, host);
    }

    const local = mcpApp({ origin: 'http://localhost:8000' }).app;
    assert.equal(local.mcpLocalAddress(), true);
    // The agent may be setting up a client on another computer.
    assert.match(local.mcpSetupPrompt('search'),
        /Endpoint: http:\/\/localhost:8000\/mcp\/archive\n[\s\S]*These addresses work only on the computer TweetNook runs on\. To set up a client on another computer, use http:\/\/192\.0\.2\.7:8000 in place of http:\/\/localhost:8000\./);
    assert.equal(local.mcpNetworkEndpoint('search'), 'http://192.0.2.7:8000/mcp/archive');
    assert.equal(local.mcpPlainHttp(), false, 'the password stays on this device');
    local.accessData = { ...ACCESS, network_url: null };
    assert.equal(local.mcpNetworkEndpoint('search'), '');
    assert.match(local.mcpSetupPrompt('search'), /TweetNook accepts connections only from that computer, so the client must run there too\./);

    assert.equal(local.mcpAddressNote('search'), 'Works on this computer only. Change it in Settings → Access.');
    local.accessData = { ...ACCESS };
    assert.equal(local.mcpAddressNote('search'), 'Works on this computer only. From another device, use:');

    const lan = mcpApp().app;
    assert.equal(lan.mcpLocalAddress(), false);
    assert.equal(lan.mcpPlainHttp(), true);
    assert.equal(lan.mcpAddressNote('search'), 'Plain HTTP: the app password crosses your network unencrypted.');
    assert.equal(mcpApp({ origin: 'https://nook.example.com' }).app.mcpAddressNote('search'), '');
    assert.equal(mcpApp({ origin: 'https://nook.example.com' }).app.mcpPlainHttp(), false);
});

test('Setup has each connection once, and each add-on\'s page its app password', () => {
    const html = pageHtml();
    const page = parseFakeHTML(html).flatMap(node => node.querySelectorAll?.('[x-data]') || []);
    for (const server of ['search', 'tagging']) {
        const parts = page.filter(element => element.getAttribute('x-data') === `{ mcpPage: '${server}' }`);
        const having = selector => parts.filter(part => part.querySelectorAll(selector).length === 1);
        const connect = having('div.nook-mcp.setup-fit');
        const password = having('[x-text="mcpPasswordLabel(mcpPage)"]');
        assert.deepEqual([parts.length, connect.length, password.length], [2, 1, 1], server);
        assert.notEqual(connect[0], password[0], `${server}: Setup's page and the add-on's`);
        assert.equal(password[0].querySelectorAll('button').filter(button => (
            [...button.attributeMap.values()].some(value => value.includes('regenerateMcpPassword(mcpPage)')))).length, 1, server);
        // Each notices an agent connecting while it is open.
        for (const part of parts) {
            assert.equal(part.querySelectorAll('[x-init="watchMcpConnection(mcpPage, $el)"]').length, 1, server);
        }
    }
    // Nothing is shown once, so nothing has to be forgotten.
    assert.doesNotMatch(html, /mcpForget|mcpNewPassword|YOUR_APP_PASSWORD/);
    // Setup's dialog doesn't scroll: manual setup takes the page, its configuration scrolling on its own.
    assert.match(html, /<pre class="setup-fit-scroll" x-text="snippet\.text">/);
});

test('the block leads with the setup prompt and ends with where it works', () => {
    // Both servers' pages include this one fragment.
    const block = fs.readFileSync(path.join(ROOT, 'tweetnook/web/fragments/settings/mcp-connect.html'), 'utf8');
    const order = ['Copy setup prompt', 'Manual setup', 'Server URL', 'nook-mcp-clients', 'class="nook-mcp-note"'];
    const positions = order.map(text => block.indexOf(text));
    assert.ok(positions.every(position => position > 0), String(positions));
    assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'in this order');
    // The prompt is the block's one full-width action.
    assert.match(block, /<div class="nook-mcp-prompt" x-show="!mcpManual\[mcpPage\]">\s*<button type="button" class="nook-button is-lg is-primary is-block"[^>]*copyMcpText\(mcpPage, 'prompt'/);
    // The smaller copy buttons hold both labels, so switching to "Copied" keeps their width.
    assert.equal((block.match(/<button[^>]*nook-copy-button[^>]*>\s*<span[^>]*>Copy<\/span><span[^>]*>Copied<\/span>/g) || []).length, 2);
    // The address is copied only from inside manual setup.
    const manual = block.slice(block.indexOf('<div class="nook-mcp-manual'));
    assert.equal((block.match(/mcpEndpoint\(mcpPage\)\)"/g) || []).length, 1);
    assert.match(manual, /copyMcpText\(mcpPage, 'url', mcpEndpoint\(mcpPage\)\)/);
});

test('a copy that works clears the error a failed one left', async () => {
    const { app } = mcpApp();
    let works = false;
    app.copyTextWithLegacyFallback = () => { if (!works) throw new Error('blocked'); };
    assert.equal(await app.copyAccessText('search:prompt', 'the prompt'), false);
    assert.equal(app.accessError, "Couldn't copy. Select the text and copy it instead.");
    works = true;
    assert.equal(await app.copyAccessText('search:prompt', 'the prompt'), true);
    assert.equal(app.accessError, '');
    assert.equal(app.accessCopied, 'search:prompt');
});

// /api/access as it reads once an agent has reached one of the servers.
function connectedAccess(kind, connected, fields = {}) {
    return { ...ACCESS, ...fields, mcp: { ...MCP, [kind]: { ...MCP[kind], connected } } };
}

test('an app goes by its name, and a client that gave none by nothing', () => {
    const { scripts } = mcpApp();
    const names = {
        'claude-code 2.1.0': 'Claude Code', 'codex-mcp-client 0.9.1': 'Codex', 'Claude Desktop': 'Claude Desktop',
        'Visual Studio Code 1.99': 'Visual Studio Code', 'mcp 0.1.0': '', '': '',
    };
    for (const [client, name] of Object.entries(names)) assert.equal(scripts.nookMcpClientName(client), name, client);
    assert.equal(scripts.nookMcpClientName(undefined), '');
});

test('a connected agent brings the next step, then when it was last used', () => {
    const { app } = mcpApp();
    assert.equal(app.mcpConnected('tagging'), null);
    assert.equal(app.mcpConnectedDetail('tagging'), '');

    app.accessData = connectedAccess('tagging', { client: 'claude-code 2.1', connected_at: 1000, last_used_at: 5000 });
    assert.equal(app.mcpConnectedTitle('tagging'), 'Claude Code connected');
    assert.equal(app.mcpConnected('search'), null);
    // Nothing is tagged however long ago it connected, so asking for it is still what's next.
    assert.equal(app.mcpConnectedDetail('tagging'), 'Open a new session and say “tag my archive”.');
    app.agent = { tagged: 12 };
    assert.equal(app.mcpConnectedDetail('tagging'), 'Last used yesterday');

    // The archive can't tell what an agent did, only whether it went on past its setup.
    app.accessData = connectedAccess('archive', { client: '', connected_at: 1000, last_used_at: 1599 });
    assert.equal(app.mcpConnectedTitle('search'), 'Connected');
    assert.equal(app.mcpConnectedDetail('search'), 'Open a new session and ask about your archive.');
    app.accessData = connectedAccess('archive', { client: '', connected_at: 1000, last_used_at: 1600 });
    assert.equal(app.mcpConnectedDetail('search'), 'Last used at 1600000');
});

test('an open page shows an agent connecting, and an answer about an old password is dropped', async () => {
    const connected = { client: 'codex 1.0', connected_at: 1, last_used_at: 1 };
    const { app } = mcpApp({ responses: [
        [200, connectedAccess('tagging', null)],
        [500, {}],
        [200, connectedAccess('tagging', connected)],
        [200, connectedAccess('tagging', connected)],
    ] });
    const before = app.accessData;

    await app.checkMcpConnection('tagging');
    assert.equal(app.accessData, before, 'nothing to show yet');
    await app.checkMcpConnection('tagging');
    assert.equal(app.accessData, before);
    assert.ok(!app.accessError, 'a failed check says nothing');

    // The password is replaced while the check is out.
    const check = app.checkMcpConnection('tagging');
    app.accessData = { ...ACCESS, app_password: 'tn_new' };
    await check;
    assert.equal(app.mcpPassword('tagging'), 'tn_new');
    assert.equal(app.mcpConnected('tagging'), null);

    app.accessData = before;
    await app.checkMcpConnection('tagging');
    assert.equal(app.mcpConnectedTitle('tagging'), 'Codex connected');
});

test('an open page asks every few seconds until an agent connects or the page goes', async () => {
    const connected = { client: 'codex 1.0', connected_at: 1, last_used_at: 1 };
    const requests = [];
    const { app, context } = mcpApp({ requests, responses: [
        [200, connectedAccess('tagging', null)],
        [200, connectedAccess('tagging', connected)],
    ] });
    const timers = [];
    context.setTimeout = (callback, ms) => { timers.push({ callback, ms }); };
    const element = { isConnected: true, offsetParent: {} };
    const nextPoll = () => {
        assert.equal(timers.length, 1, 'one check is waiting');
        const { callback, ms } = timers.pop();
        assert.equal(ms, 3000);
        return callback();
    };

    await app.watchMcpConnection('tagging', element);
    assert.deepEqual(requests, ['GET /api/access']);
    // Out of sight, whether the block's or the browser tab's, it keeps time but asks nothing.
    element.offsetParent = null;
    await nextPoll();
    element.offsetParent = {};
    context.document.hidden = true;
    await nextPoll();
    context.document.hidden = false;
    assert.equal(requests.length, 1);

    await nextPoll();
    assert.equal(requests.length, 2);
    assert.equal(app.mcpConnectedTitle('tagging'), 'Codex connected');
    await nextPoll();
    assert.equal(requests.length, 2, 'an agent is there: nothing more to ask');

    element.isConnected = false;
    await nextPoll();
    assert.equal(timers.length, 0, 'the page is gone, and so is its timer');
});

test('the connections as they stand never undo a password made meanwhile', async () => {
    const { app } = mcpApp({ responses: [[200, { ...ACCESS, app_password: null }], [200, ACCESS], [500, {}]] });
    const load = app.loadMcpAccess();
    app.accessData = { ...ACCESS, app_password: 'tn_new' };
    await load;
    assert.equal(app.mcpPassword('tagging'), 'tn_new');

    await app.loadMcpAccess();
    assert.equal(app.mcpPassword('tagging'), 'tn_editor');
    await app.loadMcpAccess();
    assert.ok(app.accessError);
    assert.equal(app.mcpPassword('tagging'), 'tn_editor', 'a failed load leaves what was there');
});

run();
