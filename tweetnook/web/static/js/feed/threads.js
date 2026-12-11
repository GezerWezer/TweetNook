/**
 * Conversations and quotes: loading and caching a post's thread (seeded from the post
 * already on screen), revealing replies in batches, keeping the focal post in place as
 * parents arrive above it, and loading quote lists for the page and the split panel.
 */

// Every post in a conversation's reply tree: direct replies, other replies and their
// descendants.
function threadReplyPosts(data) {
    const posts = [];
    for (const reply of data?.replies || []) {
        posts.push(reply.tweet);
        for (const nested of reply.descendants || []) posts.push(nested.tweet);
    }
    return posts;
}

function threadMethods() {
    return {
        threadData: null,
        threadReplyLimit: THREAD_REPLY_BATCH,
        threadOtherReplies: false,
        threadBottomSpace: 0, // px below a short thread, so its focal tweet can reach the top
        loadingThread: false,
        threadCache: new Map(),
        threadCacheTtlMs: 60000,
        
        quotesTweetId: null,
        quotesList: [],
        quotesNextCursor: null,
        quotesLoading: false,
        quotesLoadingMore: false,
        
        // Every post the page holds: the feed, both conversations and both quote lists,
        // with the posts they quote or repost.
        loadedTweets() {
            const known = [];
            const add = tweet => {
                if (!tweet || typeof tweet !== 'object') return;
                known.push(tweet);
                if (tweet.quoted_tweet) known.push(tweet.quoted_tweet);
                if (tweet.retweeted_tweet) known.push(tweet.retweeted_tweet);
            };
            this.tweets.forEach(add);
            for (const data of [this.threadData, this.panelThreadData]) {
                if (!data) continue;
                add(data.main);
                (data.parents || []).forEach(add);
                threadReplyPosts(data).forEach(add);
            }
            [...this.quotesList, ...this.panelQuotesList].forEach(add);
            return known;
        },

        // Render a tweet the page already shows while its conversation loads.
        threadSeed(tweetId) {
            const main = this.loadedTweets().find(tweet => tweet.tweet_id === tweetId && tweet.author && !this.isPlaceholderTweet(tweet));
            if (!main) return null;
            return { main, saved_quote_count: 0, parents: [], replies: [], parents_truncated: false, reply_tree_truncated: false, partial: true };
        },

        prefetchThread(tweetId) {
            if (typeof tweetId === 'string' && /^\d+$/.test(tweetId) && typeof globalThis.fetch === 'function') {
                this.loadThread(tweetId).catch(() => {});
            }
        },

        // Parents arrive above the tweet already on screen; keep it where it was.
        keepThreadMainInPlace(panel, update) {
            const root = panel ? this.$refs?.detailPanel : globalThis.document;
            const main = () => root?.querySelector?.(`[data-thread-main="${panel ? 'panel' : 'page'}"]`);
            const visibleTop = () => {
                const element = main();
                if (!element || !element.getClientRects?.().length) return undefined;
                const rect = element.getBoundingClientRect?.();
                if (!rect || rect.width <= 0 || rect.height <= 0) return undefined;
                return rect.top;
            };
            const before = visibleTop();
            update();
            if (before === undefined) return;
            this.$nextTick(() => {
                const after = visibleTop();
                if (after === undefined || after === before) return;
                if (panel) root.scrollTop += after - before;
                else if (this.detailLayer) this.$refs.detailStage.scrollTop += after - before;
                else window.scrollBy(0, after - before);
            });
        },

        // Like X, a page with few replies still scrolls far enough for the focal
        // tweet to sit at the top: add the missing room below the thread first.
        scrollPageBy(delta) {
            this.scrollPageTo(this.detailScrollY() + delta);
        },

        // Scroll, then add whatever room was missing (a short page's minimum height
        // absorbs part of any spacer) and try again.
        scrollPageTo(target, attempts = 3) {
            if (this.detailLayer) this.$refs.detailStage.scrollTop = target;
            else window.scrollTo({ top: target, behavior: 'instant' });
            const missing = Math.ceil(target - this.detailScrollY());
            if (missing <= 0 || attempts <= 0) return;
            // A screen of room always suffices; never grow past it.
            this.threadBottomSpace = Math.min(this.threadBottomSpace + missing, window.innerHeight);
            // Safari can still lay out the old height on the next tick, so every retry
            // fell short (a reply opened under its parent's tail): size the spacer now.
            const root = this.detailLayer ? this.$refs.detailStage : globalThis.document;
            const spacer = root?.querySelector?.('.thread-bottom-space');
            if (spacer) spacer.style.height = `${this.threadBottomSpace}px`;
            this.$nextTick(() => this.scrollPageTo(target, attempts - 1));
        },

        // Parents render above the focal tweet; scroll so it sits where the first
        // parent starts, whether or not a seed was already on screen (a prefetched
        // conversation can replace the seed before it is ever measured).
        pinThreadMain(frames = 10) {
            this.$nextTick(() => {
                const main = globalThis.document?.querySelector?.('[data-thread-main="page"]');
                const first = main?.parentElement?.querySelector?.(':scope > .thread-row');
                if (!main || !first || main === first) return;
                // The view can still be hidden for a frame or two after the route change.
                if (!main.getClientRects?.().length) {
                    if (frames > 0 && typeof globalThis.requestAnimationFrame === 'function') {
                        globalThis.requestAnimationFrame(() => this.pinThreadMain(frames - 1));
                    }
                    return;
                }
                const delta = main.getBoundingClientRect().top - first.getBoundingClientRect().top - this.detailScrollY();
                if (Math.abs(delta) >= 1) this.scrollPageBy(delta);
            });
        },

        // A list continues from the previous page's cursor; the first page has none.
        quotesUrl(tweetId, cursor) {
            const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
            return `/api/v1/tweets/${tweetId}/quotes${query}`;
        },

        async fetchPanelQuotes(append = false) {
            if (append) this.panelQuotesLoadingMore = true;
            else this.panelQuotesLoading = true;
            try {
                const cursor = append ? this.panelQuotesNextCursor : null;
                const res = await fetch(this.quotesUrl(this.panelQuotesTweetId, cursor));
                if (!res.ok) throw new Error(`Quotes request failed: ${res.status}`);
                const data = await res.json();
                if (append) this.panelQuotesList = [...this.panelQuotesList, ...data.tweets];
                else this.panelQuotesList = data.tweets;
                this.panelQuotesNextCursor = data.next_cursor;
                // Cache on stack, with the cursor, so a restored list continues where it stopped.
                const top = this.panelStack[this.panelStack.length - 1];
                if (top) {
                    top.data = this.panelQuotesList;
                    top.quotesCursor = data.next_cursor;
                }
            } catch (e) {
                console.error('Failed to fetch panel quotes', e);
            } finally {
                this.panelQuotesLoading = false;
                this.panelQuotesLoadingMore = false;
            }
        },
        
        visibleReplies(children, limit) {
            const visible = [];
            let shown = 0;
            for (const child of children || []) {
                const size = 1 + (child.descendants?.length || 0);
                if (visible.length && shown + size > limit) break;
                visible.push(child);
                shown += size;
            }
            return visible;
        },

        hasHiddenReplies(children, limit) {
            return this.visibleReplies(children, limit).length < (children?.length || 0);
        },

        showMoreReplies(panel = false) {
            if (panel) this.panelReplyLimit += THREAD_REPLY_BATCH;
            else this.threadReplyLimit += THREAD_REPLY_BATCH;
        },

        // Mention-only replies stay behind "Show other replies" until requested.
        threadReplies(data, showOther) {
            const replies = data?.replies || [];
            const regular = replies.filter(reply => !reply.collapsed);
            return showOther ? regular.concat(replies.filter(reply => reply.collapsed)) : regular;
        },

        // Like X's "Show probable spam", the button waits until every regular reply is shown.
        hasOtherReplies(data, limit, shown) {
            return !shown && Boolean(data?.replies?.some(reply => reply.collapsed))
                && !this.hasHiddenReplies(this.threadReplies(data, false), limit);
        },

        // The revealed section starts with an "Other replies" heading, like X's "Probable spam".
        firstOtherReplyId(data, shown) {
            return shown ? data?.replies?.find(reply => reply.collapsed)?.tweet?.tweet_id ?? null : null;
        },

        showOtherReplies(panel = false) {
            if (panel) this.panelOtherReplies = true;
            else this.threadOtherReplies = true;
            this.showMoreReplies(panel);
        },

        async loadThread(tweetId) {
            const cached = this.threadCache.get(tweetId);
            if (cached && Date.now() - cached.loadedAt < this.threadCacheTtlMs) {
                return cached.request;
            }

            const request = (async () => {
                const url = `/api/v1/tweets/${tweetId}/thread`;
                const res = await (takeStartupRequest(url) || fetch(url));
                if (!res.ok) throw new Error('Failed to load thread');
                return res.json();
            })();
            const cacheEntry = { request, loadedAt: Date.now() };
            this.threadCache.set(tweetId, cacheEntry);
            if (this.threadCache.size > 25) {
                this.threadCache.delete(this.threadCache.keys().next().value);
            }
            try {
                return await request;
            } catch (error) {
                if (this.threadCache.get(tweetId) === cacheEntry) {
                    this.threadCache.delete(tweetId);
                }
                throw error;
            }
        },

        async fetchQuotes(append = false) {
            if (append) this.quotesLoadingMore = true;
            else this.quotesLoading = true;
            
            try {
                const cursor = append ? this.quotesNextCursor : null;
                const res = await fetch(this.quotesUrl(this.quotesTweetId, cursor));
                if (!res.ok) throw new Error(`Quotes request failed: ${res.status}`);
                const data = await res.json();

                if (append) this.quotesList = [...this.quotesList, ...data.tweets];
                else this.quotesList = data.tweets;

                this.quotesNextCursor = data.next_cursor;
            } catch (e) {
                console.error(e);
            } finally {
                this.quotesLoading = false;
                this.quotesLoadingMore = false;
            }
        },
    };
}
