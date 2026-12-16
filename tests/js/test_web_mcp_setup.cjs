'use strict';

// Connecting an AI client to an MCP server (features/mcp-setup.js): the archive's on Add-ons >
// Agent search via MCP, tagging's on Add-ons > Agent tagging, and each on its page in Setup.

const assert = require('node:assert/strict');
const { pageHtml } = require('./page_scripts.cjs');
const { browserContext, loadScripts, test, run } = require('./web_harness.cjs');

const MCP = {
    proxy_version: '9.8.7',
    archive: { name: 'tweetnook-archive', path: '/mcp/archive', guide: '/setup/mcp-archive.md', token_variable: 'TWEETNOOK_ARCHIVE_TOKEN', read_only: true },
    tagging: { name: 'tweetnook-tagging', path: '/mcp/tagging', guide: '/setup/mcp-tagging.md', token_variable: 'TWEETNOOK_TAGGING_TOKEN', read_only: false },
};
const ACCESS = { password_set: true, app_password: 'tn_editor', read_only_app_password: 'tn_reader', host: '0.0.0.0', port: 8000, network_url: 'http://192.0.2.7:8000', mcp: MCP };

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

    assert.equal(app.mcpEndpoint('search'), 'http://nook.lan:8000/mcp/archive');
    assert.equal(app.mcpEndpoint('setup'), 'http://nook.lan:8000/mcp/archive');
    assert.equal(app.mcpEndpoint('tagging'), 'http://nook.lan:8000/mcp/tagging');
    assert.equal(app.mcpEndpoint('setupTagging'), 'http://nook.lan:8000/mcp/tagging');
    assert.equal(app.mcpPasswordLabel('search'), 'Read-only app password');
    assert.equal(app.mcpPassword('search'), 'tn_reader');
    assert.equal(app.mcpPassword('setup'), 'tn_reader');
    assert.equal(app.mcpPasswordLabel('tagging'), 'Read-and-edit app password');
    assert.equal(app.mcpPassword('setupTagging'), 'tn_editor');
});

test('opening a page makes its server\'s password, and regenerating replaces only that one', async () => {
    const requests = [];
    const { app } = mcpApp({
        requests,
        responses: [
            [200, { ...ACCESS, read_only_app_password: null }],
            [200, { ...ACCESS }],
            [200, { ...ACCESS, read_only_app_password: 'tn_reader_2' }],
            [200, { ...ACCESS }],
        ],
    });
    app.accessData = null;

    await app.openMcpAccess('tagging');
    assert.equal(app.mcpPassword('tagging'), 'tn_editor');
    assert.equal(app.mcpPassword('search'), '');
    await app.openMcpAccess('setup');
    assert.equal(app.mcpPassword('search'), 'tn_reader');
    await app.regenerateMcpPassword('search');
    assert.equal(app.mcpPassword('search'), 'tn_reader_2');
    assert.equal(app.mcpPassword('tagging'), 'tn_editor');
    assert.equal(app.accessBusy, '');
    // The add-ons list reads the states without making anything.
    await app.loadMcpAccess();

    assert.deepEqual(requests, [
        'POST /api/access/app-password?read_only=false',
        'POST /api/access/app-password?read_only=true',
        'POST /api/access/app-password?read_only=true&replace=true',
        'GET /api/access',
    ]);
});

test('the setup prompt points to the guide and always carries the password', () => {
    const { app } = mcpApp();

    const prompt = app.mcpSetupPrompt('tagging');
    assert.match(prompt, /^Set up the "tweetnook-tagging" MCP connection to my TweetNook archive\.\n\n/);
    assert.match(prompt, /\nEndpoint: http:\/\/nook\.lan:8000\/mcp\/tagging\nSetup guide: http:\/\/nook\.lan:8000\/setup\/mcp-tagging\.md\n/);
    assert.doesNotMatch(prompt, /only on the computer TweetNook runs on/, 'a network address needs no caveat');
    assert.match(prompt, /The app password is tn_editor\. Store it only where the guide says/);
    assert.match(app.mcpSetupPrompt('setup'), /The app password is tn_reader\./);

    // Manual setup is each client's configuration; the prompt has its own button.
    assert.deepEqual(Array.from(app.mcpSnippets('tagging'), snippet => snippet.key), ['claude', 'codex', 'desktop', 'json']);

    // Until the page has its password there is nothing to copy.
    app.accessData = { ...ACCESS, app_password: null };
    assert.equal(app.mcpSetupPrompt('tagging'), '');
    assert.equal(app.mcpSnippets('tagging').length, 0);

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

test('Agent search via MCP is an add-on beside Agent tagging, listed as set up once it has a password', () => {
    const html = pageHtml();
    const search = html.indexOf('data-addon="agent-search"');
    assert.ok(search > 0 && search < html.indexOf('data-addon="agent-tagging"'));
    assert.match(html, /<template x-if="nookAddon === 'agent-search'">/);

    const context = browserContext();
    const { nookAddonsPage, nookAddonTitle } = loadScripts(context, ['features/addons.js'], '({nookAddonsPage, nookAddonTitle})');
    assert.equal(nookAddonTitle('agent-search'), 'Agent search via MCP');
    context.nookOcrMethods = context.nookAgentTagging = () => ({});
    const page = nookAddonsPage();
    assert.deepEqual({ ...page.searchState.call({ accessData: null }) }, { kind: 'loading', label: 'Loading…' });
    assert.deepEqual({ ...page.searchState.call({ accessData: { read_only_app_password: null } }) }, { kind: 'off', label: 'Not set up' });
    assert.deepEqual({ ...page.searchState.call({ accessData: { read_only_app_password: 'tn_reader' } }) },
        { kind: 'ready', label: 'Set up' });
});

test('each page includes the connection once, and Setup\'s pages fit their dialog', () => {
    const html = pageHtml();
    for (const page of ['search', 'tagging', 'setup', 'setupTagging']) {
        assert.equal((html.match(new RegExp(`x-data="\\{ mcpPage: '${page}' \\}"`, 'g')) || []).length, 1, page);
    }
    assert.equal((html.match(/<div class="nook-mcp setup-fit" x-data=/g) || []).length, 4);
    // Nothing is shown once, so nothing has to be forgotten.
    assert.doesNotMatch(html, /mcpForget|mcpNewPassword|YOUR_APP_PASSWORD/);

    // Setup's dialog doesn't scroll: its pages leave out the password row, and manual setup
    // takes the page there, its configuration scrolling on its own.
    const { app } = mcpApp();
    assert.deepEqual(['search', 'tagging', 'setup', 'setupTagging'].map(page => app.mcpInSetup(page)), [false, false, true, true]);
    assert.match(html, /<div class="nook-access-actions nook-mcp-row" x-show="!mcpInSetup\(mcpPage\)">\s*<div class="nook-config-copy">\s*<span class="nook-config-label" x-text="mcpPasswordLabel\(mcpPage\)">/);
    app.mcpManual = { search: true, setup: true };
    assert.equal(app.mcpManualOnly('search'), false, 'Settings shows manual setup below the rows');
    assert.equal(app.mcpManualOnly('setup'), true);
    assert.equal(app.mcpManualOnly('setupTagging'), false);
    assert.match(html, /<pre class="setup-fit-scroll" x-text="snippet\.text">/);
});

test('the block leads with the setup prompt and ends with where it works', () => {
    const html = pageHtml();
    const start = html.indexOf('<div class="nook-mcp setup-fit"');
    const block = html.slice(start, html.indexOf('<p class="nook-mcp-note"', start) + 200);
    const order = ['Copy setup prompt', 'mcpPasswordLabel(mcpPage)', 'Manual setup', 'Server URL', 'nook-mcp-clients', 'class="nook-mcp-note"'];
    const positions = order.map(text => block.indexOf(text));
    assert.ok(positions.every(position => position > 0), String(positions));
    assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'in this order');
    // The prompt is the block's one full-width action.
    assert.match(block, /<div class="nook-mcp-prompt" x-show="!mcpManualOnly\(mcpPage\)">\s*<button type="button" class="nook-button is-lg is-primary is-block"[^>]*copyMcpText\(mcpPage, 'prompt'/);
    // The smaller copy buttons hold both labels, so switching to "Copied" keeps their width.
    assert.equal((block.match(/<button[^>]*nook-copy-button[^>]*>\s*<span[^>]*>Copy<\/span><span[^>]*>Copied<\/span>/g) || []).length, 3);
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

test('copying the prompt or a configuration marks the page as set up', async () => {
    const { app } = mcpApp();
    const copied = [];
    let works = false;
    app.copyAccessText = async (key, text) => { copied.push([key, text]); return works; };
    await app.copyMcpText('setupTagging', 'prompt', 'the prompt');
    assert.deepEqual({ ...app.mcpCopied }, {}, 'a failed copy sets nothing up');
    works = true;
    await app.copyMcpText('setupTagging', 'prompt', 'the prompt');
    assert.deepEqual(copied, [['setupTagging:prompt', 'the prompt'], ['setupTagging:prompt', 'the prompt']]);
    assert.deepEqual({ ...app.mcpCopied }, { setupTagging: true });
});

run();
