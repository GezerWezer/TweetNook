'use strict';

// Connecting an AI client to an MCP server (features/mcp-setup.js): the archive's on Access and
// Setup, tagging's on Add-ons > Agent tagging.

const assert = require('node:assert/strict');
const { pageHtml } = require('./page_scripts.cjs');
const { browserContext, loadScripts, test, run } = require('./web_harness.cjs');

const MCP = {
    proxy_version: '9.8.7',
    archive: { name: 'tweetnook-archive', path: '/mcp/archive', guide: '/setup/mcp-archive.md', token_variable: 'TWEETNOOK_ARCHIVE_TOKEN', read_only: true },
    tagging: { name: 'tweetnook-tagging', path: '/mcp/tagging', guide: '/setup/mcp-tagging.md', token_variable: 'TWEETNOOK_TAGGING_TOKEN', read_only: false },
};
const ACCESS = { password_set: true, app_password: null, read_only_app_password: null, host: '0.0.0.0', port: 8000, network_url: 'http://192.0.2.7:8000', mcp: MCP };

function mcpApp({ origin = 'http://nook.lan:8000', responses = [], requests = [] } = {}) {
    const context = browserContext();
    const url = new URL(origin);
    Object.assign(context.location, { origin, hostname: url.hostname, protocol: url.protocol });
    context.fetch = async (path, options = {}) => {
        requests.push(`${options.method || 'GET'} ${path}`);
        const [status, body] = responses.shift();
        return { ok: status < 400, status, json: async () => body };
    };
    const scripts = loadScripts(context, ['core/http.js', 'features/access.js', 'features/mcp-setup.js'],
        '({accessMethods, mcpSetupMethods, nookMcpSnippets, nookMcpLocalHost})');
    const app = Object.defineProperties({}, {
        ...Object.getOwnPropertyDescriptors(scripts.accessMethods()),
        ...Object.getOwnPropertyDescriptors(scripts.mcpSetupMethods()),
    });
    app.accessData = { ...ACCESS };
    return { app, scripts };
}

test('each page connects to its own server with its own app password', () => {
    const { app } = mcpApp();
    app.accessData = { ...ACCESS, read_only_app_password: { created_at: '2026-12-10T12:00:00Z' } };

    assert.equal(app.mcpEndpoint('access'), 'http://nook.lan:8000/mcp/archive');
    assert.equal(app.mcpEndpoint('setup'), 'http://nook.lan:8000/mcp/archive');
    assert.equal(app.mcpEndpoint('tagging'), 'http://nook.lan:8000/mcp/tagging');
    assert.equal(app.mcpPasswordLabel('access'), 'Read-only app password');
    assert.match(app.mcpPasswordHelp('access'), /^Made .*2026$/);
    assert.equal(app.mcpPasswordLabel('tagging'), 'Read-and-edit app password');
    assert.equal(app.mcpPasswordHelp('tagging'), 'Not set');
});

test('generating asks for the page server\'s password and shows it on that page only', async () => {
    const requests = [];
    const created = { created_at: '2026-12-15T00:00:00Z' };
    const { app } = mcpApp({
        requests,
        responses: [
            [200, { ...ACCESS, app_password: created, new_app_password: 'tn_editor' }],
            [200, { ...ACCESS, read_only_app_password: created, new_app_password: 'tn_reader' }],
            [200, { ...ACCESS }],
        ],
    });

    await app.generateMcpPassword('tagging');
    assert.equal(app.mcpNewPassword.tagging, 'tn_editor');
    assert.equal(app.mcpNewPassword.access, '');
    assert.equal('new_app_password' in app.accessData, false, 'the password is kept in one place');
    await app.generateMcpPassword('access');
    assert.equal(app.mcpNewPassword.access, 'tn_reader');
    assert.equal(app.mcpNewPassword.tagging, 'tn_editor');
    app.mcpForget('tagging');
    assert.equal(app.mcpNewPassword.tagging, '');
    await app.generateMcpPassword('access', true);
    assert.equal(app.mcpNewPassword.access, '', 'revoking forgets the shown password');

    assert.deepEqual(requests, [
        'POST /api/access/app-password?read_only=false',
        'POST /api/access/app-password?read_only=true',
        'DELETE /api/access/app-password?read_only=true',
    ]);
});

test('the setup prompt points to the guide and carries the password only when asked', () => {
    const { app } = mcpApp();

    const prompt = app.mcpSetupPrompt('tagging');
    assert.match(prompt, /^Set up the "tweetnook-tagging" MCP connection to my TweetNook archive\.\n\n/);
    assert.match(prompt, /\nEndpoint: http:\/\/nook\.lan:8000\/mcp\/tagging\nSetup guide: http:\/\/nook\.lan:8000\/setup\/mcp-tagging\.md\n/);
    assert.doesNotMatch(prompt, /only on the computer TweetNook runs on/, 'a network address needs no caveat');
    assert.match(prompt, /Don't ask me for the app password/);

    app.mcpNewPassword = { ...app.mcpNewPassword, tagging: 'tn_editor' };
    assert.doesNotMatch(app.mcpSetupPrompt('tagging'), /tn_editor/, 'not without the tick');
    app.mcpIncludePassword = { ...app.mcpIncludePassword, tagging: true };
    assert.match(app.mcpSetupPrompt('tagging'), /The app password is tn_editor\./);
    app.mcpForget('tagging');
    assert.doesNotMatch(app.mcpSetupPrompt('tagging'), /tn_editor/);
    assert.equal(app.mcpIncludePassword.tagging, false, 'forgetting also unticks it');

    // The prompt is the first of the page's snippets, as it would be copied.
    const [first] = app.mcpSnippets('tagging');
    assert.equal(first.key, 'prompt');
    assert.equal(first.text, app.mcpSetupPrompt('tagging'));

    assert.equal(app.mcpTaggingPrompt(),
        'Tag my TweetNook archive with the tweetnook-tagging MCP server. Call its status tool first, then follow the instructions it gives.');
});

test('manual configuration names the connection, its endpoint and the pinned proxy', () => {
    const { scripts } = mcpApp();
    const archive = scripts.nookMcpSnippets('http://nook.lan:8000', MCP, 'archive', 'tn_reader');
    assert.deepEqual(Array.from(archive, snippet => snippet.key), ['claude', 'codex', 'desktop', 'json', 'curl']);
    for (const { text } of archive) assert.match(text, /tn_reader/);
    assert.equal(archive[0].text,
        'claude mcp add --transport http --scope user tweetnook-archive http://nook.lan:8000/mcp/archive --header "Authorization: Bearer tn_reader"');
    assert.match(archive[1].text, /^\[mcp_servers\.tweetnook-archive\]\nurl = "http:\/\/nook\.lan:8000\/mcp\/archive"\n/);
    const desktop = JSON.parse(archive[2].text).mcpServers['tweetnook-archive'];
    assert.deepEqual(Array.from(desktop.args), ['mcp-proxy==9.8.7', '--transport', 'streamablehttp',
        '--headers', 'X-TweetNook-Client', 'Claude Desktop', 'http://nook.lan:8000/mcp/archive']);
    assert.equal(desktop.env.API_ACCESS_TOKEN, 'tn_reader');
    assert.equal(JSON.parse(archive[3].text).mcpServers['tweetnook-archive'].headers.Authorization, 'Bearer tn_reader');

    // Tagging's password is for agents, not scripts, and a missing one is a placeholder.
    const tagging = scripts.nookMcpSnippets('http://nook.lan:8000', MCP, 'tagging', '');
    assert.deepEqual(Array.from(tagging, snippet => snippet.key), ['claude', 'codex', 'desktop', 'json']);
    for (const { text } of tagging) {
        assert.match(text, /YOUR_APP_PASSWORD/);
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
    assert.match(local.mcpSetupPrompt('access'),
        /Endpoint: http:\/\/localhost:8000\/mcp\/archive\n[\s\S]*These addresses work only on the computer TweetNook runs on\. To set up a client on another computer, use http:\/\/192\.0\.2\.7:8000 in place of http:\/\/localhost:8000\./);
    assert.equal(local.mcpNetworkEndpoint('access'), 'http://192.0.2.7:8000/mcp/archive');
    assert.equal(local.mcpPlainHttp(), false, 'the password stays on this device');
    local.accessData = { ...ACCESS, network_url: null };
    assert.equal(local.mcpNetworkEndpoint('access'), '');
    assert.match(local.mcpSetupPrompt('access'), /TweetNook accepts connections only from that computer, so the client must run there too\./);

    assert.equal(local.mcpAddressNote('access'), 'Works on this computer only. To allow other devices, change the address under Access → Network.');
    local.accessData = { ...ACCESS };
    assert.equal(local.mcpAddressNote('access'), 'Works on this computer only. From another device, use:');

    const lan = mcpApp().app;
    assert.equal(lan.mcpLocalAddress(), false);
    assert.equal(lan.mcpPlainHttp(), true);
    assert.equal(lan.mcpAddressNote('access'), 'Plain HTTP: the app password crosses your network unencrypted.');
    assert.equal(mcpApp({ origin: 'https://nook.example.com' }).app.mcpAddressNote('access'), '');
    assert.equal(mcpApp({ origin: 'https://nook.example.com' }).app.mcpPlainHttp(), false);
});

test('each page forgets its shown password when it is left', () => {
    const html = pageHtml();
    assert.match(html, /x-effect="if \(mcpNewPassword\.access && \(!showSettingsModal \|\| settingsTab !== 'access'[^"]*\) mcpForget\('access'\)"/);
    assert.match(html, /x-effect="if \(mcpNewPassword\.tagging && \(!showSettingsModal \|\| settingsTab !== 'addons' \|\| nookAddon !== 'agent-tagging'[^"]*\) mcpForget\('tagging'\)"/);
    // Each page includes the connection once, naming itself.
    for (const page of ['access', 'tagging', 'setup']) {
        assert.equal((html.match(new RegExp(`x-data="\\{ mcpPage: '${page}' \\}"`, 'g')) || []).length, 1, page);
    }
    assert.equal((html.match(/<div class="nook-mcp" x-data=/g) || []).length, 3);
});

run();
