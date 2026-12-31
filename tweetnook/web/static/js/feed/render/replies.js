/**
 * Thread replies, rendered outside Alpine like feed cards. A batch of 30 replies bound
 * through x-for held hundreds of reactive effects; one x-effect now renders each batch as
 * one HTML string, and clicks reach its replies through the feed's data-action map.
 */

function threadReplyMethods() {
    // Each rendered container's replies by id, with how each was drawn, for actions that need
    // the tweet itself and for drawing one again.
    const repliesByContainer = new WeakMap();

    return {
        renderThreadReplyRow(tweet, { nested = false, depth = 1, connectorDown = false, data = null, panel = false } = {}) {
            const part = (markup, attributes = '') => (markup ? html`<div${rawHTML(attributes)}>${rawHTML(markup)}</div>` : '');
            const author = tweet.author || {};
            const recipients = this.getReplyRecipients(tweet);
            const replyTo = this.getReplyTo(tweet);
            const showRecipients = nested
                ? recipients.length > 0
                : recipients.length > 1 || (replyTo && replyTo !== data?.main?.author?.username);
            // The split panel's rows skip the page's phone-width thread-row layout.
            const rowClass = `${panel ? '' : 'thread-row '}${nested
                ? 'thread-nested-row px-4 pb-3 flex relative cursor-pointer hover-bg'
                : 'px-4 py-3 flex relative cursor-pointer hover-bg'}`;
            const indent = nested ? ` style="margin-left: ${Number(this.nestedReplyIndent(depth)) || 0}px"` : '';
            return String(html`${[
                html`<div class="${rowClass}"${rawHTML(indent)} data-thread-id="${tweet.tweet_id}" data-reply-id="${tweet.tweet_id}" data-action="thread">`,
                nested ? html`<div class="thread-connector-up w-0.5 bg-[var(--thread-line)] absolute top-0 left-[36px] -translate-x-1/2 z-0"></div>` : '',
                connectorDown ? html`<div class="thread-connector-down w-0.5 bg-[var(--thread-line)] absolute bottom-0 left-[36px] -translate-x-1/2 z-0"></div>` : '',
                html`<div class="avatar w-10 h-10 rounded-full flex-shrink-0 relative bg-[var(--gray-700)] flex items-center justify-center font-bold text-[var(--white-icon)] uppercase overflow-hidden z-10 mr-2" data-action="profile">`,
                html`<span class="avatar-initial">${this.getInitial(tweet)}</span>`,
                html`<img src="${this.avatarUrl(author.id)}" class="avatar-image absolute inset-0 w-full h-full object-cover z-10" loading="lazy"></div>`,
                html`<div class="flex-1 min-w-0 z-10">`,
                html`<div class="tweet-byline flex items-center space-x-1 text-[15px]">`,
                html`<span class="font-bold text-[var(--text-primary)] truncate hover:underline tweet-byline-name" data-action="profile">${author.display_name || author.username || 'Unknown'}</span>`,
                rawHTML(this.verifiedBadge(author)),
                html`<span class="text-[var(--text-secondary)] tweet-byline-detail tweet-byline-handle">${`@${author.username || 'unknown'}`}</span>`,
                html`<span class="text-[var(--text-secondary)]">·</span>`,
                html`<div class="roll-wrapper text-[var(--text-secondary)] tweet-byline-detail" data-action="stop"><div class="roll-inner">`,
                html`<span class="roll-item hover:underline">${rawHTML(this.dateLabel(tweet.created_at))}</span>`,
                html`<span class="roll-item text-[var(--accent-color)] text-[13px] font-medium">${this.formatSyncDate(tweet)}</span>`,
                html`</div></div></div>`,
                showRecipients ? rawHTML(this.renderReplyRecipients(tweet)) : '',
                html`<div dir="auto" class="tweet-text text-[15px] whitespace-pre-wrap break-words" data-action="text">${rawHTML(this.formatText(tweet))}</div>`,
                part(this.renderCard(tweet), ' data-action="stop"'),
                part(this.renderMediaGrid(tweet.media, 'feed', tweet), ' data-action="media"'),
                rawHTML(this.renderQuoteCard(tweet, { highlightSearch: false })),
                part(this.renderCommunityNote(tweet), ' data-action="stop"'),
                part(this.renderActionBar(tweet)),
                html`</div></div>`,
            ]}`);
        },

        // x-effect calls this with a batch's name (replyBatches); reading its replies here
        // subscribes the container to the thread and to those replies. The mention-only
        // section starts with an "Other replies" heading, like X's "Probable spam".
        renderThreadReplies(container, data, batch) {
            const panel = container.dataset?.panel !== undefined;
            const byId = new Map();
            const groups = this.replyBatch(data, batch).map(({ posts, continues }) => {
                const rows = posts.map(({ tweet, depth, nested }, index) => {
                    const connectorDown = continues || index < posts.length - 1;
                    const drawn = { nested, depth, connectorDown, data, panel };
                    byId.set(String(tweet.tweet_id), { tweet, drawn });
                    return rawHTML(this.renderThreadReplyRow(tweet, drawn));
                });
                return html`<div class="${continues ? '' : 'tweet-border'}">${rows}</div>`;
            });
            const heading = batch.startsWith('other:0:')
                ? html`<h2 class="px-4 pt-4 pb-1 text-xl font-extrabold text-[var(--text-primary)]">Other replies</h2>` : '';
            const markup = String(html`${heading}${groups}`);
            repliesByContainer.set(container, byId);
            outsideAlpine(() => { container.innerHTML = markup; });
        },

        // Draws one reply again in place, on the page and in the split panel.
        refreshThreadReply(tweetId) {
            for (const row of document.querySelectorAll(`[data-reply-id="${tweetId}"]`)) {
                const reply = repliesByContainer.get(row.parentElement?.parentElement)?.get(tweetId);
                if (reply) outsideAlpine(() => { row.outerHTML = this.renderThreadReplyRow(reply.tweet, reply.drawn); });
            }
        },

        // Replies use the feed's click map; only a profile needs the reply's own tweet.
        handleThreadReplyClick(event) {
            const container = event.currentTarget;
            const profile = event.target?.closest?.('[data-action="profile"]');
            if (profile && container.contains(profile)) {
                event.stopPropagation();
                const id = profile.closest('[data-reply-id]')?.dataset.replyId;
                const tweet = repliesByContainer.get(container)?.get(id)?.tweet;
                if (tweet) this.openProfileCard({ currentTarget: profile }, tweet);
                return;
            }
            // The split panel opens threads in place rather than navigating.
            const panel = container.dataset.panel !== undefined;
            this.handleFeedClick(event, container, id => (panel ? this.openThread(id, false, true) : this.openThread(id)));
        },
    };
}
