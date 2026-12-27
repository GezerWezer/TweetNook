'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pageHtml } = require('./page_scripts.cjs');
const { ROOT, browserContext, loadScripts, test, run } = require('./web_harness.cjs');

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
    assert.deepEqual([app.accessPassword, app.accessPasswordConfirm], ['', '']);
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

    assert.deepEqual(requests, [
        { url: '/api/access', method: 'GET', body: null },
        { url: '/api/config', method: 'POST', body: { changes: { 'web.host': '0.0.0.0', 'web.port': 8123 } } },
        { url: '/api/access', method: 'GET', body: null },
    ]);
    assert.equal(app.accessServerChanged(), false);
    assert.match(app.accessServerMessage, /Restart/);
});

test('Access is a Settings page, and it and Add-ons, which need a server, are hidden in the demo', () => {
    const html = pageHtml();
    assert.match(html, /id="nook-nav-access"[^>]*x-show="!isDemo"/);
    assert.match(html, /id="nook-nav-addons"[^>]*x-show="!isDemo"/);
    assert.match(html, /x-show="settingsTab === 'access'"/);
    // Both MCP connections, with their app passwords, live in Add-ons; Access links to each, which
    // opens the add-on's setup until it's done.
    const access = fs.readFileSync(path.join(ROOT, 'tweetnook/web/fragments/settings/access.html'), 'utf8');
    for (const key of ['agent-search', 'agent-tagging']) assert.ok(access.includes(`@click="nookOpenAddon($data, '${key}')"`), key);
    assert.doesNotMatch(access, /mcpPage/);
    // An address that hasn't changed can't be saved.
    assert.match(access, /<button type="submit"[^>]* :disabled="!!accessBusy \|\| !accessServerChanged\(\)" x-text="accessBusy === 'server'/);
    // What Setup had a page for: the X login, and going through it again.
    assert.match(access, /@click="rerunSetup\(2\)"/);
    assert.match(access, /@click="rerunSetup\(\)"/);
});


run();
