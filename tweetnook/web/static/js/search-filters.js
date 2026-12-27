// The filters a search accepts, as storage/search_query.py defines them.

// Filters whose value is edited inside its capsule, so spaces stay part of the
// value without typing quotes.
const BOX_FILTER_KEYS = ['tag'];

// Filters that take several values joined by commas, any of which can match.
const LIST_FILTER_KEYS = ['from', 'to', 'mentions', 'has', 'is', 'in', 'filter', 'conversation_id',
    'quoted_tweet_id', 'url', 'source', 'card_name', 'tag', 'hashtag', 'lang'];

function isListFilter(prefix) {
    return LIST_FILTER_KEYS.includes(prefix.toLowerCase().replace(/^-|:$/g, ''));
}

function listedValues(value) {
    return value.split(',').map(part => part.trim()).filter(Boolean);
}
