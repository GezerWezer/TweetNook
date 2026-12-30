/**
 * Feed and quote cards: the card shell, quoted posts, retweets, reply recipients,
 * placeholders for posts that weren't archived, and the missing-from-X badge.
 */

// warning-fill from icons.md: marks an archived tweet that is no longer on X.
// checkmark-circle from icons.md: the History dialog's "On X" status.
const AVAILABLE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m16.28 9.62-5.41 6.84-3.54-3.22 1.34-1.48 1.96 1.78 4.09-5.16z"/><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20m0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16"/></svg>';
const MISSING_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9.4 3.5a3 3 0 0 1 5.2 0L22.4 17a3 3 0 0 1-2.6 4.5H4.2A3 3 0 0 1 1.6 17zM12 15.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4m0-6.95c-.8 0-1.4.7-1.3 1.49l.55 4.01h1.5l.55-4.01A1.3 1.3 0 0 0 12 8.25"/></svg>';
// The search box's icon for in:description, marking the description a search matched.
const DESCRIPTION_ICON = '<svg class="description-match-icon" viewBox="0 0 24 24" fill="currentColor" role="img" aria-label="Description"><path d="M14 14H7.5v-2H14zm2.5-4h-9V8h9z"/><path d="M14.1 2.5q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.9q-.02-1.65.06-2.7c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q1.06-.07 2.71-.06zm-4.2 2c-1.14 0-1.93 0-2.55.05-.6.05-.95.14-1.21.28a3 3 0 0 0-1.31 1.3 3 3 0 0 0-.28 1.22c-.05.62-.05 1.41-.05 2.55v4.2c0 1.14 0 1.93.05 2.55.05.6.14.95.28 1.21a3 3 0 0 0 1.3 1.31c.27.14.62.23 1.22.28.62.05 1.41.05 2.55.05h4.2c1.14 0 1.93 0 2.55-.05.6-.05.95-.14 1.21-.28a3 3 0 0 0 1.31-1.3c.14-.27.23-.62.28-1.22.05-.62.05-1.41.05-2.55V9.9c0-1.14 0-1.93-.05-2.55a3 3 0 0 0-.28-1.21 3 3 0 0 0-1.3-1.31 3 3 0 0 0-1.22-.28c-.62-.05-1.41-.05-2.55-.05z"/></svg>';
// A single photo or video, or any video, in a card's markup (see feed-card-media).
const FEED_CARD_MEDIA = /[" ]media-(?:single|photo)[" ]|<video[\s>]/;
// Grey stand-ins for the author and date of a post X can't show; the thread
// templates draw the same shapes.
const PLACEHOLDER_AVATAR = '<span class="post-placeholder-avatar" aria-hidden="true"></span>';
const PLACEHOLDER_BYLINE = '<span class="post-placeholder-bars" aria-hidden="true"><span class="post-placeholder-bar post-placeholder-name"></span><span class="post-placeholder-bar post-placeholder-handle"></span><span class="post-placeholder-bar post-placeholder-date"></span></span>';
// Badge names by the type the server reports.
const VERIFIED_LABELS = new Map([
    ['blue', 'Verified account'],
    ['business', 'Verified organization'],
    ['government', 'Verified government account'],
]);
// The notice for each availability reason the server reports, worded as X words its own.
const UNAVAILABLE_MESSAGES = {
    protected_account: 'This tweet is from a protected account.',
    suspended_account: 'This tweet is from a suspended account.',
    account_missing: 'This tweet is from an account that no longer exists.',
    deleted_by_author: 'This tweet was deleted by its author.',
    archive_deleted: 'This tweet was deleted from Twitter/X.',
    withheld: 'This tweet is unavailable in your location.',
    not_found: 'This tweet could not be found.',
    not_archived: 'This tweet was not captured in the local archive.',
    details_not_archived: 'Tweet details have not been archived yet.',
    text_not_archived: 'Tweet text was not captured in the local archive.',
    unavailable_unknown: 'This tweet is unavailable.',
};

function feedCardMethods() {
    return {
        // Render the quoted post consistently in feed cards and thread ancestors.
        // The owner tweet supplies the compact-layout context; render helpers only
        // read these values. Only search results ask for descriptionMatch.
        renderQuoteCard(tweet, { highlightSearch = true, descriptionMatch = false } = {}) {
            // Attributes are literals written below; the markup comes from the renderers.
            const part = (markup, attributes = '') => (markup ? html`<div${rawHTML(attributes)}>${rawHTML(markup)}</div>` : '');
            const quote = this.getQuoteTweet(tweet);
            if (!quote) return '';
            const described = descriptionMatch ? this.renderDescriptionMatch(quote, tweet) : '';
            if (this.isPlaceholderTweet(quote)) return String(part(this.renderQuotePlaceholder(quote) + described, ' data-action="stop"'));

            const quoteId = this.getTweetId(quote);
            const quoteReplyTo = this.getReplyRecipients(quote);
            const quoteMedia = quote.media || [];
            const compact = this.isMediaQuotingMedia(tweet);
            return String(html`${[
                html`<div class="quote-card mt-3 border border-[var(--border-color)] rounded-xl p-3 hover-bg transition cursor-pointer${compact ? ' quote-compact' : ''}"${quoteId ? html` data-thread-id="${quoteId}"` : ''} data-action="quote">`,
                rawHTML(this.renderQuoteByline(quote, compact ? 'w-4 h-4' : undefined)),
                quoteReplyTo.length ? rawHTML(this.renderReplyRecipients(quote, 'quote-reply ')) : '',
                html`<div dir="auto" class="quote-text text-[15px] whitespace-pre-wrap leading-normal break-words" data-action="text">${rawHTML(this.formatText(quote, true, highlightSearch))}</div>`,
                compact
                    ? part(this.renderQuoteThumbnail(quoteMedia), ' class="quote-media"')
                    : part(this.renderMediaGrid(quoteMedia, 'quote', quote), ' class="quote-media" data-action="stop"'),
                part(this.renderCard(quote), ' data-action="stop"'),
                rawHTML(this.renderNestedQuote(quote, highlightSearch)),
                rawHTML(described),
                // The note closes off the card, against the media when nothing is between them.
                part(this.renderCommunityNote(quote, true, false, quoteMedia.length > 0 && !described), ' data-action="stop"'),
                html`</div>`,
            ]}`);
        },

        // One feed card, using the helpers the thread views render with. html`` escapes
        // archived values, as x-text did for the template; the helpers' markup is rawHTML.
        renderFeedCard(tweetObj) {
            // Attributes are literals written below; the markup comes from the renderers.
            const part = (markup, attributes = '') => (markup ? html`<div${rawHTML(attributes)}>${rawHTML(markup)}</div>` : '');
            const replyLine = (source, className = '') => rawHTML(this.renderReplyRecipients(source, className));
            const retweet = this.getRetweet(tweetObj);
            const tweet = retweet ? this.formatRetweetToTweet(tweetObj, retweet) : tweetObj;
            const author = tweet.author || {};
            const replyTo = this.getReplyRecipients(tweet);
            const menuOpen = this.tweetMenuOpen === `list:${tweetObj.tweet_id}`;

            const header = retweet
                ? html`${[
                    html`<div class="tweet-repost-context text-[13px] text-[var(--text-secondary)] font-bold mb-1 flex items-center space-x-2 ml-8">`,
                    html`<span class="tweet-icon tweet-icon-reposted w-4 h-4" aria-hidden="true"></span>`,
                    html`<span>${`${tweetObj.author?.display_name || tweetObj.author?.username || 'Unknown'} Reposted`}</span></div>`,
                ]}`
                : '';
            // A post X can't show has no author or date to draw: grey stand-ins keep the
            // card's shape around the notice box.
            const placeholder = this.isPlaceholderTweet(tweet);
            const avatar = placeholder ? rawHTML(PLACEHOLDER_AVATAR) : html`${[
                html`<div class="avatar w-10 h-10 rounded-full flex-shrink-0 relative bg-[var(--gray-700)] flex items-center justify-center font-bold text-[var(--white-icon)] uppercase overflow-hidden" data-action="profile">`,
                html`<span class="avatar-initial">${this.getInitial(tweet)}</span>`,
                html`<img src="${this.avatarUrl(author.id)}" class="avatar-image absolute inset-0 w-full h-full object-cover z-10" loading="lazy"></div>`,
            ]}`;
            // The missing marker sits at the right, beside the overflow button.
            const missing = this.missingBadge(tweet);
            const menuTrigger = html`${[
                html`<div class="tweet-menu-trigger">`,
                rawHTML(missing),
                html`<button type="button" class="nook-icon-button is-action select-none touch-manipulation${menuOpen ? ' opacity-0' : ''}" aria-label="More actions" aria-haspopup="menu" aria-expanded="${String(menuOpen)}" title="More actions" data-action="menu">`,
                html`<span class="tweet-icon tweet-icon-more w-[18px] h-[18px]" aria-hidden="true"></span>`,
                html`</button></div>`,
            ]}`;
            const byline = placeholder ? html`${[
                html`<div class="tweet-byline tweet-byline-feed post-placeholder-byline flex items-center">`,
                rawHTML(PLACEHOLDER_BYLINE),
                menuTrigger,
                html`</div>`,
            ]}` : html`${[
                html`<div class="tweet-byline tweet-byline-feed flex items-start text-[15px]${missing ? ' has-missing' : ''}"><div class="flex items-center space-x-1 min-w-0">`,
                html`<span class="font-bold text-[var(--text-primary)] truncate hover:underline tweet-byline-name" data-action="profile">${author.display_name || author.username || 'Unknown'}</span>`,
                rawHTML(this.verifiedBadge(author)),
                html`<span class="text-[var(--text-secondary)] tweet-byline-detail tweet-byline-handle">${`@${author.username || 'unknown'}`}</span>`,
                html`<span class="text-[var(--text-secondary)]">·</span>`,
                html`<div class="roll-wrapper text-[var(--text-secondary)] tweet-byline-detail" data-action="stop"><div class="roll-inner">`,
                html`<span class="roll-item hover:underline">${rawHTML(this.dateLabel(tweet.created_at))}</span>`,
                html`<span class="roll-item text-[var(--accent-color)] text-[13px] font-medium">${this.formatSyncDate(tweet)}</span>`,
                html`</div></div>`,
                html`</div>`,
                menuTrigger,
                html`</div>`,
            ]}`;

            const quoteBlock = this.renderQuoteCard(tweet, { descriptionMatch: true });
            const text = this.formatText(tweet, false, true, true);

            const body = String(html`${[
                header,
                html`<div class="flex space-x-2">`,
                avatar,
                html`<div class="flex-1 min-w-0">`,
                byline,
                replyTo.length ? replyLine(tweet) : '',
                html`<div dir="auto" class="tweet-text text-[15px] whitespace-pre-wrap break-words" data-action="text">${rawHTML(text)}</div>`,
                part(this.renderMediaGrid(tweet.media, 'feed', retweet || tweet, { indicator: !text.replace(/<[^>]*>/g, '').trim(), highlightSearch: true }), ' data-action="media"'),
                part(this.renderCard(tweet, 'preview', { highlightSearch: true }), ' data-action="stop"'),
                rawHTML(quoteBlock),
                rawHTML(this.renderDescriptionMatch(tweet)),
                part(this.renderCommunityNote(tweet), ' data-action="stop"'),
                part(this.renderActionBar(tweet)),
                html`</div></div></div>`,
            ]}`);
            // feed-card-media gives media cards their own size estimate while skipped. Matching
            // it in CSS with :has() re-ran a subtree selector on every inserted card.
            const media = FEED_CARD_MEDIA.test(body) ? ' feed-card-media' : '';

            return String(html`${[
                html`<div class="px-4 pt-3 pb-3 tweet-border feed-card${media} hover-bg transition duration-200 cursor-pointer" data-tweet-id="${tweetObj.tweet_id}"`,
                html`${tweet.tweet_id ? html` data-thread-id="${tweet.tweet_id}"` : ''} data-action="thread">`,
                rawHTML(body),
            ]}`);
        },

        // Why a search of descriptions found this tweet: the card shows no description
        // otherwise, so the match would look like a mistake. A quote's line sits in the
        // quote card, and is left out when the quoting tweet's shows the same words.
        renderDescriptionMatch(tweet, quotedBy = null) {
            const terms = this.searchDescriptionTerms;
            if (!terms?.length) return '';
            const text = tweet?.tags?.description || '';
            const shown = quotedBy?.tags?.description || '';
            const has = (value, term) => this.searchMatchRanges(value, [term]).length > 0;
            if (!terms.some(term => has(text, term) && !has(shown, term))) return '';
            return String(html`<div dir="auto" class="description-match">${rawHTML(DESCRIPTION_ICON)}<span class="description-match-text">${rawHTML(this.searchExcerpt(text, terms))}</span></div>`);
        },

        // The badge X shows after an author's name. Appearance hides it with CSS, so
        // switching it off or on needs no new markup.
        verifiedBadge(author) {
            const label = VERIFIED_LABELS.get(author?.verified_type);
            if (!label) return '';
            return String(html`<span class="verified-badge verified-badge-${author.verified_type}" role="img" aria-label="${label}" title="${label}"></span>`);
        },

        // A red warning after the date: the tweet is archived but no longer on X.
        missingBadge(tweet) {
            const availability = tweet?.availability;
            if (!availability || availability.state !== 'unavailable' || this.isPlaceholderTweet(tweet)) return '';
            const label = `Missing from X. ${UNAVAILABLE_MESSAGES[availability.reason] || 'This tweet is unavailable.'}`;
            return String(html`${[
                html`<button type="button" class="tweet-missing-badge" aria-label="${`${label} Show history`}"`,
                html` title="${label}" data-action="history" data-history-id="${tweet.tweet_id}">`,
                html`${rawHTML(MISSING_ICON)}</button>`,
            ]}`);
        },

        missingIcon() {
            return MISSING_ICON;
        },

        availableIcon() {
            return AVAILABLE_ICON;
        },

        getReplyTo(tweet) {
            return tweet?.in_reply_to?.username || null;
        },

        // The server lists who a reply answers: the handles X moved out of its text,
        // then the replied-to author.
        getReplyRecipients(tweet) {
            return tweet?.reply_to || [];
        },

        renderReplyRecipients(tweet, className = '') {
            const recipients = this.getReplyRecipients(tweet);
            if (!recipients.length) return '';
            return String(html`<div class="${className}tweet-reply-context text-[15px] text-[var(--text-secondary)] mb-1">${rawHTML(this.renderReplyRecipientContent(tweet))}</div>`);
        },

        renderReplyRecipientContent(tweet) {
            const recipients = this.getReplyRecipients(tweet);
            if (!recipients.length) return '';
            const links = recipients.map(username =>
                html`<span class="text-[var(--accent-color)] hover:underline cursor-pointer" data-action="reply-profile" data-username="${username}">${`@${username}`}</span>`
            );
            let names = links[0] || '';
            if (links.length === 2) names = html`${names} and ${links[1]}`;
            else if (links.length > 2) names = html`${links.slice(0, -1).map(link => html`${link} `)}and ${links.at(-1)}`;
            return String(html`Replying to ${names}`);
        },

        handleReplyRecipientClick(event) {
            const target = event.target.closest?.('[data-action="reply-profile"][data-username]');
            if (!target) return;
            event.stopPropagation();
            this.openUsernameProfileCard({ currentTarget: target }, target.dataset.username);
        },

        nestedReplyIndent(depth) {
            depth = Number(depth);
            if (!Number.isFinite(depth)) return 0;
            return Math.min(Math.max(depth - 2, 0), 6) * 12;
        },

        getQuoteTweet(tweet) {
            if (!tweet || this.isPlaceholderTweet(tweet)) return null;
            return tweet.quoted_tweet || null;
        },

        isPlaceholderTweet(tweet) {
            return Boolean(tweet?.placeholder);
        },

        // Nothing to show: no text, media, link picture or Article was captured.
        isTextPlaceholderTweet(tweet) {
            return Boolean(tweet?.display?.text_missing) && !this.isPlaceholderTweet(tweet);
        },

        // X's notice box for a post it can't show: the message alone, in place of
        // the post's text or of the whole quote card.
        renderPlaceholderBox(tweet, { quote = false } = {}) {
            const reasonKey = tweet?.availability?.reason
                || (this.isPlaceholderTweet(tweet) ? 'unavailable_unknown' : 'details_not_archived');
            const message = UNAVAILABLE_MESSAGES[reasonKey] || 'This tweet is unavailable.';
            const tweetId = this.getTweetId(tweet) || '';
            const classes = quote ? 'post-placeholder post-placeholder-quote' : 'post-placeholder';
            return String(html`<div class="${classes}" role="status" data-post-placeholder="true" data-availability-reason="${reasonKey}" data-tweet-id="${tweetId}">${message}</div>`);
        },

        renderContentPlaceholder(reason = 'details_not_archived') {
            return this.renderPlaceholderBox({ display: { placeholder: true }, availability: { reason } });
        },

        renderTweetPlaceholder(tweet) {
            return this.renderPlaceholderBox(tweet);
        },

        renderQuotePlaceholder(tweet) {
            return this.renderPlaceholderBox(tweet, { quote: true });
        },

        getRetweet(tweet) {
            if (!tweet || this.isPlaceholderTweet(tweet)) return null;
            return tweet.retweeted_tweet || null;
        },

        // A repost shows its original under the reposter's list context.
        formatRetweetToTweet(originalTweet, rt) {
            return {
                ...rt,
                synced_at: originalTweet.synced_at,
                collections: originalTweet.collections,
                tags: rt.tags || originalTweet.tags,
            };
        },

        getQuoteAuthor(qt) {
            const author = qt?.author;
            if (!author) return { name: 'Unknown', screen_name: 'unknown', id: 'x', initial: '?', verified_type: null };
            const name = author.display_name || author.username || 'Unknown';
            return {
                name,
                screen_name: author.username || 'unknown',
                id: author.id || 'x',
                initial: avatarInitial(name),
                verified_type: author.verified_type || null,
            };
        },

        getTweetId(tweet) {
            return tweet?.tweet_id || null;
        },

        // Compact and nested quotes have less room for the avatar.
        renderQuoteByline(quote, avatarSize = 'w-6 h-6') {
            const author = this.getQuoteAuthor(quote);
            return String(html`${[
                html`<div class="quote-byline flex items-center space-x-1 text-[15px] mb-1">`,
                html`<div class="avatar ${avatarSize} rounded-full flex-shrink-0 relative bg-[var(--gray-700)] flex items-center justify-center font-bold text-[var(--white-icon)] uppercase text-xs overflow-hidden">`,
                html`<span class="avatar-initial">${author.initial}</span>`,
                html`<img src="${this.avatarUrl(author.id)}" class="avatar-image absolute inset-0 w-full h-full object-cover z-10" loading="lazy"></div>`,
                html`<span class="font-bold text-[var(--text-primary)] truncate tweet-byline-name">${author.name}</span>`,
                rawHTML(this.verifiedBadge(author)),
                html`<span class="text-[var(--text-secondary)] tweet-byline-detail tweet-byline-handle">${`@${author.screen_name}`}</span>`,
                html`<span class="text-[var(--text-secondary)]">·</span>`,
                html`<span class="text-[var(--text-secondary)] tweet-byline-detail">${rawHTML(this.dateLabel(quote.created_at))}</span>`,
                rawHTML(this.missingBadge(quote)),
                html`</div>`,
            ]}`);
        },

        // A quote's own quote, nested inside it as X shows it: a bar beside the byline
        // and two lines of text, with any media as a small thumbnail beside the text.
        // Unavailable or uncaptured nested quotes are left out.
        renderNestedQuote(quote, highlightSearch = false) {
            const nested = this.getQuoteTweet(quote);
            if (!nested || this.isPlaceholderTweet(nested)) return '';
            const id = this.getTweetId(nested);
            const media = nested.media || [];
            return String(html`${[
                html`<div class="quote-nested${media.length ? ' quote-nested-media' : ''}"${id ? html` data-thread-id="${id}"` : ''} data-action="quote">`,
                rawHTML(this.renderQuoteByline(nested, 'w-5 h-5')),
                rawHTML(this.renderArticle(nested)),
                media.length ? html`<div class="quote-media">${rawHTML(this.renderQuoteThumbnail(media))}</div>` : '',
                html`<div dir="auto" class="quote-text text-[15px] whitespace-pre-wrap leading-normal break-words" data-action="text">${rawHTML(this.formatText(nested, true, highlightSearch))}</div>`,
                html`</div>`,
            ]}`);
        },

        // Thread views render nested quotes with x-html; a click inside one opens it
        // instead of the quote around it.
        openNestedQuote(event) {
            const nested = event.target.closest?.('.quote-nested');
            if (!nested) return;
            event.stopPropagation();
            if (event.target.closest('a')) return;
            const text = event.target.closest('[data-action="text"]');
            if (text && this.handleTextClick(event, text)) return;
            this.openThread(nested.dataset.threadId);
        },
    };
}
