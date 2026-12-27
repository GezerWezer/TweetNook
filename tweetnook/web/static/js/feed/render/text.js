/**
 * Post text: entity links, mentions and hashtags, search highlighting, Article
 * previews, and the escaping helpers every renderer uses.
 */

// X links a handle or hashtag only where it starts a word, so the domain of an email
// address (name@example.com) or a URL fragment (page#part) stays text. The characters
// a handle can't follow are X's own (twitter-text).
const MENTION = '(?<![\\w!#$%&*@＠])@\\w+';
const HASHTAG = '(?<![\\w&])#\\w+';
// The token pattern for a post without links. matchAll clones the pattern, so sharing
// one never carries lastIndex between posts.
const MENTION_OR_HASHTAG = new RegExp(`${MENTION}|${HASHTAG}`, 'g');
// How closely searchExcerpt can cut around its matches, in characters: what a part keeps
// before its first match and after its last, and how far apart two matches can be and
// still share one. It takes the first cut that shows every match within EXCERPT_ROOM,
// about what three lines hold on a phone.
const EXCERPT_CUTS = [[24, 16, 60], [12, 8, 30], [0, 0, 10]];
const EXCERPT_ROOM = 100;
// When every match is this near the start, the text is kept from its beginning.
const EXCERPT_START = 70;

// Splits a text around its picked matches; the last part runs to the end of the text.
function excerptParts(text, picks, [before, after, gap]) {
    const parts = [];
    for (const [at, end] of picks) {
        const last = parts.at(-1);
        if (last && at - last.end <= gap) {
            last.end = Math.max(last.end, end);
            continue;
        }
        // Start at a whole word; a long unbroken run starts at the match itself.
        const space = text.indexOf(' ', at - before - 1);
        const start = space < 0 || space >= at ? at : space + 1;
        parts.push({ start: at <= before ? 0 : start, end });
    }
    parts.forEach((part, i) => {
        const next = parts[i + 1]?.start ?? text.length;
        const space = text.indexOf(' ', part.end + after);
        part.stop = i === parts.length - 1 || space < 0 ? next : Math.min(space, next);
    });
    return parts;
}

function tweetTextMethods() {
    return {
        searchMatchRanges(text, terms = this.searchHighlightTerms) {
            if (!terms.length) return [];
            const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
            const words = value => Array.from(value.matchAll(/[\p{L}\p{N}\p{M}]+/gu), match => ({
                value: normalize(match[0]), start: match.index, end: match.index + match[0].length,
            }));
            const tokens = words(text);
            const ranges = [];
            for (const term of terms) {
                const parts = words(term);
                if (!parts.length) continue;
                const prefix = !term.startsWith('"') && term.endsWith('*') && parts.length === 1;
                for (let i = 0; i <= tokens.length - parts.length; i++) {
                    if (!parts.every((part, j) => prefix
                        ? tokens[i + j].value.startsWith(part.value)
                        : tokens[i + j].value === part.value)) continue;
                    let start = tokens[i].start;
                    if (term.startsWith('#')) {
                        if (text[start - 1] !== '#') continue;
                        start -= 1;
                    }
                    ranges.push([start, tokens[i + parts.length - 1].end]);
                }
            }
            ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
            const merged = [];
            for (const range of ranges) {
                const previous = merged[merged.length - 1];
                if (previous && range[0] <= previous[1]) previous[1] = Math.max(previous[1], range[1]);
                else merged.push(range.slice());
            }
            return merged;
        },

        highlightSearchText(text, highlight = true, ranges = null, baseOffset = 0) {
            text = String(text || '');
            if (!highlight) return escapeHTML(text);
            ranges = ranges || this.searchMatchRanges(text);
            let markup = '', offset = 0;
            for (const range of ranges) {
                const start = Math.max(0, range[0] - baseOffset);
                const end = Math.min(text.length, range[1] - baseOffset);
                if (start >= end) continue;
                markup += escapeHTML(text.slice(offset, start)) + '<strong>' + escapeHTML(text.slice(start, end)) + '</strong>';
                offset = end;
            }
            return markup + escapeHTML(text.slice(offset));
        },

        // The parts of a long text that show the searched words it has, as markup. The last
        // part runs to the end of the text, for the caller to clamp.
        searchExcerpt(text, terms) {
            const found = terms.map(term => this.searchMatchRanges(text, [term])).filter(ranges => ranges.length);
            if (!found.length) return '';
            // A word can occur many times. Around each place the rarest one occurs, take the
            // others where they are nearest, and keep the set that lies closest together.
            const rarest = found.reduce((a, b) => (b.length < a.length ? b : a));
            let picks = null, least = Infinity;
            for (const [anchor] of rarest) {
                const away = range => Math.abs(range[0] - anchor);
                const set = found.map(ranges => ranges.reduce((a, b) => (away(b) < away(a) ? b : a)));
                const spread = set.reduce((total, range) => total + away(range), 0);
                if (spread < least) [picks, least] = [set, spread];
            }
            picks.sort((a, b) => a[0] - b[0]);
            const ranges = this.searchMatchRanges(text, terms);
            if (picks.every(range => range[1] <= EXCERPT_START)) return this.highlightSearchText(text, true, ranges);

            let parts;
            for (const cut of EXCERPT_CUTS) {
                parts = excerptParts(text, picks, cut);
                const { start, end } = parts.at(-1);
                const needed = parts.slice(0, -1).reduce((total, part) => total + part.stop - part.start, end - start);
                if (needed + parts.length * 3 <= EXCERPT_ROOM) break;
            }
            return parts.map(({ start, stop }) => (
                (start ? '\u2026 ' : '') + this.highlightSearchText(text.slice(start, stop).trimEnd(), true, ranges, start)
            )).join(' ');
        },

        articleForTweet(tweet) {
            return window.TweetNookArticles?.data(tweet) || null;
        },

        renderArticle(tweet, full = false) {
            return window.TweetNookArticles?.render(this, tweet, full) || '';
        },

        openArticleFocus(tweet) {
            window.TweetNookArticles?.focus(this, tweet);
        },

        // The phone feed clamps the full body by lines. Web previews use the
        // collapsed text the server derived: X's short body when the archive has both
        // versions, else a cut at a word near 280 characters.
        formatText(tweet, forceFull = false, highlightSearch = false, appClamp = false) {
            if (!tweet || this.articleForTweet(tweet)) return '';
            if (this.isPlaceholderTweet(tweet)) return this.renderTweetPlaceholder(tweet);
            if (this.isTextPlaceholderTweet(tweet)) {
                return this.renderContentPlaceholder('text_not_archived');
            }
            let text = tweet.text || '';
            const tweetId = tweet.tweet_id;
            const collapsed = tweetId && !forceFull && !this.expandedTweets[tweetId];
            const clampLines = collapsed && appClamp && this.isPhoneLayout() && text.trim();
            let isTruncated = false;
            const display = tweet.display || {};
            if (collapsed && !clampLines && typeof display.text_preview === 'string') {
                text = display.text_preview;
                isTruncated = true;
            }

            const urlMap = Object.create(null);
            for (const link of tweet.links || []) {
                const displayUrl = rawHTML(this.highlightSearchText(link.display_url, highlightSearch));
                urlMap[link.url] = html`<a href="${httpURL(link.expanded_url)}" target="_blank" rel="noopener noreferrer" class="text-[var(--accent-color)] hover:underline" @click.stop>${displayUrl}</a>`;
            }

            // Render source text once. Query matches never touch generated markup,
            // link destinations, data attributes, or escaped entity spellings.
            const urlTokens = Object.keys(urlMap).map(value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
            const pattern = urlTokens.length
                ? new RegExp([...urlTokens, MENTION, HASHTAG].join('|'), 'g')
                : MENTION_OR_HASHTAG;
            const ranges = highlightSearch ? this.searchMatchRanges(text) : [];
            // highlightSearchText escapes the text it returns.
            const highlighted = (value, at) => rawHTML(this.highlightSearchText(value, highlightSearch, ranges, at));
            const parts = [];
            let offset = 0;
            for (const match of text.matchAll(pattern)) {
                parts.push(highlighted(text.slice(offset, match.index), offset));
                const token = match[0];
                if (Object.hasOwn(urlMap, token)) parts.push(urlMap[token]);
                else {
                    const mention = token.startsWith('@');
                    parts.push(html`<span class="${mention ? 'mention' : 'hashtag'} text-[var(--accent-color)] hover:underline cursor-pointer" data-${mention ? 'user' : 'tag'}="${token.slice(1)}">${highlighted(token, match.index)}</span>`);
                }
                offset = match.index + token.length;
            }
            text = String(html`${parts}${highlighted(text.slice(offset), offset)}`);
            
            text = text.trim();
            if (!isTruncated && !clampLines) return text;
            const showMore = html`<button type="button" class="expand-tweet" data-id="${tweetId}">Show more</button>`;
            if (isTruncated) return String(html`${rawHTML(text)} ${showMore}`);
            const limit = display.has_attachment || display.expandable === true || display.long_text ? 9 : 15;
            return String(html`<span class="tweet-text-clamp" data-lines="${limit}">${rawHTML(text)}</span><span class="tweet-text-more">… ${showMore}</span>`);
        },

        // Returns whether the click hit a mention, hashtag, or Show more. Delegated
        // callers pass the text element, which anchors the profile card as the
        // handler's currentTarget does for an element's own listener.
        handleTextClick(e, textElement = e.currentTarget) {
            const target = e.target.closest?.('span.mention, span.hashtag, .expand-tweet') || e.target;
            if (!textElement?.contains(target)) return false;
            if (target.classList.contains('mention')) {
                e.stopPropagation();
                const username = target.dataset.user;
                const dummyTweet = {
                    author: { username: username, display_name: username, id: 'unknown' }
                };
                this.openProfileCard({ currentTarget: textElement }, dummyTweet);
            } else if (target.classList.contains('hashtag')) {
                e.stopPropagation();
                this.searchQuery = '#' + target.dataset.tag;
                this.search();
            } else if (target.classList.contains('expand-tweet')) {
                e.stopPropagation();
                const tid = target.dataset.id;
                if (tid) {
                    this.expandedTweets[tid] = true;
                    // Feed cards render outside Alpine; expand their copies directly.
                    this.expandFeedText(tid);
                }
            } else {
                return false;
            }
            return true;
        },

        escapeHTML(str) {
            return escapeHTML(str);
        },

        safeURL(value) {
            return escapeHTML(httpURL(value));
        },
    };
}
