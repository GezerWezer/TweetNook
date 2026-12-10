/**
 * Loading the feed's images: a card's pictures and avatars queue as it nears the viewport
 * and load a few at a time, nearest first. A picture coming into view takes the
 * connection of a load far away.
 *
 * Over HTTP/1.1 a browser opens at most six connections to the server, and the event
 * stream holds one for good. Images left to the browser all start as their cards come
 * near, so during a fast scroll dozens queue for the other five, and the next feed page
 * waits behind them: up to a second behind full-size pictures, and longer behind avatars
 * the server is still fetching from X. Holding the feed's images to a few connections
 * keeps one free for the page and the reader's clicks. Images of cards the reader has
 * passed, including cards evicted to the reuse pool, still load while nothing nearer
 * waits, so they are there on the way back.
 */

// Leaves a connection for API requests and one for video, beside the event stream.
const MEDIA_LOAD_SLOTS = 3;
// HTTP/2 and HTTP/3 carry every request on one connection, so the cap only orders loads.
const MEDIA_LOAD_SLOTS_MULTIPLEXED = 8;
// A load whose card is this far away gives up its connection to an image coming into
// view; the image goes back in the queue.
const MEDIA_LOAD_YIELD_PX = 2 * MEDIA_PREFETCH_MARGIN_PX;
// Decoding a picture ahead lets it paint with its card instead of popping in a frame or
// more later. Chromium decodes it again at the size it is drawn, so for a full-size photo
// the decode ahead doubles the work; above this speed (px/ms) the card passes before
// either decode finishes, and the extra decodes back up the decoder threads until frames
// stall.
const MEDIA_DECODE_AHEAD_MAX_SPEED = 4;

function mediaLoadMethods() {
    // Image -> its URL, while the image has no src (waiting, or cancelled).
    const deferredImages = new WeakMap();
    // URLs that finished loading. A card rendered again shows them from the browser's
    // HTTP cache, which needs no connection and shouldn't wait for a slot.
    const loadedSources = new Set();
    const queuedImages = new Set();
    const loadingImages = new Set();
    let slots = null;
    let pumpFrame = null;
    let finished = null;

    // How far outside the viewport a card is, in px (0 when on screen).
    const distance = card => {
        const rect = card.getBoundingClientRect();
        const height = window.innerHeight;
        return rect.bottom < 0 ? -rect.bottom : rect.top > height ? rect.top - height : 0;
    };

    // Removing the source cancels a load in progress.
    const unload = image => {
        if (finished) {
            image.removeEventListener('load', finished);
            image.removeEventListener('error', finished);
        }
        loadingImages.delete(image);
        if (!deferredImages.has(image)) deferredImages.set(image, image.getAttribute('src'));
        image.removeAttribute('src');
        image.loading = 'lazy';
    };

    // An image whose card is gone (removed, or dropped from the reuse pool) waits until
    // a card showing it is queued again.
    const defer = image => {
        unload(image);
        queuedImages.delete(image);
    };

    return {
        // Takes the sources off a new card's lazy images, so nothing loads until the
        // card's prefetch observer queues them. An image loaded before keeps its source.
        deferFeedImages(root) {
            for (const image of root.querySelectorAll('img[loading="lazy"][src]')) {
                if (!image.complete && !loadedSources.has(image.getAttribute('src'))) defer(image);
            }
        },

        // Queues an image deferFeedImages held; false for one that loads on its own.
        queueFeedImage(image) {
            if (!deferredImages.has(image)) return false;
            queuedImages.add(image);
            this.scheduleFeedImages();
            return true;
        },

        decodeFeedImageAhead(image) {
            if (Math.abs(this.feedScrollSpeed?.() || 0) <= MEDIA_DECODE_AHEAD_MAX_SPEED) image.decode?.().catch(() => {});
        },

        // At most once a frame: a fast scroll changes which images are nearest every frame.
        scheduleFeedImages() {
            if (pumpFrame !== null || (!queuedImages.size && !loadingImages.size)) return;
            if (typeof globalThis.requestAnimationFrame !== 'function') return this.pumpFeedImages();
            pumpFrame = requestAnimationFrame(() => {
                pumpFrame = null;
                this.pumpFeedImages();
            });
        },

        // Starts the nearest waiting images while slots are free.
        pumpFeedImages() {
            if (!queuedImages.size && !loadingImages.size) return;
            slots ??= ['h2', 'h3'].includes(globalThis.performance?.getEntriesByType?.('navigation')?.[0]?.nextHopProtocol)
                ? MEDIA_LOAD_SLOTS_MULTIPLEXED : MEDIA_LOAD_SLOTS;
            finished ??= event => {
                const image = event.currentTarget;
                image.removeEventListener('load', finished);
                image.removeEventListener('error', finished);
                loadingImages.delete(image);
                if (event.type === 'load') loadedSources.add(image.getAttribute('src'));
                this.pumpFeedImages();
            };
            for (const image of [...loadingImages, ...queuedImages]) {
                if (!image.isConnected && !this.isPooledFeedCard(image.closest('.feed-card'))) defer(image);
            }
            // Images share their card's distance; measure each card once. A pooled card
            // comes last.
            const away = new Map();
            const distanceOf = image => {
                const card = image.closest('.feed-card') || image;
                if (!away.has(card)) away.set(card, card.isConnected ? distance(card) : Infinity);
                return away.get(card);
            };
            const waiting = [...queuedImages].map(image => [distanceOf(image), image]).sort((a, b) => a[0] - b[0]);
            const near = waiting.filter(([away]) => away <= MEDIA_PREFETCH_MARGIN_PX).length;
            const short = near - (slots - loadingImages.size);
            if (short > 0) {
                const far = [...loadingImages].map(image => [distanceOf(image), image])
                    .filter(([away]) => away > MEDIA_LOAD_YIELD_PX)
                    .sort((a, b) => b[0] - a[0]);
                for (const [, image] of far.slice(0, short)) {
                    unload(image);
                    queuedImages.add(image);
                }
            }
            for (const [, image] of waiting) {
                if (loadingImages.size >= slots) break;
                queuedImages.delete(image);
                const src = deferredImages.get(image);
                deferredImages.delete(image);
                if (!src) continue;
                image.loading = 'eager';
                image.setAttribute('src', src);
                // A memory-cached image is complete at once and holds no connection.
                if (image.complete) continue;
                loadingImages.add(image);
                image.addEventListener('load', finished);
                image.addEventListener('error', finished);
                this.decodeFeedImageAhead(image);
            }
        },
    };
}
