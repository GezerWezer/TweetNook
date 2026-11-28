/**
 * Settings → About: the running version and environment, and the archive's headline counts.
 */

// An ISO timestamp → "March 2026", the way X words "Joined".
function nookAboutSince(timestamp) {
    const date = new Date(timestamp || '');
    if (!timestamp || Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// The banner plane: a strip ABOUT_STRIP_HEIGHT tall of columns 292-492px wide (three to five
// 92px units with 8px gaps), each a stack of cards; the strip is drawn twice so the pan loops.
const ABOUT_STRIP_HEIGHT = 1600;
const ABOUT_UNIT = 92;
const ABOUT_GAP = 8;
const ABOUT_CARD_WIDTH = 560;
const ABOUT_TWEETS = 30;
const ABOUT_CARDS_PER_COLUMN = 3;
// The camera's speed over the plane, in CSS pixels per second.
const ABOUT_PAN_SPEED = 22;
// The longest the cover waits for its images before fading the plane in, in milliseconds.
const ABOUT_FADE_WAIT = 1500;
// Kept on a banner video; everything else (the custom player's hooks, inline handlers,
// Alpine directives) is dropped, so the feed's audio and autoplay manager never adopts it.
const ABOUT_VIDEO_ATTRIBUTES = new Set(['src', 'poster', 'class']);

// Feed card markup made decorative: no handlers or directives, and every video a plain
// muted loop that the generic viewport observer starts and pauses.
function nookAboutDecorativeCard(markup) {
    const template = document.createElement('template');
    template.innerHTML = markup;
    const root = template.content;
    root.querySelectorAll('[data-gif-toggle], .tweet-menu-trigger').forEach(element => element.remove());
    root.querySelectorAll('*').forEach(element => {
        for (const { name } of [...element.attributes]) {
            if (/^(on|@|x-|:|data-action)/.test(name)) element.removeAttribute(name);
        }
        element.classList.remove('media-video-player', 'hover-bg', 'cursor-pointer');
        if (element.tagName === 'IMG') element.setAttribute('loading', 'eager');
    });
    root.querySelectorAll('video').forEach(video => {
        for (const { name } of [...video.attributes]) {
            if (!ABOUT_VIDEO_ATTRIBUTES.has(name)) video.removeAttribute(name);
        }
        for (const flag of ['muted', 'autoplay', 'loop', 'playsinline', 'disablepictureinpicture', 'disableremoteplayback']) {
            video.setAttribute(flag, '');
        }
        video.setAttribute('preload', 'auto');
    });
    return template.innerHTML;
}

// One strip: the cards dealt round-robin into columns of random widths. Columns too short
// for the strip are topped up once laid out (aboutFillStrip). random() is injectable so the
// layout can be tested.
function nookAboutStrip(cards, random = Math.random) {
    const count = Math.max(1, Math.ceil(cards.length / ABOUT_CARDS_PER_COLUMN));
    const columns = Array.from({ length: count }, () => []);
    cards.forEach((card, index) => columns[index % count].push(card));
    return columns.map(stack => {
        const units = 3 + Math.floor(random() * 3);
        const width = units * ABOUT_UNIT + (units - 1) * ABOUT_GAP;
        const scale = (width / ABOUT_CARD_WIDTH).toFixed(4);
        const tiles = stack.map(card => `<div class="nook-about-tile"><div class="nook-about-tile-card">${card}</div></div>`).join('');
        return `<div class="nook-about-column" style="width:${width}px;--about-scale:${scale}">${tiles}</div>`;
    }).join('');
}

function aboutMethods() {
    return {
        aboutData: null,
        aboutError: false,
        aboutSummary: null,
        aboutCollage: '',
        aboutCollageReady: false,
        aboutCollageEmpty: false,
        aboutPanSeconds: 120,
        aboutTopUpQueued: false,

        async fetchAbout() {
            if (!this.aboutSummary) this.fetchAboutSummary();
            if (!this.aboutCollage) this.fetchAboutCollage();
            if (this.aboutData) return;
            this.aboutError = false;
            try {
                const response = await fetch('/api/about');
                if (!response.ok) throw new Error(String(response.status));
                this.aboutData = await response.json();
            } catch (_) {
                this.aboutError = true;
            }
        },

        // The counts come from the daily statistics snapshot the Statistics dialog shows; an
        // install without an archive has none, and the counts stay hidden.
        async fetchAboutSummary() {
            try {
                const response = await fetch('/api/stats/snapshot');
                if (response.ok) this.aboutSummary = (await response.json()).summary || null;
            } catch (_) { /* Counts are optional. */ }
        },

        // The banner: random saved tweets of any kind, rendered as feed cards and laid out as
        // tiles on the plane the camera moves over. With no tweets to show (an empty archive,
        // or an install that has none yet and refuses the request), it's a plain accent banner.
        async fetchAboutCollage() {
            const seed = Math.floor(Math.random() * 2147483648);
            this.aboutCollageEmpty = false;
            try {
                const response = await fetch(`/api/tweets?collection=all&sort=random&random_seed=${seed}&limit=${ABOUT_TWEETS}`);
                if (!response.ok) {
                    this.aboutCollageEmpty = true;
                    return;
                }
                const tweets = (await response.json()).tweets || [];
                const cards = tweets.map(tweet => {
                    try {
                        return nookAboutDecorativeCard(this.renderFeedCard(tweet));
                    } catch (_) {
                        return '';
                    }
                }).filter(Boolean);
                if (!cards.length) {
                    this.aboutCollageEmpty = true;
                    return;
                }
                this.aboutCollage = `<div class="nook-about-strip">${nookAboutStrip(cards)}</div>`;
            } catch (_) {
                this.aboutCollageEmpty = true;
            }
        },

        // Called by the track once it renders the collage (Settings mounts lazily, so the
        // track may not exist when the tweets arrive). The strip can't be measured while
        // Settings or the About page is hidden, so filling waits until it has a size.
        aboutWhenLaidOut(track) {
            const strip = track?.firstElementChild;
            if (!strip) return;
            if (strip.offsetWidth || typeof ResizeObserver === 'undefined') {
                this.aboutFillStrip(track);
                return;
            }
            const observer = new ResizeObserver(() => {
                if (!strip.offsetWidth) return;
                observer.disconnect();
                this.aboutFillStrip(track);
            });
            observer.observe(strip);
        },

        // Once laid out, the strip is cloned beside itself and topped up, the pan's duration
        // is set from its measured width, and the cover fades it in.
        aboutFillStrip(track) {
            const strip = track?.firstElementChild;
            if (!strip?.offsetWidth || track.children.length > 1) return;
            track.appendChild(strip.cloneNode(true));
            this.aboutTopUpStrips(track);
            this.aboutPanSeconds = Math.max(30, Math.round((strip.offsetWidth + ABOUT_GAP) / ABOUT_PAN_SPEED));
            // Fade in once the visible images are decoded, or after a short wait at most, so
            // pictures don't pop in after the fade.
            const images = [...strip.querySelectorAll('img')].map(image => image.decode?.().catch(() => {}));
            Promise.race([Promise.all(images), new Promise(resolve => setTimeout(resolve, ABOUT_FADE_WAIT))])
                .then(() => { this.aboutCollageReady = true; });
        },

        // Each column short of the strip's height gets copies of other cards until it reaches
        // the bottom (the column crops the last one), so the plane has no gaps. Cards change
        // height as their media loads, so this runs again after each load; both strips get
        // the same copies, so they stay identical and the pan still loops seamlessly.
        aboutTopUpStrips(track) {
            const strips = [...(track?.children || [])];
            if (strips.length < 2) return;
            const [first] = strips;
            const pool = [...first.querySelectorAll('.nook-about-tile')];
            // A column stretches to the strip, so its own height says nothing; add up its tiles.
            const filled = column => [...column.children].reduce((sum, tile) => sum + tile.offsetHeight + ABOUT_GAP, 0);
            [...first.children].forEach((column, index) => {
                let height = filled(column);
                // Start past this column's own cards; stop after one pass through the pool.
                for (let step = 0; height < first.clientHeight && step < pool.length; step++) {
                    const tile = pool[(index * ABOUT_CARDS_PER_COLUMN + column.children.length) % pool.length];
                    strips.forEach(strip => strip.children[index]?.appendChild(tile.cloneNode(true)));
                    height += column.lastElementChild.offsetHeight + ABOUT_GAP;
                }
            });
        },

        aboutTrackStyle() {
            return `--about-strip-height:${ABOUT_STRIP_HEIGHT}px;--about-pan-duration:${this.aboutPanSeconds}s`;
        },

        // Avatars stay hidden until loaded (the feed list marks them); a failed one leaves
        // the initial letter showing beneath it. Any image or video load can change a card's
        // height, so the columns are topped up again.
        aboutCoverImage(event) {
            const image = event.target;
            if (image?.classList?.contains('avatar-image')) {
                if (event.type === 'load') image.classList.add('avatar-image-loaded');
                else image.remove();
            }
            if (this.aboutTopUpQueued) return;
            this.aboutTopUpQueued = true;
            requestAnimationFrame(() => {
                this.aboutTopUpQueued = false;
                this.aboutTopUpStrips(this.$refs?.aboutTrack);
            });
        },
    };
}
