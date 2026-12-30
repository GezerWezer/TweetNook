'use strict';

// The fixture's markup was recorded in UTC, and cards show dates in local time.
process.env.TZ = 'UTC';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { appScripts, pageHtml } = require('./page_scripts.cjs');
const {
    ROOT,
    WEB_FIXTURE,
    browserContext,
    dispatchFeed,
    feedListApp,
    immediateComponent,
    loadScripts,
    parseFakeHTML,
    test,
    run,
    pageCss,
} = require('./web_harness.cjs');

test('a verified author has the badge for its type beside the name', () => {
    const app = loadScripts(browserContext(), appScripts(), 'tweetApp')();
    const labels = {
        blue: 'Verified account',
        business: 'Verified organization',
        government: 'Verified government account',
    };
    for (const [type, label] of Object.entries(labels)) {
        const post = {
            tweet_id: '1', text: 'hello', media: [],
            author: { id: '2', username: 'acct', display_name: 'Account', verified_type: type },
        };
        const badge = `Account</span><span class="verified-badge verified-badge-${type}" role="img" aria-label="${label}"`;
        assert.ok(app.renderFeedCard(post).includes(badge), `feed ${type}`);
        assert.ok(app.renderThreadReplyRow(post).includes(badge), `reply ${type}`);
        assert.ok(app.renderQuoteByline(post).includes(badge), `quote ${type}`);
    }
    for (const type of [undefined, null, 'unknown', 'constructor']) {
        assert.equal(app.verifiedBadge({ verified_type: type }), '', String(type));
    }
    assert.equal(app.verifiedBadge(undefined), '');
});

test('tweet counts use grouped detail views and compact action counts', () => {
    const context = browserContext();
    const app = loadScripts(context, appScripts(), 'tweetApp')();
    const cases = [
        [0, ''], [null, ''], [undefined, ''], [-1, ''], ['invalid', ''],
        [999, '999'], [1000, '1K'], [1250, '1.2K'], [999949, '999K'],
        [999950, '999K'], [1000000, '1M'], [1250000, '1.2M'],
        [999949999, '999M'], [999950000, '999M'], [1000000000, '1B'],
        [1250000000, '1.2B'], [999950000000, '999B'], [1000000000000, '1T'],
        ['1000000', '1M'],
    ];
    for (const [count, expected] of cases) {
        for (const isMain of [false, true]) {
            const html = app.renderActionBar({
                tweet_id: '123',
                text: 'Archived tweet',
                metrics: {
                    replies: count, reposts: Number(count) || 0, quotes: 0,
                    likes: count, bookmarks: count, views: count,
                },
            }, isMain);
            const labels = [...html.matchAll(/<span class="tweet-action-count">([^<]*)<\/span>/g)]
                .map(match => match[1]);
            assert.deepEqual(labels, Array(isMain ? 4 : 5).fill(expected), `count ${count}, main ${isMain}`);
            assert.equal([...html.matchAll(/<div class="flex items-center/g)].length, isMain ? 5 : 6, `action groups, main ${isMain}`);
        }
    }
    assert.equal(app.formatActionCount(11753), '11K');
    assert.equal(app.formatActionCount(33119), '33K');
    assert.equal(app.formatActionCount(57501), '57K');
    assert.equal(app.formatActionCount(915225), '915K');
    assert.equal(app.formatActionCount(87610), '87K');
    assert.equal(app.formatActionCount(7177), '7.1K');
    assert.equal(app.formatActionCount(20656), '20K');
    assert.equal(app.formatActionCount(1139), '1.1K');
    assert.equal(app.formatActionCount(999950), '999K');
    assert.equal(app.formatActionCount(1000000), '1M');
    assert.equal(app.formatCompactCount(999500), '999.5K');
    assert.equal(app.formatCompactCount(999950), '999.9K');
    assert.equal(app.formatCompactCount(853200), '853.2K');
    assert.equal(app.formatCompactCount(859320), '859.3K');
    assert.equal(app.formatCompactCount(0), '');
    assert.equal(app.formatViewsCount(1938), '1,938');
    assert.equal(app.formatViewsCount('9999'), '9,999');
    assert.equal(app.formatViewsCount(10000), '10K');
    assert.equal(app.formatViewsCount(12490), '12.4K');
    assert.equal(app.formatViewsCount(0), '');
    const html = app.renderActionBar({
        tweet_id: '123',
        text: 'Archived tweet',
        metrics: { reposts: 600000, quotes: 400000 },
    });
    assert.match(html, /tweet-action-count">1M<\/span>/);
    const feed = app.renderActionBar({
        tweet_id: '123', text: 'Archived tweet',
        metrics: { bookmarks: 12345, views: 692000 },
    });
    assert.match(feed, /tweet-icon-bookmark" aria-hidden="true"><\/span>\s*<span class="tweet-action-count">12K<\/span>/);
    assert.match(feed, /tweet-action-count">692K<\/span>/);
    for (const views of [null, 0]) {
        const detail = app.renderActionBar({ tweet_id: '123', text: 'Archived tweet', metrics: { views } }, true);
        assert.equal([...detail.matchAll(/class="tweet-action-count"/g)].length, 4);
        assert.doesNotMatch(detail, /tweet-action-count">(?:0|undefined)/);
    }
    const page = pageHtml();
    for (const prefix of ['threadData.main', 'panelThreadData.main']) {
        const at = page.indexOf(`class="tweet-timestamp`, page.indexOf(`renderCommunityNote(${prefix}, false, true)`));
        const end = page.indexOf(`renderActionBar(${prefix}, true)`, at);
        const timestamp = page.slice(at, end);
        const count = prefix === 'panelThreadData.main'
            ? 'panelThreadData?.main?.metrics?.views' : 'threadData.main.metrics.views';
        assert.ok(timestamp.includes(`formatViewsCount(${count})`));
        assert.match(timestamp, /<span>Views<\/span>/);
        assert.match(timestamp, /tweet-timestamp-meta[\s\S]*?roll-wrapper[\s\S]*?tweet-detail-views/);
        assert.match(timestamp, /tweet-detail-quotes/);
    }
});

test('demo reply metadata keeps body mentions out of the automatic recipient label', () => {
    const context = browserContext();
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    context.window.TWEETNOOK_DEMO = false;
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'jobs-replay.js'), 'utf8'), context);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'search-unicode.js'), 'utf8'), context);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'search.js'), 'utf8'), context);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'demo-api.js'), 'utf8'), context);
    const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'data.json'), 'utf8'));
    const store = context.window.TweetNookDemo.createStore(fixture);
    const reply = store.hydrate('1795129713683255380');
    assert.deepEqual(Array.from(reply._demo.raw.legacy.display_text_range), [13, 42]);
    assert.equal(app.getReplyTo(reply), 'aleksliving');
    assert.deepEqual(Array.from(app.getReplyRecipients(reply)), ['aleksliving']);
    const body = app.formatText(reply);
    assert.match(body, /@RPhantom00<\/span> it/);
    assert.doesNotMatch(body, /@aleksliving/);
});

test('demo replies ending in emoji are shown whole without a preview', () => {
    const context = browserContext();
    context.window.TWEETNOOK_DEMO = false;
    for (const file of ['jobs-replay.js', 'search-unicode.js', 'search.js', 'demo-api.js']) {
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', file), 'utf8'), context);
    }
    const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'data.json'), 'utf8'));
    const reply = context.window.TweetNookDemo.createStore(fixture).hydrate('2108834478009500138');
    assert.match(reply.text, /paperwork \u{1F62D}$/u);
    assert.equal(reply.display.text_preview, null);
});

test('reply recipients render the model\'s handles safely and open profile cards', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const reply = (text, recipients, username = recipients[0]) => ({
        tweet_id: 'reply', text, reply_to: recipients,
        in_reply_to: { tweet_id: 'parent', username },
    });

    const two = reply('body @bodymention', ['first', 'second']);
    assert.deepEqual(Array.from(app.getReplyRecipients(two)), ['first', 'second']);
    assert.match(app.renderReplyRecipients(two), /Replying to .*@first<\/span> and .*@second<\/span>/);
    assert.match(app.formatText(two), /^body <span[^>]+>@bodymention<\/span>$/);
    const three = reply('body', ['first', 'second', 'third']);
    assert.match(app.renderReplyRecipients(three), /@first<\/span> .*@second<\/span> and .*@third<\/span>/);
    const primary = reply('body', ['FIRST', 'second'], 'SECOND');
    assert.equal(app.getReplyTo(primary), 'SECOND', 'primary reply target');
    assert.deepEqual(Array.from(app.getReplyRecipients({ text: '@ordinary mention' })), []);
    assert.equal(app.getReplyTo({ text: 'no reply' }), null);
    assert.equal(app.renderReplyRecipients({ text: 'no reply', reply_to: [] }), '');

    const hostileName = '<img src=x onerror=alert(1)>';
    const hostileHtml = app.renderReplyRecipients(reply('body', [hostileName]));
    assert.doesNotMatch(hostileHtml, /<img/);
    assert.match(hostileHtml, /&lt;img src=x onerror=alert\(1\)&gt;/);

    let opened = null;
    app.openUsernameProfileCard = (event, username) => { opened = { event, username }; };
    const second = { dataset: { username: 'second' } };
    const event = { target: { closest: selector => {
        assert.equal(selector, '[data-action="reply-profile"][data-username]');
        return second;
    } }, stopPropagation() { this.stopped = true; } };
    app.handleReplyRecipientClick(event);
    assert.equal(opened.username, 'second');
    assert.equal(opened.event.currentTarget, second);
    assert.equal(event.stopped, true);
});

test('tweet text is escaped once, without decoding entities again', () => {
    // The post model decodes X's entity layer; the renderer only escapes.
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    assert.equal(app.formatText({ text: 'Fish & chips <3 "yes" \'ok\'' }), 'Fish &amp; chips &lt;3 &quot;yes&quot; &#039;ok&#039;');
    assert.equal(app.formatText({ text: '&amp; stays literal' }), '&amp;amp; stays literal');
    const attack = app.formatText({ text: '<img src=x onerror=alert(1)> @alice #topic' });
    assert.match(attack, /^&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(attack, /<img/);
    assert.match(attack, /class="mention/);
    assert.match(attack, /class="hashtag/);
    const short = app.formatText({ tweet_id: 'entity-length', text: 'A & '.repeat(40).trim() });
    assert.doesNotMatch(short, /Show more/);
    assert.equal(short, 'A &amp; '.repeat(40).trim());
});

test('handles and hashtags link only where they start a word', () => {
    const { tweetApp } = loadScripts(browserContext(), appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const linked = markup => Array.from(markup.matchAll(/data-(user|tag)="([^"]+)"/g), m => `${m[1]}:${m[2]}`);
    assert.deepEqual(linked(app.formatText({ text: 'Mail me at name@example.com or see page#part' })), []);
    assert.deepEqual(
        linked(app.formatText({ text: '@first (@second), "@third" #one,#two x@no a#no' })),
        ['user:first', 'user:second', 'user:third', 'tag:one', 'tag:two'],
    );
    // The same rule holds when the post has links, which switch to a longer pattern.
    const withLink = app.formatText({
        text: 'name@example.com @alice https://t.co/x',
        links: [{ url: 'https://t.co/x', expanded_url: 'https://example.com', display_url: 'example.com' }],
    });
    assert.deepEqual(linked(withLink), ['user:alice']);
    assert.match(withLink, /^name@example\.com /);
});

test('result text bolds words, phrases, prefixes and hashtags safely', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.searchHighlightTerms = ['gif', '"night sky"', 'archiv*', '#python', 'cafe'];
    const tweet = {text: 'GIF gift gif night sky night blue sky Archives #Python python café Cafe\u0301 <gif> & gif'};
    const html = app.formatText(tweet, false, true);
    assert.match(html, /^<strong>GIF<\/strong> gift <strong>gif<\/strong> <strong>night sky<\/strong> night blue sky <strong>Archives<\/strong>/);
    assert.match(html, /data-tag="Python"><strong>#Python<\/strong><\/span> python <strong>café<\/strong> <strong>Cafe\u0301<\/strong>/);
    assert.match(html, /&lt;<strong>gif<\/strong>&gt; &amp; <strong>gif<\/strong>/);
    assert.doesNotMatch(html, /<gif>|<strong>gift|<strong>night blue sky/);
    assert.doesNotMatch(app.formatText(tweet), /<strong>/); // Detail text stays plain.
    app.searchHighlightTerms = ['gif', 'gif*'];
    assert.equal(app.highlightSearchText('gif GIFS'), '<strong>gif</strong> <strong>GIFS</strong>');
    app.searchHighlightTerms = ['"gif*"'];
    assert.equal(app.highlightSearchText('gif gifts'), '<strong>gif</strong> gifts');
    app.searchHighlightTerms = ['"hello alice"'];
    assert.match(app.formatText({text: 'hello @alice'}, false, true), /<strong>hello <\/strong><span[^>]+><strong>@alice<\/strong>/);
});

test('result bolding preserves link destinations, attributes, entities and placeholders', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    app.searchHighlightTerms = ['gif', 'amp', 'class', 'script'];
    const html = app.formatText({text: 'gif & https://t.co/x', links: [{
        url: 'https://t.co/x', expanded_url: 'https://example.com/gif?q=class&x=amp', display_url: 'example.com/gif<script>',
    }]}, false, true);
    assert.match(html, /href="https:\/\/example.com\/gif\?q=class&amp;x=amp"/);
    assert.match(html, />example.com\/<strong>gif<\/strong>&lt;<strong>script<\/strong>&gt;<\/a>/);
    assert.doesNotMatch(html, /<script|&<strong>amp|class="<strong>|href="[^\"]*<strong>/);
    assert.doesNotMatch(app.formatText({placeholder: true, availability: {state: 'not_archived', reason: 'not_archived'}}, false, true), /<strong>/);
});

test('feed result bolding applies to quotes and Show more and keeps mention/hashtag clicks', () => {
    const { app, list } = feedListApp();
    app.searchHighlightTerms = ['long', 'alice', '#topic'];
    app.tweets = [{tweet_id: '1', text: ('long @alice #topic ' + 'long '.repeat(80)).trim(),
        display: {text_preview: ('long @alice #topic ' + 'long '.repeat(50)).trim(), long_text: true},
        author: {id: '2', username: 'bob', display_name: 'Bob'},
        quoted_tweet: {tweet_id: '3', text: 'long quote', author: {username: 'q', display_name: 'Q'}},
    }];
    app.renderFeedList(app.tweets);
    const card = list.children[0];
    assert.ok(card.querySelector('[data-action="quote"] strong'));
    let profile;
    app.openProfileCard = (event, tweet) => { profile = tweet.author.username; };
    dispatchFeed(list, 'click', card.querySelector('.mention strong'));
    assert.equal(profile, 'alice');
    let searched;
    app.search = () => { searched = app.searchQuery; };
    dispatchFeed(list, 'click', card.querySelector('.hashtag strong'));
    assert.equal(searched, '#topic');
    const text = card.querySelector('[data-action="text"]');
    dispatchFeed(list, 'click', text.querySelector('.expand-tweet'));
    assert.equal(text.querySelector('.expand-tweet'), null);
    assert.equal(text.querySelectorAll('strong').length, 83);
    assert.equal(list.children[0], card);
});

test('a quote shows its own quote nested inside it, as X does', () => {
    const { app, list } = feedListApp();
    const photo = { type: 'photo', download: { path: '/media/n.jpg' } };
    const note = text => ({ text, links: [], proposed: false });
    const deepest = {
        tweet_id: '9',
        text: `nested ${'word '.repeat(80)}`,
        author: { id: '7', username: 'n', display_name: 'N' },
        created_at: '2026-10-09T18:25:33Z',
        note: note('nested note'),
        media: [photo],
        quoted_tweet: { tweet_id: '10', text: 'too deep', author: { username: 'd' } },
    };
    const quote = {
        tweet_id: '3',
        text: 'middle',
        author: { username: 'q', display_name: 'Q' },
        note: note('middle note'),
        media: [],
        quoted_tweet: deepest,
    };
    const tweet = { tweet_id: '1', text: 'outer', author: { username: 'a' }, quoted_tweet: quote };

    // A bar-marked block after the quote's content and before its note, with a
    // small thumbnail beside clamped text; nothing deeper and no note of its own.
    const html = app.renderFeedCard(tweet);
    assert.match(html, /<div class="quote-nested quote-nested-media" data-thread-id="9" data-action="quote">/);
    assert.match(html, /<div class="quote-nested[^>]*>.*@n<\/span>.*<div class="quote-media"><div class="quote-thumbnail"><img src="\/media\/n\.jpg"/);
    assert.ok(html.indexOf('quote-nested') < html.indexOf('middle note'));
    assert.doesNotMatch(html, /too deep|nested note|expand-tweet/);
    assert.equal((html.match(/class="quote-nested/g) || []).length, 1);
    // Like X, the quote's avatar is 24px and the nested quote's 20px.
    assert.deepEqual(html.match(/class="avatar w-\d h-\d/g), ['class="avatar w-6 h-6', 'class="avatar w-5 h-5']);

    // Without media it is text only; unavailable nested quotes are left out.
    const textOnly = app.renderNestedQuote({ ...quote, quoted_tweet: { ...deepest, media: [] } });
    assert.match(textOnly, /^<div class="quote-nested" data-thread-id="9" data-action="quote">/);
    assert.doesNotMatch(textOnly, /quote-thumbnail/);
    const missing = { tweet_id: '9', placeholder: true };
    assert.equal(app.renderNestedQuote({ ...quote, quoted_tweet: missing }), '');
    assert.equal(app.renderNestedQuote(null), '');

    // In lists a click on the nested quote opens it, and elsewhere opens the quote.
    app.tweets = [tweet];
    app.renderFeedList(app.tweets);
    let opened;
    app.openThread = id => { opened = id; };
    const card = list.children[0];
    const [quoteText, nestedText] = card.querySelectorAll('.quote-text');
    dispatchFeed(list, 'click', nestedText);
    assert.equal(opened, '9');
    dispatchFeed(list, 'click', quoteText);
    assert.equal(opened, '3');

    // Main posts' templates render it with x-html; their click handler opens it too. Thread
    // replies use the feed's quote renderer (see the thread reply rendering test).
    opened = null;
    const event = { target: nestedText, propagationStopped: false, stopPropagation() { this.propagationStopped = true; } };
    app.openNestedQuote(event);
    assert.equal(opened, '9');
    assert.equal(event.propagationStopped, true);
    app.openNestedQuote({ target: quoteText, stopPropagation() { throw new Error('outside'); } });

    // Each conversation view has one place for its main post's nested quote, and that quote's
    // note comes right after it.
    const template = pageHtml().replace(/>\s+</g, '><');
    for (const name of ['threadData?.main', 'panelThreadData?.main']) {
        const slot = `<div x-html="renderNestedQuote(getQuoteTweet(${name}))" @click="openNestedQuote($event)" @load.capture="avatarEvent($event)" @error.capture="avatarEvent($event)"></div>`;
        const hasMedia = `getQuoteTweet(${name})?.media?.length`;
        assert.equal(template.split(slot).length - 1, 1);
        assert.ok(template.includes(`${slot}<div x-html="renderCommunityNote(getQuoteTweet(${name}), true, false, Boolean(${hasMedia}))"`));
    }
    const css = pageCss();
    assert.match(css, /\.quote-nested \{[^}]*margin-top: 12px;[^}]*padding: 8px 0 8px 15px;/);
    assert.match(css, /\.quote-text \+ \.quote-nested,\n\.quote-text \+ :empty \+ \.quote-media:empty \+ \* > \.quote-nested \{[^}]*margin-top: 6px;/);
    assert.match(css, /\.quote-nested > \.quote-text \{[^}]*-webkit-line-clamp: 2;/);
    assert.match(css, /\.quote-nested \.quote-thumbnail \{[^}]*width: 64px;/);
});

test('result highlights follow the returned query rather than edits to the search box', async () => {
    const { app, list, context } = feedListApp();
    context.fetch = async () => ({ok: true, status: 200, json: async () => ({
        tweets: [{tweet_id: '1', text: 'GIF cats', author: {username: 'a'}}],
        page: 1, total: 1, pages: 1, has_more: false, highlight_terms: ['gif'],
    })});
    app.searchQuery = 'gif is:reply';
    await app.fetchTweets();
    assert.equal(list.children[0].querySelector('strong').textContent, 'GIF');
    app.searchQuery = 'cats';
    assert.match(app.formatText(app.tweets[0], false, true), /^<strong>GIF<\/strong> cats$/);
    context.fetch = async () => ({ok: true, status: 200, json: async () => ({
        tweets: app.tweets, page: 1, total: 1, pages: 1, has_more: false, highlight_terms: [],
    })});
    await app.fetchTweets();
    assert.equal(list.children[0].querySelector('strong'), null);
});

// Loads one search result, found by looking for `terms` in descriptions.
async function descriptionResult(tweet, terms) {
    const { app, list, context } = feedListApp();
    context.fetch = async () => ({ok: true, status: 200, json: async () => ({
        tweets: [{tweet_id: '1', text: 'look at my bike', author: {username: 'a'}, ...tweet}],
        total: null, next_cursor: null, highlight_terms: [], ocr_matches: {}, description_terms: terms,
    })});
    app.searchQuery = `${terms.join(' ')} in:description`;
    await app.fetchTweets();
    const lines = list.children[0].querySelectorAll('.description-match');
    return { card: list.children[0], markup: app.renderFeedCard(app.tweets[0]), lines, texts: lines.map(line => line.querySelector('.description-match-text').textContent) };
}
const describedAs = description => ({ tags: { tags: [], description } });

test('a tweet found by its description shows the part that matched', async () => {
    const tags = describedAs('A red <b>bike</b> by the sea');
    const { card, markup, lines, texts } = await descriptionResult(tags, ['bike']);
    assert.deepEqual(texts, ['A red <b>bike</b> by the sea']);
    assert.match(markup, /<svg class="description-match-icon"[^>]* role="img" aria-label="Description">/);
    assert.equal(lines[0].querySelector('strong').textContent, 'bike');
    assert.equal(card.querySelectorAll('strong').length, 1);  // not the word in the tweet

    assert.deepEqual((await descriptionResult(tags, [])).texts, []);
    assert.deepEqual((await descriptionResult(tags, ['car'])).texts, []);
});

test('a description excerpt shows every searched word, wherever it is', async () => {
    const excerpt = async (description, ...terms) => {
        const { lines, texts } = await descriptionResult(describedAs(description), terms);
        return { text: texts[0], marked: lines[0].querySelectorAll('strong').map(word => word.textContent) };
    };
    const filler = 'many plain words here '.repeat(10);

    const late = await excerpt(`${filler}then a bike`, 'bike');
    assert.equal(late.text, '\u2026 plain words here then a bike');

    const apart = await excerpt(`A dog on a rug, ${filler}and a cat by the door`, 'cat', 'dog');
    assert.equal(apart.text, 'A dog on a rug, many plain \u2026 plain words here and a cat by the door');
    assert.deepEqual(apart.marked, ['dog', 'cat']);

    // The orange beside the jet, not the first one.
    const nearest = await excerpt(`An orange suit. ${filler}A jet painted orange`, 'orange', 'jet');
    assert.equal(nearest.text, '\u2026 many plain words here A jet painted orange');

    // Scattered words are cut closer, so that the last still fits in three lines on a phone.
    const scattered = await excerpt(['one', 'two', 'three', 'four'].map(word => `${filler}${word} `).join(''), 'one', 'two', 'three', 'four');
    assert.deepEqual(scattered.marked, ['one', 'two', 'three', 'four']);
    assert.ok(scattered.text.indexOf('four') < 110, scattered.text);

    // A run without spaces can't start at a word, so it starts at the match.
    assert.equal((await excerpt(`${'x'.repeat(90)}-bike in the rain`, 'bike')).text, '\u2026 bike in the rain');
});

test('a quoted tweet found by its description shows the line in its own card', async () => {
    const quoted = (description, extra) => ({ quoted_tweet: { tweet_id: '2', text: 'q', author: { username: 'b' }, ...describedAs(description), ...extra } });
    const inQuote = result => result.card.querySelector('.quote-card').querySelectorAll('.description-match').length;

    const only = await descriptionResult(quoted('A cat on a sofa'), ['cat']);
    assert.deepEqual(only.texts, ['A cat on a sofa']);
    assert.equal(inQuote(only), 1);

    // Each description has one of the words.
    const both = await descriptionResult({ ...describedAs('A dog in the rain'), ...quoted('A cat on a sofa') }, ['dog', 'cat']);
    assert.deepEqual(both.texts, ['A cat on a sofa', 'A dog in the rain']);
    assert.equal(inQuote(both), 1);

    // The quote's description adds no word the tweet's doesn't show.
    const same = await descriptionResult({ ...describedAs('A cat and a dog'), ...quoted('A cat on a sofa') }, ['dog', 'cat']);
    assert.deepEqual(same.texts, ['A cat and a dog']);
    assert.equal(inQuote(same), 0);
});

test('a description line comes before a Community Note', async () => {
    const note = { note: { text: 'Context.', links: [], proposed: false } };
    const media = { media: [{ type: 'photo', url: '/media/1.jpg', width: 1200, height: 675 }] };
    const order = markup => [...markup.matchAll(/class="(description-match|community-note [^"]*)"/g)].map(match => match[1]);

    const own = await descriptionResult({ ...describedAs('A red bike'), ...note }, ['bike']);
    assert.deepEqual(order(own.markup), ['description-match', 'community-note community-note-feed']);

    // A quote's note sits against its media only when no line is between them.
    const quote = { quoted_tweet: { tweet_id: '2', text: 'q', author: { username: 'b' }, ...describedAs('A red bike'), ...note, ...media } };
    assert.deepEqual(order((await descriptionResult(quote, ['bike'])).markup),
        ['description-match', 'community-note community-note-quote community-note-quote-spaced']);
    assert.deepEqual(order((await descriptionResult(quote, ['car'])).markup),
        ['community-note community-note-quote community-note-quote-media']);
});

test('text and card renderers escape HTML and reject active URL schemes', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(
        context,
        appScripts(),
        '({tweetApp})',
    );
    const app = immediateComponent(tweetApp());
    const formatted = app.formatText({
        tweet_id: '1',
        text: '<img src=x onerror=alert(1)> @alice #topic https://t.co/x',
        links: [{ url: 'https://t.co/x', expanded_url: 'javascript:alert(1)', display_url: '<svg onload=alert(1)>' }],
    });
    assert.match(formatted, /&lt;img/);
    assert.match(formatted, /class="mention/);
    assert.match(formatted, /class="hashtag/);
    assert.match(formatted, /href="#"/);
    assert.match(formatted, /&lt;svg/);
    assert.doesNotMatch(formatted, /<img src=x/);

    const card = app.renderCard({
        card: {
            type: 'summary_large_image',
            title: '<img onerror=x>',
            description: '<script>x</script>',
            url: 'javascript:x',
            image: 'data:text/html,x',
        },
    });
    assert.match(card, /href="#"/);
    assert.doesNotMatch(card, /<img src=/);
    assert.match(card, /&lt;img onerror=x&gt;/);
    assert.doesNotMatch(card, /<script>/);
});

test('availability placeholders replace content and support normalized attachments', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(
        context,
        appScripts(),
        '({tweetApp})',
    );
    const app = immediateComponent(tweetApp());
    const unavailable = {
        tweet_id: 'missing',
        text: 'stale private text',
        card: { type: 'summary', title: 'stale card' },
        availability: { state: 'unavailable', reason: 'protected_account' },
        placeholder: true,
    };

    const placeholder = app.formatText(unavailable);
    assert.match(placeholder, /class="post-placeholder"/);
    assert.match(placeholder, /role="status"/);
    assert.match(placeholder, /data-post-placeholder="true"/);
    assert.match(placeholder, /data-availability-reason="protected_account"/);
    assert.match(placeholder, />This tweet is from a protected account\.<\/div>$/);
    assert.doesNotMatch(placeholder, /stale private text/);
    // A reason the client doesn't know shows the generic notice; its key is escaped.
    const unknown = app.formatText({ placeholder: true, availability: { reason: '"><unsafe>' } });
    assert.match(unknown, /data-availability-reason="&quot;&gt;&lt;unsafe&gt;"/);
    assert.match(unknown, />This tweet is unavailable\.<\/div>$/);
    assert.doesNotMatch(unknown, /<unsafe>/);
    assert.equal(app.renderCard(unavailable), '');
    assert.equal(app.renderActionBar(unavailable), '');
    assert.equal(app.getQuoteTweet(unavailable), null);

    const wrapper = { quoted_tweet: unavailable, retweeted_tweet: unavailable };
    assert.equal(app.getQuoteTweet(wrapper), unavailable);
    assert.equal(app.getRetweet(wrapper), unavailable);
    assert.equal(app.getTweetId(unavailable), 'missing');

    const quotePlaceholder = app.renderQuotePlaceholder(unavailable);
    assert.match(quotePlaceholder, /class="post-placeholder post-placeholder-quote"/);
    assert.match(quotePlaceholder, /data-post-placeholder="true"/);
    assert.match(quotePlaceholder, /data-availability-reason="protected_account"/);
    assert.match(quotePlaceholder, /This tweet is from a protected account\./);
    assert.doesNotMatch(quotePlaceholder, /stale private text/);

    const textless = { tweet_id: 'textless', text: '', display: { text_missing: true } };
    const missingText = app.formatText(textless);
    assert.match(missingText, /data-availability-reason="text_not_archived"/);
    assert.match(missingText, /class="post-placeholder"/);
    assert.match(missingText, /Tweet text was not captured in the local archive\./);
    assert.equal(app.renderActionBar(textless), '');
});

test('missing tweet placeholders cover terminal, relation, tombstone, and textless variants', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    // The notices X shows, as tweetnook/core/unavailability.py words them.
    const notices = {
        protected_account: 'This tweet is from a protected account.',
        suspended_account: 'This tweet is from a suspended account.',
        account_missing: 'This tweet is from an account that no longer exists.',
        deleted_by_author: 'This tweet was deleted by its author.',
        archive_deleted: 'This tweet was deleted from Twitter/X.',
        withheld: 'This tweet is unavailable in your location.',
        not_found: 'This tweet could not be found.',
        unavailable_unknown: 'This tweet is unavailable.',
    };

    for (const [reason, notice] of Object.entries(notices)) {
        const missing = {
            tweet_id: `missing-${reason}`,
            availability: { state: 'unavailable', reason },
            placeholder: true,
        };
        const direct = app.renderTweetPlaceholder(missing);
        const quoted = app.renderQuotePlaceholder(missing);
        assert.match(direct, new RegExp(`data-availability-reason="${reason}"`));
        assert.match(quoted, new RegExp(`data-availability-reason="${reason}"`));
        assert.match(direct, /class="post-placeholder"/);
        assert.match(quoted, /class="post-placeholder post-placeholder-quote"/);
        assert.ok(direct.endsWith(`>${notice}</div>`), reason);
        assert.ok(quoted.endsWith(`>${notice}</div>`), reason);
    }

    const relationOnly = {
        tweet_id: 'missing-quoted',
        availability: { state: 'not_archived', reason: 'not_archived' },
        placeholder: true,
    };
    const wrapper = { quoted_tweet: relationOnly, retweeted_tweet: relationOnly };
    assert.equal(app.getQuoteTweet(wrapper), relationOnly);
    assert.equal(app.getRetweet(wrapper), relationOnly);
    assert.match(app.renderQuotePlaceholder(app.getQuoteTweet(wrapper)), /post-placeholder-quote/);
    assert.match(app.renderTweetPlaceholder(app.getRetweet(wrapper)), /class="post-placeholder"/);
    assert.match(app.renderQuotePlaceholder(relationOnly), /This tweet was not captured in the local archive\./);

    const css = pageCss();
    // X's notice box, drawn in the theme's surface roles so every theme recolors it.
    const box = css.match(/\.post-placeholder \{([^}]*)\}/)[1];
    assert.match(box, /padding: 12px 16px;/);
    assert.match(box, /border: 1px solid var\(--border-color\);/);
    assert.match(box, /border-radius: var\(--radius-xl\);/);
    assert.match(box, /background: var\(--bg-secondary\);/);
    assert.match(box, /color: var\(--text-secondary\);/);
});

test('community notes escape text and external links', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(
        context,
        appScripts(),
        '({tweetApp})',
    );
    const app = immediateComponent(tweetApp());
    const note = app.renderCommunityNote({
        tweet_id: '1',
        note: {
            text: 'Read <img onerror=x>',
            links: [{ start: 0, end: 4, url: '" onmouseover="x' }],
            proposed: false,
        },
    });
    assert.match(note, /&lt;img onerror=x&gt;/);
    // Note links pass safeURL: no attribute breakout, and only http(s) targets.
    assert.doesNotMatch(note, /onmouseover="/);
    assert.match(note, /href="http:\/\/localhost\/%22%20onmouseover=%22x"/);
    assert.doesNotMatch(note, /<img onerror/);
});

test('community note links show the whole target unless an unresolved t.co link hides it', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const text = 'See a.example/long/pa\u2026 b.example/x\u2026';
    const body = app.formatCommunityNoteText({ text, links: [
        { start: 4, end: 22, url: 'https://www.a.example/long/path/to/page' },
        { start: 23, end: 35, url: 'https://t.co/abc' },
    ] });
    assert.match(body, /class="community-note-link"[^>]*>a\.example\/long\/path\/to\/page<\/a>/);
    assert.match(body, /href="https:\/\/t\.co\/abc"[^>]*>b\.example\/x\u2026<\/a>/);

    // Once unfurled, the server adds the t.co link's destination.
    const resolved = app.formatCommunityNoteText({ text: 'b.example/x\u2026', links: [
        { start: 0, end: 12, url: 'https://t.co/abc', expanded_url: 'https://b.example/x/full' },
    ] });
    assert.match(resolved, /href="https:\/\/b\.example\/x\/full"[^>]*>b\.example\/x\/full<\/a>/);
});

test('proposed community notes are labelled as X labels them', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    const raw = { tweet_id: '7', note: { text: 'Proposed body', links: [], proposed: true }, display: { note_history: true } };
    for (const note of [app.renderCommunityNote(raw), app.renderCommunityNote(raw, false, true), app.renderCommunityNote(raw, true)]) {
        assert.match(note, /community-note-proposed/);
        assert.match(note, /<span>Proposed Community Note<\/span>/);
        assert.match(note, /community-note-status[\s\S]*<span>Not shown on X<\/span>/);
        assert.doesNotMatch(note, /Needs ratings|accent-color\)" class="w-\[18px\]/);
        assert.doesNotMatch(note, /Readers added context|community-note-history/);
    }
    // The same recorded history gives a published note its button.
    const published = app.renderCommunityNote({ ...raw, note: { text: 'x', links: [], proposed: false } });
    assert.doesNotMatch(published, /community-note-proposed|community-note-status/);
    assert.match(published, /community-note-history" data-note-history="7"/);
    const unchanged = app.renderCommunityNote({ tweet_id: '7', note: { text: 'x', links: [], proposed: false }, display: { note_history: false } });
    assert.doesNotMatch(unchanged, /community-note-history/);
});

test('community notes use the short heading everywhere and omit footers', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
    const app = immediateComponent(tweetApp());
    // The model carries only the note's text and links, never X's titles or footer.
    const raw = { tweet_id: '1', note: { text: 'Note body\nsecond line', links: [], proposed: false } };
    const feed = app.renderCommunityNote(raw);
    const quote = app.renderCommunityNote(raw, true);
    const detail = app.renderCommunityNote(raw, false, true);
    const quoteWithMedia = app.renderCommunityNote(raw, true, false, true);
    for (const note of [feed, quote, detail]) {
        assert.match(note, /<span>Readers added context<\/span>/);
    }
    assert.match(quote, /community-note-quote/);
    assert.match(quote, /community-note-quote-spaced/);
    assert.match(quoteWithMedia, /community-note-quote-media/);
    assert.ok(detail.includes('Note body\nsecond line'));
    assert.doesNotMatch(detail, /community-note-footer/);
    assert.equal(app.renderCommunityNote({ tweet_id: '1', note: null }, false, true), '');

    const html = pageHtml();
    for (const prefix of ['threadData.main', 'panelThreadData.main']) {
        const detailCall = `renderCommunityNote(${prefix}, false, true)`;
        const detailIndex = html.indexOf(detailCall);
        const timestampIndex = html.indexOf('class="tweet-timestamp', detailIndex);
        assert.ok(detailIndex >= 0 && timestampIndex > detailIndex, `${prefix} detail note precedes timestamp`);
    }
});

test('tweet bylines size dates from the visible label and truncate handles when needed', () => {
    const html = pageHtml();
    const css = pageCss();

    assert.match(css, /\.tweet-byline-name\s*\{[^}]*min-width:\s*0;[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap;/s);
    assert.match(css, /\.tweet-byline-detail\s*\{[^}]*flex-shrink:\s*0;[^}]*white-space:\s*nowrap;/s);
    assert.match(css, /\.tweet-byline \.roll-item:nth-child\(2\)\s*\{[^}]*position:\s*absolute;[^}]*top:\s*20px;/s);
    assert.match(css, /\.tweet-byline \.roll-wrapper:hover \.roll-item:nth-child\(2\)\s*\{[^}]*position:\s*static;/s);
    assert.match(css, /\.tweet-byline \.roll-wrapper:hover\s*\{[^}]*max-width:\s*100%;/s);
    assert.match(css, /\.tweet-byline-handle\s*\{[^}]*flex-shrink:\s*1;[^}]*min-width:\s*0;[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;/s);
    assert.match(html, /class="[^"]*tweet-byline-name[^"]*"[^>]*x-text="parent\.author\.display_name/);
    assert.match(html, /tweet-byline-detail tweet-byline-handle" x-text="'@' \+ \(parent\.author\.username/);
    assert.match(html, /class="roll-wrapper[^"]*tweet-byline-detail[^"]*"/);
    assert.match(html, /class="[^"]*tweet-byline-detail[^"]*" x-text="formatDate\(threadData\.main\.created_at\)"/);
    const { app } = feedListApp();
    const card = parseFakeHTML(app.renderFeedCard({ tweet_id: '1', text: 'x', author: { id: '2', username: 'a', display_name: 'A' } }))[0];
    assert.equal(card.querySelector('.tweet-byline-name').textContent, 'A');
    assert.equal(card.querySelector('.tweet-byline-detail').textContent, '@a');
    assert.ok(card.querySelector('.tweet-byline-handle'));
    assert.ok(card.querySelector('.roll-wrapper').classList.contains('tweet-byline-detail'));
});

test('a post whose author is known only by handle shows the handle as the name', () => {
    const { app } = feedListApp();
    const handleOnly = { id: null, username: 'alice', display_name: null };
    const nobody = { id: null, username: null, display_name: null };
    const shown = (author) => {
        const card = parseFakeHTML(app.renderFeedCard({ tweet_id: '1', text: 'x', author }))[0];
        return [card.querySelector('.tweet-byline-name').textContent, card.querySelector('.avatar-initial').textContent];
    };
    assert.deepEqual(shown(handleOnly), ['alice', 'a']);
    assert.deepEqual(shown(nobody), ['Unknown', '?']);
    assert.match(app.renderFeedCard({ tweet_id: '1', text: 'x', author: nobody, quoted_tweet: { tweet_id: '2', text: 'q', author: handleOnly } }), />alice</);
});

test('post models render the markup recorded from the annotated posts', () => {
    // The fixture's markup came from the renderer that read each annotated post and its
    // raw X payload directly; the post model must reproduce it exactly.
    const NOW = Date.parse('2026-12-08T12:00:00Z');
    class FixedDate extends Date {
        constructor(...args) { super(...(args.length ? args : [NOW])); }
        static now() { return NOW; }
    }
    const context = browserContext();
    context.Date = FixedDate;
    const { app } = feedListApp(context);
    const event = () => ({
        currentTarget: {
            classList: { contains: () => true },
            closest: () => null,
            getBoundingClientRect: () => ({ left: 0, top: 0, bottom: 0 }),
        },
    });
    const profile = (tweet, isQuote) => {
        app.openProfileCard(event(), tweet, isQuote);
        const { x, y, request, ...card } = app.profileCard;
        app.closeProfileCard();
        return card;
    };
    const copy = value => JSON.parse(JSON.stringify(value));

    assert.equal(WEB_FIXTURE.model.length, WEB_FIXTURE.markup.length);
    WEB_FIXTURE.model.forEach((source, index) => {
        const expected = WEB_FIXTURE.markup[index];
        assert.ok(JSON.stringify(source).length < JSON.stringify(WEB_FIXTURE.full[index]).length);
        assert.equal(app.renderFeedCard(copy(source)), expected.card, `tweet ${index}`);
        app.expandedTweets[source.tweet_id] = true;
        assert.equal(app.renderFeedCard(copy(source)), expected.expanded, `expanded tweet ${index}`);
        delete app.expandedTweets[source.tweet_id];
        const tweet = copy(source);
        const retweet = app.getRetweet(tweet);
        const shown = retweet ? app.formatRetweetToTweet(tweet, retweet) : tweet;
        const quote = app.getQuoteTweet(shown);
        // Objects from the page's context have its prototypes; compare them as data.
        assert.deepEqual(copy(profile(shown, false)), expected.profile, `profile ${index}`);
        assert.deepEqual(quote ? copy(profile(quote, true)) : null, expected.quote_profile, `quote profile ${index}`);
    });
});

test('feed cards render each fixture tweet shape as plain markup', () => {
    const { app } = feedListApp();
    const render = tweet => parseFakeHTML(app.renderFeedCard(JSON.parse(JSON.stringify(tweet))))[0];
    const [quoted, rawQuoted, retweet, rawRetweet, legacy, tombstoneQuote] = WEB_FIXTURE.model.map(render);

    for (const card of [quoted, rawQuoted, retweet, rawRetweet, legacy, tombstoneQuote]) {
        assert.ok(card.classList.contains('feed-card'));
        assert.equal(card.dataset.action, 'thread');
        assert.equal(card.querySelectorAll('[data-action="profile"]').length, 2);
        assert.equal(card.querySelector('[data-action="menu"]').getAttribute('aria-expanded'), 'false');
        assert.equal(card.querySelector('[data-action="menu"]').getAttribute('aria-label'), 'More actions');
        assert.ok(card.querySelector('.roll-wrapper').matches('[data-action="stop"]'));
        assert.equal(card.querySelectorAll('img.avatar-image').length, card.querySelectorAll('.avatar-initial').length);
    }

    // Quote with a visibility wrapper: reply line, Show more, link card, notes on both tweets.
    assert.equal(quoted.dataset.tweetId, '100');
    assert.equal(quoted.dataset.threadId, '100');
    assert.equal(quoted.querySelector('[data-action="reply-profile"]').dataset.username, 'Dave');
    assert.equal(quoted.querySelector('[data-action="reply-profile"]').textContent, '@Dave');
    const quote = quoted.querySelector('[data-action="quote"]');
    assert.equal(quote.dataset.threadId, '200');
    assert.equal(quote.querySelector('.tweet-byline-name').textContent, 'Carol');
    assert.equal(quote.querySelector('.tweet-byline-detail').textContent, '@carol');
    assert.equal(quote.querySelector('.avatar-initial').textContent, 'C');
    assert.equal(quote.querySelector('img.avatar-image').getAttribute('src'), '/api/v1/authors/12/avatar?v=3');
    assert.equal(quoted.querySelectorAll('.expand-tweet').length, 1);
    assert.equal(quoted.querySelector('.expand-tweet').closest('[data-action="text"]').closest('[data-action="quote"]'), null);
    assert.ok(quoted.querySelector('.hashtag') && quoted.querySelector('.mention'));
    assert.match(quoted.querySelector('[data-action="text"] a').getAttribute('href'), /^https:\/\/example\.test\/story/);
    assert.ok(quoted.querySelector('a.mt-3').closest('[data-action="stop"]'), 'link card');
    assert.equal(quoted.textContent.match(/Readers added context/g).length, 2);
    assert.ok(quote.querySelector('.community-note-quote').closest('[data-action="stop"]'), 'quote note');
    assert.equal(quoted.querySelector('[data-action="text"]').getAttribute('class'), 'tweet-text text-[15px] whitespace-pre-wrap break-words');

    // Retweets show the original under a repost header and keep the list item id.
    for (const card of [retweet, rawRetweet]) {
        assert.equal(card.dataset.tweetId, '301');
        assert.equal(card.dataset.threadId, '300');
        assert.match(card.firstElementChild.textContent, /^Alice Reposted$/);
        assert.equal(card.querySelector('.tweet-byline-name').textContent, 'Erin');
        assert.match(card.textContent, /40 votes · Final results/);
    }
    assert.equal(quoted.textContent.includes('Reposted'), false);

    // A v1.1 payload's quote and reply target reach the model too.
    assert.equal(legacy.querySelector('[data-action="reply-profile"]').dataset.username, 'frank');
    assert.equal(legacy.querySelector('[data-action="quote"]').dataset.threadId, '401');

    // A tombstone quote renders the quote notice box, which does not open a thread.
    assert.equal(tombstoneQuote.querySelector('[data-action="quote"]'), null);
    const notice = tombstoneQuote.querySelector('.post-placeholder-quote');
    assert.ok(notice.closest('[data-action="stop"]'));
    assert.equal(notice.closest('.feed-card'), tombstoneQuote);

    // A placeholder list item draws grey stand-ins for the author and date around the
    // notice box, with no actions; the overflow menu stays for History and Hide.
    const unavailable = {
        tweet_id: '900', text: 'stale', author: { id: '77', username: 'alice', display_name: 'Alice' },
        created_at: '2024-05-01T12:00:00Z', media: [],
        availability: { state: 'unavailable', reason: 'deleted_by_author' },
        placeholder: true,
    };
    const gone = 'This tweet was deleted by its author.';
    const placeholder = render(unavailable);
    assert.equal(placeholder.dataset.threadId, '900');
    assert.equal(placeholder.querySelector('[data-action="text"] .post-placeholder').textContent, gone);
    assert.equal(placeholder.querySelector('.avatar'), null);
    assert.ok(placeholder.querySelector('.post-placeholder-avatar'));
    assert.equal(placeholder.querySelectorAll('.post-placeholder-byline .post-placeholder-bar').length, 3);
    assert.equal(placeholder.querySelector('.tweet-byline-name'), null);
    assert.equal(placeholder.querySelector('.tweet-actions'), null);
    assert.ok(placeholder.querySelector('.post-placeholder-byline [data-action="menu"]'));
    assert.equal(/Alice|alice|2024/.test(placeholder.textContent), false);
    assert.equal(placeholder.textContent.includes('stale'), false);
    // A repost of one keeps the reposter's line above the box.
    const repost = render({
        tweet_id: '901', text: '', author: { id: '78', username: 'bob', display_name: 'Bob' },
        media: [], retweeted_tweet: unavailable,
    });
    assert.match(repost.querySelector('.tweet-repost-context').textContent, /^Bob Reposted$/);
    assert.equal(repost.querySelector('.post-placeholder').textContent, gone);
    assert.equal(repost.querySelector('.tweet-byline-name'), null);
    assert.ok(repost.querySelector('.post-placeholder-avatar'));
    assert.equal(placeholder.querySelector('a[title="Open on Twitter/X"]'), null);
});

test('feed cards escape hostile names, handles, reply targets, dates, sync labels, and ids', () => {
    const { app } = feedListApp();
    const hostile = '<script>alert(1)</script>"\'&x';
    app.formatDate = () => `<img src=x onerror=alert(1)>"&`;
    app.formatSyncDate = () => `Synced <b>"&'`;
    const tweet = {
        tweet_id: '1"><script>x</script>',
        text: 'Hello',
        author: { id: '"><img>', username: hostile, display_name: hostile },
        synced_at: '2026-01-01T00:00:00Z',
        reply_to: [hostile],
        in_reply_to: { tweet_id: null, username: hostile },
        quoted_tweet: {
            tweet_id: '2"><b>', text: 'Quoted',
            author: { id: '3', username: hostile, display_name: hostile },
            reply_to: [hostile],
        },
        retweeted_tweet: null,
    };
    const html = app.renderFeedCard(tweet);
    assert.doesNotMatch(html, /<script>|<img src=x|<b>|"><img>/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;&quot;&#039;&amp;x/);

    const card = parseFakeHTML(html)[0];
    assert.equal(card.dataset.tweetId, tweet.tweet_id);
    assert.equal(card.querySelector('.tweet-byline-name').textContent, hostile);
    assert.equal(card.querySelector('.tweet-byline-detail').textContent, `@${hostile}`);
    assert.equal(card.querySelector('.avatar-initial').textContent, '<');
    assert.equal(card.querySelector('img.avatar-image').getAttribute('src'), '/api/v1/authors/%22%3E%3Cimg%3E/avatar?v=3');
    assert.equal(card.querySelector('.roll-item').textContent, '<img src=x onerror=alert(1)>"&');
    assert.equal(card.querySelectorAll('.roll-item')[1].textContent, `Synced <b>"&'`);
    const replies = card.querySelectorAll('[data-action="reply-profile"]');
    assert.equal(replies.length, 2);
    for (const reply of replies) {
        assert.equal(reply.dataset.username, hostile);
        assert.equal(reply.textContent, `@${hostile}`);
    }
    const quote = card.querySelector('[data-action="quote"]');
    assert.equal(quote.dataset.threadId, '2"><b>');
    assert.equal(quote.querySelector('.tweet-byline-name').textContent, hostile);
    // The Open on X link escapes its path segments too.
    assert.match(html, /href="https:\/\/x\.com\/&lt;script&gt;alert\(1\)&lt;\/script&gt;&quot;&#039;&amp;x\/status\/1&quot;&gt;&lt;script&gt;x&lt;\/script&gt;"/);

    // Retweet headers escape the reposting account's name.
    const repost = app.renderFeedCard({
        tweet_id: '5', author: { display_name: hostile },
        retweeted_tweet: { tweet_id: '6', text: 'Original', author: { id: '7', username: 'o', display_name: 'O' } },
    });
    assert.equal(parseFakeHTML(repost)[0].firstElementChild.textContent, `${hostile} Reposted`);
    assert.doesNotMatch(repost, /<script>/);
});

test('desktop list and post layouts follow X web: strips, page dashes, quotes, Show more, large cards', () => {
    const context = browserContext();
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    const css = pageCss();
    const desktop = css.slice(css.indexOf("/* X's desktop web, measured in October 2026."));
    const block = desktop.slice(0, desktop.indexOf('\n}\n'));
    // Inline strips use the first-item height at every width; quotes keep the shared height.
    assert.match(css, /^\.media-carousel-feed \.media-carousel-item,\n\.media-carousel-detail \.media-carousel-item \{\s*height: var\(--gallery-height-app, var\(--gallery-height\)\);/m);
    assert.match(block, /\.media-carousel-dots \{\s*display: flex;/);
    assert.match(block, /opacity: calc\(0\.35 \+ 0\.65 \* var\(--dot-active, 0\)\);/);
    assert.match(css, /\.quote-card > \.quote-text \{[^}]*-webkit-line-clamp: 5;/);
    assert.match(block, /\.quote-card:not\(\.quote-compact\) > \.quote-media:empty \{\s*margin-bottom: 0;/);
    assert.match(block, /\.quote-media:has\(> \.media-carousel\) \{\s*margin-top: 16px;/);
    assert.match(block, /\[data-action="media"\]:has\(> \.media-single\) \+ \.quote-card,[^{]*\{\s*margin-top: 4px;/);
    // Large link cards hide their text beside an image at every width.
    assert.match(css, /^\.link-card-large:has\(\.link-card-image\) > \.link-card-text \{\s*display: none;/m);

    const long = app.formatText({
        tweet_id: 'long-show-more', text: 'word '.repeat(80).trim(), display: { text_preview: 'word '.repeat(56).trim(), long_text: true },
    });
    assert.doesNotMatch(long, /\.\.\.|…/);
    assert.match(long, /word <button type="button" class="expand-tweet" data-id="long-show-more">Show more<\/button>$/);
});

test('collapsed web notes use the captured preview and leave links in the prose', () => {
    const context = browserContext();
    const app = loadScripts(context, appScripts(), 'tweetApp')();
    const url = 'https://t.co/story';
    const preview = `An archived preview 🙂 See ${url} for the original.`;
    // The model of a long post whose card link ended its text (see test_post_model.py).
    const tweet = {
        tweet_id: '123',
        text: `${preview}\n\nThe saved continuation.`,
        links: [{url, expanded_url: 'https://example.com/story', display_url: 'example.com/story'}],
        display: {text_preview: preview, expandable: true, long_text: false, has_attachment: true},
    };
    const collapsed = app.formatText(tweet);
    assert.match(collapsed, /<\/a> for the original\. <button/);
    assert.doesNotMatch(collapsed, /continuation/);
    const detail = app.formatText(tweet, true);
    assert.match(detail, /<\/a> for the original\.\n\nThe saved continuation\.$/);
    assert.equal((detail.match(/<a /g) || []).length, 1);
    assert.doesNotMatch(detail, /Show more/);

    const sparse = app.formatText({tweet_id: '456', text: 'x'.repeat(279) + '🙂 and more', display: {text_preview: 'x'.repeat(279), long_text: true}});
    assert.match(sparse, /^x{279} <button/);
});

test('phone previews allow more lines for short posts without attachments', () => {
    const context = browserContext();
    const app = loadScripts(context, appScripts(), 'tweetApp')();
    app.isPhoneLayout = () => true;
    const plain = {tweet_id: '123', text: 'Short post'};
    assert.match(app.formatText(plain, false, false, true), /data-lines="15"/);
    assert.match(app.formatText({...plain, display: {has_attachment: true}}, false, false, true), /data-lines="9"/);
    assert.match(app.formatText({...plain, display: {expandable: true}}, false, false, true), /data-lines="9"/);
    assert.match(app.formatText({...plain, text: 'long '.repeat(80).trim(), display: {long_text: true}}, false, false, true), /data-lines="9"/);
});

run();
