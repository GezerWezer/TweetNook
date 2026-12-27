/* Search and ordering for the static demo's fixture. */
(function installDemoSearch(global) {
    'use strict';

    const structuredKeys = new Set([
        'from', 'to', 'mentions', 'since', 'until', 'since_time', 'until_time',
        'since_id', 'max_id', 'has', 'is', 'filter', 'min_retweets', 'min_faves',
        'min_replies', 'conversation_id', 'quoted_tweet_id', 'url', 'source',
        'card_name', 'tag', 'description', 'hashtag',
    ]);
    function fixtureDate(value) {
        const timestamp = Date.parse(value);
        return Number.isFinite(timestamp) ? timestamp / 1000 : null;
    }

    const filterValues = {
        has: ['article', 'media', 'image', 'video', 'links', 'note'],
        is: ['hidden', 'missing', 'quote', 'reply', 'resurrected', 'retweet', 'thread', 'uncaptured', 'verified'],
        filter: ['articles', 'images', 'links', 'media', 'native_video', 'nativeretweets',
            'quote', 'replies', 'self_threads', 'threads', 'verified', 'videos'],
    };
    // The archive's list (storage/spellings.py): contractions matched with and without the
    // apostrophe, but for those that read as another word without it.
    const contracted = new Map(("ain't aren't can't could've couldn't didn't doesn't don't hadn't hasn't "
        + "haven't he'd he's here's how's i'm i've isn't it'll it's let's mustn't shan't she's should've "
        + "shouldn't that'll that's there's they'd they'll they're they've wasn't we've weren't what's "
        + "when's where's who's why's won't would've wouldn't y'all you'd you'll you're you've")
        .split(' ').map(word => [word.replace("'", ''), word]));

    function otherSpellings(term) {
        if (term.startsWith('"') || term.endsWith('*')) return [];
        const word = casefold(term.replaceAll('\u2019', "'")).replace(/^[^\p{L}\p{N}_]+|[^\p{L}\p{N}_]+$/gu, '');
        if (contracted.has(word)) return [contracted.get(word)];
        const joined = word.replaceAll("'", '');
        if (contracted.get(joined) === word) return [joined];
        if (/^[\p{L}\p{N}_]+(?:[-\u2010\u2011][\p{L}\p{N}_]+)+$/u.test(word)) return [word.replace(/[-\u2010\u2011]/g, '')];
        return [];
    }

    const numericKeys = new Set(['since_time', 'until_time', 'since_id', 'max_id',
        'min_retweets', 'min_faves', 'min_replies']);
    const integerPattern = /^[+-]?\d+$/;
    const floatPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

    function numericValue(value) { return value.replace(/(?<=\d)_(?=\d)/g, ''); }

    class SearchError extends Error {
        constructor(message, status = 400) { super(message); this.status = status; }
    }

    function dateBoundary(value) {
        if (!/^\d{4}-\d{2}-\d{2}(?:_\d{2}:\d{2}:\d{2})?$/.test(value)) return null;
        const timestamp = fixtureDate(value.replace('_', 'T') + (value.includes('_') ? 'Z' : 'T00:00:00Z'));
        if (timestamp === null) return null;
        const normalized = new Date(timestamp * 1000).toISOString();
        return normalized.slice(0, 10) === value.slice(0, 10) ? timestamp : null;
    }

    function validateFilter(key, value) {
        if (!structuredKeys.has(key)) throw new SearchError(`Unsupported search filter: ${key}:`);
        if (!value) throw new SearchError(`Search filter ${key}: requires a value.`);
        if (filterValues[key] && !filterValues[key].includes(value)) {
            throw new SearchError(`Unsupported ${key}: value '${value}'. Expected one of: ${[...filterValues[key]].sort().join(', ')}.`);
        }
        if (key === 'description' && !value.split(/\s+/).some(word => word.replace(/\*+$/, ''))) {
            throw new SearchError('Search filter description: requires a word to match.');
        }
        if (['since', 'until'].includes(key) && dateBoundary(value) === null) {
            throw new SearchError(`Search filter ${key}: expects YYYY-MM-DD.`);
        }
        if (numericKeys.has(key)) {
            const numeric = numericValue(value);
            if (key.endsWith('_time')) {
                if (!floatPattern.test(numeric) || !Number.isFinite(Number(numeric))) {
                    throw new SearchError(`Search filter ${key}: expects a finite timestamp.`);
                }
            } else {
                if (!integerPattern.test(numeric)) throw new SearchError(`Search filter ${key}: expects a number.`);
                const number = BigInt(numeric);
                if (number < -(1n << 63n) || number >= (1n << 63n)) {
                    throw new SearchError(`Search filter ${key}: expects a signed 64-bit integer.`);
                }
            }
        }
    }

    function parseQuery(query) {
        const groups = [];
        let joinWithOr = false, negateNext = false, expectingClause = false;
        const tokens = String(query || '').match(/-?[\p{L}\p{N}_]+:(?:"[^"]*"|[^\s]+)|-?"[^"]*"|[^\s]+/gu) || [];
        for (let token of tokens) {
            if (token === 'OR' || token === 'AND') {
                if (!groups.length || joinWithOr || expectingClause) {
                    throw new SearchError(`${token} must appear between two search clauses.`);
                }
                joinWithOr = token === 'OR';
                expectingClause = true;
                continue;
            }
            if (token === 'NOT') {
                if (negateNext) throw new SearchError('NOT must be followed by a search clause.');
                negateNext = true;
                expectingClause = true;
                continue;
            }
            const negated = token.startsWith('-') !== negateNext;
            if (token.startsWith('-')) token = token.slice(1);
            negateNext = false;
            const filter = token.match(/^([\p{L}\p{N}_]+):("[^"]*"|[^\s]+)$/u);
            let clause;
            if (filter) {
                const key = filter[1].toLowerCase();
                const value = filter[2].replace(/^"(.*)"$/, '$1').toLowerCase();
                validateFilter(key, value);
                clause = {kind: 'filter', key, value, negated};
            } else if (token.startsWith('#') && token.length > 1) {
                clause = {kind: 'filter', key: 'hashtag', value: token.slice(1).toLowerCase(), negated};
            } else {
                if (!token.replace(/^"(.*)"$/, '$1').trim()) throw new SearchError('Search terms cannot be empty.');
                clause = {kind: 'text', value: token, spellings: [token, ...otherSpellings(token)], negated};
            }
            if (joinWithOr) groups.at(-1).push(clause);
            else groups.push([clause]);
            joinWithOr = false;
            expectingClause = false;
        }
        if (joinWithOr || negateNext || expectingClause) throw new SearchError('Search query cannot end with an operator.');
        return groups;
    }

    function inRanges(point, ranges) {
        let low = 0, high = ranges.length - 1;
        while (low <= high) {
            const middle = (low + high) >>> 1;
            const [start, end] = ranges[middle];
            if (point < start) high = middle - 1;
            else if (point > end) low = middle + 1;
            else return true;
        }
        return false;
    }

    // The generated tables use SQLite's own unicode61 folds, including its legacy
    // diacritic exceptions. Browser Unicode versions and normalization differ.
    function normalizedWords(value) {
        const unicode = global.TweetNookDemoUnicode;
        const words = [];
        let word = '';
        for (const char of String(value || '')) {
            const point = char.codePointAt(0);
            if (inRanges(point, unicode.separators)) {
                if (word) words.push(word);
                word = '';
            } else if (!inRanges(point, unicode.ignored)) word += unicode.folds[char] ?? char;
        }
        if (word) words.push(word);
        return words;
    }

    function textColumns(tweet) {
        return [tweet.author?.username, tweet.author?.display_name, tweet.text, tweet._demo?.note_tweet_text]
            .map(normalizedWords);
    }

    function searchableText(tweet) {
        return [tweet.text, tweet.author?.display_name, tweet.author?.username].filter(Boolean).join(' ').toLowerCase();
    }

    function phraseSpec(value) {
        const quoted = value.startsWith('"') && value.endsWith('"');
        const prefix = !quoted && /^[\p{L}\p{N}_]+\*$/u.test(value);
        return {words: normalizedWords(quoted ? value.slice(1, -1) : value), prefix};
    }

    function phraseFrequency(columns, spec) {
        if (!spec.words.length) return 0;
        let frequency = 0;
        for (const words of columns) {
            for (let i = 0; i <= words.length - spec.words.length; i++) {
                if (spec.words.every((word, j) => spec.prefix && j === spec.words.length - 1
                    ? words[i + j].startsWith(word) : words[i + j] === word)) frequency++;
            }
        }
        return frequency;
    }

    function matchesText(tweet, token) {
        const columns = textColumns(tweet);
        return token.spellings.some(term => phraseFrequency(columns, phraseSpec(term)) > 0);
    }

    function casefold(value) {
        return Array.from(String(value || ''), char => global.TweetNookDemoUnicode.casefolds[char] ?? char).join('');
    }

    function asciiLower(value) {
        return String(value || '').replace(/[A-Z]/g, char => char.toLowerCase());
    }

    function like(value, pattern) {
        const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('%', '.*').replaceAll('_', '.');
        return new RegExp(escaped, 'su').test(asciiLower(value));
    }

    function boolValue(value) {
        return Boolean(value && value !== '0' && value !== 'false');
    }

    function matchesFilter(tweet, key, rawValue) {
        const value = String(rawValue || '').toLowerCase();
        const legacy = tweet._demo?.raw?.legacy || {};
        const engagement = tweet._demo?.engagement || {};
        if (key === 'from') return asciiLower(tweet.author?.username) === value.replaceAll('@', '');
        if (key === 'to') return asciiLower(tweet.in_reply_to?.username) === value.replaceAll('@', '');
        if (key === 'mentions') return (tweet._demo?.mentions || []).some(item => asciiLower(item) === value.replaceAll('@', ''));
        if (key === 'since' || key === 'until') {
            const boundary = dateBoundary(rawValue);
            const created = fixtureDate(tweet.created_at);
            if (boundary === null || created === null) return false;
            return key === 'since' ? created >= boundary : created < boundary;
        }
        if (key === 'since_time' || key === 'until_time') {
            const boundary = Number(numericValue(rawValue));
            const created = fixtureDate(tweet.created_at);
            if (!Number.isFinite(boundary) || created === null) return false;
            return key === 'since_time' ? created >= boundary : created < boundary;
        }
        if (key === 'since_id' || key === 'max_id') {
            try {
                const id = BigInt(tweet.tweet_id);
                const boundary = BigInt(numericValue(rawValue));
                return key === 'since_id' ? id > boundary : id <= boundary;
            } catch (_) {
                return false;
            }
        }
        if (key === 'has') {
            if (value === 'note') return [tweet, tweet.quoted_tweet].some(post =>
                post?.display?.note_history || Boolean(post?.note));
            if (value === 'article') return Boolean(tweet.article);
            if (value === 'media') return tweet.media?.some(item => item.source !== 'link_card') || false;
            if (value === 'image') return tweet.media?.some(item => item.type === 'photo' && item.source !== 'link_card') || false;
            if (value === 'video') return tweet.media?.some(item => ['video', 'animated_gif'].includes(item.type)) || false;
            if (value === 'links') return Boolean(tweet.urls?.length);
        }
        if (key === 'is' || key === 'filter') {
            const normalized = value === 'images' ? 'image'
                : ['videos', 'native_video'].includes(value) ? 'video'
                    : value === 'replies' ? 'reply'
                        : value === 'threads' || value === 'self_threads' ? 'thread'
                            : value === 'nativeretweets' ? 'retweet' : value;
            if (normalized === 'article' || normalized === 'articles') return Boolean(tweet.article);
            if (normalized === 'media') return tweet.media?.some(item => item.source !== 'link_card') || false;
            if (normalized === 'image') return tweet.media?.some(item => item.type === 'photo' && item.source !== 'link_card') || false;
            if (normalized === 'video') return tweet.media?.some(item => ['video', 'animated_gif'].includes(item.type)) || false;
            if (normalized === 'links') return Boolean(tweet.urls?.length);
            if (normalized === 'reply') return Boolean(legacy.in_reply_to_status_id_str);
            if (normalized === 'quote') return boolValue(legacy.is_quote_status);
            if (normalized === 'retweet') return Boolean(legacy.retweeted_status_id_str);
            if (normalized === 'thread') {
                return Boolean(legacy.in_reply_to_screen_name)
                    && asciiLower(legacy.in_reply_to_screen_name) === asciiLower(tweet.author?.username);
            }
            if (normalized === 'verified') return Boolean(tweet._demo?.verified);
            if (normalized === 'missing') return tweet.enrichment_state === 'terminal_unavailable';
            if (normalized === 'resurrected') return tweet.enrichment_state === 'resurrected';
            if (normalized === 'hidden') return Boolean(tweet.hidden);
            if (normalized === 'uncaptured') return Boolean(tweet.uncaptured);
        }
        if (key === 'min_retweets') return BigInt(engagement.retweets || 0) >= BigInt(numericValue(rawValue));
        if (key === 'min_faves') return BigInt(engagement.likes || 0) >= BigInt(numericValue(rawValue));
        if (key === 'min_replies') return BigInt(engagement.replies || 0) >= BigInt(numericValue(rawValue));
        if (key === 'conversation_id') return String(legacy.conversation_id_str || '') === String(rawValue);
        if (key === 'quoted_tweet_id') return String(legacy.quoted_status_id_str || '') === String(rawValue);
        if (key === 'url') {
            return (tweet.urls || []).some(url =>
                like(asciiLower(url.expanded_url), value)
                || like(asciiLower(url.display_url), value));
        }
        if (key === 'source') return like(tweet._demo?.raw?.source, value.replaceAll('_', ' '));
        if (key === 'card_name') return String(tweet._demo?.card_name || '') === value;
        if (key === 'tag') return [tweet.tags, tweet.quoted_tweet?.tags].some(metadata =>
            (metadata?.tags || []).some(tag => casefold(tag.trim()) === casefold(value.trim())));
        if (key === 'description') {
            return [tweet.tags, tweet.quoted_tweet?.tags].some(metadata => {
                const columns = [normalizedWords(metadata?.description)];
                return value.split(/\s+/).filter(term => term.replace(/\*+$/, '')).every(term => {
                    return [term, ...otherSpellings(term)].some(word => {
                        const spec = {words: normalizedWords(word.replace(/\*+$/, '')), prefix: word.endsWith('*')};
                        return phraseFrequency(columns, spec) > 0;
                    });
                });
            });
        }
        if (key === 'hashtag') return (tweet._demo?.hashtags || []).some(tag =>
            casefold(tag) === casefold(value.replaceAll('#', '')));
        return false;
    }

    function matchesQuery(tweet, groups) {
        return groups.every(group => group.some(token => {
            const matched = token.kind === 'filter'
                ? matchesFilter(tweet, token.key, token.value) : matchesText(tweet, token);
            return token.negated ? !matched : matched;
        }));
    }

    // Where a word is found comes first and BM25 only orders posts within each place, as in
    // the archive (storage/word_matches.py). The columns are textColumns' own.
    const wordPlaces = [{score: 30, columns: [2, 3]}, {score: 20, columns: [0, 1]}];

    function relevanceScores(corpus, groups) {
        // SQLite indexes one document per membership, including hidden entries;
        // filtering before computing corpus statistics changes BM25 result order.
        const documents = corpus.filter(tweet => tweet._demo.collections.length).map(tweet => ({
            tweet, columns: textColumns(tweet), weight: tweet._demo.collections.length,
        }));
        const size = documents.reduce((sum, doc) => sum + doc.weight, 0);
        const average = documents.reduce((sum, doc) => sum + doc.weight * doc.columns.flat().length, 0) / (size || 1);
        const scores = new Map(corpus.map(tweet => [tweet.tweet_id, 0]));
        for (const group of groups) {
            const alternatives = new Map();
            for (const token of group.filter(token => token.kind === 'text' && !token.negated)) {
                for (const place of wordPlaces) {
                    const total = documents.map(() => 0);
                    for (const term of token.spellings) {
                        const spec = phraseSpec(term);
                        const frequencies = documents.map(doc => phraseFrequency(place.columns.map(column => doc.columns[column]), spec));
                        const hits = frequencies.reduce((sum, frequency, i) => sum + (frequency ? documents[i].weight : 0), 0);
                        const log = Math.log((size - hits + 0.5) / (hits + 0.5));
                        const idf = log <= 0 ? 0.000001 : log;
                        documents.forEach((doc, i) => {
                            const frequency = frequencies[i];
                            if (frequency) total[i] += idf * frequency * 2.2
                                / (frequency + 1.2 * (0.25 + 0.75 * doc.columns.flat().length / average));
                        });
                    }
                    documents.forEach((doc, i) => {
                        const score = total[i] ? place.score + total[i] / (1 + total[i]) : 0;
                        alternatives.set(doc.tweet.tweet_id, Math.max(alternatives.get(doc.tweet.tweet_id) || 0, score));
                    });
                }
            }
            for (const [id, score] of alternatives) scores.set(id, scores.get(id) + score);
        }
        return scores;
    }

    function compare(left, right) { return left < right ? -1 : left > right ? 1 : 0; }
    function timelineKey(tweet) { return BigInt(tweet._demo?.sort_index || tweet.tweet_id); }

    function chronological(left, right, sort) {
        const a = fixtureDate(left.created_at), b = fixtureDate(right.created_at);
        if (a === null || b === null) {
            if (a !== b) return a === null ? 1 : -1;
        }
        return (sort === 'oldest' ? 1 : -1) * (compare(a, b)
            || compare(timelineKey(left), timelineKey(right)) || compare(left.tweet_id, right.tweet_id));
    }

    function effectiveSort(sort, groups) {
        if (['liked_latest', 'liked_earliest', 'oldest', 'random', 'most_likes'].includes(sort)) return sort;
        const positiveText = groups.flat().some(token => token.kind === 'text' && !token.negated);
        return ['default', 'relevance'].includes(sort) && positiveText ? 'relevance' : 'newest';
    }

    function likePositions(corpus) {
        const ordered = corpus.filter(tweet => tweet._demo.collections.includes('like')).sort((a, b) =>
            compare(BigInt(b._demo.liked_order || 0), BigInt(a._demo.liked_order || 0))
            || compare(b.tweet_id, a.tweet_id));
        return new Map(ordered.map((tweet, index) => [tweet.tweet_id, index]));
    }

    function sortedTweets(tweets, sort, groups, randomSeed = 0, corpus = tweets) {
        const mode = effectiveSort(sort, groups);
        const copy = [...tweets];
        if (mode === 'random') {
            const keys = new Map(copy.map(tweet => [tweet.tweet_id, randomKey(tweet.tweet_id, randomSeed)]));
            return copy.sort((a, b) => compare(keys.get(a.tweet_id), keys.get(b.tweet_id)) || compare(a.tweet_id, b.tweet_id));
        }
        if (mode === 'liked_latest' || mode === 'liked_earliest') {
            const positions = likePositions(corpus);
            return copy.sort((a, b) => (mode === 'liked_latest' ? 1 : -1)
                * compare(positions.get(a.tweet_id), positions.get(b.tweet_id)));
        }
        if (mode === 'most_likes') {
            return copy.sort((a, b) => compare(BigInt(b._demo.engagement.likes || 0), BigInt(a._demo.engagement.likes || 0))
                || chronological(a, b, 'newest'));
        }
        if (mode === 'relevance') {
            const scores = relevanceScores(corpus, groups);
            return copy.sort((a, b) => compare(scores.get(b.tweet_id), scores.get(a.tweet_id)) || compare(b.tweet_id, a.tweet_id));
        }
        return copy.sort((a, b) => chronological(a, b, mode));
    }

    // The seeded permutation the archive's random sort computes in SQL (storage/search.py).
    function randomKey(tweetId, seed) {
        const p = 2147483647n;
        const leading = /^\s*([+-]?\d+)/.exec(String(tweetId));  // SQLite CAST AS INTEGER
        const id = leading ? BigInt(leading[1]) : 0n;
        const s = BigInt(Number(seed));
        const scattered = ((id % p) * 1103515245n) % p;
        return (scattered * (s % (p - 1n) + 1n) + s % p) % p;
    }

    function fingerprint(value) {
        let hash = 14695981039346656037n;
        for (const char of value) hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0))) * 1099511628211n);
        return hash.toString(16);
    }

    // As in the server's cursors, the page size isn't part of the list a cursor continues.
    function cursorContext(groups, collection, sort, seed) {
        return fingerprint(JSON.stringify([groups, collection, sort, seed]));
    }

    function readCursor(token, context, mode) {
        try {
            if (token.length > 4096) throw new Error();
            const value = JSON.parse(decodeURIComponent(token));
            if (value?.v !== 1 || value.context !== context || value.mode !== mode
                || !Number.isInteger(value.page) || value.page < 1 || value.page >= 2 ** 31
                || !Number.isInteger(value.offset) || value.offset < 0 || value.offset >= 2 ** 31
                || !value.after || typeof value.after !== 'object' || Array.isArray(value.after)) throw new Error();
            if (mode !== 'offset' && (typeof value.after.id !== 'string' || !value.after.id
                || value.after.id.length > 256 || !Number.isSafeInteger(value.after.position)
                || value.after.position < 0)) throw new Error();
            if (mode === 'feed' && (value.after.timestamp !== null && !Number.isFinite(value.after.timestamp)
                || value.after.timestamp !== null && Math.abs(value.after.timestamp) > 8640000000000
                || typeof value.after.index !== 'string' || !integerPattern.test(value.after.index))) throw new Error();
            if (mode === 'like' && typeof value.after.revision !== 'string') throw new Error();
            return value;
        } catch (_) { throw new SearchError('Invalid pagination cursor for this search.'); }
    }

    function search(tweets, params, countOnly = false) {
        const groups = parseQuery(params.get('q') || '');
        const aliases = {like: 'like', likes: 'like', bookmark: 'bookmark', bookmarks: 'bookmark', tweet: 'tweet', tweets: 'tweet'};
        const collection = aliases[(params.get('collection') || 'all').trim().toLowerCase()] || null;
        const names = value => groups.flat().some(token => token.key === 'is' && token.value === value);
        let matches = tweets.filter(tweet => (collection ? tweet._demo.collections.includes(collection) : tweet._demo.collections.length)
            && (names('hidden') || !tweet.hidden) && (names('uncaptured') || !tweet.uncaptured)
            && matchesQuery(tweet, groups));
        if (countOnly) return {total: matches.length};
        const numberParam = (key, fallback, min, max) => {
            const raw = params.get(key);
            const value = raw === null ? fallback : Number(raw);
            if (raw !== null && !/^[+-]?\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
                throw new SearchError(`Invalid ${key}.`, 422);
            }
            return value;
        };
        const limit = numberParam('limit', 20, 1, 100);
        const seed = numberParam('random_seed', 0, 0, 2147483647);
        const sort = effectiveSort(params.get('sort') || 'default', groups);
        if (sort.startsWith('liked_') && collection !== 'like') {
            throw new SearchError('Like order is available only for the Likes collection.');
        }
        matches = sortedTweets(matches, sort, groups, seed, tweets);
        const hasText = groups.flat().some(token => token.kind === 'text');
        const total = hasText ? null : matches.length;
        const mode = sort.startsWith('liked_') ? 'like' : !groups.length && ['newest', 'oldest'].includes(sort) ? 'feed' : 'offset';
        const context = cursorContext(groups, collection, sort, params.has('random_seed') ? seed : null);
        const revision = fingerprint(JSON.stringify(tweets.filter(tweet => tweet._demo.collections.includes('like'))
            .map(tweet => [tweet.tweet_id, tweet._demo.liked_order]).sort()));
        const positions = mode === 'like' ? likePositions(tweets) : null;
        // Every list pages by cursor; no cursor, or an empty one, is the first page.
        let page = 1;
        let start = 0;
        if (params.get('cursor')) {
            const cursor = readCursor(params.get('cursor'), context, mode);
            page = cursor.page;
            start = cursor.offset;
            if (mode === 'like') {
                if (cursor.after.revision !== revision) throw new SearchError('Like order changed. Reload the list to continue.', 409);
                matches = matches.filter(tweet => (sort === 'liked_latest' ? 1 : -1)
                    * compare(positions.get(tweet.tweet_id), cursor.after.position) > 0);
                start = 0;
            } else if (mode === 'feed') {
                const boundary = {tweet_id: cursor.after.id,
                    created_at: cursor.after.timestamp === null ? null : new Date(cursor.after.timestamp * 1000).toISOString(),
                    _demo: {sort_index: cursor.after.index}};
                matches = matches.filter(tweet => chronological(tweet, boundary, sort) > 0);
                start = 0;
            }
        }
        const rows = matches.slice(start, start + limit);
        const hasMore = start + limit < matches.length;
        let nextCursor = null;
        if (hasMore && rows.length) {
            const last = rows.at(-1);
            const after = mode === 'offset' ? {} : {id: last.tweet_id, position: positions?.get(last.tweet_id) || 0};
            if (mode === 'like') after.revision = revision;
            if (mode === 'feed') Object.assign(after, {timestamp: fixtureDate(last.created_at), index: String(timelineKey(last))});
            nextCursor = encodeURIComponent(JSON.stringify({v: 1, context, mode, after, offset: start + limit, page: page + 1}));
        }
        return {tweets: rows, next_cursor: nextCursor, total,
            highlight_terms: [...new Set(groups.flat().filter(token => !token.negated
                && (token.kind === 'text' || token.key === 'hashtag'))
                .flatMap(token => token.kind === 'text' ? token.spellings : [`#${token.value}`]))]};
    }

    global.TweetNookDemoSearch = {parseQuery, searchableText, matchesQuery, search, randomKey};
})(window);
