'use strict';

// Renders feed cards for posts shown in an MCP client's chat, with the web app's own card
// renderers, so a card in chat is the card the app draws. Reads {posts, images} as JSON on
// stdin and writes {cards} (one HTML string per post) to stdout; reads {themes: true} and
// writes the Classic Dark and Classic Light themes' CSS variables, for the chat's scheme.
//
// The chat's sandboxed frame can't fetch from TweetNook, so every picture arrives inline:
// `images` maps an archive media or avatar path to a data: URI, and a picture missing from it
// is drawn as the app draws media that was never downloaded.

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
        mediaSource: m => inline(m.download?.path),
        mediaPoster: m => inline(m.download?.thumbnail_path),
    });
}

// A chat card can't play a video, so it shows the video's poster as a still.
function stillMedia(post) {
    if (!post || typeof post !== 'object') return post;
    const still = m => (m.type === 'video' || m.type === 'animated_gif')
        ? { ...m, type: 'photo', download: { path: m.download?.thumbnail_path } }
        : m;
    return {
        ...post,
        media: (post.media || []).map(still),
        retweeted_tweet: stillMedia(post.retweeted_tweet),
        quoted_tweet: stillMedia(post.quoted_tweet),
    };
}

function main() {
    const request = JSON.parse(fs.readFileSync(0, 'utf8'));
    if (request.themes) {
        process.stdout.write(JSON.stringify(themes()));
        return;
    }
    const app = renderer(request.images || {});
    // Lazy loading waits for a picture to near the top-level viewport, which a chat frame's
    // pictures reach late; inlined, they cost nothing to load at once.
    const cards = request.posts.map(post => app.renderFeedCard(stillMedia(post)).replaceAll(' loading="lazy"', ''));
    process.stdout.write(JSON.stringify({ cards }));
}

main();
