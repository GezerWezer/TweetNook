'use strict';

// Renders feed cards for posts shown in an MCP client's chat, with the web app's own card
// renderers, so a card in chat is the card the app draws. Reads {posts, images} as JSON on
// stdin and writes {cards, quotes} to stdout: one HTML string per post, and the card of each
// post they quote, by ID, for the view to open in place. Reads {themes: true} and
// writes the Classic Dark and Classic Light themes' CSS variables, for the chat's scheme.
//
// The chat's sandboxed frame can't fetch from TweetNook, so every picture arrives inline:
// `images` maps an archive media or avatar path to a data: URI, and a picture missing from it
// is drawn as the app draws media that was never downloaded. A saved video keeps its archive
// path as its source, which the frame never loads: clicked, the frame fetches the video
// through the host and plays it.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const JS_DIR = path.join(__dirname, '..', 'web', 'static', 'js');
// The renderers and the globals they call; none of them touches the page as it loads.
const SCRIPTS = [
    'core/html.js',
    'media/player.js',
    'feed/render/cards.js',
    'feed/render/text.js',
    'feed/render/media.js',
    'feed/render/meta.js',
];

function load(names, exports, globals = {}) {
    const context = vm.createContext({ console, URL, Intl, ...globals });
    context.window = context;
    const source = names.map(name => fs.readFileSync(path.join(JS_DIR, name), 'utf8')).join('\n');
    vm.runInContext(`${source}\nglobalThis.__exports = ${exports};`, context, { filename: names.join('+') });
    return { context, exports: context.__exports };
}

function themes() {
    const { exports } = load(['themes.js'], 'THEMES');
    const variables = theme => Object.fromEntries(Object.entries(theme).filter(([key]) => key.startsWith('--')));
    return { dark: variables(exports['classic-dark']), light: variables(exports['classic-light']) };
}

function renderer(images) {
    const { context, exports: methods } = load(SCRIPTS, '[feedCardMethods(), tweetTextMethods(), tweetMediaMethods(), tweetMetaMethods()]', {
        // The lightbox reads this list on click, which a chat card can't do.
        tweetNookRegisterLightboxMedia() {},
        // app.js's: the first character a reader sees, so an emoji or accented letter stays whole.
        avatarInitial(name) {
            const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(String(name || ''));
            return segments[Symbol.iterator]().next().value?.segment || '?';
        },
    });
    const inline = value => (value && images[value]) || null;
    // The app component's state and methods the renderers read, as a chat card has them:
    // no search, no open menu, every post's text in full and media in a grid.
    return Object.assign({}, ...methods, {
        isDemo: false,
        tweetMenuOpen: null,
        expandedTweets: new Proxy({}, { get: () => true }),
        searchQuery: '',
        search: '',
        searchHighlightTerms: () => [],
        isPhoneLayout: () => false,
        useCarouselForTweet: () => false,
        escapeHTML: context.escapeHTML,
        getInitial: tweet => context.avatarInitial(tweet?.author?.display_name || tweet?.author?.username),
        avatarUrl: userId => inline(`/api/v1/authors/${encodeURIComponent(userId || 'unknown')}/avatar`) || '',
        mediaSource: m => (isVideo(m) ? m.download?.path : inline(m.download?.path)) || null,
        mediaPoster: m => inline(m.download?.thumbnail_path),
    });
}

const isVideo = m => m.type === 'video' || m.type === 'animated_gif';

// A video whose file isn't saved can't play, so its poster shows as a still.
function stillMedia(post) {
    if (!post || typeof post !== 'object') return post;
    const still = m => isVideo(m) && !m.download?.path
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

function main() {
    const request = JSON.parse(fs.readFileSync(0, 'utf8'));
    if (request.themes) {
        process.stdout.write(JSON.stringify(themes()));
        return;
    }
    const app = renderer(request.images || {});
    // Lazy loading waits for a picture to near the top-level viewport, which a chat frame's
    // pictures reach late; inlined, they cost nothing to load at once. A GIF waits for a click
    // like a video, since its file isn't in the card.
    const card = post => app.renderFeedCard(stillMedia(post))
        .replaceAll(' loading="lazy"', '')
        .replaceAll('autoplay muted', 'muted');
    const quotes = {};
    for (const post of quotedPosts(request.posts)) quotes[post.tweet_id] = card(post);
    process.stdout.write(JSON.stringify({ cards: request.posts.map(card), quotes }));
}

main();
