'use strict';

// Draws posts as feed cards in an MCP client's chat with the web app's own card renderers,
// which the page loads before this script, so a card in chat is the card the app draws.
//
// The chat's sandboxed frame can't fetch from TweetNook, so every picture arrives inline:
// `images` maps an archive media or avatar path to a data: URI, and a picture missing from it
// is drawn as the app draws media that was never downloaded. A saved video keeps its archive
// path as its source, which the frame never loads: the view fetches the video through the
// host and plays it.

// app.js's: the first character a reader sees, so an emoji or accented letter stays whole.
function avatarInitial(name) {
    const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(String(name || ''));
    return segments[Symbol.iterator]().next().value?.segment || '?';
}

const isChatVideo = m => m.type === 'video' || m.type === 'animated_gif';

// The app component's state and methods the renderers read, as a chat card has them: no
// search, no open menu, every post's text in full, and two or more pictures or videos in the
// app's carousel whatever the post's date: each at a size to read in a chat, and all of them
// reached by scrolling in place, where a grid of five or more hides some behind its count.
function chatCardRenderer(images) {
    const inline = value => (value && images[value]) || null;
    return Object.assign({}, feedCardMethods(), tweetTextMethods(), tweetMediaMethods(), tweetMetaMethods(), {
        isDemo: false,
        tweetMenuOpen: null,
        expandedTweets: new Proxy({}, { get: () => true }),
        searchQuery: '',
        search: '',
        searchHighlightTerms: () => [],
        searchTextMatches: {},
        isPhoneLayout: () => false,
        useCarouselForTweet: () => true,
        escapeHTML,
        getInitial: tweet => avatarInitial(tweet?.author?.display_name || tweet?.author?.username),
        avatarUrl: userId => inline(`/api/v1/authors/${encodeURIComponent(userId || 'unknown')}/avatar`) || '',
        mediaSource: m => (isChatVideo(m) ? m.download?.path : inline(m.download?.path)) || null,
        mediaPoster: m => inline(m.download?.thumbnail_path),
    });
}

// A video whose file isn't saved can't play, so its poster shows as a still.
function stillMedia(post) {
    if (!post || typeof post !== 'object') return post;
    const still = m => isChatVideo(m) && !m.download?.path
        ? { ...m, type: 'photo', download: { path: m.download?.thumbnail_path } }
        : m;
    return {
        ...post,
        media: (post.media || []).map(still),
        retweeted_tweet: stillMedia(post.retweeted_tweet),
        quoted_tweet: stillMedia(post.quoted_tweet),
    };
}

// The posts quoted by these, and by what they repost or quote in turn, that were saved.
function quotedPosts(posts, found = new Map()) {
    for (const post of posts) {
        for (const quote of [post?.quoted_tweet, post?.retweeted_tweet?.quoted_tweet]) {
            if (!quote?.tweet_id || quote.placeholder || found.has(quote.tweet_id)) continue;
            found.set(quote.tweet_id, quote);
            quotedPosts([quote], found);
        }
    }
    return [...found.values()];
}

// Each post's card markup, and the card of each post they quote, by ID, which the view opens
// in place of the quoting card.
function renderChatCards(posts, images) {
    const app = chatCardRenderer(images || {});
    // Lazy loading waits for a picture to near the top-level viewport, which a chat frame's
    // pictures reach late; inlined, they cost nothing to load at once. A GIF waits for its
    // file like a video, so it starts once that arrives.
    const card = post => app.renderFeedCard(stillMedia(post))
        .replaceAll(' loading="lazy"', '')
        .replaceAll('autoplay muted', 'muted');
    const quotes = {};
    for (const post of quotedPosts(posts)) quotes[post.tweet_id] = card(post);
    return { cards: posts.map(card), quotes };
}

// The pictures a sample card's thumbnail shows: the post's own, else its Article's cover, its
// link's picture, or those of the post it quotes.
function sampleMedia(tweet) {
    if (!tweet) return [];
    // Videos show as their posters: without a file, the thumbnail never makes a player.
    const still = m => (isChatVideo(m) ? { ...m, download: { thumbnail_path: m.download?.thumbnail_path } } : m);
    if (tweet.media?.length) return tweet.media.map(still);
    const cover = (tweet.article?.media || []).find(m => m.source === 'article_cover');
    if (cover) return [cover];
    if (tweet.card?.image) return [{ type: 'photo', download: { path: tweet.card.image } }];
    return sampleMedia(tweet.quoted_tweet);
}

// The first run's sample, as rows short enough to read a couple of dozen in one go: enough of
// each post to judge its tags by, then its description and tags. Agent tagging's show_sample.
function renderSampleCards(posts, images, postUrl) {
    const app = chatCardRenderer(images || {});
    return posts.map(post => {
        const retweet = app.getRetweet(post);
        const tweet = retweet ? app.formatRetweetToTweet(post, retweet) : post;
        const quote = app.getQuoteTweet(tweet);
        const text = app.formatText(tweet, true) || escapeHTML(app.articleForTweet(tweet)?.title);
        const quoted = quote && !app.isPlaceholderTweet(quote)
            ? html`<div dir="auto" class="sample-quote"><span class="sample-detail">${`@${quote.author?.username || 'unknown'}`}</span> ${quote.text || app.articleForTweet(quote)?.title || ''}</div>`
            : '';
        const thumbnail = app.renderQuoteThumbnail(sampleMedia(tweet)).replaceAll(' loading="lazy"', '');
        const { tags = [], description = '' } = post.tags || {};
        return String(html`${[
            html`<article class="sample-card hover-bg" data-thread-id="${post.tweet_id}"><div class="sample-words">`,
            html`<div class="sample-byline"><span class="sample-name">${tweet.author?.display_name || 'Unknown'}</span>`,
            html` <a class="sample-detail" href="${httpURL(postUrl?.replace('{id}', post.tweet_id))}" title="Open in TweetNook">${rawHTML(app.dateLabel(tweet.created_at))}</a></div>`,
            text ? html`<div dir="auto" class="sample-text">${rawHTML(text)}</div>` : '',
            quoted,
            description ? html`<p dir="auto" class="sample-description">${description}</p>` : '',
            tags.length
                ? html`<ul class="sample-tags" aria-label="Tags">${tags.map(tag => html`<li dir="auto">${tag}</li>`)}</ul>`
                : html`<p class="sample-detail sample-untagged">No tags</p>`,
            html`</div>${thumbnail ? html`<div class="sample-media">${rawHTML(thumbnail)}</div>` : ''}</article>`,
        ]}`);
    });
}

// The app's Classic Dark and Light themes' colors, for the chat's own scheme.
function chatThemes() {
    const variables = theme => Object.fromEntries(Object.entries(theme).filter(([key]) => key.startsWith('--')));
    return { dark: variables(THEMES['classic-dark']), light: variables(THEMES['classic-light']) };
}

// The chat's own colors, by their standard MCP Apps names, in place of the app's, while the
// likes, links and layout stay the app's. The card takes the chat's tertiary background: Claude's
// primary is its raised panel grey, well above the chat itself in dark mode, so a card filled with
// it stood out as a slab, where the tertiary sits at about the chat's own shade. The handle and
// counts take the chat's tertiary text: its secondary is too close to the primary to set them
// apart from the name and the post.
const HOST_COLORS = {
    '--bg-primary': '--color-background-tertiary',
    '--bg-secondary': '--color-background-secondary',
    '--text-primary': '--color-text-primary',
    '--text-secondary': '--color-text-tertiary',
    '--border-color': '--color-border-tertiary',
    '--thread-line': '--color-border-tertiary',
};

// The colors for the chat's scheme: the app's theme, under whichever of its own the chat sent.
function chatColors(themes, scheme, hostVariables) {
    const colors = { ...themes[scheme] };
    for (const [name, host] of Object.entries(HOST_COLORS)) {
        if (typeof hostVariables?.[host] === 'string') colors[name] = hostVariables[host];
    }
    return colors;
}
