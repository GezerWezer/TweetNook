function combinedMediaMatches(data) {
    const matches = { ...data.ocr_matches };
    for (const [id, cues] of Object.entries(data.caption_matches || {})) {
        matches[id] = [...(matches[id] || []), ...cues.map(cue => ({ ...cue, part: 'captions', lines: [] }))];
    }
    return matches;
}

/**
 * The post list: the collection and sort menu, search, loading pages (the first page
 * cached briefly by URL and prefetched while idle), rendering cards into the list and
 * handling clicks on them, and updating or removing a card in place.
 */

// First feed pages stay reusable this long; finished jobs clear them sooner.
const FEED_CACHE_MS = 5 * 60 * 1000;
const FEED_CACHE_LIMIT = 12;
// Load the next page while the end of the list is still this far below the viewport.
const FEED_PREFETCH_MARGIN_PX = 1200;
// While scrolling faster than that margin covers, the next page is asked for once the
// end is closer than the distance the reader travels in this many page loads, timed
// from the recent ones.
const FEED_PREFETCH_LEAD_PAGES = 1.5;
// An appended page goes in this many cards per frame. Styling, laying out and painting
// a whole page at once is one long task (about a quarter second on a slow phone), and the
// page lands below the viewport, so the reader never sees the stagger. A reader about to
// reach the end gets the larger chunks, more than a screen each: the stagger would be the
// wait. Inserting a large page in one task instead stalls frames for its whole length.
const FEED_APPEND_CARDS_PER_FRAME = 5;
const FEED_APPEND_URGENT_CARDS_PER_FRAME = 10;
const FEED_APPEND_URGENT_MS = 250;
// Pages hold the server's default number of posts, but a fast reader's next page covers
// about this long of travel at their speed, up to the server's limit: each request is a
// round trip the reader may have to wait for at the end of the list.
const FEED_PAGE_SIZE = 20;
const FEED_PAGE_MAX = 100;
const FEED_PAGE_TRAVEL_MS = 400;
// Scroll speed is smoothed over about this long, and read as zero once scroll events
// stop for longer than the stale limit.
const FEED_SPEED_SMOOTHING_MS = 50;
const FEED_SPEED_STALE_MS = 120;
// Lists the reader left that Back can restore whole (keepFeedList).
const LEFT_FEED_LIMIT = 6;
const DEFAULT_FEEDS = [['likes', 'liked_latest'], ['all', 'newest'], ['bookmarks', 'newest'], ['tweets', 'newest']];

function defaultFeedSort(collection) {
    return collection === 'likes' ? 'liked_latest' : 'newest';
}

function feedMethods() {
    // First pages by URL ({at, speculative, result, promise}) and the URL on screen.
    const feedPages = new Map();
    let feedListUrl = null;
    // Lists left for another one, by first-page URL ({result, place}).
    const leftFeeds = new Map();
    // Where the reader last left the list: the first post on screen, its distance from the
    // top, and every card's height ({tweetId, top, heights}).
    let feedPlace = null;
    // The list element whose delegated listeners are bound.
    let boundFeedList = null;
    let panelCard = null;
    // Loads the next page when the end of the list comes within the prefetch margin.
    let feedSentinelObserver = null;
    let observedSentinel = null;
    // Roots waiting for the next frame's clamp measurement (measureTextClamps).
    const clampRoots = new Set();
    // tweet_id -> loaded tweet, for the tweets array it was built from (feedTweetById).
    let indexedTweets = null;
    const tweetIndex = new Map();
    // Scroll speed in px/ms, positive downward (feedScrollSpeed), and how long recent
    // pages took from request to their last card (the fast-scroll prefetch lead).
    let lastScroll = null;
    let scrollSpeed = 0;
    let scrollWatched = false;
    let pageLoadMs = 150;

    return {
        tweets: [],
        loading: true,
        loadingMore: false,
        total: 0,
        hasMore: false,
        nextCursor: null,
        feedRequestId: 0,
        feedGeneration: 0,
        countController: null,
        randomSeed: null,
        collectionFilter: 'likes',
        sortOrder: 'liked_latest',
        feedMenu: null,
        feedMenuTrigger: null,

        feedOptions(kind, { query = this.searchQuery, collection = this.collectionFilter } = {}) {
            if (kind === 'collection') return [
                { value: 'all', label: 'All tweets' },
                { value: 'likes', label: 'Likes' },
                { value: 'bookmarks', label: 'Bookmarks' },
                { value: 'tweets', label: 'Your tweets' },
            ];
            return [
                ...(query.trim() ? [{ value: 'default', label: 'Relevance' }] : []),
                ...(collection === 'likes' ? [
                    { value: 'liked_latest', label: 'Recently liked' },
                    { value: 'liked_earliest', label: 'Earliest liked' },
                ] : []),
                { value: 'newest', label: 'Latest' },
                { value: 'oldest', label: 'Oldest' },
                { value: 'random', label: 'Random' },
                { value: 'most_likes', label: 'Most likes' },
            ];
        },
        feedValue(kind) {
            return kind === 'collection' ? this.collectionFilter : this.sortOrder;
        },
        feedLabel(kind) {
            return this.feedOptions(kind).find(option => option.value === this.feedValue(kind))?.label || 'Relevance';
        },
        resultCountLabel() {
            if (this.error && this.total === null) return '';
            if (this.feedQuery && this.total === null) {
                return this.countError ? 'Count unavailable · Results' : 'Counting… Results';
            }
            const count = Number(this.total) || 0;
            const collection = { likes: 'Like', bookmarks: 'Bookmark' };
            const noun = this.feedQuery ? 'Result' : (collection[this.collectionFilter] || 'Tweet');
            return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`;
        },
        openFeedMenu(kind, trigger) {
            this.feedMenu = kind;
            this.feedMenuTrigger = trigger;
            const selected = this.feedOptions(kind).findIndex(option => option.value === this.feedValue(kind));
            this.$nextTick(() => this.focusFeedOption(kind, Math.max(0, selected)));
        },
        closeFeedMenu(restoreFocus = false) {
            this.feedMenu = null;
            if (restoreFocus) this.feedMenuTrigger?.focus();
        },
        focusFeedOption(kind, index) {
            const buttons = this.$refs.feedMenus.querySelectorAll(`[data-feed-menu="${kind}"] [role="menuitemradio"]`);
            buttons[(index + buttons.length) % buttons.length]?.focus();
        },
        selectFeedOption(kind, value) {
            if (!this.feedOptions(kind).some(option => option.value === value)) return;
            const changed = value !== this.feedValue(kind);
            if (kind === 'collection') {
                this.collectionFilter = value;
                if (changed) this.sortOrder = defaultFeedSort(value);
            } else {
                this.sortOrder = value;
            }
            this.closeFeedMenu(true);
            if (changed) this.search();
        },
        searchQuery: '',
        // The count, empty state and next cursor belong to the last submitted search,
        // not to text still being typed.
        get feedQuery() {
            return this.activeList.query;
        },
        searchHighlightTerms: [],
        // Lines read from each result's images and videos that match the search, by post ID.
        // Frozen, so Alpine leaves it unproxied: the lines reach the viewer and players as
        // plain arrays.
        searchTextMatches: Object.freeze({}),
        // Words the search looked for in descriptions, and how many tweets a search that
        // found nothing would find there.
        searchDescriptionTerms: [],
        descriptionMatches: 0,
        countError: false,
        error: null,
        showScrollTop: false,

        scrollToTop() {
            const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
            window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' });
        },

        feedUrl() {
            let url = `/api/v1/tweets?collection=${this.collectionFilter}&sort=${this.sortOrder}`;
            if (this.sortOrder === 'random') {
                if (this.randomSeed === null) this.randomSeed = Math.floor(Math.random() * 2147483648);
                url += `&random_seed=${this.randomSeed}`;
            }
            if (this.feedQuery) url += `&q=${encodeURIComponent(this.feedQuery)}`;
            return url;
        },

        // First pages are kept briefly by URL, so returning to a recent list, or opening
        // one requested at startup or while idle, renders without waiting.
        requestFeedPage(url, { speculative = false } = {}) {
            const cached = feedPages.get(url);
            if (cached && Date.now() - cached.at < FEED_CACHE_MS) return cached;
            if (typeof globalThis.fetch !== 'function') return null;
            const entry = { at: Date.now(), speculative, result: null, promise: null };
            const forget = () => {
                if (feedPages.get(url) === entry) feedPages.delete(url);
            };
            entry.promise = (takeStartupRequest(url) || globalThis.fetch(url)).then(async response => {
                let data;
                try {
                    data = await response.json();
                } catch (parseError) {
                    throw new Error(`Invalid server response (${response.status}): Please check server logs.`);
                }
                const result = { ok: response.ok, status: response.status, data };
                if (result.ok) entry.result = result;
                else forget();
                return result;
            }, error => {
                forget();
                throw error;
            });
            entry.promise.catch(() => {});
            feedPages.set(url, entry);
            if (feedPages.size > FEED_CACHE_LIMIT) feedPages.delete(feedPages.keys().next().value);
            return entry;
        },

        // For changes to the archive, which cached first pages and conversations predate.
        discardCachedPages() {
            feedPages.clear();
            leftFeeds.clear();
            this.threadCache.clear();
        },

        // Remembers a list the reader is leaving, with every page loaded and their place in
        // it, so Back returns to the post they were on instead of the top of page one.
        keepFeedList() {
            if (!feedListUrl) return;
            this.saveFeedPlace();
            // A list still loading shows the previous one's posts, and one with updates
            // waiting should come back with them.
            if (this.loading || this.feedUpdateAvailable || !this.tweets.length) return;
            leftFeeds.delete(feedListUrl);
            leftFeeds.set(feedListUrl, {
                place: feedPlace,
                result: { ok: true, status: 200, data: {
                    tweets: globalThis.Alpine?.raw ? Alpine.raw(this.tweets) : this.tweets,
                    next_cursor: this.nextCursor,
                    total: this.total,
                    highlight_terms: this.searchHighlightTerms,
                    ocr_matches: this.searchTextMatches,
                    description_terms: this.searchDescriptionTerms,
                } },
            });
            if (leftFeeds.size > LEFT_FEED_LIMIT) leftFeeds.delete(leftFeeds.keys().next().value);
        },

        // A full-page conversation collapses the feed, so the place saved as it opened stands.
        saveFeedPlace() {
            if (this.pageView !== 'list') return;
            const cards = [...(this.feedListElement()?.children || [])];
            const rects = cards.map(card => card.getBoundingClientRect());
            const first = rects.findIndex(rect => rect.bottom > 0);
            feedPlace = first < 0 ? null : {
                tweetId: cards[first].dataset.tweetId,
                top: rects[first].top,
                heights: new Map(cards.map((card, index) => [card.dataset.tweetId, rects[index].height])),
            };
        },

        // Cards rendered again stand at an estimated height until they paint. The height
        // each one had keeps the cards above the reader from shifting as they do.
        restoreFeedHeights() {
            const cards = [...(this.feedListElement()?.children || [])]
                .filter(card => feedPlace?.heights.has(card.dataset.tweetId));
            const sizes = cards.map(card => feedCardContentHeight(card, feedPlace.heights.get(card.dataset.tweetId)));
            cards.forEach((card, index) => { card.style.containIntrinsicSize = `auto ${sizes[index]}px`; });
        },

        // The same offset can hold another post, such as after the window was resized.
        restoreFeedPlace() {
            const card = feedPlace && this.feedCard(feedPlace.tweetId);
            if (!card) return;
            const moved = card.getBoundingClientRect().top - feedPlace.top;
            if (Math.abs(moved) >= 1) window.scrollTo(0, window.scrollY + moved);
        },

        // Another collection's first page is fetched when the reader points at, focuses or
        // presses its tab, not for every tab after each load: each page is a full hydration.
        prefetchFeedTab(collection) {
            if (typeof globalThis.fetch !== 'function') return;
            const feed = DEFAULT_FEEDS.find(([name]) => name === collection);
            if (!feed || collection === this.collectionFilter) return;
            this.requestFeedPage(`/api/v1/tweets?collection=${feed[0]}&sort=${feed[1]}&cursor=`);
        },

        async fetchFeedPage(url) {
            const response = await fetch(url);
            let data;
            try {
                data = await response.json();
            } catch (parseError) {
                throw new Error(`Invalid server response (${response.status}): Please check server logs.`);
            }
            return { ok: response.ok, status: response.status, data };
        },

        async fetchResultCount(listUrl, generation) {
            const params = new URL(listUrl, window.location.origin).searchParams;
            const url = `/api/v1/tweets/count?collection=${encodeURIComponent(params.get('collection'))}&q=${encodeURIComponent(params.get('q') || '')}`;
            const controller = new AbortController();
            this.countController = controller;
            try {
                const response = await fetch(url, { signal: controller.signal });
                const data = await response.json();
                if (!response.ok || !Number.isInteger(data.total) || data.total < 0) throw new Error('Count unavailable');
                if (generation === this.feedGeneration) this.total = data.total;
            } catch (error) {
                if (generation === this.feedGeneration && !controller.signal.aborted) this.countError = true;
            } finally {
                if (this.countController === controller) this.countController = null;
            }
        },

        // A search that found nothing may match descriptions, which it didn't look in. The
        // empty page is already up; a button joins it once there is something to offer.
        async countDescriptionMatches(generation) {
            if (this.serverStatus?.archive?.empty_filters?.includes('in:description')) return;
            const query = `${this.feedQuery} in:description`;
            try {
                const response = await fetch(`/api/v1/tweets/count?collection=${encodeURIComponent(this.collectionFilter)}&q=${encodeURIComponent(query)}`);
                const data = await response.json();
                if (response.ok && generation === this.feedGeneration) this.descriptionMatches = Number(data.total) || 0;
            } catch (error) {
                // Without the count there is no button to offer.
            }
        },

        searchDescriptions() {
            this.searchQuery = `${this.feedQuery} in:description`;
            return this.search();
        },

        // An observer reports only changes. While the reader keeps scrolling, an appended
        // page can leave the sentinel inside the margin at every frame the observer samples,
        // so it never reports again and loading stops until the layout happens to shift.
        // Observing the sentinel anew after each page makes the observer deliver its
        // current state on the next frame instead of a single position check now.
        continueFeedPrefetch() {
            const sentinel = this.$refs?.feedSentinel;
            if (!sentinel || typeof globalThis.IntersectionObserver !== 'function') return;
            feedSentinelObserver ||= new IntersectionObserver(entries => {
                if (entries[entries.length - 1].isIntersecting) this.loadMore();
            }, { rootMargin: `0px 0px ${FEED_PREFETCH_MARGIN_PX}px 0px` });
            if (observedSentinel) feedSentinelObserver.unobserve(observedSentinel);
            feedSentinelObserver.observe(sentinel);
            observedSentinel = sentinel;
            this.watchFeedScroll();
        },

        // Observer margins are fixed when the observer is made, and a fast scroll covers
        // them faster than a page loads or a card returns. Each scroll frame measures the
        // speed and asks for what the reader will reach within those times.
        watchFeedScroll() {
            if (scrollWatched || typeof globalThis.requestAnimationFrame !== 'function') return;
            scrollWatched = true;
            let queued = false;
            window.addEventListener('scroll', () => {
                const now = Date.now();
                const y = window.scrollY;
                const elapsed = lastScroll ? now - lastScroll.at : 0;
                if (elapsed > 0) {
                    const weight = elapsed > FEED_SPEED_STALE_MS ? 1 : 1 - Math.exp(-elapsed / FEED_SPEED_SMOOTHING_MS);
                    scrollSpeed += ((y - lastScroll.y) / elapsed - scrollSpeed) * weight;
                }
                lastScroll = { y, at: now };
                if (queued) return;
                queued = true;
                requestAnimationFrame(() => {
                    queued = false;
                    this.keepFeedAhead();
                });
            }, { passive: true });
        },

        feedScrollSpeed() {
            if (!lastScroll || Date.now() - lastScroll.at > FEED_SPEED_STALE_MS) return 0;
            return scrollSpeed;
        },

        keepFeedAhead() {
            if (this.pageView !== 'list') return;
            const speed = this.feedScrollSpeed();
            // A failed page waits for the sentinel or the Retry button, not the next frame.
            if (speed > 0 && this.hasMore && !this.loadingMore && !this.loading && !this.error) {
                const lead = speed * pageLoadMs * FEED_PREFETCH_LEAD_PAGES;
                const remaining = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
                if (lead > FEED_PREFETCH_MARGIN_PX && remaining < lead) this.loadMore();
            }
            this.restoreFeedAhead(speed);
            this.pumpFeedImages();
        },

        // Posts to ask for in the next page: enough to cover FEED_PAGE_TRAVEL_MS at the
        // current speed, measured in the list's average card height.
        feedPageLimit() {
            const speed = this.feedScrollSpeed();
            const loaded = this.tweets.length;
            if (!(speed > 0) || !loaded) return FEED_PAGE_SIZE;
            const cardPx = document.documentElement.scrollHeight / loaded;
            const wanted = Math.ceil(speed * FEED_PAGE_TRAVEL_MS / cardPx);
            return Math.max(FEED_PAGE_SIZE, Math.min(FEED_PAGE_MAX, wanted));
        },

        async fetchTweets(append = false, { restore = false } = {}) {
            if (this.archiveReady === false || this.setupForced) return;
            const contentRevision = this.feedContentRevision;
            const requestId = ++this.feedRequestId;
            const requestedAt = Date.now();
            let url = this.feedUrl();
            if (!append) url += '&cursor=';
            else if (this.nextCursor !== null) url += `&cursor=${encodeURIComponent(this.nextCursor)}`;
            const limit = append ? this.feedPageLimit() : FEED_PAGE_SIZE;
            if (limit !== FEED_PAGE_SIZE) url += `&limit=${limit}`;

            let entry = null;
            if (!append) {
                this.feedGeneration += 1;
                this.countController?.abort();
                this.countError = false;
                this.descriptionMatches = 0;
                this.total = null;
                this.hasMore = false;
                this.nextCursor = null;
                window.scrollTo(0, 0);
                // Reloading the list already on screen (retry, repeated search) asks again.
                if (url === feedListUrl) feedPages.delete(url);
                feedListUrl = url;
                const left = restore ? leftFeeds.get(url) : null;
                feedPlace = left?.place || null;
                entry = left || this.requestFeedPage(url);
                // Keep the previous list visible (dimmed) until the new one arrives.
                if (!entry?.result) this.loading = true;
            } else {
                this.loadingMore = true;
            }

            try {
                this.error = null;
                let result;
                if (append || !entry) {
                    result = await this.fetchFeedPage(url);
                } else {
                    result = entry.result || await entry.promise;
                    if (!result.ok && entry.speculative) {
                        // The startup request can race setup; ask again now that it is ready.
                        result = await this.fetchFeedPage(url);
                    }
                }
                const data = result.data;

                if (requestId !== this.feedRequestId) return;
                if (apiErrorCode(data) === 'cursor_expired' && append && this.nextCursor) {
                    // A new sync changed derived like order. Start a fresh list.
                    feedPages.clear();
                    return await this.fetchTweets();
                }
                if (!result.ok) {
                    throw new Error(apiErrorMessage(data, `Server error: ${result.status}`));
                }

                if (append) {
                    // Duplicates are found in the index, and the list grows from the plain
                    // array: read through Alpine's proxy, every loaded post would be copied
                    // as a reactive wrapper, which each later card render reads through.
                    const loaded = globalThis.Alpine?.raw ? Alpine.raw(this.tweets) : this.tweets;
                    this.feedTweetById(null);
                    const added = data.tweets.filter(tweet => {
                        const id = String(tweet.tweet_id);
                        if (tweetIndex.has(id)) return false;
                        tweetIndex.set(id, tweet);
                        return true;
                    });
                    const tweets = loaded.concat(added);
                    this.tweets = tweets;
                    indexedTweets = tweets;
                    this.searchTextMatches = Object.freeze({...this.searchTextMatches, ...combinedMediaMatches(data)});
                    await this.appendFeedCards(added, requestId);
                    if (requestId !== this.feedRequestId) return;
                    pageLoadMs += (Date.now() - requestedAt - pageLoadMs) * 0.3;
                } else {
                    this.tweets = data.tweets;
                    if (contentRevision === this.feedContentRevision) this.feedUpdateAvailable = false;
                    this.searchHighlightTerms = data.highlight_terms || [];
                    this.searchTextMatches = Object.freeze({...combinedMediaMatches(data)});
                    this.searchDescriptionTerms = data.description_terms || [];
                    this.renderFeedList(data.tweets);
                    this.restoreFeedHeights();
                }
                if (!append || data.total !== null) this.total = data.total;
                this.nextCursor = data.next_cursor || null;
                this.hasMore = this.nextCursor !== null;
                if (!append && data.total === null && new URL(url, window.location.origin).searchParams.get('q')) {
                    if (!this.hasMore) this.total = this.tweets.length;
                    if (!this.tweets.length) this.countDescriptionMatches(this.feedGeneration);
                    else if (this.hasMore) this.fetchResultCount(url, this.feedGeneration);
                }
            } catch (e) {
                if (requestId !== this.feedRequestId) return;
                console.error(e);
                this.error = e.message;
                if (!append) {
                    this.tweets = [];
                    this.renderFeedList([]);
                }
            } finally {
                if (requestId === this.feedRequestId) {
                    this.loading = false;
                    this.loadingMore = false;
                    // A fast reader may already need the next page; waiting for the sentinel
                    // observer to report again would cost a frame or more.
                    if (append) this.keepFeedAhead();
                    this.$nextTick(() => this.continueFeedPrefetch());
                }
            }
        },

        // The feed list renders outside Alpine: each card is one HTML string built by
        // renderFeedCard(), a page is a single DOM write, and listeners on the list
        // handle every card. this.tweets remains the data source.
        feedListElement() {
            // A profile search outlives the x-if card that initiated it, so its
            // Alpine magic refs may disappear before the response renders.
            const list = this.$refs?.feedList || boundFeedList;
            if (list && list !== boundFeedList) {
                this.bindFeedList(list);
                boundFeedList = list;
            }
            return list || null;
        },

        renderFeedList(tweets, { append = false } = {}) {
            const list = this.feedListElement();
            if (!list) return;
            // A new list closes the menu first, so no new card renders as its opener.
            if (!append && this.tweetMenuOpen === this.listMenu.key) this.closeTweetMenu(this.listMenu.key);
            const html = tweets.map(tweet => this.renderFeedCard(tweet)).join('');
            const start = append ? list.children.length : 0;
            outsideAlpine(() => {
                if (append) list.insertAdjacentHTML('beforeend', html);
                else list.innerHTML = html;
            });
            const cards = [...list.children].slice(start);
            for (const card of cards) this.deferFeedImages(card);
            this.measureTextClamps(list);
            this.markPanelTweet(cards);
            this.trackFeedCards(cards, { reset: !append });
        },

        // Inserts a page's cards a few per frame. loadingMore stays set until the last
        // chunk, so the sentinel can't start another page mid-insert. A newer request
        // (a new list, a retry) abandons the rest, and a post removed meanwhile is skipped.
        async appendFeedCards(tweets, requestId) {
            const nextFrame = () => new Promise(resolve => (typeof globalThis.requestAnimationFrame === 'function'
                ? globalThis.requestAnimationFrame(resolve) : setTimeout(resolve, 0)));
            for (let start = 0; start < tweets.length;) {
                if (start) {
                    await nextFrame();
                    if (requestId !== this.feedRequestId) return;
                }
                const count = this.feedAppendUrgent() ? FEED_APPEND_URGENT_CARDS_PER_FRAME : FEED_APPEND_CARDS_PER_FRAME;
                const chunk = tweets.slice(start, start + count)
                    .map(tweet => this.feedTweetById(tweet.tweet_id))
                    .filter(Boolean);
                start += count;
                if (chunk.length) this.renderFeedList(chunk, { append: true });
            }
        },

        // The reader reaches the end of the list within FEED_APPEND_URGENT_MS at the
        // current speed, or is already within a screen of it.
        feedAppendUrgent() {
            const remaining = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
            return remaining < window.innerHeight || this.feedScrollSpeed() * FEED_APPEND_URGENT_MS > remaining;
        },

        isPhoneLayout() {
            return Boolean(globalThis.matchMedia?.('(max-width: 640px)')?.matches);
        },

        // Mark clamped post text that really overflows, so only it shows Show more.
        // Cards restored during one scroll frame share one measurement, and every
        // clamp is read before any is marked, so layout is computed once per frame.
        measureTextClamps(root) {
            if (!this.isPhoneLayout()) return;
            const measure = () => {
                const roots = [...clampRoots];
                clampRoots.clear();
                const clamps = [...new Set(roots.flatMap(item => [...(item.querySelectorAll?.('.tweet-text-clamp') || [])]))]
                    .filter(clamp => !('measured' in clamp.dataset));
                const clamped = clamps.map(clamp => clamp.scrollHeight > clamp.clientHeight + 1);
                clamps.forEach((clamp, index) => {
                    clamp.dataset.measured = '';
                    clamp.classList.toggle('is-clamped', clamped[index]);
                });
            };
            const scheduled = clampRoots.size > 0;
            clampRoots.add(root);
            if (typeof globalThis.requestAnimationFrame !== 'function') measure();
            else if (!scheduled) globalThis.requestAnimationFrame(measure);
        },

        bindFeedList(list) {
            const menuButton = event => event.target?.closest?.('[data-action="menu"]') || null;
            list.addEventListener('click', event => this.handleFeedClick(event, list));
            // Holding the overflow button opens Tags; pressing it must not prefetch the
            // conversation (the document-level pointerdown listener).
            list.addEventListener('pointerdown', event => {
                const button = menuButton(event);
                if (!button) return;
                event.stopPropagation();
                const tweet = this.feedCardTweet(button);
                if (tweet) this.startTweetMenuPress(event, tweet.tweet_id, tweet.tags);
            });
            for (const type of ['pointerup', 'pointercancel']) {
                list.addEventListener(type, event => {
                    if (!menuButton(event)) return;
                    event.stopPropagation();
                    this.cancelTweetMenuPress();
                });
            }
            // pointerleave, load, and error do not bubble; catch them on the way down.
            list.addEventListener('pointerleave', event => {
                if (event.target?.dataset?.action === 'menu') this.cancelTweetMenuPress();
            }, true);
            list.addEventListener('load', event => {
                if (event.target?.classList?.contains('avatar-image')) this.avatarLoaded(event.target);
            }, true);
            list.addEventListener('error', event => {
                if (event.target?.classList?.contains('avatar-image')) this.avatarFailed(event.target);
            }, true);
        },

        // Card regions declare their click behavior with data-action. The nearest one
        // wins, and every action except opening the card's thread stops propagation,
        // as the per-card template's @click.stop handlers did.
        handleFeedClick(event, list, open = id => this.openThread(id)) {
            const carouselGap = isCarouselGap(event.target);
            for (let element = event.target; element && element !== list; element = element.parentElement) {
                // Links (tweet text, link cards, Open on X) navigate on their own.
                if (element.tagName === 'A') {
                    event.stopPropagation();
                    return;
                }
                const action = element.dataset?.action;
                if (!action) continue;
                if (action === 'text') {
                    if (this.handleTextClick(event, element)) return;
                    continue;
                }
                if (action === 'thread') {
                    open(element.dataset.threadId);
                    return;
                }
                // A carousel's padding and gaps belong to the post or quote around it,
                // so none of the media wrappers it sits in consume them.
                if (carouselGap && (action === 'media' || action === 'stop')) continue;
                // Narrow media leaves a blank region in its full-width wrapper.
                // That region belongs to the post; only the media frame consumes clicks.
                if (action === 'media' && !event.target.closest('[data-lightbox-media], .media-video-player, .media-frame')) continue;
                event.stopPropagation();
                if (action === 'quote') {
                    open(element.dataset.threadId);
                } else if (action === 'profile') {
                    const tweet = this.feedCardTweet(element);
                    if (tweet) this.openProfileCard({ currentTarget: element }, tweet);
                } else if (action === 'reply-profile') {
                    this.openUsernameProfileCard({ currentTarget: element }, element.dataset.username);
                } else if (action === 'menu') {
                    this.toggleListTweetMenu(element);
                } else if (action === 'history') {
                    this.openTweetHistory(element.dataset.historyId);
                }
                return;
            }
        },

        // Thread views wrap x-html media in this instead of @click.stop, so a
        // carousel's padding and gaps open the row or quote around it.
        stopMediaClick(event) {
            if (!isCarouselGap(event.target)) event.stopPropagation();
        },

        // Thread ancestors use the same quote markup and data-action map as feed
        // cards. Their expanded quote text lives outside the feed list, so finish
        // the Show more update in place after the shared click handling.
        handleThreadParentQuoteClick(event, parent) {
            const expanded = event.target?.closest?.('.expand-tweet');
            const text = expanded?.closest?.('[data-action="text"]');
            this.handleFeedClick(event, event.currentTarget);
            if (!text || !text.contains(expanded)) return;
            const quote = this.getQuoteTweet(parent);
            if (quote) text.innerHTML = this.formatText(quote, false, true);
        },

        feedDisplayTweet(tweetObj) {
            const retweet = this.getRetweet(tweetObj);
            return retweet ? this.formatRetweetToTweet(tweetObj, retweet) : tweetObj;
        },

        // Cards live outside Alpine. Navigation checks the list, while a newly
        // appended or restored batch only needs to check its own cards. Match
        // the displayed thread because a repost has its own archive id.
        markPanelTweet(cards) {
            const id = this.panelStack.at(-1)?.tweetId;
            if (panelCard?.isConnected && panelCard.dataset.threadId === id) return;
            panelCard?.removeAttribute('aria-current');
            panelCard = null;
            if (!id) return;
            for (const card of cards || this.feedListElement()?.children || []) {
                if (card.dataset.threadId !== id) continue;
                card.setAttribute('aria-current', 'true');
                panelCard = card;
                break;
            }
        },

        feedCard(tweetId) {
            for (const card of this.feedListElement()?.children || []) {
                if (card.dataset.tweetId === tweetId) return card;
            }
            return null;
        },

        // The plain (unproxied) loaded tweet with this id. Scrolling back through a long
        // list restores many cards a frame; searching the reactive array for each one
        // went through Alpine's proxy for every tweet it passed. The list is replaced,
        // never changed in place, so a new array means a new index.
        feedTweetById(tweetId) {
            const tweets = globalThis.Alpine?.raw ? Alpine.raw(this.tweets) : this.tweets;
            if (tweets !== indexedTweets) {
                tweetIndex.clear();
                for (const tweet of tweets) tweetIndex.set(String(tweet.tweet_id), tweet);
                indexedTweets = tweets;
            }
            return tweetIndex.get(String(tweetId)) || null;
        },

        // The displayed tweet (a retweet's original) of the card containing an element.
        feedCardTweet(element) {
            const tweetId = element?.closest?.('.feed-card')?.dataset.tweetId;
            const tweetObj = tweetId && this.tweets.find(tweet => String(tweet.tweet_id) === tweetId);
            return tweetObj ? this.feedDisplayTweet(tweetObj) : null;
        },

        // Show more expands text in place, as x-html did, leaving media playing.
        expandFeedText(tweetId) {
            const list = this.feedListElement();
            if (!list || !tweetId) return;
            // The id may be a quote's, so any detached card could hold the collapsed text.
            this.dropPooledFeedCards();
            for (const toggle of list.querySelectorAll('.expand-tweet')) {
                if (toggle.dataset.id !== tweetId) continue;
                const text = toggle.closest('[data-action="text"]');
                const tweet = this.feedCardTweet(text);
                if (!text || !tweet) continue;
                const source = text.closest('[data-action="quote"]') ? this.getQuoteTweet(tweet) : tweet;
                outsideAlpine(() => { text.innerHTML = this.formatText(source, false, true); });
            }
            this.placeListMenu();
        },

        loadMore() {
            if (this.loadingMore || this.loading || !this.hasMore) return;
            return this.fetchTweets(true);
        },

        search() { 
            const list = this.feedListFor({
                query: this.searchQuery, collection: this.collectionFilter, sort: this.sortOrder, title: this.searchTitle,
            });
            const route = { viewMode: 'list' };
            // A new search, or one made from a post, gets its own history entry, so Back
            // returns to what the reader was looking at. Another tab or order of the same
            // search updates the entry.
            if (list.query !== this.activeList.query || this.activeRoute.viewMode !== 'list') {
                this.saveCurrentRouteState();
                this.setActiveList(list);
                this.pushRoute(route);
            } else {
                this.setActiveList(list);
                this.replaceRoute(route, { scrollY: 0 });
            }
            this.closePanel(false);
            this.viewMode = 'list';
            return this.fetchTweets();
        },
        searchFrom(username) {
            if(!username) return;
            this.searchQuery = `from:${username}`;
            this.search();
        },
        
        // Calls update for every loaded copy of a tweet: the feed, quote lists, and threads.
        updateLoadedTweet(tweetId, update) {
            const assign = tweet => {
                if (tweet && tweet.tweet_id === tweetId) update(tweet);
            };
            const visitThread = thread => {
                if (!thread) return;
                assign(thread.main);
                for (const tweet of thread.parents || []) assign(tweet);
                for (const tweet of threadReplyPosts(thread)) assign(tweet);
            };

            for (const tweet of this.tweets) assign(tweet);
            for (const { result } of leftFeeds.values()) result.data.tweets.forEach(assign);
            this.dropPooledFeedCards(tweetId);
            for (const tweet of this.quotesList) assign(tweet);
            for (const tweet of this.panelQuotesList) assign(tweet);
            visitThread(this.threadData);
            visitThread(this.panelThreadData);
            for (const entry of this.panelStack) {
                if (entry.type === 'thread') visitThread(entry.data);
                else if (entry.type === 'quotes') {
                    for (const tweet of entry.data || []) assign(tweet);
                }
            }
        },

        // Drop a card from the current list without reloading it.
        removeFeedTweet(tweetId) {
            const loaded = globalThis.Alpine?.raw ? Alpine.raw(this.tweets) : this.tweets;
            if (!loaded.some(tweet => tweet.tweet_id === tweetId)) return;
            // Filtered from the plain array, so the list keeps plain posts (feedTweetById).
            this.tweets = loaded.filter(tweet => tweet.tweet_id !== tweetId);
            const card = this.feedCard(tweetId);
            if (card) outsideAlpine(() => card.remove());
            if (this.total) this.total -= 1;
        },
        
        expandedTweets: {},
    };
}
