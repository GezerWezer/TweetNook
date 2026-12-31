/**
 * Tags: the archive's tag list for the Tags settings page, and how the app opens the
 * Post details popover (features/tag-dialog.js).
 */

function tagMethods() {
    return {
        globalTags: [],
        globalTagsLoading: false,

        // The app can't reach into the popover's component, so it asks with an event. The
        // popover points at `anchor`, the button on the post that opened it.
        openTagModal(tweetId, tagsData, anchor = null) {
            this.closeTweetMenu();
            window.dispatchEvent(new CustomEvent('open-tag-dialog', { detail: { tweetId, tagsData, anchor } }));
        },

        // The same popover on its History tab, scrolled to `section` ('notes') if given.
        openTweetHistory(tweetId, section = '', anchor = null) {
            this.closeTweetMenu();
            const id = String(tweetId || '');
            if (!/^\d+$/.test(id)) return;
            let tagsData = null;
            this.eachLoadedCopy(id, (copy, shown) => { tagsData = tagsData || shown.tags; });
            window.dispatchEvent(new CustomEvent('open-tag-dialog', { detail: { tweetId: id, tagsData, tab: 'history', section, anchor } }));
        },

        updateTweetTagData(tweetId, tagData) {
            this.eachLoadedCopy(tweetId, tweet => {
                tweet.tags = tagData ? {
                    description: tagData.description,
                    tags: [...tagData.tags],
                } : null;
            });
            this.dropPooledFeedCards(tweetId);
        },

        // Tag management lists every tag: it walks the pages, a thousand at a time.
        async fetchGlobalTags() {
            this.globalTagsLoading = true;
            try {
                const tags = [];
                let cursor = null;
                do {
                    const query = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
                    const res = await fetch(`/api/v1/tags?limit=1000${query}`);
                    if (!res.ok) return;
                    const data = await res.json();
                    tags.push(...data.tags);
                    cursor = data.next_cursor;
                } while (cursor);
                this.globalTags = tags;
            } catch(e) { console.error(e); }
            finally { this.globalTagsLoading = false; }
        },
    };
}
