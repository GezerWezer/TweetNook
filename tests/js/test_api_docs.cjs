'use strict';

const assert = require('node:assert/strict');
const { browserContext, loadScripts, test, run } = require('./web_harness.cjs');

// The API reference page (/api/docs): themes.js paints the app's theme, then
// api-docs.js repaints the page in one of the two classic themes.
function openPage({ appTheme = null, pageScheme = null } = {}) {
    const context = browserContext('/api/docs');
    if (appTheme) context.localStorage.setItem('tvx-theme', appTheme);
    if (pageScheme) context.localStorage.setItem('tvx-api-docs-scheme', pageScheme);
    const button = {
        attributes: {},
        listeners: {},
        setAttribute(name, value) { this.attributes[name] = value; },
        addEventListener(type, listener) { this.listeners[type] = listener; },
    };
    const findElement = context.document.querySelector;
    context.document.querySelector = selector => (
        selector === '.api-docs-scheme' ? button : findElement(selector));
    loadScripts(context, ['themes.js', 'api-docs.js'], 'null');
    context.__state.events.get('document:DOMContentLoaded')();
    return { context, button, root: context.document.documentElement };
}

test('the reference opens in the classic theme on the same side as the app theme', () => {
    assert.equal(openPage({ appTheme: 'dracula' }).root.dataset.theme, 'classic-dark');
    assert.equal(openPage({ appTheme: 'flexoki-light' }).root.dataset.theme, 'classic-light');
    // A bevelled theme's edge doesn't follow it onto the page.
    const fromWindows = openPage({ appTheme: 'windows-95' }).root;
    assert.equal(fromWindows.dataset.theme, 'classic-light');
    assert.equal(fromWindows.dataset.edge, 'flat');
    // With no theme saved the app starts in Classic Light, and so does the page.
    assert.equal(openPage().root.dataset.theme, 'classic-light');
});

test('the toggle switches classic themes and the page remembers the choice', () => {
    const { context, button, root } = openPage({ appTheme: 'classic-light' });
    assert.equal(button.attributes['aria-label'], 'Switch to Classic Dark');

    button.listeners.click();
    assert.equal(root.dataset.theme, 'classic-dark');
    assert.equal(context.__state.cssProperties.get('--bg-primary'), '#000000');
    assert.equal(context.localStorage.getItem('tvx-api-docs-scheme'), 'dark');
    assert.equal(button.attributes['aria-label'], 'Switch to Classic Light');
    assert.equal(button.title, 'Switch to Classic Light');

    // The page's own choice outranks the app's theme on the next visit.
    assert.equal(openPage({ appTheme: 'classic-light', pageScheme: 'dark' }).root.dataset.theme, 'classic-dark');
});

test('the reference keeps the accent picked for a classic theme in Settings', () => {
    const context = browserContext('/api/docs');
    // The app's own theme, painted first, has another accent than the scheme the page opens in.
    context.localStorage.setItem('tvx-theme', 'classic-light');
    context.localStorage.setItem('tvx-accent-classic-light', '#00ba7c');
    context.localStorage.setItem('tvx-api-docs-scheme', 'dark');
    context.localStorage.setItem('tvx-accent-classic-dark', '#f91880');
    context.document.querySelector = () => ({ setAttribute() {}, addEventListener() {} });
    loadScripts(context, ['themes.js', 'api-docs.js'], 'null');
    assert.equal(context.__state.cssProperties.get('--accent-color'), '#f91880');
});

test('a jump to a section stops below the glass header', () => {
    const context = browserContext('/api/docs');
    const button = { setAttribute() {}, addEventListener() {} };
    const calls = [];
    const main = { scrollTo(...args) { calls.push(args); } };
    // The arguments come from the page's realm: compare plain copies.
    const lastCall = () => JSON.parse(JSON.stringify(calls.pop()));
    const search = {};
    const listeners = {};
    const rapiDoc = {
        addEventListener(type, listener) { listeners[type] = listener; },
        shadowRoot: {
            querySelector: selector => (selector === '.main-content' ? main : null),
            getElementById: id => (id === 'input-advanced-search-dialog' ? search : null),
        },
        computedStyle: { getPropertyValue: name => (name === '--api-docs-scroll-offset' ? '69px' : '') },
    };
    context.document.querySelector = selector => ({ 'rapi-doc': rapiDoc, '.api-docs-scheme': button })[selector];
    loadScripts(context, ['themes.js', 'api-docs.js'], 'null');
    context.__state.events.get('document:DOMContentLoaded')();
    listeners['spec-loaded']();
    listeners['spec-loaded'](); // A second spec load doesn't take the offset off twice.
    assert.equal(search.placeholder, 'Search the reference');

    main.scrollTo({ top: 1200, behavior: 'smooth' });
    assert.deepEqual(lastCall(), [{ top: 1131, behavior: 'smooth' }]);
    // The first section scrolls to the very top, and a jump never goes above it.
    main.scrollTo({ top: 0 });
    assert.deepEqual(lastCall(), [{ top: 0 }]);
    main.scrollTo({ top: 40 });
    assert.deepEqual(lastCall(), [{ top: 0 }]);
    main.scrollTo(0, 500);
    assert.deepEqual(lastCall(), [0, 500]);

    // The narrow layout has no glass header, and no offset.
    rapiDoc.computedStyle = { getPropertyValue: () => '' };
    main.scrollTo({ top: 1200 });
    assert.deepEqual(lastCall(), [{ top: 1200 }]);
});

run();
