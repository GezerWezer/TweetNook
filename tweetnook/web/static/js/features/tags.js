/**
 * Tags: the archive's tag list for the Tags settings page, and how the app opens the
 * tag dialog (features/tag-dialog.js).
 */

function tagMethods() {
    return {
        globalTags: [],
        globalTagsLoading: false,

        // The app can't reach into the dialog's component, so it asks with an event.
        openTagModal(tweetId, tagsData) {
            this.closeTweetMenu();
            window.dispatchEvent(new CustomEvent('open-tag-dialog', { detail: { tweetId, tagsData } }));
        },

        updateTweetTagData(tweetId, tagData) {
            this.updateLoadedTweet(tweetId, tweet => {
                tweet.tags = tagData ? {
                    description: tagData.description,
                    tags: [...tagData.tags],
                } : null;
            });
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
