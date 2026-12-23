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

test('the server address brackets an IPv6 host', () => {
    const app = accessApp([], []);
    app.accessData = { ...ACCESS, host: '::1' };
    assert.equal(app.accessServerAddress(), '[::1]:8000');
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

test('Access is a Settings page with its own nav entry, hidden in the demo', () => {
    const html = pageHtml();
    assert.match(html, /id="nook-nav-access"[^>]*x-show="!isDemo"/);
    assert.match(html, /x-show="settingsTab === 'access'"/);
    // Both MCP connections, with their app passwords, live in Add-ons; Access links to each.
    // Automated tagging's page links to agent tagging too. Each opens the add-on's setup until it's done.
    assert.equal((html.match(/@click="nookOpenAddon\(\$data, 'agent-tagging'\)"/g) || []).length, 2);
    assert.equal((html.match(/@click="nookOpenAddon\(\$data, 'agent-search'\)"/g) || []).length, 1);
    const start = html.indexOf('<!-- Access:');
    const end = html.indexOf('<!-- Activity Section -->') > start ? html.indexOf('<!-- Activity Section -->') : html.length;
    const access = html.slice(start, end);
    assert.doesNotMatch(access, /<select\b/);
    assert.doesNotMatch(access.slice(0, access.indexOf('nook-access-login-title')), /mcpPage/);
});


run();
