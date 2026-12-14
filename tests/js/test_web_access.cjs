'use strict';

const assert = require('node:assert/strict');
const { pageHtml } = require('./page_scripts.cjs');
const { browserContext, loadScripts, test, run } = require('./web_harness.cjs');

function accessApp(responses, requests) {
    const context = browserContext();
    context.fetch = async (url, options = {}) => {
        requests.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
        const [status, body] = responses.shift();
        return { ok: status < 400, status, json: async () => body };
    };
    const { accessMethods, apiErrorMessage } = loadScripts(
        context, ['core/http.js', 'features/access.js'], '({accessMethods, apiErrorMessage})');
    assert.ok(apiErrorMessage);
    return accessMethods();
}

const ACCESS = { password_set: true, app_password: null, host: '0.0.0.0', port: 8000, read_only_app_password: null };

test('the MCP address goes with the kind of app password and uses the current origin', () => {
    const app = accessApp([], []);
    app.accessData = { ...ACCESS, host: '::1' };
    assert.equal(app.accessMcpUrl, 'http://localhost/mcp/archive');
    app.accessReadOnly = false;
    assert.equal(app.accessMcpUrl, 'http://localhost/mcp/tagging');
    assert.equal(app.accessServerAddress(), '[::1]:8000');
    assert.equal(app.accessSnippets().length, 0);
});

test('every setup snippet carries the bearer header and the server origin', () => {
    const { nookAccessSnippets } = loadScripts(browserContext(), ['features/access.js'], '({nookAccessSnippets})');
    const snippets = nookAccessSnippets('http://nook.local:8000', 'http://nook.local:8000/mcp/archive', 'tn_secret');
    assert.deepEqual(Array.from(snippets, snippet => snippet.key), ['claude', 'codex', 'json', 'curl']);
    for (const { text } of snippets) {
        assert.match(text, /Bearer tn_secret/);
        assert.match(text, /http:\/\/nook\.local:8000\/(mcp\/archive|api\/v1\/status)/);
    }
    assert.equal(snippets[0].text,
        'claude mcp add --transport http tweetnook http://nook.local:8000/mcp/archive --header "Authorization: Bearer tn_secret"');
    assert.equal(JSON.parse(snippets[2].text).mcpServers.tweetnook.headers.Authorization, 'Bearer tn_secret');
});

test('a generated app password is shown until the page is opened again', async () => {
    const requests = [];
    const app = accessApp([
        [200, ACCESS],
        [200, { ...ACCESS, app_password: { created_at: '2026-12-10T00:00:00Z' }, new_app_password: 'tn_once' }],
        [200, { ...ACCESS, app_password: { created_at: '2026-12-10T00:00:00Z' } }],
    ], requests);

    await app.fetchAccess();
    app.accessReadOnly = false;
    app.accessPort = 8123;
    await app.generateAppPassword();
    assert.equal(app.accessPort, 8123, 'generating a password must preserve an unsaved address');
    assert.equal(app.accessServerChanged(), true);
    assert.equal(app.accessNewAppPassword, 'tn_once');
    assert.equal('new_app_password' in app.accessData, false, 'dismissing the reveal must leave no second copy');
    assert.equal(app.accessSnippets().length, 4);
    await app.fetchAccess();

    assert.equal(app.accessNewAppPassword, '');
    assert.equal(app.accessSnippets().length, 0);
    assert.deepEqual(requests.map(({ url, method }) => `${method} ${url}`),
        ['GET /api/access', 'POST /api/access/app-password?read_only=false', 'GET /api/access']);
});

test('the login form checks the confirmation before sending and clears after saving', async () => {
    const requests = [];
    const app = accessApp([[200, ACCESS]], requests);

    app.accessPassword = 'one';
    app.accessPasswordConfirm = 'two';
    await app.changeLoginPassword();
    assert.equal(app.accessPasswordError, "Passwords don't match.");
    assert.equal(requests.length, 0);

    app.accessPasswordConfirm = 'one';
    await app.changeLoginPassword();
    assert.deepEqual(requests, [{ url: '/api/access/password', method: 'POST', body: { password: 'one', confirm_password: 'one' } }]);
    assert.equal(app.accessPassword, '');
    assert.equal(app.accessPasswordError, '');
});

test('signing out other browsers reports its result beside the button', async () => {
    const requests = [];
    const app = accessApp([[200, ACCESS], [503, { detail: { message: 'The new session key could not be saved. Check storage.' } }]], requests);

    await app.signOutOtherBrowsers();
    assert.equal(app.accessSessionsMessage, 'Other browsers are signed out.');
    await app.signOutOtherBrowsers();

    assert.equal(app.accessSessionsMessage, 'The new session key could not be saved. Check storage.');
    assert.equal(app.accessBusy, '');
    assert.deepEqual(requests.map(({ url, method }) => `${method} ${url}`),
        ['POST /api/access/sign-out-others', 'POST /api/access/sign-out-others']);
});

test('the address saves through configuration and only when changed', async () => {
    const requests = [];
    const app = accessApp([[200, ACCESS], [200, {}], [200, { ...ACCESS, port: 8123 }]], requests);

    await app.fetchAccess();
    assert.equal(app.accessServerChanged(), false);
    app.accessPort = '8123';
    assert.equal(app.accessServerChanged(), true);
    await app.saveAccessServer();

    assert.deepEqual(requests[1].body, { changes: { 'web.host': '0.0.0.0', 'web.port': 8123 } });
    assert.equal(app.accessServerChanged(), false);
    assert.match(app.accessServerMessage, /Restart/);
});

test('the app password row says when it was made and whether it is checked', () => {
    const app = accessApp([], []);
    assert.equal(app.accessAppPasswordHelp(), '');
    app.accessData = { ...ACCESS };
    assert.equal(app.accessAppPasswordHelp(), '');
    app.accessData = { ...ACCESS, password_set: false };
    assert.equal(app.accessAppPasswordHelp(), 'Not checked until a web password is set');
    app.accessReadOnly = false;
    app.accessData = { ...ACCESS, app_password: { created_at: '2026-12-10T12:00:00Z' } };
    assert.match(app.accessAppPasswordHelp(), /^Made .*2026$/);
    app.accessData = { ...ACCESS, password_set: false, app_password: { created_at: '2026-12-10T12:00:00Z' } };
    assert.match(app.accessAppPasswordHelp(), /^Made .*2026 · Not checked until a web password is set$/);
});

test('Access is a Settings page with its own nav entry, hidden in the demo', () => {
    const html = pageHtml();
    assert.match(html, /id="nook-nav-access"[^>]*x-show="!isDemo"/);
    assert.match(html, /x-show="settingsTab === 'access'"/);
    assert.match(html, /@click="nookSettingsNavigate\(\$data, 'access'\)">Connect an agent<\/button>/);
    const start = html.indexOf('<!-- Access:');
    const end = html.indexOf('<!-- Activity Section -->') > start ? html.indexOf('<!-- Activity Section -->') : html.length;
    const access = html.slice(start, end);
    assert.doesNotMatch(access, /<select\b/);
    assert.match(access, /Programs using the current one stop working/);
});

test('the default read-only credential rotates and revokes separately', async () => {
    const requests = [];
    const writer = {created_at: '2026-12-10T00:00:00Z'};
    const app = accessApp([
        [200, {...ACCESS, app_password: writer, read_only_app_password: {created_at: '2025-12-10T00:00:00Z'}, new_app_password: 'tn_once'}],
        [200, {...ACCESS, app_password: writer}],
    ], requests);
    await app.generateAppPassword();
    assert.match(app.accessAppPasswordHelp(), /2025/);
    app.accessNewAppPassword = '';
    await app.generateAppPassword(true);
    assert.equal(app.selectedAppPassword(), null);
    app.accessReadOnly = false;
    assert.equal(app.selectedAppPassword(), writer);
    assert.deepEqual(requests.map(({url, method}) => [url, method]), [
        ['/api/access/app-password?read_only=true', 'POST'],
        ['/api/access/app-password?read_only=true', 'DELETE'],
    ]);
});

run();
