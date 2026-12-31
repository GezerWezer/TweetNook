'use strict';

// Post details' History tab: how recorded checks and note versions become timelines, when
// they load, and that the dialog finds posts shown inside others. Layout needs a browser.

const assert = require('node:assert/strict');
const { appScripts } = require('./page_scripts.cjs');
const { browserContext, immediateComponent, loadScripts, mountTagDialog, test, run } = require('./web_harness.cjs');

function dialogWith(tweets) {
    const context = browserContext();
    const requests = [];
    context.fetch = url => new Promise(resolve => {
        requests.push({ url, answer: (body, ok = true) => resolve({ ok, status: ok ? 200 : 500, json: async () => body }) });
    });
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    app.tweets = tweets;
    return { context, app, dialog: mountTagDialog(context, app), requests };
}

const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const { postTimeline, noteTimeline } = loadScripts(browserContext(), appScripts(), '{ postTimeline, noteTimeline }');

const iso = date => date && date.toISOString().replace('.000Z', 'Z');
const timeline = (createdAt, events, lastChecked = null) => Array.from(
    postTimeline(createdAt, { events, status: { last_checked_at: lastChecked } }),
    stretch => ({
        state: stretch.state, reason: stretch.reason, from: iso(stretch.from), to: iso(stretch.to),
        rows: Array.from(stretch.rows, row => [row.text, row.source || '', iso(row.at)].join(' | ')),
    }),
);
const saved = (at, collection = 'likes') => ({ at, type: 'saved', via: 'archive', status: 'info', collection });
const thread = at => ({ at, type: 'thread_saved', via: 'login', status: 'available' });
const missing = (at, via = 'check', reason = 'unavailable_unknown') => ({ at, type: 'missing', via, status: 'unavailable', reason });
const back = at => ({ at, type: 'restored', via: 'check', status: 'available' });

test('a post that went missing has a stretch on X, then one missing, newest first', () => {
    assert.deepEqual(timeline('2026-11-20T17:36:00Z', [
        missing('2026-12-27T18:13:36Z', 'login', 'not_found'),
        missing('2026-12-14T09:40:33Z', 'login', 'not_found'),
        missing('2026-11-30T09:00:04Z'),
        thread('2026-11-21T09:33:49Z'),
        saved('2026-11-21T09:33:12Z'),
    ]), [{
        // The middle check found nothing new, so only the latest shows.
        state: 'missing', reason: 'not_found', from: '2026-11-30T09:00:04Z', to: '2026-12-27T18:13:36Z',
        rows: ['Last checked | Your login | 2026-12-27T18:13:36Z', 'Found missing | FxEmbed | 2026-11-30T09:00:04Z'],
    }, {
        state: 'on', reason: null, from: '2026-11-20T17:36:00Z', to: '2026-11-21T09:33:49Z',
        rows: ['Saved to likes, with its thread |  | 2026-11-21T09:33:12Z', 'Posted |  | 2026-11-20T17:36:00Z'],
    }]);
});

test('a check that found nothing new shows as the last check, from the status alone', () => {
    assert.deepEqual(timeline('2026-01-02T12:00:00Z', [saved('2026-02-01T12:00:00Z', 'tweets')], '2026-03-01T12:00:00Z'), [{
        state: 'on', reason: null, from: '2026-01-02T12:00:00Z', to: '2026-03-01T12:00:00Z',
        rows: ['Last checked | FxEmbed | 2026-03-01T12:00:00Z', 'Saved to your tweets |  | 2026-02-01T12:00:00Z', 'Posted |  | 2026-01-02T12:00:00Z'],
    }]);
});

test('earlier stretches drop the check that began them, since their dates say it', () => {
    const stretches = timeline('2026-01-01T12:00:00Z', [
        saved('2026-01-05T12:00:00Z'),
        missing('2026-02-01T12:00:00Z'), back('2026-03-01T12:00:00Z'),
        missing('2026-04-01T12:00:00Z'), back('2026-05-01T12:00:00Z'),
    ]);
    assert.deepEqual(stretches.map(({ state, from, rows }) => [state, from.slice(0, 10), rows.length]), [
        ['on', '2026-05-01', 1], ['missing', '2026-04-01', 0], ['on', '2026-03-01', 0], ['missing', '2026-02-01', 0], ['on', '2026-01-01', 2],
    ]);
    assert.equal(stretches[0].rows[0], 'Back on X | FxEmbed | 2026-05-01T12:00:00Z');
});

test('a known reason survives checks that cannot tell, and a different one starts a stretch', () => {
    const stretches = timeline('2026-01-01T12:00:00Z', [
        missing('2026-02-01T12:00:00Z'),
        missing('2026-02-02T12:00:00Z', 'check', 'suspended_account'),
        missing('2026-02-03T12:00:00Z'),
        missing('2026-02-04T12:00:00Z', 'check', 'account_missing'),
    ]);
    assert.deepEqual(stretches.map(({ state, reason, from, to }) => [state, reason, from.slice(5, 10), to.slice(5, 10)]), [
        ['missing', 'account_missing', '02-04', '02-04'],
        ['missing', 'suspended_account', '02-01', '02-03'],
        ['on', null, '01-01', '01-01'],
    ]);
});

test('a post nothing is known about has no history', () => {
    assert.deepEqual(timeline(null, []), []);
    assert.deepEqual(timeline(null, [{ at: '2026-02-01T12:00:00Z', type: 'note_changed', via: 'check', status: 'note' }]), []);
});

const version = (text, first_seen_at, removed_at = null) => ({ text, first_seen_at, removed_at, current: !removed_at });
const notes = versions => Array.from(noteTimeline(versions), ({ state, from, to, note }) => [state, note?.text ?? null, iso(from), iso(to)]);

test('a replaced note runs up to the current one with no time between', () => {
    assert.deepEqual(notes([
        version('first', '2026-05-15T12:00:00Z', '2026-10-24T12:00:00Z'),
        version('second', '2026-10-24T12:00:00Z'),
    ]), [
        ['note', 'second', '2026-10-24T12:00:00Z', null],
        ['earlier', 'first', '2026-05-15T12:00:00Z', '2026-10-24T12:00:00Z'],
    ]);
});

test('the time after a note was taken down shows as a time without one', () => {
    assert.deepEqual(notes([
        version('first', '2026-06-01T12:00:00Z', '2026-07-01T12:00:00Z'),
        version('second', '2026-09-01T12:00:00Z', '2026-09-20T12:00:00Z'),
    ]), [
        ['none', null, '2026-09-20T12:00:00Z', null],
        ['earlier', 'second', '2026-09-01T12:00:00Z', '2026-09-20T12:00:00Z'],
        ['none', null, '2026-07-01T12:00:00Z', '2026-09-01T12:00:00Z'],
        ['earlier', 'first', '2026-06-01T12:00:00Z', '2026-07-01T12:00:00Z'],
    ]);
    // The first ended while the second was already up.
    assert.deepEqual(notes([
        version('first', '2026-06-01T12:00:00Z', '2026-07-01T12:00:00Z'),
        version('second', '2026-06-20T12:00:00Z'),
    ]).map(([state]) => state), ['note', 'earlier']);
});

const post = (id, extra = {}) => ({ tweet_id: id, text: `post ${id}`, created_at: '2026-01-01T12:00:00Z', ...extra });
const history = (events = []) => ({ events, status: { state: 'available', last_checked_at: null } });

test('History loads as the popover opens, and again for the next post', async () => {
    const { app, dialog, requests } = dialogWith([post('1'), post('2')]);
    const urls = () => requests.map(request => request.url);
    app.openTagModal('1', null);
    assert.equal(dialog.postTab, 'details');
    assert.deepEqual(urls(), ['/api/v1/tweets/1/history', '/api/v1/tweets/1/notes']);
    assert.equal(dialog.postHistoryLoading, true);
    dialog.showPostTab('history');
    assert.equal(requests.length, 2, 'the tab waits for the load already going');

    // The first post's answer arrives after the dialog has moved to another.
    app.openTweetHistory('2');
    assert.equal(dialog.postTab, 'history');
    assert.deepEqual(urls().slice(2), ['/api/v1/tweets/2/history', '/api/v1/tweets/2/notes']);
    requests[0].answer(history([missing('2026-02-01T12:00:00Z')]));
    requests[1].answer({ versions: [] });
    await settle();
    assert.equal(dialog.postHistory, null);
    assert.equal(dialog.postHistoryLoading, true);

    requests[2].answer(history());
    requests[3].answer({ versions: [version('a note', '2026-01-02T12:00:00Z')] });
    await settle();
    assert.equal(dialog.postHistoryLoading, false);
    assert.match(dialog.postHistoryHtml(), /<h4>On X<\/h4>/);
    assert.match(dialog.postHistoryHtml(), /Community notes[\s\S]*<h4>Current note<\/h4>[\s\S]*a note/);
    dialog.showPostTab('details');
    dialog.showPostTab('history');
    assert.equal(requests.length, 4, 'coming back to the tab keeps what it loaded');

    app.openTagModal('1', null);
    assert.equal(dialog.postTab, 'details', 'the menu opens on Details whatever was shown last');
});

test('a failed load says so and can be tried again', async () => {
    const { app, dialog, requests } = dialogWith([post('1')]);
    app.openTweetHistory('1');
    requests[0].answer(null, false);
    requests[1].answer({ versions: [] });
    await settle();
    assert.equal(dialog.postHistoryLoading, false);
    assert.match(dialog.postHistoryError, /Couldn’t load/);
    dialog.showPostTab('details');
    assert.equal(requests.length, 2);
    dialog.showPostTab('history');
    assert.equal(dialog.postHistoryError, '');
    requests[2].answer(history());
    requests[3].answer({ versions: [] });
    await settle();
    assert.match(dialog.postHistoryHtml(), /Posted/);
    assert.doesNotMatch(dialog.postHistoryHtml(), /Community notes/);
});

test('stretches without rows add nothing, notes keep their links and are escaped', async () => {
    const { app, dialog, requests } = dialogWith([post('1')]);
    app.openTweetHistory('1');
    requests[0].answer(history([missing('2026-02-01T12:00:00Z'), back('2026-03-01T12:00:00Z'), missing('2026-03-20T12:00:00Z')]));
    requests[1].answer({ versions: [{
        ...version('<b>Wrong</b> see example.com/a', '2026-02-02T12:00:00Z'),
        entities: [{ fromIndex: 17, toIndex: 30, ref: { urlType: 'ExternalUrl', url: 'https://example.com/a' } }],
    }] });
    await settle();
    const markup = dialog.postHistoryHtml();
    assert.doesNotMatch(markup, />\s*0\s*</);
    assert.match(markup, /Went missing in these 19 days/);
    assert.match(markup, /&lt;b&gt;Wrong&lt;\/b&gt; see <a [^>]*href="https:\/\/example\.com\/a"/);
});

test('a note link shows the address behind its t.co redirect, once that is known', async () => {
    const { app, dialog, requests } = dialogWith([post('1')]);
    app.openTweetHistory('1');
    requests[0].answer(history([]));
    const link = (from, to, ref) => ({ fromIndex: from, toIndex: to, ref: { urlType: 'ExternalUrl', ...ref } });
    requests[1].answer({ versions: [{
        ...version('See example.org/fact-she… and other.org/page…', '2026-02-02T12:00:00Z'),
        entities: [
            link(4, 25, { url: 'https://t.co/a', expanded_url: 'https://www.example.org/fact-sheets/2026' }),
            link(30, 45, { url: 'https://t.co/b' }),
        ],
    }] });
    await settle();
    const markup = dialog.postHistoryHtml();
    assert.match(markup, /<a [^>]*href="https:\/\/www\.example\.org\/fact-sheets\/2026"[^>]*>example\.org\/fact-sheets\/2026<\/a>/);
    assert.match(markup, /<a [^>]*href="https:\/\/t\.co\/b"[^>]*>other\.org\/page…<\/a>/);
});

test('the arrow keys, Home and End move between the tabs', () => {
    const { app, dialog } = dialogWith([post('1')]);
    app.openTagModal('1', null);
    let prevented = 0;
    const press = key => { dialog.postTabKeydown({ key, preventDefault: () => prevented++ }); return dialog.postTab; };
    assert.deepEqual(['ArrowRight', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].map(press), ['history', 'details', 'history', 'details', 'history']);
    assert.equal(prevented, 5);
    press('a');
    assert.equal(prevented, 5, 'other keys keep their own use');
});

test('the dialog finds a post inside a quote or a repost, and new tags reach that copy', () => {
    const quoted = post('2', { text: 'inside a quote' });
    const reposted = post('4', { text: 'inside a repost' });
    const { app, dialog } = dialogWith([post('1', { quoted_tweet: quoted }), post('3', { retweeted_tweet: reposted })]);
    app.openTweetHistory('2');
    assert.equal(dialog.tagModalTweet().text, 'inside a quote');
    app.openTweetHistory('4');
    assert.equal(dialog.tagModalTweet().text, 'inside a repost');
    app.updateTweetTagData('2', { tags: ['Kept'], description: null });
    assert.deepEqual(Array.from(app.tweets[0].quoted_tweet.tags.tags), ['Kept']);
    assert.equal(app.tweets[0].tags, undefined, 'the quoting post keeps its own tags');
});

run();
