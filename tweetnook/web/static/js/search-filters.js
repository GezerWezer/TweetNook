// The filters a search accepts, as storage/search_query.py defines them.

// Filters whose value is edited inside its capsule, so spaces stay part of the
// value without typing quotes.
const BOX_FILTER_KEYS = ['tag'];

// Filters that take several values joined by commas, any of which can match.
const LIST_FILTER_KEYS = ['from', 'to', 'mentions', 'has', 'is', 'in', 'filter', 'conversation_id',
    'quoted_tweet_id', 'url', 'source', 'card_name', 'tag', 'hashtag', 'lang'];

const DATE_FILTER_KEYS = ['since', 'until', 'added_since', 'added_until'];
const NUMBER_FILTER_KEYS = ['since_time', 'until_time', 'since_id', 'max_id',
    'min_retweets', 'min_faves', 'min_replies'];

// Every filter drawn as a capsule from plain query text.
const CAPSULE_FILTER_KEYS = [...LIST_FILTER_KEYS, ...DATE_FILTER_KEYS, ...NUMBER_FILTER_KEYS]
    .filter(key => !BOX_FILTER_KEYS.includes(key));

// The older filter: forms, which has: and is: replace.
const LEGACY_FILTER_VALUES = ['articles', 'media', 'images', 'videos', 'native_video', 'links',
    'replies', 'quote', 'nativeretweets', 'self_threads', 'threads', 'verified'];

function filterKey(prefix) {
    return prefix.toLowerCase().replace(/^-|:$/g, '');
}

function isListFilter(prefix) {
    return LIST_FILTER_KEYS.includes(filterKey(prefix));
}

function isFilterDate(value) {
    const time = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN;
    // Some browsers roll February 30 over to March instead of refusing it.
    return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

// Whether a search accepts this value for a date or number filter.
function isFilterBoundary(key, value) {
    if (DATE_FILTER_KEYS.includes(key)) {
        if (isFilterDate(value)) return true;
        const [, date, time] = value.match(/^([\d-]{10})(t\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:z|[+-]\d{2}:\d{2})?)$/i) || [];
        return key.startsWith('added_') && Boolean(time) && isFilterDate(date)
            && !Number.isNaN(Date.parse((date + time).toUpperCase()));
    }
    if (key.endsWith('_time')) return /^-?\d+(\.\d+)?$/.test(value);
    // IDs and counts are stored as signed 64-bit integers.
    return /^-?\d+$/.test(value) && BigInt.asIntN(64, BigInt(value)) === BigInt(value);
}

function listedValues(value) {
    return value.split(',').map(part => part.trim()).filter(Boolean);
}
