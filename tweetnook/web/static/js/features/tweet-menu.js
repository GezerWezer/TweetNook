/**
 * A post's overflow menu (one shared menu for feed cards, one per post elsewhere), Copy
 * raw, and hiding a post.
 */

function tweetMenuMethods() {
    // Lists and threads send abbreviated raw JSON. Copy raw reads the stored document,
    // prefetched when a tweet menu opens so the copy usually stays in the click gesture.
    const rawTweetRequests = new Map();
    const rawTweetValues = new Map();
    // The card button currently covered by the shared list menu.
    let listMenuButton = null;

    return {
        tweetMenuOpen: null,
        // Feed cards share one overflow menu: the opening card's key and display
        // tweet, and where its button sits within the list area.
        listMenu: { key: 'list:', tweet: null, hidden: false, top: 0, right: 0 },

        toggleTweetMenu(menuKey) {
            this.tweetMenuOpen = this.tweetMenuOpen === menuKey ? null : menuKey;
            if (this.tweetMenuOpen) this.fullRawTweet({ tweet_id: menuKey.slice(menuKey.indexOf(':') + 1) });
            this.syncListMenuButton();
        },

        // Feed cards share one menu, keyed by the card and placed over the button that
        // opened it, so a long feed carries one menu instead of one per card.
        toggleListTweetMenu(button) {
            const card = button.closest('.feed-card');
            const tweet = this.feedCardTweet(button);
            if (!card || !tweet) return;
            const key = `list:${card.dataset.tweetId}`;
            if (this.tweetMenuOpen === key) {
                this.closeTweetMenu(key);
                return;
            }
            const hidden = Boolean(this.tweets.find(item => String(item.tweet_id) === card.dataset.tweetId)?.hidden);
            this.listMenu = { key, tweet, hidden, ...this.listMenuPosition(button) };
            this.tweetMenuOpen = key;
            this.fullRawTweet(tweet);
            this.syncListMenuButton();
        },

        listMenuPosition(button) {
            const area = this.$refs?.feedArea?.getBoundingClientRect();
            const rect = button.getBoundingClientRect();
            return area ? { top: rect.top - area.top, right: area.right - rect.right } : { top: 0, right: 0 };
        },

        // Keep the open list menu on its button when cards above it change height.
        placeListMenu() {
            if (!listMenuButton?.isConnected || this.tweetMenuOpen !== this.listMenu.key) return;
            const { top, right } = this.listMenuPosition(listMenuButton);
            if (top !== this.listMenu.top) this.listMenu.top = top;
            if (right !== this.listMenu.right) this.listMenu.right = right;
        },

        // The button that opened the menu holding `item`. The feed's shared menu is outside
        // the card its button is in.
        tweetMenuButton(item) {
            const owner = item.closest('[role="menu"]')?.parentElement;
            const card = owner && owner === this.$refs?.feedArea ? this.feedCard(this.listMenu.key.slice('list:'.length)) : owner;
            return card?.querySelector('[aria-haspopup="menu"]') || null;
        },

        // The open menu covers its button, which is hidden and marked expanded meanwhile.
        syncListMenuButton() {
            const open = this.tweetMenuOpen && this.tweetMenuOpen === this.listMenu.key
                ? this.feedCard(this.tweetMenuOpen.slice('list:'.length))?.querySelector('[data-action="menu"]') || null
                : null;
            if (open === listMenuButton) return;
            outsideAlpine(() => {
                listMenuButton?.classList.remove('opacity-0');
                listMenuButton?.setAttribute('aria-expanded', 'false');
                open?.classList.add('opacity-0');
                open?.setAttribute('aria-expanded', 'true');
            });
            listMenuButton = open;
        },

        fullRawTweet(tweet) {
            const tweetId = this.getTweetId(tweet);
            // The demo answers /raw from its fixture, like the server from the archive.
            if (typeof globalThis.fetch !== 'function' || !/^\d+$/.test(tweetId || '')) {
                return Promise.resolve(null);
            }
            if (!rawTweetRequests.has(tweetId)) {
                rawTweetRequests.set(tweetId, globalThis.fetch(`/api/tweets/${tweetId}/raw`)
                    .then(response => (response.ok ? response.json() : null))
                    .then(data => data?.raw_json || null)
                    .catch(() => null)
                    .then(raw => {
                        if (raw) rawTweetValues.set(tweetId, raw);
                        else rawTweetRequests.delete(tweetId);
                        return raw;
                    }));
                if (rawTweetRequests.size > 50) {
                    const oldest = rawTweetRequests.keys().next().value;
                    rawTweetRequests.delete(oldest);
                    rawTweetValues.delete(oldest);
                }
            }
            return rawTweetRequests.get(tweetId);
        },

        closeTweetMenu(menuKey = null) {
            if (!menuKey || this.tweetMenuOpen === menuKey) this.tweetMenuOpen = null;
            this.syncListMenuButton();
        },

        copyTextWithLegacyFallback(text) {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.setAttribute('readonly', '');
            textarea.style.position = 'fixed';
            textarea.style.top = '0';
            textarea.style.left = '-9999px';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            try {
                textarea.focus();
                textarea.select();
                if (!document.execCommand('copy')) {
                    throw new Error('Legacy clipboard command failed');
                }
            } finally {
                document.body.removeChild(textarea);
            }
        },

        async copyRawTweet(tweet) {
            this.closeTweetMenu();
            const tweetId = this.getTweetId(tweet);
            const raw = rawTweetValues.get(tweetId) || (await this.fullRawTweet(tweet));
            if (!raw) {
                alert('No raw tweet data is available.');
                return;
            }
            const rawText = JSON.stringify(raw, null, 2);
            try {
                if (globalThis.navigator?.clipboard?.writeText) {
                    try {
                        await globalThis.navigator.clipboard.writeText(rawText);
                        return;
                    } catch (error) {
                        console.warn('Clipboard API copy failed; trying fallback', error);
                    }
                }
                this.copyTextWithLegacyFallback(rawText);
            } catch (error) {
                console.error('Could not copy raw tweet data', error);
                alert('Could not copy raw tweet data.');
            }
        },

        // A query that names is:hidden (not -is:hidden) lists hidden tweets, on its own or
        // among other values, as in is:reply,hidden.
        searchShowsHidden() {
            return /(^|\s)is:(?:\w*,)*hidden(?=[\s,]|$)/i.test(this.searchQuery);
        },

        async setTweetHidden(tweetId, hidden) {
            this.closeTweetMenu();
            if (!tweetId) return;
            try {
                const res = await fetch(`/api/v1/tweets/${encodeURIComponent(tweetId)}/hidden`, {
                    method: hidden ? 'PUT' : 'DELETE',
                });
                if (!res.ok) throw new Error(`Server error: ${res.status}`);
            } catch (e) {
                alert(`Could not ${hidden ? 'hide' : 'unhide'} the tweet: ${e.message}`);
                return;
            }
            // Cached pages and threads predate the change.
            this.discardCachedPages();
            this.updateLoadedTweet(tweetId, tweet => { tweet.hidden = hidden; });
            if (hidden !== this.searchShowsHidden()) this.removeFeedTweet(tweetId);
        },
    };
}
