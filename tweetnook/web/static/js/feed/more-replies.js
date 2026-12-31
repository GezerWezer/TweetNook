/**
 * Load more replies: asking the server for replies the archive doesn't have yet, adding them
 * after the ones on screen, and then fetching their pictures and videos post by post.
 */

// What the button says after a request that brought nothing, and what pressing it does then.
const REPLY_OUTCOMES = {
    error: { note: "Couldn't load replies.", action: 'Try again' },
    busy: { note: 'The archive is busy.', action: 'Try again' },
    nothingYet: { note: 'No new replies so far.', action: 'Keep looking' },
    end: { note: 'No more replies to load' },
};

// Videos can take a while, and the browser opens only six connections to the server for
// everything on the page.
const REPLY_MEDIA_REQUESTS = 2;

function moreRepliesMethods() {
    const plainThread = data => (globalThis.Alpine?.raw ? Alpine.raw(data) : data);

    return {
        // Like Show other replies, the button waits until every regular reply is shown.
        offersMoreReplies(data, shown) {
            return Boolean(data?.more_replies || data?.repliesState) && !this.hasHiddenReplies(data, false, shown);
        },

        renderLoadReplies(data) {
            if (data.repliesState === 'loading') {
                return String(html`<svg class="animate-spin h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${SPINNER_PATH}"></path></svg><span class="sr-only">Loading more replies</span>`);
            }
            const { note, action = '' } = REPLY_OUTCOMES[data.repliesState] || { action: 'Load more replies' };
            return String(html`<span>${note ? html`<span class="replies-end-note">${note}</span> ` : ''}${action ? html`<span class="replies-end-action">${action}</span>` : ''}</span>`);
        },

        // For screen readers, which don't announce that a button's own text changed.
        loadRepliesStatus(data) {
            return data.repliesState === 'loading' ? 'Loading more replies' : REPLY_OUTCOMES[data.repliesState]?.note || '';
        },

        async loadMoreReplies(data, panel = false) {
            if (data.repliesState === 'loading' || data.repliesState === 'end') return;
            data.repliesState = 'loading';
            let loaded;
            try {
                const response = await fetch(`/api/tweets/${data.main.tweet_id}/replies`, { method: 'POST' });
                loaded = await response.json();
                if (!response.ok) {
                    data.repliesState = apiErrorCode(loaded) === 'archive_busy' ? 'busy' : 'error';
                    return;
                }
            } catch (error) {
                console.error('Failed to load more replies', error);
                data.repliesState = 'error';
                return;
            }
            const added = this.addReplies(data, loaded.replies, panel);
            data.more_replies = loaded.more;
            data.repliesState = added.length ? null : loaded.more ? 'nothingYet' : 'end';
            await this.loadReplyMedia(added.map(reply => reply.tweet).filter(post => awaitingMedia.has(post.tweet_id)));
        },

        // Adds the replies that aren't in the conversation, all of them on screen, and returns them.
        addReplies(data, replies, panel = false) {
            const plain = plainThread(data);
            const present = new Set(threadReplyPosts(plain).map(post => post.tweet_id));
            const added = replies.filter(reply => !present.has(reply.tweet.tweet_id));
            if (!added.length) return added;
            for (const { tweet } of added) {
                for (const post of this.postsMissingMedia(tweet)) awaitingMedia.add(post).add(tweet.tweet_id);
            }

            const [shownKey, otherKey, view] = panel
                ? ['panelReplyBatches', 'panelOtherReplies', this.panelThreadData]
                : ['threadReplyBatches', 'threadOtherReplies', this.threadData];
            const batches = () => this.replyBatches(data, this[otherKey]).length;
            const hidden = Math.max(0, batches() - this[shownKey]);
            const firstAdded = plain.replies.length;
            plain.replies.push(...added);
            data.replyLoads = [...(plain.replyLoads || []), firstAdded];
            // The reader may have left for another conversation meanwhile.
            if (view === data) this[shownKey] = batches() - hidden;
            return added;
        },

        // The post and the posts quoted in it whose files the server doesn't have.
        postsMissingMedia(tweet) {
            const missing = [];
            for (let post = tweet; post; post = post.quoted_tweet || post.retweeted_tweet) {
                if ((post.media || []).some(item => !this.mediaSource(item))) missing.push(post.tweet_id);
            }
            return missing;
        },

        async loadReplyMedia(posts) {
            const queue = [...posts];
            const work = async () => {
                for (let post = queue.shift(); post; post = queue.shift()) {
                    const waiting = [post.tweet_id, ...this.postsMissingMedia(post)];
                    try {
                        const response = await fetch(`/api/tweets/${post.tweet_id}/media`, { method: 'POST' });
                        if (!response.ok) throw new Error(`Media request failed: ${response.status}`);
                        Object.assign(plainThread(post), (await response.json()).tweet);
                    } catch (error) {
                        // The post then says its media isn't downloaded, and the next sync gets it.
                        console.error('Failed to load reply media', error);
                    }
                    waiting.forEach(id => awaitingMedia.delete(id));
                    this.refreshThreadReply(post.tweet_id);
                }
            };
            await Promise.all(Array.from({ length: REPLY_MEDIA_REQUESTS }, work));
        },
    };
}
