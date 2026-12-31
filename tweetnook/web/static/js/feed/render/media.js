/**
 * Media and link previews in cards: photo and video grids, carousels, quote
 * thumbnails, playback badges, link cards and avatars.
 */

const SPINNER_PATH = 'M21.45 13A9.5 9.5 0 0 1 5 18.42V21H3v-5.96L2.99 15H9v2H6.41a7.5 7.5 0 0 0 13.02-4zM12 2.5a9.5 9.5 0 0 1 7 3.08V3h2v5.96l.01.04H15V7h2.59a7.5 7.5 0 0 0-13.02 4H2.55A9.5 9.5 0 0 1 12 2.5';

// Posts whose files the server is fetching right now, by ID (feed/more-replies.js). Not
// reactive: such a post is drawn again on its own when its files arrive, so the videos playing
// around it aren't interrupted.
const awaitingMedia = new Set();

function tweetNookExpandPhotoGrid(button) {
    const grid = button.closest('.media-photo-grid');
    const revealed = [...grid.children].filter(tile => tile.hasAttribute('hidden'));
    const moveFocus = document.activeElement === button;
    for (const tile of revealed) tile.removeAttribute('hidden');
    grid.classList.add('is-expanded');
    button.parentElement.querySelector('img[inert]')?.removeAttribute('inert');
    button.remove();
    if (moveFocus) {
        const firstTile = revealed[0];
        const image = firstTile.querySelector('img');
        if (!image) firstTile.tabIndex = -1;
        (image || firstTile).focus({preventScroll: true});
    }
}

function tweetMediaMethods() {
    return {
        // A poll or link preview, as the server parsed it from X's card. highlightSearch
        // boxes the search's matches in the text read from the card's image.
        renderCard(tweet, context = 'preview', { highlightSearch = false } = {}) {
            if (this.isPlaceholderTweet(tweet)) return '';
            if (this.articleForTweet(tweet)) return this.renderArticle(tweet, context === 'detail');
            const card = tweet?.card;
            if (!card) return '';
            const parts = [];

            if (card.type === 'poll') {
                const choices = card.choices;
                const total = choices.reduce((sum, choice) => sum + choice.count, 0);
                const maxCount = Math.max(...choices.map(c => c.count));

                parts.push(html`<div class="tweet-poll mt-3">`);
                choices.forEach(c => {
                    const pct = total ? Math.round((c.count / total) * 100) : 0;
                    const isWinner = c.count === maxCount && maxCount > 0;
                    const weightClass = isWinner ? 'font-bold' : 'font-normal';
                    const barColor = isWinner ? 'bg-[var(--accent-color)] opacity-[0.4]' : 'bg-[var(--border-color)] opacity-[0.6]';
                    const label = c.label;

                    parts.push(html`<div class="tweet-poll-choice">
                                    <div class="tweet-poll-bar ${barColor}" style="width: ${pct}%"></div>
                                    <span class="tweet-poll-label ${weightClass}">
                                        <span dir="auto">${label}</span>
                                        <span>${pct}%</span>
                                    </span>
                                 </div>`);
                });
                const votes = total === 1 ? 'vote' : 'votes';
                parts.push(html`<div class="tweet-poll-total">${total.toLocaleString('en-US')} ${votes}${card.final ? ' · Final results' : ''}</div></div>`);
            } else {
                const name = card.type;
                const title = card.title || '';
                const desc = card.description || '';
                const vanityUrl = card.domain || '';
                const expandedUrl = httpURL(card.url || vanityUrl || '#');
                // The model links only archived card pictures; anything else draws none.
                const image = typeof card.image === 'string' && card.image.startsWith('/api/v1/tweets/') ? card.image : null;
                const large = name === 'summary_large_image' && image;
                // A large card's title sits over its picture.
                const overlay = large && title ? html`<span class="link-card-overlay-title">${title}</span>` : '';
                const matches = highlightSearch && image && this.searchTextMatches[tweet.tweet_id];
                const readings = matches ? mediaTextReadings(matches, mediaTextCardKey(image)) : [];
                const textOverlay = readings.map(reading => renderMediaTextOverlay(reading, 'image')).join('');
                const imageHtml = image ? html`<div class="link-card-image bg-[var(--bg-tertiary)] overflow-hidden">
                                    <img src="${image}" alt="" class="w-full h-full object-cover" loading="lazy"${textOverlay ? html` onload="window.tweetNookPlaceMediaText(this)"` : ''} onerror="this.parentElement.hidden=true">
                                 ${rawHTML(textOverlay)}${overlay}</div>` : '';
                parts.push(html`<a href="${expandedUrl}" target="_blank" rel="noopener noreferrer" class="link-card${name === 'summary' ? ' link-card-summary' : ''}${large ? ' link-card-large' : ''} mt-3 block border border-[var(--border-color)] rounded-xl overflow-hidden hover-bg transition cursor-pointer">
                                ${imageHtml}
                                <div class="link-card-text p-3">
                                    ${vanityUrl ? html`<div class="link-card-domain text-[var(--text-secondary)]">${vanityUrl}</div>` : ''}
                                    ${title ? html`<div dir="auto" class="link-card-title text-[15px] text-[var(--text-primary)] font-bold leading-tight">${title}</div>` : ''}
                                    ${desc ? html`<div dir="auto" class="link-card-description text-[var(--text-secondary)]">${desc}</div>` : ''}
                                </div>
                                ${large && vanityUrl ? html`<div class="link-card-from">From ${vanityUrl}</div>` : ''}
                             </a>`);
            }
            return String(html`${parts}`);
        },

        avatarUrl(userId) {
            if (this.isDemo) return window.TweetNookDemo?.avatarUrl(userId) || '';
            const encodedUserId = encodeURIComponent(userId || 'unknown');
            const revision = avatarRevision ? '&r=' + encodeURIComponent(avatarRevision) : '';
            return '/api/v1/authors/' + encodedUserId + '/avatar?v=' + AVATAR_URL_VERSION + revision;
        },

        avatarLoaded(image) {
            const valid = image.naturalWidth > 1 || image.naturalHeight > 1;
            image.classList.toggle('avatar-image-loaded', valid);
            image.parentElement?.classList.toggle('avatar-loaded', valid);
        },

        avatarFailed(image) {
            image.classList.remove('avatar-image-loaded');
            image.parentElement?.classList.remove('avatar-loaded');
        },

        // Avatar load and error events do not bubble; x-html content catches them on
        // the way down.
        avatarEvent(event) {
            const image = event.target;
            if (!image?.classList?.contains('avatar-image')) return;
            if (event.type === 'load') this.avatarLoaded(image);
            else this.avatarFailed(image);
        },

        formatMediaDuration(durationMillis) {
            return formatMediaDuration(durationMillis);
        },

        renderMediaPlaybackIndicator(item) {
            if (item.isGif) {
                return String(html`<button type="button" class="media-gif-indicator" data-gif-toggle aria-label="Pause GIF" title="Pause GIF" onclick="window.tweetNookToggleGif(event, this)">
                            <span class="media-gif-action" aria-hidden="true">
                                <svg class="media-gif-pause-icon" viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z"></path></svg>
                                <svg class="media-gif-play-icon" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"></path></svg>
                            </span>
                            <span class="media-gif-label">GIF</span>
                        </button>`);
            }

            const duration = this.formatMediaDuration(item.m.duration_millis);
            const visibility = duration
                ? html`aria-label="Remaining video duration ${duration}"`
                : html`hidden aria-hidden="true"`;
            return String(html`<span class="media-video-duration" data-video-duration ${visibility}>${duration}</span>`);
        },

        // Like X, a quote is compact when both it and the tweet quoting it have media.
        // Whether lists show the quote compactly (thumbnail beside its text). On phones
        // X's app also does this for a quote with media whose own quote shows as a card.
        isMediaQuotingMedia(tweet) {
            const quote = this.getQuoteTweet(tweet);
            if (this.articleForTweet(quote) || !quote?.media?.length) return false;
            if (tweet?.media?.length) return true;
            const nested = this.getQuoteTweet(quote);
            return Boolean(nested && !this.isPlaceholderTweet(nested) && this.isPhoneLayout());
        },

        mediaSource(m) {
            if (m.download?.path) return m.download.path;
            return this.isDemo ? (m.url || m.media_url || null) : null;
        },

        // Feed cards show a large progressive JPEG without its last refinement scans
        // (web/media_preview.py), in about half the bytes; the viewer loads the original.
        // The archive's URL doesn't say what format a file is in, but X's own URL does.
        mediaPreview(m) {
            const saved = m.type === 'photo' && m.download?.path;
            return saved && /\.jpe?g(?:[?#]|$)/i.test(m.url || '') ? `${saved}?preview=1` : null;
        },

        mediaPoster(m) {
            if (m.download?.thumbnail_path) return m.download.thumbnail_path;
            return this.isDemo ? (m.thumbnail_url || null) : null;
        },

        mediaFrameLayout(media, context = 'feed') {
            const positiveNumber = value => {
                if (!['number', 'string'].includes(typeof value)) return 0;
                const number = Number(value);
                return Number.isFinite(number) && number > 0 ? number : 0;
            };
            const video = media.type === 'video' || media.type === 'animated_gif';
            const gif = media.type === 'animated_gif';
            const detailQuote = context === 'quote-detail' || context === 'quote-detail-expanded';
            const quoted = context === 'quote' || detailQuote;
            const width = positiveNumber(media.width);
            const height = positiveNumber(media.height);
            const playback = video && Array.isArray(media.aspect_ratio) && media.aspect_ratio.length === 2
                ? media.aspect_ratio.map(positiveNumber) : [];
            const measured = playback[0] && playback[1] ? playback[0] / playback[1]
                : width && height ? width / height : 0;
            const sourceAspect = Number.isFinite(measured) && measured > 0
                ? measured : gif ? 1 : 16 / 9;
            const portraitPhoto = !video && sourceAspect < 1;
            const photoAspect = Math.min(quoted ? Math.max(sourceAspect, 3 / 4) : sourceAspect, 5);
            return {
                sourceAspect,
                frameAspect: video ? quoted ? 16 / 9 : gif ? Math.max(sourceAspect, 1) : sourceAspect
                    : photoAspect,
                maxWidth: !quoted && sourceAspect < 1 && !gif ? 510 * sourceAspect : null,
                photoCapWidth: portraitPhoto && !detailQuote ? 510 * photoAspect : null,
                portraitPhoto: portraitPhoto && !detailQuote,
                quoted,
            };
        },

        // A compact quote's media as stills, laid out like the full grid. Only a single
        // item gets X's GIF or duration badge. Stills have no controls, so clicks fall
        // through and open the quoted tweet. Past four items the last cell counts the
        // ones left out.
        renderQuoteThumbnail(mediaList) {
            const items = (mediaList || []).slice(0, 4);
            const hidden = (mediaList?.length || 0) - items.length;
            if (!items.length) return '';
            const stills = items.map(m => {
                const src = this.mediaSource(m);
                const still = m.type === 'video' || m.type === 'animated_gif' ? this.mediaPoster(m) : src;
                if (still) return html`<img src="${still}" loading="lazy" decoding="async" alt="">`;
                if (src) {
                    // Without a poster, a video shows its first frame once metadata loads.
                    const frame = src.includes('#') ? src : `${src}#t=0.1`;
                    return html`<video src="${frame}" preload="metadata" muted playsinline></video>`;
                }
                return html`<svg fill="currentColor" viewBox="0 0 24 24" role="img" aria-label="Media not downloaded"><path d="M15 7a2 2 0 1 1 0 4 2 2 0 0 1 0-4" /><path d="M14.1 2.5q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.9q-.02-1.65.06-2.7c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q1.06-.07 2.71-.06zM4.5 15.44q.01.7.05 1.2c.05.61.14.96.28 1.22a3 3 0 0 0 1.3 1.31c.27.14.62.23 1.22.28.62.05 1.41.05 2.55.05h5.18l-7.12-7.13zM9.9 4.5c-1.14 0-1.93 0-2.55.05-.6.05-.95.14-1.21.28a3 3 0 0 0-1.31 1.3 3 3 0 0 0-.28 1.22c-.05.62-.05 1.41-.05 2.55v2.87l3.54-3.14 9.63 9.63.2-.09a3 3 0 0 0 1.3-1.3c.14-.27.23-.62.28-1.22.05-.62.05-1.41.05-2.55V9.9c0-1.14 0-1.93-.05-2.55a3 3 0 0 0-.28-1.21 3 3 0 0 0-1.3-1.31 3 3 0 0 0-1.22-.28c-.62-.05-1.41-.05-2.55-.05z" /></svg>`;
            });
            if (items.length > 1) {
                const cells = stills.map((still, idx) => html`<div class="quote-thumbnail-cell">${still}${hidden && idx === 3 ? html`<span class="quote-thumbnail-more" aria-label="${hidden} more">+${hidden}</span>` : ''}</div>`);
                return String(html`<div class="quote-thumbnail quote-thumbnail-grid">${cells}</div>`);
            }
            const m = items[0];
            const label = m.type === 'animated_gif' ? 'GIF' : (m.type === 'video' ? this.formatMediaDuration(m.duration_millis) : '');
            const badge = label ? html`<span class="quote-thumbnail-badge${m.type === 'video' ? ' quote-thumbnail-duration' : ''}">${label}</span>` : '';
            return String(html`<div class="quote-thumbnail">${stills[0]}${badge}</div>`);
        },

        // indicator: the post has no text, so the X app shows a page indicator above its strip.
        // highlightSearch: box the search's matches in the text read from the media, as
        // formatText marks them in the post's own text.
        renderMediaGrid(mediaList, context = 'feed', tweet = null, { indicator = false, highlightSearch = false } = {}) {
            if (!mediaList || mediaList.length === 0) return '';

            const getSrc = m => this.mediaSource(m);
            const getPoster = m => this.mediaPoster(m);
            const textMatches = highlightSearch && tweet ? this.searchTextMatches[tweet.tweet_id] : null;
            // Only media with matches carry the load handler that places their boxes.
            // Each returns nothing for media without matches, leaving its markup as it was.
            const textLoad = item => item.textMatches ? html` onload="window.tweetNookPlaceMediaText(this)"` : '';
            const textOverlay = item => {
                if (!item.textMatches) return '';
                if (item.type === 'video') return rawHTML(renderVideoTextMatches(item.textMatches, { jump: !item.isGif }));
                return rawHTML(item.textMatches.map(reading => renderMediaTextOverlay(reading, 'image')).join(''));
            };
            // Marks a video whose player holds overlays, so its time updates sync them.
            const videoText = item => html`${item.textMatches ? html` data-search-text` : ''}${item.captions ? html` data-captions="${item.captions}" data-media-key="${item.m.media_key}"` : ''}`;
            const altBadge = item => item.m.alt_text ? html`<button type="button" class="media-alt" aria-label="Image description" onclick="window.tweetNookDescribeImage(event, this)" data-description="${item.m.alt_text}">ALT</button>` : '';
            const posterImage = (poster, item) => html`<img ${poster ? html`src="${poster}"` : html`hidden`} data-video-poster${textLoad(item)} loading="lazy" decoding="async" alt="" aria-hidden="true">`;

            const allMedia = mediaList.map(m => {
                const type = (m.type === 'video' || m.type === 'animated_gif') ? 'video' : 'photo';
                const isGif = m.type === 'animated_gif'; 
                const duration = m.duration_millis;
                const isShort = duration && duration <= 60000;
                const readings = textMatches ? mediaTextReadings(textMatches, m.media_key) : [];
                const captions = m.captions?.length ? "/api/v1/tweets/" + encodeURIComponent(tweet.tweet_id) + "/captions" : null;
                return { m, captions, src: getSrc(m), preview: this.mediaPreview(m), poster: getPoster(m), type, isGif, isShort, textMatches: readings.length ? readings : null };
            });
            
            if (allMedia.length === 0) return '';
            
            const downloadedMedia = allMedia.filter(x => x.src);
            // The list stays in memory under a key derived from the post, so a re-rendered
            // card reuses its entry. Serializing it into the attribute cost 1-5 KB of
            // JSON and escaping per media card on every render.
            const mediaKey = `#${tweet?.tweet_id || ''}:${context}:${downloadedMedia.length}:${downloadedMedia[0]?.src || ''}`;
            tweetNookRegisterLightboxMedia(mediaKey, downloadedMedia);
            const mediaAttr = html`data-lightbox-media="${mediaKey}"`;

            const placeholderHtml = html`
                <div class="absolute inset-0 w-full h-full flex flex-col items-center justify-center bg-[var(--bg-secondary)] text-[var(--text-secondary)]">
                    ${awaitingMedia.has(tweet?.tweet_id)
                        ? html`<svg class="animate-spin h-6 w-6" fill="currentColor" viewBox="0 0 24 24" role="img" aria-label="Downloading media"><path d="${SPINNER_PATH}"></path></svg>`
                        : html`<svg class="w-8 h-8 mb-2 opacity-50" fill="currentColor" viewBox="0 0 24 24"><path d="M15 7a2 2 0 1 1 0 4 2 2 0 0 1 0-4" /><path d="M14.1 2.5q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.9q-.02-1.65.06-2.7c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q1.06-.07 2.71-.06zM4.5 15.44q.01.7.05 1.2c.05.61.14.96.28 1.22a3 3 0 0 0 1.3 1.31c.27.14.62.23 1.22.28.62.05 1.41.05 2.55.05h5.18l-7.12-7.13zM9.9 4.5c-1.14 0-1.93 0-2.55.05-.6.05-.95.14-1.21.28a3 3 0 0 0-1.31 1.3 3 3 0 0 0-.28 1.22c-.05.62-.05 1.41-.05 2.55v2.87l3.54-3.14 9.63 9.63.2-.09a3 3 0 0 0 1.3-1.3c.14-.27.23-.62.28-1.22.05-.62.05-1.41.05-2.55V9.9c0-1.14 0-1.93-.05-2.55a3 3 0 0 0-.28-1.21 3 3 0 0 0-1.3-1.31 3 3 0 0 0-1.22-.28c-.62-.05-1.41-.05-2.55-.05z" /></svg>
                    <span class="text-xs font-medium">Media not downloaded</span>`}
                </div>
            `;

            if (allMedia.length === 1) {
                const item = allMedia[0];
                const { src, preview, poster, type, isGif, isShort } = item;
                const layout = this.mediaFrameLayout(item.m, context);
                const sizing = `--media-frame-aspect: ${layout.frameAspect}; --media-source-aspect: ${layout.sourceAspect};`
                    + (layout.maxWidth === null ? '' : ` --media-max-width: ${layout.maxWidth}px;`)
                    + (layout.photoCapWidth === null ? '' : ` --media-photo-cap-width: ${layout.photoCapWidth}px;`);
                const frameClass = `media-frame media-frame-${context}${isGif ? ' media-frame-gif' : ''}`
                    + (layout.portraitPhoto ? ' media-frame-portrait-photo' : '');
                // The query container measures the available column, independently of
                // the narrower bordered portrait frame. Playback stays a direct child
                // of the frame so its existing controls and badge handlers keep working.
                const wrap = frame => String(html`<div class="media-single mt-3" style="${sizing}">${frame}</div>`);

                if (!src) {
                    return wrap(html`<div class="relative max-w-full rounded-2xl border border-[var(--border-color)] overflow-hidden block ${frameClass}" @click.stop>
                                <div class="media-frame-placeholder relative">${placeholderHtml}</div>
                            </div>`);
                } else if (type === 'photo') {
                    return wrap(html`<div class="relative max-w-full rounded-2xl border border-[var(--border-color)] overflow-hidden block media-photo ${frameClass}" ${mediaAttr} @click.stop>
                                <img src="${preview || src}" loading="lazy" decoding="async"${item.m.alt_text ? html` alt="${item.m.alt_text}"` : ''}${textLoad(item)} onclick="window.tweetNookOpenLightbox(this, 0)" class="media-frame-image object-cover cursor-pointer block">${textOverlay(item)}${altBadge(item)}
                            </div>`);
                } else {
                    const loopAttr = (isGif || isShort) ? html`loop` : '';
                    const autoplayAttr = isGif ? html`autoplay muted playsinline` : html`playsinline`;
                    const controlsAttr = isGif ? '' : html`data-video-custom data-video-aspect="${layout.sourceAspect}"`;
                    const gifEvents = isGif
                        ? html`data-animated-gif onplay="window.tweetNookSyncGifIndicator(this)" onpause="window.tweetNookSyncGifIndicator(this)" onloadeddata="window.tweetNookSyncGifIndicator(this)" ${item.textMatches ? html`ontimeupdate="window.tweetNookSyncMediaText(this)"` : ''}`
                        : '';
                    const indicator = rawHTML(this.renderMediaPlaybackIndicator(item));

                    const videoEvents = isGif ? '' : rawHTML(VIDEO_PLAYER_EVENTS);

                    return wrap(html`<div class="relative max-w-full rounded-2xl border border-[var(--border-color)] overflow-hidden block ${isGif ? '' : 'media-video-player'} ${frameClass}" ${mediaAttr} @click.stop>
                                <video data-media-index="0" src="${src}" poster="${poster || ''}" preload="${poster ? 'none' : 'metadata'}" ${autoplayAttr} ${loopAttr} ${controlsAttr} ${gifEvents} ${videoEvents}${videoText(item)} ${isGif ? html`onclick="window.tweetNookOpenGif(event, this, 0)"` : ''} class="${isGif ? 'media-frame-gif-video' : 'media-frame-video'} outline-none block"></video>
                                ${posterImage(poster, item)}${textOverlay(item)}
                                ${indicator}
                                ${isGif ? '' : rawHTML(renderVideoControls())}
                            </div>`);
                }
            }
            
            const largeGallery = allMedia.length > 4;
            const carousel = this.useCarouselForTweet(tweet) || (largeGallery && allMedia.some(item => item.type === 'video'));
            const largeGrid = largeGallery && !carousel;
            const hiddenCount = largeGrid ? Math.max(0, allMedia.length - 6) : 0;
            const gallery = carousel ? this.mediaCarouselLayout(allMedia.map(item => item.m), context) : null;
            const gridClass = largeGrid ? 'media-photo-grid' : (allMedia.length === 2 ? 'grid-cols-2' : 'grid-cols-2 grid-rows-2');
            const arrow = (direction, label) => html`<button type="button" class="media-carousel-arrow media-carousel-${direction}" aria-label="${label}" disabled onclick="event.stopPropagation(); window.tweetNookScrollGallery(this, ${direction === 'previous' ? -1 : 1})"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${direction === 'previous' ? 'M7.414 13l5.043 5.04-1.414 1.42L3.586 12l7.457-7.46 1.414 1.42L7.414 11H21v2H7.414z' : 'M12.957 4.54L20.414 12l-7.457 7.46-1.414-1.42L16.586 13H3v-2h13.586l-5.043-5.04 1.414-1.42z'}"/></svg></button>`;
            const parts = [carousel
                ? html`<div class="media-carousel media-carousel-${context} mt-3" style="--gallery-height: ${gallery.height}; --gallery-max-aspect: ${gallery.maxAspect}${gallery.appHeight ? `; --gallery-height-app: ${gallery.appHeight}` : ''}" ${mediaAttr} data-action="stop">${indicator && context === 'feed' ? html`<div class="media-carousel-dots" aria-hidden="true">${allMedia.map((_, idx) => html`<span style="--dot-active: ${idx ? 0 : 1}"></span>`)}</div>` : ''}<div class="media-carousel-nav">${arrow('previous', 'Previous')}${arrow('next', 'Next')}<div class="media-carousel-track" role="group" aria-label="Tweet media" tabindex="0" onscroll="window.tweetNookGalleryScroll(this)" onkeydown="window.tweetNookGalleryKey(event, this)">`
                : html`<div class="mt-3 grid gap-[2px] rounded-2xl overflow-hidden border border-[var(--border-color)] aspect-[16/9] ${gridClass}" ${largeGrid && allMedia.length === 5 ? html`data-five-photos` : ''} ${mediaAttr} @click.stop>`];
            
            let downloadedIdx = 0;
            allMedia.forEach((item, idx) => {
                const { src, preview, poster, type, isGif, isShort } = item;
                const itemClass = carousel ? 'media-carousel-tile' : (allMedia.length === 3 && idx === 0) ? 'row-span-2 col-span-1' : (allMedia.length === 3 ? 'col-span-1' : '');
                const hidden = hiddenCount && idx >= 6 ? html`hidden` : '';
                const more = hiddenCount && idx === 5
                    ? html`<button type="button" class="media-photo-grid-more" aria-label="Show ${hiddenCount} more ${hiddenCount === 1 ? 'photo' : 'photos'}" onclick="event.stopPropagation(); window.tweetNookExpandPhotoGrid(this)">+${hiddenCount}</button>`
                    : '';
                if (carousel) parts.push(html`<div class="media-carousel-item" role="group" aria-label="Media ${idx + 1} of ${allMedia.length}" style="--gallery-item-aspect: ${gallery.aspects[idx]}">`);
                
                if (!src) {
                    parts.push(html`<div class="relative w-full h-full bg-[var(--border-color)] ${itemClass}" ${hidden}>
                                ${placeholderHtml}
                                ${more}
                            </div>`);
                } else {
                    const currentDlIdx = downloadedIdx++;
                    if (type === 'photo') {
                        parts.push(html`<div class="relative w-full h-full bg-[var(--border-color)] ${itemClass} media-photo" ${hidden}>
                                    <img src="${preview || src}" loading="lazy" decoding="async" ${more ? html`inert` : ''} ${item.m.alt_text ? html`alt="${item.m.alt_text}" ` : ''}${carousel || largeGrid ? html`${item.m.alt_text ? '' : html`alt="Image ${idx + 1}" `}tabindex="0" role="button" onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); window.tweetNookOpenLightbox(this, ${currentDlIdx}); }"` : ''}${textLoad(item)} onclick="window.tweetNookOpenLightbox(this, ${currentDlIdx})" class="absolute inset-0 w-full h-full object-cover cursor-pointer">${textOverlay(item)}
                                    ${more || altBadge(item)}
                                </div>`);
                    } else {
                        const loopAttr = (isGif || isShort) ? html`loop` : '';
                        const autoplayAttr = isGif ? html`autoplay muted playsinline` : html`playsinline`;
                        const controlsAttr = isGif ? '' : html`data-video-custom data-video-aspect="${this.mediaFrameLayout(item.m, context).sourceAspect}"`;
                        const gifEvents = isGif
                            ? html`data-animated-gif onplay="window.tweetNookSyncGifIndicator(this)" onpause="window.tweetNookSyncGifIndicator(this)" onloadeddata="window.tweetNookSyncGifIndicator(this)" ${item.textMatches ? html`ontimeupdate="window.tweetNookSyncMediaText(this)"` : ''} onclick="window.tweetNookOpenGif(event, this, ${currentDlIdx})"`
                            : '';
                        const videoEvents = isGif ? '' : rawHTML(VIDEO_PLAYER_EVENTS);
                        const indicator = rawHTML(this.renderMediaPlaybackIndicator(item));
                        parts.push(html`<div class="relative w-full h-full bg-[var(--border-color)] ${itemClass} ${isGif ? '' : 'media-video-player'}">
                                    <video data-media-index="${currentDlIdx}" src="${src}" poster="${poster || ''}" preload="${poster ? 'none' : 'metadata'}" ${autoplayAttr} ${loopAttr} ${controlsAttr} ${gifEvents} ${videoEvents}${videoText(item)} class="absolute inset-0 w-full h-full media-grid-video outline-none"></video>
                                    ${posterImage(poster, item)}${textOverlay(item)}
                                    ${indicator}
                                    ${isGif ? '' : rawHTML(renderVideoControls())}
                                </div>`);
                    }
                }
                if (carousel) parts.push(html`</div>`);
            });
            
            parts.push(carousel ? html`</div></div></div>` : html`</div>`);
            return String(html`${parts}`);
        },

        mediaCarouselLayout(media, context = 'feed') {
            const sourceAspects = media.map(item => this.mediaFrameLayout(item).sourceAspect);
            const aspects = sourceAspects.map(aspect => Math.min(9 / 4, aspect));
            const quoted = context.startsWith('quote');
            const min = Math.min(...aspects), max = Math.max(...aspects);
            // Native X packs portrait/square pairs at their source proportions.
            // Other strips use a shared height and crop wide photos to 80% of
            // the content column. Quotes reduce the common height by 15%.
            const packed = media.length === 2 && (min < 1 || max === 1);
            if (packed) {
                const sum = aspects.reduce((a, b) => a + b, 0);
                // A capped panoramic pair leaves a 16px trailing inset in X.
                const inset = Math.max(...sourceAspects) > 9 / 4 ? 20 : 4;
                const height = `calc((100cqw - ${inset}px) / ${sum})`;
                return {aspects, height: quoted ? `min(66cqw, ${height})` : height, maxAspect: max,
                    appHeight: quoted ? null : height};
            }
            const factor = max <= 1 && min < 1 ? 0.8 : 0.68;
            const percent = Number((factor * (quoted ? 0.85 : 1) * 100).toFixed(6));
            // Keep roughly 1.67 of the widest tiles visible when that needs
            // more height than the standard strip (notably quoted squares).
            const height = `max(${percent}cqw, calc((100cqw - 4px) / ${1.67 * max}))`;
            // X's web and apps size inline strips from their first item instead: wide
            // enough to show ~59.5% of the column, between 68% and 100% of it tall.
            // The shared height above remains for quoted strips.
            return {aspects, height: quoted ? `min(66cqw, ${height})` : height,
                maxAspect: 0.8 / (factor * (quoted ? 0.85 : 1)),
                appHeight: quoted ? null : `clamp(68cqw, calc(59.5cqw / ${aspects[0]}), 100cqw)`};
        },
    };
}

window.tweetNookExpandPhotoGrid = tweetNookExpandPhotoGrid;

window.tweetNookDescribeImage = function (event, button) {
    event.stopPropagation();
    const popup = document.createElement('dialog');
    popup.className = 'media-description';
    popup.innerHTML = '<h2>Image description</h2><p></p><button type="button">Dismiss</button>';
    popup.setAttribute('aria-label', 'Image description');
    popup.querySelector('p').textContent = button.dataset.description;
    popup.querySelector('button').onclick = () => popup.close();
    popup.addEventListener('keydown', e => e.stopPropagation());
    popup.addEventListener('close', () => popup.remove());
    popup.addEventListener('click', e => {
        if (e.target === popup) {
            const box = popup.getBoundingClientRect();
            if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) popup.close();
        }
    });
    document.body.append(popup);
    popup.showModal();
    const anchor = button.getBoundingClientRect();
    const left = Math.max(12, Math.min(innerWidth - popup.offsetWidth - 12, anchor.left + anchor.width / 2 - popup.offsetWidth / 2));
    const below = anchor.bottom + 10;
    const top = below + popup.offsetHeight < innerHeight - 12 ? below : Math.max(12, anchor.top - popup.offsetHeight - 10);
    popup.style.left = left + 'px';
    popup.style.top = top + 'px';
};
