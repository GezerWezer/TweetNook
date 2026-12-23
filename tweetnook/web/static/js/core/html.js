/**
 * Auto-escaping HTML templates for markup built as strings (feed cards, quotes, media).
 *
 * html`<a href="${url}">${name}</a>` escapes every interpolated value, so archived text can't
 * add markup by being left out of an escapeHTML call. Values that are already markup pass
 * through unchanged: the result of another html`` template, or rawHTML() for trusted
 * constants such as icon SVGs. Arrays are joined, each item escaped on its own. Links still
 * need httpURL: escaping keeps a value inside its attribute, not a javascript: URL out of href.
 */

// Same escaping as the app's escapeHTML method, which calls this; like it, empty values
// (0 included) give an empty string. Most values need no escaping, and one test is
// cheaper than five replace passes.
const ESCAPED_CHARACTER = /[&<>"']/;
function escapeHTML(value) {
    if (!value) return '';
    const text = String(value);
    if (!ESCAPED_CHARACTER.test(text)) return text;
    return text.replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// An http(s) URL resolved against the page, or '#' for anything else, unescaped for html``.
// The app's safeURL method returns the same URL escaped, for markup built without html``.
function httpURL(value) {
    if (!value || value === '#') return '#';
    // A chat app's sandbox gives the card page the origin "null", and a base that is no URL
    // makes even an absolute address throw.
    const origin = globalThis.location?.origin;
    try {
        const parsed = new URL(value, origin && origin !== 'null' ? origin : 'http://localhost');
        return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : '#';
    } catch (_) {
        return '#';
    }
}

class SafeHTML {
    constructor(markup) {
        this.markup = markup;
    }

    toString() {
        return this.markup;
    }
}

function rawHTML(markup) {
    return markup instanceof SafeHTML ? markup : new SafeHTML(String(markup ?? ''));
}

// null, undefined and false render nothing, so `${condition && html`...`}` works; 0 renders "0".
function htmlValue(value) {
    if (value === null || value === undefined || value === false) return '';
    if (value instanceof SafeHTML) return value.markup;
    if (Array.isArray(value)) return value.map(htmlValue).join('');
    return escapeHTML(String(value));
}

function html(strings, ...values) {
    let markup = strings[0];
    for (let index = 0; index < values.length; index++) markup += htmlValue(values[index]) + strings[index + 1];
    return new SafeHTML(markup);
}
