'use strict';

// Load more replies: adding what the server found after the replies on screen, what the
// button says about each outcome, and the pictures that follow.

const assert = require('node:assert/strict');
const { appScripts, pageHtml } = require('./page_scripts.cjs');
const {
    FakeElement,
    browserContext,
    decodeEntities,
    immediateComponent,
    loadScripts,
    run,
    test,
} = require('./web_harness.cjs');

const flush = () => new Promise(resolve => setImmediate(resolve));
const text = markup => decodeEntities(markup.replace(/<[^>]*>/g, '')).trim();
const reply = (id, { nested = 0, other = false, media } = {}) => ({
    tweet: { tweet_id: String(id), text: `reply ${id}`, author: { id: '7', username: 'ann' }, media },
    collapsed: other,
    descendants: Array.from({ length: nested }, (_, index) => ({
        tweet: { tweet_id: `${id}0${index}` }, depth: 2, parent_tweet_id: String(id),
    })),
});
const range = (from, count, options) => Array.from({ length: count }, (_, index) => reply(from + index, options));

// The app on a conversation, with a server whose answers the test gives one at a time.
function conversation(replies, { more = true } = {}) {
    const context = browserContext('/post/1');
    const requests = [];
    context.fetch = (url, options = {}) => new Promise((resolve, reject) => {
        requests.push({
            url,
            method: options.method || 'GET',
            answer: body => resolve({ ok: true, status: 200, json: async () => body }),
            refuse: (status, code) => resolve({ ok: false, status, json: async () => ({ detail: { code, message: '' } }) }),
            fail: () => reject(new TypeError('network')),
        });
    });
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    const data = { main: { tweet_id: '1' }, parents: [], replies, more_replies: more };
    app.threadData = data;
    const batches = () => ['regular', 'other'].map(section => Array.from(
        app.shownReplyBatches(data, app.threadOtherReplies, app.threadReplyBatches, section),
    ));
    const ids = names => names.flatMap(name => app.replyBatch(data, name).flatMap(({ posts }) => posts.map(({ tweet }) => tweet.tweet_id)));
    const label = () => text(app.renderLoadReplies(data));
    return { context, app, data, requests, batches, ids, label };
}

test('new replies follow the ones on screen without drawing those again', async () => {
    const { app, data, requests, batches, ids, label } = conversation(range(100, 35, { nested: 1 }));
    app.showMoreReplies();
    assert.equal(app.offersMoreReplies(data, app.threadReplyBatches), false, 'saved replies come first');
    app.showMoreReplies();
    assert.equal(app.offersMoreReplies(data, app.threadReplyBatches), true);
    assert.equal(label(), 'Load more replies');
    const [before] = batches();
    assert.deepEqual(before, ['regular:0:30', 'regular:30:60', 'regular:60:70']);

    const loading = app.loadMoreReplies(data);
    void app.loadMoreReplies(data);
    assert.equal(requests.length, 1, 'a second press while it loads asks for nothing');
    assert.deepEqual([requests[0].method, requests[0].url], ['POST', '/api/tweets/1/replies']);
    assert.equal(label(), 'Loading more replies');
    assert.equal(app.loadRepliesStatus(data), 'Loading more replies');
    requests[0].answer({ replies: range(200, 40), more: true });
    await loading;

    const [after] = batches();
    assert.deepEqual(after, [...before, 'regular:70:100', 'regular:100:110']);
    assert.deepEqual(ids(after).slice(70), range(200, 40).map(({ tweet }) => tweet.tweet_id));
    assert.equal(app.offersMoreReplies(data, app.threadReplyBatches), true);
    assert.equal(label(), 'Load more replies');
    assert.equal(app.loadRepliesStatus(data), '');

    // The last load's batch ends short, and the next one still starts its own.
    const again = app.loadMoreReplies(data);
    requests[1].answer({ replies: [reply(100), reply(300)], more: false });
    await again;
    assert.deepEqual(batches()[0], [...after, 'regular:110:111'], 'a reply on screen is not added twice');
    assert.equal(app.offersMoreReplies(data, app.threadReplyBatches), false, 'nothing is left to load');
});

test('each outcome says what happened and what pressing does', async () => {
    const { app, data, requests, label } = conversation(range(100, 2));
    const outcome = async settle => {
        const loading = app.loadMoreReplies(data);
        settle(requests.at(-1));
        await loading;
        return label();
    };

    assert.equal(await outcome(request => request.fail()), "Couldn't load replies. Try again");
    assert.equal(await outcome(request => request.refuse(502, 'upstream_error')), "Couldn't load replies. Try again");
    assert.equal(await outcome(request => request.refuse(503, 'archive_busy')), 'The archive is busy. Try again');
    assert.equal(await outcome(request => request.answer({ replies: [], more: true })), 'No new replies so far. Keep looking');
    assert.equal(await outcome(request => request.answer({ replies: [], more: false })), 'No more replies to load');
    assert.equal(app.offersMoreReplies(data, app.threadReplyBatches), true, 'the note stays on screen');
    assert.equal(app.loadRepliesStatus(data), 'No more replies to load');
    const asked = requests.length;
    await app.loadMoreReplies(data);
    assert.equal(requests.length, asked, 'the end is not a button');
});

test('a conversation the server offers nothing for has no button', () => {
    const { app, data } = conversation(range(100, 2), { more: false });
    assert.equal(app.offersMoreReplies(data, 1), false);
    assert.equal(app.offersMoreReplies(null, 1), false);
    assert.equal(app.offersMoreReplies({ main: { tweet_id: '1' }, partial: true, replies: [] }, 1), false);
    // With no saved replies it stands right under the post.
    assert.equal(app.offersMoreReplies({ main: { tweet_id: '1' }, replies: [], more_replies: true }, 1), true);
});

test('loading while other replies are open puts regular ones above them', async () => {
    const { app, data, requests, batches, ids } = conversation([...range(100, 3), ...range(500, 65, { other: true })]);
    assert.equal(app.hasOtherReplies(data, false, 1), true);
    app.showOtherReplies();
    assert.deepEqual(batches(), [['regular:0:3'], ['other:0:30']]);
    assert.equal(app.offersMoreReplies(data, app.threadReplyBatches), true);

    const loading = app.loadMoreReplies(data);
    requests[0].answer({ replies: [...range(200, 32), reply(900, { other: true })], more: true });
    await loading;

    // Two other batches waited to be scrolled to before, and as many posts of theirs still do.
    const [regular, other] = batches();
    assert.deepEqual(regular, ['regular:0:3', 'regular:3:33', 'regular:33:35']);
    assert.deepEqual(other, ['other:0:30', 'other:30:60']);
    app.showMoreReplies();
    app.showMoreReplies();
    assert.deepEqual(ids(batches()[1]), [...range(500, 65), reply(900)].map(({ tweet }) => tweet.tweet_id));
});

test('replies that all fold away bring back Show other replies', async () => {
    const { app, data, requests } = conversation(range(100, 3));
    assert.equal(app.hasOtherReplies(data, false, 1), false);
    const loading = app.loadMoreReplies(data);
    requests[0].answer({ replies: range(500, 4, { other: true }), more: false });
    await loading;
    assert.equal(app.hasOtherReplies(data, app.threadOtherReplies, app.threadReplyBatches), true);
    assert.equal(app.offersMoreReplies(data, app.threadReplyBatches), false);
});

test('replies that arrive after the reader left wait in their own conversation', async () => {
    const { app, data, requests } = conversation(range(100, 3));
    const loading = app.loadMoreReplies(data);
    app.threadData = { main: { tweet_id: '2' }, parents: [], replies: range(700, 100) };
    app.threadReplyBatches = 2;
    requests[0].answer({ replies: range(200, 5), more: true });
    await loading;
    assert.equal(app.threadReplyBatches, 2);
    assert.equal(data.replies.length, 8);
});

test('the split panel reveals its own batches', async () => {
    const { app, data, requests } = conversation(range(100, 3));
    app.panelThreadData = data;
    app.threadData = null;
    const loading = app.loadMoreReplies(data, true);
    requests[0].answer({ replies: range(200, 5), more: true });
    await loading;
    assert.deepEqual([app.panelReplyBatches, app.threadReplyBatches], [2, 1]);
});

test('pictures arrive post by post, each drawing only its own reply', async () => {
    const photo = saved => [{ media_key: '3_1', type: 'photo', width: 1200, height: 800, ...(saved ? { download: { path: '/api/v1/tweets/200/media/3_1' } } : {}) }];
    const { context, app, data, requests } = conversation(range(100, 1));
    const loading = app.loadMoreReplies(data);
    requests[0].answer({
        replies: [
            reply(200, { media: photo(false) }),
            reply(201, { media: photo(true) }),
            { ...reply(202), tweet: { ...reply(202).tweet, quoted_tweet: { tweet_id: '99', text: 'q', author: {}, media: photo(false) } } },
            reply(203, { media: photo(false) }),
        ],
        more: true,
    });
    await flush();

    // Only posts missing a file are asked for, two at a time and in order.
    const media = () => requests.slice(1).map(({ method, url }) => `${method} ${url}`);
    assert.deepEqual(media(), ['POST /api/tweets/200/media', 'POST /api/tweets/202/media']);

    const container = new FakeElement('div');
    app.renderThreadReplies(container, data, app.replyBatches(data, false).at(-1));
    context.document.querySelectorAll = selector => container.querySelectorAll(selector);
    const row = id => container.querySelector(`[data-reply-id="${id}"]`);
    const waits = id => Boolean(row(id).querySelector('[aria-label="Downloading media"]'));
    assert.deepEqual(['200', '201', '202', '203'].map(waits), [true, false, true, true]);
    const untouched = ['201', '202', '203'].map(row);

    requests[1].answer({ tweet: { ...data.replies[1].tweet, media: photo(true) } });
    await flush();
    assert.equal(waits('200'), false);
    assert.ok(row('200').querySelector('img[src="/api/v1/tweets/200/media/3_1"]'));
    assert.deepEqual(['201', '202', '203'].map(row), untouched);
    assert.equal(media().at(-1), 'POST /api/tweets/203/media');

    // A file that can't be had now says so, as it does before any sync.
    requests[3].refuse(500, 'internal_error');
    requests[2].answer({ tweet: data.replies[3].tweet });
    await loading;
    assert.equal(waits('203'), false);
    assert.match(row('203').textContent, /Media not downloaded/);
    assert.equal(waits('202'), false);
});

test('the page and the split panel both have the row of buttons', () => {
    const html = pageHtml();
    assert.ok(html.includes('@click="loadMoreReplies(threadData)"'));
    assert.ok(html.includes('@click="loadMoreReplies(panelThreadData, true)"'));
    assert.equal(html.split('class="tweet-border replies-end"').length - 1, 2);
});

run();
