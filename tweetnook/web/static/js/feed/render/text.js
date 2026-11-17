/**
 * Post text: entity links, mentions and hashtags, search highlighting, Article
 * previews, and the escaping helpers every renderer uses.
 */

function tweetTextMethods() {
    return {
        decodeTweetText(text) {
            // Captured tweet text can contain entity escapes. Decode one layer
            // before HTML escaping; never parse tweet content as markup.
            const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
            return String(text).replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => entities[name]);
        },

        searchMatchRanges(text) {
            const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
            const words = value => Array.from(value.matchAll(/[\p{L}\p{N}\p{M}]+/gu), match => ({
                value: normalize(match[0]), start: match.index, end: match.index + match[0].length,
            }));
            const tokens = words(text);
            const ranges = [];
            for (const term of this.searchHighlightTerms) {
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
            if (!highlight || !this.searchHighlightTerms.length) return escapeHTML(text);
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
        // short body X sent when the archive has both versions.
        formatText(tweet, forceFull = false, highlightSearch = false, appClamp = false) {
            if (!tweet || this.articleForTweet(tweet)) return '';
            if (this.isPlaceholderTweet(tweet)) return this.renderTweetPlaceholder(tweet);
            const raw = tweet.raw_json?.raw_json || tweet.raw_json || tweet;
            const rawLegacy = raw?.legacy || raw || {};
            let sourceText = tweet.text || rawLegacy.full_text || '';
            const rawSourceText = rawLegacy.full_text;
            const displayRange = rawLegacy.display_text_range;
            const validDisplayRange = Array.isArray(displayRange) && displayRange.length === 2
                && Number.isInteger(displayRange[0]) && Number.isInteger(displayRange[1])
                && displayRange[0] >= 0 && displayRange[1] >= displayRange[0]
                && typeof rawSourceText === 'string' && displayRange[1] <= rawSourceText.length;
            const isReply = Boolean(
                this.getReplyTo({ raw_json: raw })
                || rawLegacy.in_reply_to_status_id_str
                || raw?.in_reply_to_status_id_str
            );
            if (isReply && validDisplayRange) {
                if (sourceText.startsWith(rawSourceText.slice(0, displayRange[0])) && displayRange[0] > 0) {
                    sourceText = sourceText.slice(displayRange[0]);
                }
            } else if (isReply) {
                // Keep the historical behavior for archives without valid bounds.
                sourceText = sourceText.replace(/^(@\w+\s+)+/, '');
            }
            if (this.isTextPlaceholderTweet(tweet)) {
                return this.renderContentPlaceholder(
                    'Tweet text was not captured in the local archive.',
                    'text_not_archived',
                );
            }
            const entities = rawLegacy.entities?.urls || [];
            const cardUrl = raw.card?.legacy?.url || raw.card?.url;
            const attachmentUrls = new Set([
                ...(rawLegacy.entities?.media || []).map(media => media.url),
                ...(rawLegacy.extended_entities?.media || []).map(media => media.url),
                rawLegacy.quoted_status_permalink?.url,
                cardUrl,
                ...entities.filter(entity => cardUrl && entity.expanded_url === cardUrl).map(entity => entity.url),
            ].filter(Boolean));
            const visibleBody = body => {
                // A matching link in the prose still belongs to the author.
                let text = body.trimEnd();
                if (attachmentUrls.size) {
                    for (let tail; (tail = /(?:^|\s)(\S+)$/u.exec(text)) && attachmentUrls.has(tail[1]);) {
                        text = text.slice(0, tail.index).trimEnd();
                    }
                }
                return this.decodeTweetText(text);
            };
            let text = visibleBody(sourceText);
            const tweetId = tweet.tweet_id || raw.rest_id;
            const collapsed = tweetId && !forceFull && !this.expandedTweets[tweetId];
            const expandable = raw.note_tweet?.is_expandable;
            const clampLines = collapsed && appClamp && this.isPhoneLayout() && text.trim();
            const hasAttachment = tweet.media?.length || tweet.qt_media?.length || tweet.quoted_tweet
                || raw.card || rawLegacy.quoted_status_permalink || rawLegacy.entities?.media?.length;
            let isTruncated = false;
            if (collapsed && !clampLines && expandable !== false) {
                const shortBody = validDisplayRange
                    ? visibleBody(rawSourceText.slice(isReply ? displayRange[0] : 0, displayRange[1]))
                    : '';
                const capturedPreview = shortBody && shortBody.length < text.length
                    && (expandable === true || rawSourceText !== sourceText && text.startsWith(shortBody));
                if (capturedPreview) {
                    text = shortBody;
                    isTruncated = true;
                } else if (text.length > 280) {
                    const prefix = text.slice(0, 280).replace(/[\uD800-\uDBFF]$/u, '');
                    const lastSpace = prefix.search(/\s+\S*$/u);
                    text = lastSpace > 200 ? prefix.slice(0, lastSpace) : prefix.trimEnd();
                    isTruncated = true;
                }
            }

            const urlMap = Object.create(null);
            for (const entity of entities) {
                if (!entity.url) continue;
                const label = entity.display_url || entity.expanded_url || entity.url;
                const displayUrl = rawHTML(this.highlightSearchText(label, highlightSearch));
                urlMap[entity.url] = html`<a href="${httpURL(entity.expanded_url || entity.url)}" target="_blank" rel="noopener noreferrer" class="text-[var(--accent-color)] hover:underline" @click.stop>${displayUrl}</a>`;
            }
            
            // Render source text once. Query matches never touch generated markup,
            // link destinations, data attributes, or escaped entity spellings.
            const urlTokens = Object.keys(urlMap).map(value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
            const pattern = new RegExp([...urlTokens, '@\\w+', '#\\w+'].join('|'), 'g');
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
            const limit = hasAttachment || expandable === true || sourceText.length > 280 ? 9 : 15;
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

        // Card links point at t.co; the tweet's URL entities carry the destination.
        expandShortURL(raw, url) {
            if (!url) return url;
            const note = raw?.note_tweet?.note_tweet_results?.result?.entity_set?.urls;
            const entities = [...(raw?.legacy?.entities?.urls || []), ...(Array.isArray(note) ? note : [])];
            return entities.find(entity => entity?.url === url && entity.expanded_url)?.expanded_url || url;
        },

        escapeHTML(str) {
            return escapeHTML(str);
        },

        safeURL(value) {
            return escapeHTML(httpURL(value));
        },
    };
}
