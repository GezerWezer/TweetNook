/**
 * The API reference page (/api/docs, routes/api_docs.py). RapiDoc draws the
 * reference in Classic Light or Classic Dark, painted by themes.js so the
 * colours, the accent picked in Settings and the font are the app's.
 * api-docs.css hands them to RapiDoc's tokens, and RapiDoc's
 * color-scheme="auto" follows the color-scheme paintTheme sets on <html>.
 */

const API_DOCS_SCHEME_KEY = 'tvx-api-docs-scheme';

// The scheme the page opens in: the one last picked here, else that of the
// app's theme, which themes.js has painted by now (a light one adds the
// light class to <html>).
function apiDocsInitialScheme() {
    try {
        const saved = localStorage.getItem(API_DOCS_SCHEME_KEY);
        if (saved === 'light' || saved === 'dark') return saved;
    } catch { /* Storage can be blocked. */ }
    return document.documentElement.classList.contains('light') ? 'light' : 'dark';
}

function apiDocsPaint(scheme) {
    try {
        paintTheme(scheme === 'light' ? 'classic-light' : 'classic-dark');
    } catch { /* The theme's colours are set before paintTheme reads the saved accent. */ }
}

function apiDocsLabelToggle(button, scheme) {
    const label = `Switch to ${scheme === 'light' ? 'Classic Dark' : 'Classic Light'}`;
    button.setAttribute('aria-label', label);
    button.title = label;
}

// RapiDoc jumps to a section (from the sidebar, a search match or the URL's
// hash) with scrollTo({ top }) on its main column, which ignores
// scroll-padding. In the wide layout the glass header covers the top of that
// column (api-docs.css sets --api-docs-scroll-offset to its height), so each
// jump stops that much short and the section starts below the header.
function apiDocsOffsetJumps(rapiDoc) {
    const main = rapiDoc.shadowRoot?.querySelector('.main-content');
    if (!main || main.apiDocsJumpsOffset) return;
    const scrollTo = main.scrollTo;
    main.scrollTo = function (options, ...rest) {
        if (options && typeof options === 'object' && options.top > 0) {
            const offset = parseFloat(
                getComputedStyle(rapiDoc).getPropertyValue('--api-docs-scroll-offset')) || 0;
            options = { ...options, top: Math.max(0, options.top - offset) };
        }
        return scrollTo.call(this, options, ...rest);
    };
    main.apiDocsJumpsOffset = true;
}

let apiDocsScheme = apiDocsInitialScheme();
apiDocsPaint(apiDocsScheme);

document.addEventListener('DOMContentLoaded', () => {
    // RapiDoc has drawn its main column when the spec loads, before it jumps
    // to the URL's hash.
    const rapiDoc = document.querySelector('rapi-doc');
    rapiDoc?.addEventListener('spec-loaded', () => {
        apiDocsOffsetJumps(rapiDoc);
        // The search popup's box, worded as the app's search fields are.
        const search = rapiDoc.shadowRoot?.getElementById('input-advanced-search-dialog');
        if (search) search.placeholder = 'Search the reference';
    });

    const button = document.querySelector('.api-docs-scheme');
    apiDocsLabelToggle(button, apiDocsScheme);
    button.addEventListener('click', () => {
        apiDocsScheme = apiDocsScheme === 'light' ? 'dark' : 'light';
        try {
            localStorage.setItem(API_DOCS_SCHEME_KEY, apiDocsScheme);
        } catch { /* The choice lasts until the page is reloaded. */ }
        apiDocsPaint(apiDocsScheme);
        apiDocsLabelToggle(button, apiDocsScheme);
    });
});
