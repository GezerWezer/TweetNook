'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'demo-synthetic.json'), 'utf8'));
const demoConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'config.json'), 'utf8'));
const source = fs.readFileSync(path.join(ROOT, 'demo', 'demo-api.js'), 'utf8');

const window = {
    TWEETNOOK_DEMO: false,
    document: {baseURI: 'https://example.test/tweetnook/'},
    location: {href: 'https://example.test/tweetnook/'},
    fetch: global.fetch,
};
const context = vm.createContext({
    window,
    URL,
    Request,
    Response,
    JSON,
    Math,
    Date,
    Promise,
    setTimeout,
    clearTimeout,
    TextEncoder,
    TextDecoder,
});
vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'jobs-replay.js'), 'utf8'), context, {filename: 'jobs-replay.js'});
vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'search-unicode.js'), 'utf8'), context, {filename: 'search-unicode.js'});
vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'search.js'), 'utf8'), context, {filename: 'search.js'});
vm.runInContext(source, context, {filename: 'demo-api.js'});

const api = window.TweetNookDemo;
const ids = {
    welcomeGuide: '202602150001',
    browseGuide: '202602150002',
    settingsGuide: '202602150003',
    ownerRoot: '202602140001',
    likedTextReply: '202602140002',
    ownerImageReply: '202602140003',
    quotedStandalone: '202602130004',
    gifReply: '202602130005',
    textQuote: '202602120007',
    gallery: '202602110010',
    fourImageGallery: '202602150004',
    likedVideoReply: '202602110011',
    gif: '202602100013',
    video: '202602090016',
    gifQuotesVideo: '202602080019',
    imageQuotesGif: '202602070022',
    textQuotesGallery: '202602060025',
    likedPlainReply: '202602060026',
    textQuotesGif: '202602050027',
    textQuotesVideo: '202602040029',
    textQuotesImage: '202602030031',
    imageQuotesText: '202602020033',
    gifQuotesText: '202602010035',
    videoQuotesText: '202601310037',
    secondOwnerText: '202601300039',
    textQuotesNestedMedia: '202601280043',
};

async function request(store, url, init) {
    const response = await store.handle(url, init);
    const body = await response.json();
    return {response, body};
}

async function resultIds(store, query, extra = '') {
    const params = new URLSearchParams({collection: 'all', sort: 'default', q: query});
    const {body} = await request(store, `https://example.test/api/v1/tweets?${params}${extra}`);
    return body.tweets.map(tweet => tweet.tweet_id);
}

async function main() {
    const publicFixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'data.json'), 'utf8'));
    const publicStore = api.createStore(publicFixture);
    const publicStats = (await request(publicStore, 'https://example.test/api/stats')).body;
    assert.equal(publicStats.summary.unique_posts, 366);
    assert.equal(publicStats.summary.owner_user_id, publicFixture.owner_user_id);
    assert.equal(publicStats.summary.profiles, publicFixture.authors.length);
    assert.ok(!publicFixture.tweets.some(tweet => tweet.author_id === '1818507989307080707'));
    assert.equal(publicStats.summary.media_rows, 122);
    assert.equal(publicStats.summary.articles, 1);
    assert.equal(publicStats.summary.missing_archive_tweets, 0);
    assert.equal(publicStats.health.threads_expanded, 18);
    assert.equal(publicStats.health.enrichment.resurrected, 0);
    assert.deepEqual(publicStats.collections.map(row => row.count), [3, 11, 1]);
    assert.deepEqual(publicStats.collections.map(row => row.raw_type), ['bookmark', 'like', 'tweet']);
    const measured = publicFixture.demo_metadata;
    assert.equal(publicStats.storage.total_bytes,
        measured.fixture_bytes + Object.values(measured.asset_bytes).reduce((sum, bytes) => sum + bytes, 0));
    assert.equal(publicStats.storage.segments.reduce((sum, segment) => sum + segment.bytes, 0), publicStats.storage.total_bytes);
    assert.equal(publicStats.storage.segments.reduce((sum, segment) => sum + (segment.group === 'media' ? segment.count : 0), 0), Object.keys(measured.asset_bytes).length);
    assert.equal(publicStats.storage.media_sizes_measured, true);
    const likedPosts = publicFixture.tweets.filter(tweet => tweet.collections.includes('like'));
    assert.equal(publicStats.tags.eligible_tweets, likedPosts.length);
    assert.equal(publicStats.tags.tagged_tweets, 11);
    assert.equal(publicStats.tags.coverage_pct, 100);
    // Status reports the newest save as the last sync, as an ISO time.
    const publicStatus = (await request(publicStore, 'https://example.test/api/v1/status')).body;
    const newestSave = publicFixture.tweets.map(tweet => tweet.synced_at).filter(Boolean).sort().at(-1);
    assert.equal(publicStatus.archive.last_synced_at, new Date(newestSave).toISOString().replace(/\.\d{3}Z$/, 'Z'));
    assert.equal(publicStatus.archive.state, 'ready');
    // The demo's posts are tagged and described; it has no text read from images.
    assert.ok(publicStatus.archive.empty_filters.includes('in:media'));
    for (const used of ['tag:', 'in:description']) assert.ok(!publicStatus.archive.empty_filters.includes(used), used);
    // Highlights over the 15 saved demo posts, counted by hand from demo/data.json.
    const insights = publicStats.insights;
    assert.equal(insights.activity.all.total, 15);
    assert.equal(insights.activity.all.by_year.reduce((sum, row) => sum + row.count, 0), 15);
    assert.equal(insights.activity.all.week_hours.reduce((sum, count) => sum + count, 0), 15);
    assert.equal(insights.post_mix.total, 15);
    assert.equal(insights.likes_on_x, 676714);
    assert.equal(insights.saved_twice, 0);
    // 366 posts, 15 of them saved: the rest are conversation context.
    assert.equal(publicStats.summary.context_posts, 351);
    // Six attachments sit on saved posts; the other demo media belongs to context.
    assert.equal(Object.values(insights.media_types).reduce((sum, count) => sum + count, 0), 6);
    assert.ok(insights.top_authors.every(author => author.author_id !== publicFixture.owner_user_id));
    assert.deepEqual([insights.top_authors[0].author_id, insights.top_authors[0].count], ['910000000000000002', 3]);
    assert.equal(publicStats.tags.total_tag_instances, likedPosts.reduce((sum, tweet) => sum + tweet.tags.length, 0));
    const directTags = new Map();
    for (const tweet of likedPosts) for (const tag of new Set(tweet.tags)) directTags.set(tag, (directTags.get(tag) || 0) + 1);
    assert.equal(publicStats.tags.unique_tags, directTags.size);
    assert.deepEqual(publicStats.tags.top_tags, [...directTags].map(([tag, count]) => ({tag, count}))
        .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).slice(0, 20));
    // Jobs playback uses representative recorded runs, separate from the browsing fixture.
    let publicReplayClock = 1000;
    const publicReplayStore = api.createStore(publicFixture, {now: () => publicReplayClock});
    await request(publicReplayStore, 'https://example.test/api/jobs/sync/run', {method: 'POST', body: '{}'});
    publicReplayClock += 42;
    const publicReplay = (await request(publicReplayStore, 'https://example.test/api/v1/status')).body.last_run;
    const publicStep = key => publicReplay.progress.steps.find(step => step.key === key);
    assert.equal(publicStep('sync:bookmarks:head').total, 20);
    assert.equal(publicStep('sync:likes:head').total, 20);
    assert.equal(publicStep('threads').total, 7);
    assert.equal(publicStep('articles').state, 'skipped');
    assert.equal(publicStep('tagging'), undefined);
    assert.equal(publicStep('media').metrics.downloaded, 30);
    const publicReplayLog = await (await publicReplayStore.handle('https://example.test/api/activity/runs/demo-archive-replay/log')).text();
    assert.match(publicReplayLog, /^DEMO REPLAY:/);
    assert.match(publicReplayLog, /6 expanded · 15,936 skipped · 1 failed/);
    assert.match(publicReplayLog, /representative sample runs at their recorded timing/);
    const publicFeed = await request(publicStore, 'https://example.test/api/v1/tweets?collection=all&limit=100');
    assert.equal(publicFeed.body.total, publicFixture.tweets.filter(tweet => tweet.collections.length).length);
    assert.ok(publicFeed.body.tweets.some(tweet => tweet.tweet_id === '2108702633980575995'));
    const savedReplies = await request(publicStore, 'https://example.test/api/v1/tweets?collection=bookmarks&limit=100');
    assert.equal(savedReplies.body.total, 3);
    assert.deepEqual(savedReplies.body.tweets.map(tweet => tweet.tweet_id).sort(),
        ['2097587669198934196', '2107978256003510696', '2108662185232679271']);
    assert.ok(!publicFixture.tweets.some(tweet => tweet.tweet_id === '2097889944408588708'));
    assert.ok(savedReplies.body.tweets.every(tweet => tweet.in_reply_to?.tweet_id));
    const yourPosts = await request(publicStore, 'https://example.test/api/v1/tweets?collection=tweets&limit=100');
    assert.equal(yourPosts.body.total, 1);
    assert.equal(yourPosts.body.tweets[0].author.display_name, 'You');
    assert.equal(yourPosts.body.tweets[0].author.id, publicFixture.owner_user_id);
    const guides = publicFixture.tweets.filter(tweet => tweet.tags.includes('guide tweet'));
    assert.equal(new Set(guides.map(tweet => tweet.author_id)).size, 1);
    assert.equal(publicStore.avatarUrl(guides[0].author_id), 'demo/media/avatars/default.svg');
    const newThread = await request(publicStore, 'https://example.test/api/v1/tweets/2108702633980575995/thread');
    assert.equal(newThread.body.main.author.username, 'BlSCUlTS');
    assert.equal(newThread.body.main.text, 'you just freed her of the curse');
    assert.equal(newThread.body.main.quoted_tweet.tweet_id, '2108567572597911816');
    assert.equal(newThread.body.main.quoted_tweet.media.length, 3);
    const qrThread = await request(publicStore, 'https://example.test/api/v1/tweets/2095945046193234399/thread');
    assert.equal(qrThread.body.main.author.username, 'CornDogs27USPS');
    assert.equal(qrThread.body.main.text, 'Don’t trust QR codes. They’re hiding something.');
    assert.equal(qrThread.body.main.media.length, 0);
    assert.equal(qrThread.body.main.note.text, 'this is true');
    assert.ok(publicFeed.body.tweets.some(tweet => tweet.tweet_id === '2095945046193234399'));
    const neuroscienceThread = await request(publicStore, 'https://example.test/api/v1/tweets/2097653960811094318/thread');
    assert.equal(neuroscienceThread.body.main.author.username, 'jbohnslav');
    assert.equal(neuroscienceThread.body.main.quoted_tweet.tweet_id, '2097527368919470162');
    assert.equal(neuroscienceThread.body.main.quoted_tweet.media[0].type, 'video');
    assert.ok(neuroscienceThread.body.main.quoted_tweet.media[0].thumbnail_url.endsWith('.webp'));
    assert.ok(publicFeed.body.tweets.some(tweet => tweet.tweet_id === '2097653960811094318'));
    assert.ok(!neuroscienceThread.body.replies.some(reply => reply.tweet.tweet_id === '2097683428334252331'));
    assert.ok(!publicFixture.tweets.some(tweet => tweet.tweet_id === '2097670044427706495'));
    const flyBrain = await request(publicStore, 'https://example.test/api/v1/tweets/2097527368919470162/thread');
    assert.ok(flyBrain.body.replies.length > 0, 'embedded quoted posts have their own expanded replies');
    assert.equal(flyBrain.body.main.collections.length, 0);
    assert.ok(flyBrain.body.replies.every(reply => reply.tweet.in_reply_to?.tweet_id === '2097527368919470162'));

    const practicalShotThread = await request(publicStore, 'https://example.test/api/v1/tweets/2074192621291856126/thread');
    assert.equal(practicalShotThread.body.main.author.username, 'YourAvgBellman');
    assert.equal(practicalShotThread.body.main.quoted_tweet.tweet_id, '2073881116818510069');
    assert.equal(practicalShotThread.body.main.quoted_tweet.media[0].type, 'animated_gif');
    assert.equal(practicalShotThread.body.main.quoted_tweet.quoted_tweet.tweet_id, '2073859461853192678');
    const deepQuote = await request(publicStore, 'https://example.test/api/v1/tweets/2073859461853192678/thread');
    assert.equal(deepQuote.body.main.quoted_tweet.tweet_id, '2073758292766064870');
    assert.equal(deepQuote.body.main.quoted_tweet.media[0].type, 'animated_gif');
    assert.ok(practicalShotThread.body.main.quoted_tweet.media[0].thumbnail_url.endsWith('.webp'));
    assert.ok(publicFeed.body.tweets.some(tweet => tweet.tweet_id === '2074192621291856126'));
    const klarnaThread = await request(publicStore, 'https://example.test/api/v1/tweets/2090954221445149180/thread');
    assert.equal(klarnaThread.body.main.author.username, 'slothy_420');
    assert.equal(klarnaThread.body.main.media[0].type, 'photo');
    assert.equal(klarnaThread.body.main.quoted_tweet.tweet_id, '2089485925503881494');
    assert.equal(klarnaThread.body.main.quoted_tweet.media[0].type, 'photo');
    const runeThread = await request(publicStore, 'https://example.test/api/v1/tweets/2087274031749927040/thread');
    assert.equal(runeThread.body.main.author.username, 'Zasorimm');
    assert.equal(runeThread.body.main.media[0].type, 'photo');
    assert.equal(runeThread.body.main.quoted_tweet.tweet_id, '2087170761823781046');
    assert.equal(runeThread.body.main.quoted_tweet.media.length, 0);
    assert.ok(publicFeed.body.tweets.some(tweet => tweet.tweet_id === '2090954221445149180'));
    assert.ok(publicFeed.body.tweets.some(tweet => tweet.tweet_id === '2087274031749927040'));
    const electronics = await request(publicStore, 'https://example.test/api/v1/tweets/2012988611570933773/thread');
    assert.equal(electronics.body.main.author.username, 'i2cjak');
    assert.equal(electronics.body.main.article.title, "i2cjak's authoritative guide to learning electronics");
    assert.equal(electronics.body.main.article.status, 'body_present');
    assert.equal(electronics.body.main.article.content_state.blocks.length, 110);
    assert.equal(electronics.body.main.article.media.length, 20);
    assert.equal(electronics.body.main.media.length, 0);
    assert.equal(electronics.body.replies.length, 20);
    assert.ok(publicFeed.body.tweets.some(tweet => tweet.tweet_id === '2012988611570933773'));
    const realThread = await request(publicStore, 'https://example.test/api/v1/tweets/1794948623257440377/thread');
    assert.equal(realThread.body.main.author.username, 'aleksliving');
    assert.equal(realThread.body.main.media.length, 3);
    assert.equal(realThread.body.replies.length, 23);
    assert.equal(realThread.body.main.author.description, 'whimsy maxxing');
    const [realAuthor] = (await request(publicStore, 'https://example.test/api/v1/authors?username=aleksliving')).body.authors;
    const realProfile = await request(publicStore, `https://example.test/api/v1/authors/${realAuthor.id}`);
    assert.equal(realProfile.body.username, 'aleksliving');
    assert.equal(realProfile.body.snapshots[0].description, 'whimsy maxxing');
    assert.notEqual(realProfile.body.snapshots[0].fetched_at, publicFixture.generated_at);
    const historyAuthor = publicFixture.authors.find(author => author.profile_snapshots?.length > 1);
    assert.ok(historyAuthor, 'real captured profile history is published');
    const history = await request(publicStore, `https://example.test/api/v1/authors/${historyAuthor.id}`);
    // The fixture saves one verified flag per author; every snapshot shows its badge.
    assert.deepEqual(history.body.snapshots, historyAuthor.profile_snapshots.map(snapshot => ({
        ...snapshot, verified_type: historyAuthor.verified ? 'blue' : null,
    })));
    const guide = await request(publicStore, `https://example.test/api/v1/tweets/${ids.welcomeGuide}/thread`);
    assert.equal(guide.body.main.text, publicFixture.tweets[0].text);
    assert.deepEqual(guide.body.replies, []);

    const store = api.createStore(fixture);

    const allTweets = await request(
        store,
        'https://example.test/api/v1/tweets?collection=all&sort=default&limit=100',
    );
    assert.equal(allTweets.body.total, 35);
    assert.equal(allTweets.body.next_cursor, null);
    assert.ok(allTweets.body.tweets.every(tweet => tweet.collections.length > 0));
    const articleRows = await request(store, 'https://example.test/api/v1/tweets?collection=all&q=has:article&limit=100');
    assert.equal(articleRows.body.total, 3);
    const article = await request(store, 'https://example.test/api/v1/tweets/202602160001/thread');
    assert.equal(article.body.main.article.content_state.blocks[0].type, 'unstyled');
    assert.equal(article.body.main.media.length, 0);
    const articleQuote = await request(store, 'https://example.test/api/v1/tweets/202602160003/thread');
    assert.equal(articleQuote.body.main.media[0].type, 'video');
    assert.equal(articleQuote.body.main.quoted_tweet.article.title, article.body.main.article.title);
    assert.equal(articleQuote.body.main.quoted_tweet.media.length, 0);
    const nestedArticle = await request(store, 'https://example.test/api/v1/tweets/202602160007/thread');
    assert.equal(nestedArticle.body.main.quoted_tweet.quoted_tweet.article.status, 'body_present');
    const previewArticle = await request(store, 'https://example.test/api/v1/tweets/202602160005/thread');
    assert.equal(previewArticle.body.main.article.content_text, null);
    assert.equal(previewArticle.body.main.article.status, 'preview_only');
    const mixedSearch = await request(store, 'https://example.test/api/v1/tweets?collection=all&q=gif%20is:reply');
    const mixedCount = await request(store, 'https://example.test/api/v1/tweets/count?collection=all&q=gif%20is:reply');
    assert.deepEqual(mixedSearch.body.highlight_terms, ['gif']);
    assert.equal(mixedSearch.body.total, null);
    assert.equal(mixedCount.body.total, mixedSearch.body.tweets.length);
    assert.equal(
        allTweets.body.tweets.some(tweet => tweet.tweet_id === '202602050028'),
        false,
    );

    assert.deepEqual(await resultIds(store, '"something I tweeted"'), [ids.ownerRoot]);
    assert.deepEqual(await resultIds(store, 'tag:anything'), []);
    const fishDescriptions = await resultIds(store, 'Board fish in:description');
    assert.deepEqual(fishDescriptions, [ids.gifQuotesVideo, ids.textQuotesNestedMedia]);
    assert.deepEqual(await resultIds(store, 'fis* in:description'), fishDescriptions);
    // Its own description has the fish and the quoted tweet's has the cat.
    assert.deepEqual(await resultIds(store, 'fish cat in:description'), [ids.gifQuotesVideo]);
    assert.deepEqual(await resultIds(store, '"fish cat" in:description'), []);
    assert.equal((await resultIds(store, '-fish in:description')).includes(ids.gifQuotesVideo), false);
    assert.deepEqual(await resultIds(store, '#anything'), []);
    assert.deepEqual(await resultIds(store, 'has:links'), []);

    assert.ok((await resultIds(store, 'has:note')).includes(ids.quotedStandalone));
    const filterFixture = JSON.parse(JSON.stringify(fixture));
    const filterPost = id => filterFixture.tweets.find(tweet => tweet.tweet_id === id);
    filterPost(ids.quotedStandalone).community_note = null;
    filterPost(ids.quotedStandalone).note_history = true;
    filterPost(ids.ownerRoot).uncaptured = true;
    const filterStore = api.createStore(filterFixture);
    const pastNotes = await resultIds(filterStore, 'has:note');
    assert.ok(pastNotes.includes(ids.quotedStandalone));
    const quotingPost = filterFixture.tweets.find(tweet => tweet.quoted_tweet_id === ids.quotedStandalone && tweet.collections.length);
    assert.ok(quotingPost);
    assert.ok(pastNotes.includes(quotingPost.tweet_id));
    assert.ok(!(await resultIds(filterStore, '-has:note')).includes(quotingPost.tweet_id));
    assert.ok(!(await resultIds(filterStore, '')).includes(ids.ownerRoot));
    assert.deepEqual(await resultIds(filterStore, 'is:uncaptured'), [ids.ownerRoot]);
    assert.ok((await resultIds(filterStore, 'is:uncaptured OR has:note')).includes(ids.ownerRoot));
    assert.ok(!(await resultIds(filterStore, '-is:uncaptured')).includes(ids.ownerRoot));
    const uncapturedCount = await request(filterStore, 'https://example.test/api/v1/tweets/count?q=is:uncaptured');
    assert.equal(uncapturedCount.body.total, 1);

    const userOneTweets = await resultIds(store, 'from:demo_user1');
    assert.equal(userOneTweets.length, 4);
    assert.ok(userOneTweets.includes(ids.welcomeGuide));
    assert.ok(userOneTweets.includes(ids.likedTextReply));
    assert.ok(userOneTweets.includes(ids.textQuote));
    assert.ok(userOneTweets.includes(ids.textQuotesImage));

    const images = await resultIds(store, 'has:image');
    assert.ok(images.includes(ids.ownerImageReply));
    assert.ok(images.includes(ids.gallery));
    assert.ok(images.includes(ids.fourImageGallery));
    assert.ok(images.includes(ids.imageQuotesGif));
    assert.ok(images.includes(ids.imageQuotesText));

    const videos = await resultIds(store, 'has:video');
    assert.ok(videos.includes(ids.gif));
    assert.ok(videos.includes(ids.video));
    assert.ok(videos.includes(ids.gifQuotesVideo));
    assert.ok(videos.includes(ids.gifQuotesText));
    assert.ok(videos.includes(ids.videoQuotesText));

    const replies = await resultIds(store, 'is:reply');
    assert.deepEqual(replies, [
        ids.ownerImageReply,
        ids.likedTextReply,
        ids.likedVideoReply,
        ids.likedPlainReply,
    ]);
    const quoteTweets = await resultIds(store, 'is:quote');
    assert.equal(quoteTweets.length, 18);
    assert.ok(quoteTweets.includes(ids.textQuotesGallery));
    assert.ok(quoteTweets.includes(ids.textQuotesGif));
    assert.ok(quoteTweets.includes(ids.textQuotesVideo));
    assert.ok(quoteTweets.includes(ids.textQuotesImage));
    assert.ok(quoteTweets.includes(ids.imageQuotesText));
    assert.ok(quoteTweets.includes(ids.gifQuotesText));
    assert.ok(quoteTweets.includes(ids.videoQuotesText));
    // A quote's own quote attaches one level deeper, with its media; no further.
    const nestedQuote = allTweets.body.tweets.find(tweet => tweet.tweet_id === '202602130101').quoted_tweet;
    assert.equal(nestedQuote.tweet_id, '202602050027');
    assert.equal(nestedQuote.quoted_tweet.tweet_id, '202602100013');
    assert.deepEqual(nestedQuote.quoted_tweet.media.map(media => media.type), ['animated_gif']);
    assert.equal(nestedQuote.quoted_tweet.quoted_tweet, null);
    assert.deepEqual(await resultIds(store, 'is:thread'), []);
    assert.deepEqual(
        await resultIds(store, 'min_faves:100'),
        [
            ids.welcomeGuide,
            ids.browseGuide,
            ids.gallery,
            ids.video,
            ids.gifQuotesVideo,
            ids.imageQuotesGif,
            ids.textQuotesVideo,
            ids.imageQuotesText,
            ids.gifQuotesText,
            ids.videoQuotesText,
            ids.textQuotesNestedMedia,
        ],
    );

    const likes = await request(store, 'https://example.test/api/v1/tweets?collection=likes&sort=liked_latest&limit=6');
    assert.equal(likes.body.total, 18);
    assert.deepEqual(
        likes.body.tweets.map(tweet => tweet.tweet_id),
        [
            ids.welcomeGuide,
            ids.browseGuide,
            ids.settingsGuide,
            ids.gallery,
            ids.video,
            ids.fourImageGallery,
        ],
    );
    assert.ok(likes.body.next_cursor);

    const conversation = await request(store, `https://example.test/api/v1/tweets/${ids.ownerRoot}/thread`);
    assert.equal(conversation.body.main.tweet_id, ids.ownerRoot);
    assert.deepEqual(conversation.body.replies.map(reply => reply.tweet.tweet_id), [ids.likedTextReply]);
    assert.deepEqual(
        conversation.body.replies[0].descendants.map(nested => [nested.tweet.tweet_id, nested.depth, nested.parent_tweet_id]),
        [[ids.ownerImageReply, 2, ids.likedTextReply]],
    );

    const nestedReply = await request(store, `https://example.test/api/v1/tweets/${ids.ownerImageReply}/thread`);
    assert.deepEqual(
        nestedReply.body.parents.map(tweet => tweet.tweet_id),
        [ids.ownerRoot, ids.likedTextReply],
    );

    const notedTweet = await request(store, `https://example.test/api/v1/tweets/${ids.quotedStandalone}/thread`);
    assert.deepEqual(notedTweet.body.main.note, {
        text: 'community notes work too!',
        links: [],
        proposed: false,
    });
    // Copy raw data reads the payload the demo would have saved, note included.
    const notedRaw = await request(store, `https://example.test/api/tweets/${ids.quotedStandalone}/raw`);
    assert.equal(notedRaw.body.raw_json.birdwatch_pivot.subtitle.text, 'community notes work too!');
    assert.equal(notedRaw.body.raw_json.rest_id, ids.quotedStandalone);
    assert.equal((await store.handle('https://example.test/api/tweets/1/raw')).status, 404);

    const videoNote = await request(store, `https://example.test/api/v1/tweets/${ids.video}/thread`);
    assert.equal(videoNote.body.main.note, null);

    const rootTweets = fixture.tweets.filter(tweet => tweet.reply_to_id === null);
    assert.equal(rootTweets.length, 31);
    for (const [index, root] of rootTweets.entries()) {
        const detail = await request(store, `https://example.test/api/v1/tweets/${root.tweet_id}/thread`);
        assert.ok(detail.body.replies.length >= 1);
        const opReplies = detail.body.replies.flatMap(reply => reply.descendants.map(nested => nested.tweet));
        if (index < 8) {
            assert.equal(opReplies.length, 1);
            assert.equal(opReplies[0].author.id, root.author_id);
        } else {
            assert.deepEqual(opReplies, []);
        }
    }

    const likedTweets = fixture.tweets.filter(tweet => tweet.collections.includes('like'));
    assert.equal(likedTweets.length, 18);
    for (const likedTweet of likedTweets) {
        const detail = await request(store, `https://example.test/api/v1/tweets/${likedTweet.tweet_id}/thread`);
        assert.ok(detail.body.replies.some(({tweet: child}) => (
            child.text === 'This is a text-only reply that also quotes another tweet.'
            && child.quoted_tweet
            && child.media.length === 0
        )));
        assert.ok(detail.body.replies.some(({tweet: child}) => (
            child.text === 'This is a plain-text reply without media or a quote tweet.'
            && !child.quoted_tweet
            && child.media.length === 0
        )));
    }

    const quotes = await request(store, `https://example.test/api/v1/tweets/${ids.quotedStandalone}/quotes`);
    assert.deepEqual(
        quotes.body.tweets.map(tweet => tweet.tweet_id),
        [ids.textQuote, ids.imageQuotesText, ids.videoQuotesText],
    );
    assert.equal(quotes.body.total, 3);
    assert.equal(quotes.body.next_cursor, null);
    // Smaller pages continue by cursor, with the count on the first page only.
    const firstQuote = await request(store, `https://example.test/api/v1/tweets/${ids.quotedStandalone}/quotes?limit=2`);
    const restQuotes = await request(
        store,
        `https://example.test/api/v1/tweets/${ids.quotedStandalone}/quotes?limit=2&cursor=${firstQuote.body.next_cursor}`,
    );
    assert.deepEqual(firstQuote.body.tweets.map(tweet => tweet.tweet_id), [ids.textQuote, ids.imageQuotesText]);
    assert.ok(firstQuote.body.next_cursor);
    assert.equal(firstQuote.body.total, 3);
    assert.deepEqual(restQuotes.body.tweets.map(tweet => tweet.tweet_id), [ids.videoQuotesText]);
    assert.deepEqual([restQuotes.body.total, restQuotes.body.next_cursor], [null, null]);
    const videoQuotes = await request(store, `https://example.test/api/v1/tweets/${ids.video}/quotes`);
    assert.deepEqual(
        videoQuotes.body.tweets.map(tweet => tweet.tweet_id),
        [ids.gifQuotesVideo, ids.textQuotesVideo],
    );

    const authors = await request(store, 'https://example.test/api/v1/authors?q=user');
    assert.deepEqual(
        authors.body.authors.map(author => author.username),
        ['demo_user1', 'demo_user2', 'demo_user3', 'demo_user4', 'demo_user5', 'demo_user6'],
    );
    const owner = await request(store, 'https://example.test/api/v1/authors?q=you');
    assert.deepEqual(owner.body.authors.map(author => author.username), ['demo_you']);
    const byHandle = await request(store, 'https://example.test/api/v1/authors?username=@Demo_User1');
    assert.deepEqual(byHandle.body.authors.map(author => author.id), ['910000000000000002']);
    const limited = await request(store, 'https://example.test/api/v1/authors?q=user&limit=2');
    assert.deepEqual(limited.body.authors.map(author => author.username), ['demo_user1', 'demo_user2']);
    const profile = await request(store, 'https://example.test/api/v1/authors/910000000000000002');
    assert.equal(profile.body.id, '910000000000000002');
    assert.deepEqual(
        profile.body.snapshots.map(snapshot => [snapshot.username, snapshot.followers_count]),
        [['demo_user1', 842]],
    );
    const missingProfile = await request(store, 'https://example.test/api/v1/authors/0');
    assert.equal(missingProfile.response.status, 404);
    const initialTags = await request(store, 'https://example.test/api/v1/tags?q=guide');
    assert.deepEqual(initialTags.body.tags, [{tag: 'guide tweet', count: 3}]);

    await request(store, `https://example.test/api/v1/tweets/${ids.ownerRoot}/tags`, {
        method: 'PUT',
        body: JSON.stringify({tags: ['REM (Deadlock)', 'REM (Sleep)', '100%_literal [tag]']}),
    });
    for (const query of ['rem D', ' D\tREM ', 'em dead']) {
        const matches = await request(store, `https://example.test/api/v1/tags?q=${encodeURIComponent(query)}`);
        assert.deepEqual(matches.body.tags, [{tag: 'REM (Deadlock)', count: 1}]);
    }
    const literalTags = await request(store, `https://example.test/api/v1/tags?q=${encodeURIComponent('%_ [')}`);
    assert.deepEqual(literalTags.body.tags, [{tag: '100%_literal [tag]', count: 1}]);
    const absentTags = await request(store, 'https://example.test/api/v1/tags?q=rem%20absent');
    assert.deepEqual(absentTags.body.tags, []);

    const savedTags = await request(store, `https://example.test/api/v1/tweets/${ids.ownerRoot}/tags`, {
        method: 'PUT',
        body: JSON.stringify({tags: ['example', 'fresh'], description: 'Changed for this session.'}),
    });
    assert.deepEqual(savedTags.body, {
        tags: {tags: ['example', 'fresh'], description: 'Changed for this session.'},
    });
    const changedTags = await request(store, 'https://example.test/api/v1/tags?limit=1000');
    assert.equal(changedTags.body.tags.find(tag => tag.tag === 'example').count, 1);
    assert.equal(changedTags.body.next_cursor, null);
    // Tags page by cursor, like every list.
    const firstTag = await request(store, 'https://example.test/api/v1/tags?limit=1');
    const secondTag = await request(store, `https://example.test/api/v1/tags?limit=1&cursor=${firstTag.body.next_cursor}`);
    assert.deepEqual(firstTag.body.tags, changedTags.body.tags.slice(0, 1));
    assert.ok(firstTag.body.next_cursor);
    assert.deepEqual(secondTag.body.tags, changedTags.body.tags.slice(1, 2));
    const merged = await request(store, 'https://example.test/api/tags/merge', {
        method: 'POST',
        body: JSON.stringify({primary_tag: 'example', merge_tags: ['fresh']}),
    });
    assert.deepEqual(merged.body, {tag: 'example', count: 1});
    assert.equal((await request(store, 'https://example.test/api/v1/tags?limit=1000')).body.tags.some(tag => tag.tag === 'fresh'), false);
    const deleted = await store.handle('https://example.test/api/tags/example', {method: 'DELETE'});
    assert.equal(deleted.status, 204);
    assert.equal((await request(store, 'https://example.test/api/v1/tags?limit=1000')).body.tags.some(tag => tag.tag === 'example'), false);

    const hideUrl = `https://example.test/api/v1/tweets/${ids.ownerRoot}/hidden`;
    assert.deepEqual((await request(store, hideUrl, {method: 'PUT'})).body, {hidden: true});
    assert.equal((await resultIds(store, '')).includes(ids.ownerRoot), false);
    assert.deepEqual(await resultIds(store, 'is:hidden'), [ids.ownerRoot]);
    assert.equal((await resultIds(store, '-is:hidden')).includes(ids.ownerRoot), false);
    assert.equal(
        (await request(store, `https://example.test/api/v1/tweets/${ids.ownerRoot}/thread`)).body.main.hidden,
        true,
    );
    await request(store, hideUrl, {method: 'DELETE'});
    assert.equal((await resultIds(store, '')).includes(ids.ownerRoot), true);
    assert.deepEqual(await resultIds(store, 'is:hidden'), []);

    const freshStore = api.createStore(fixture);
    assert.deepEqual(
        (await request(freshStore, 'https://example.test/api/v1/tags?q=guide')).body.tags,
        [{tag: 'guide tweet', count: 3}],
    );
    const initialStats = await request(freshStore, 'https://example.test/api/stats');
    assert.equal(initialStats.body.summary.unique_posts, 99);
    assert.equal(initialStats.body.summary.articles, 3);
    assert.equal(initialStats.body.summary.missing_archive_tweets, 0);
    assert.deepEqual(initialStats.body.health.enrichment.unavailable.reasons, []);
    assert.equal(initialStats.body.health.enrichment.resurrected, 0);
    assert.equal(initialStats.body.storage.media_sizes_measured, false);
    const likedFixture = fixture.tweets.filter(tweet => tweet.collections.includes('like'));
    assert.equal(initialStats.body.tags.eligible_tweets, likedFixture.length);
    assert.equal(initialStats.body.tags.tagged_tweets, likedFixture.length);
    assert.equal(initialStats.body.tags.coverage_pct, 100);
    assert.equal(initialStats.body.tags.scope, 'Liked demo posts');
    assert.equal((await freshStore.handle(`https://example.test/api/v1/tweets/${ids.ownerRoot}/tags`, {method: 'DELETE'})).status, 204);
    assert.equal(freshStore.hydrate(ids.ownerRoot).tags, null);

    const stats = await request(freshStore, 'https://example.test/api/stats');
    assert.equal(stats.body.summary.unique_posts, 99);
    assert.equal(stats.body.health.enrichment.incomplete, 0);
    assert.equal(stats.body.tags.tagged_tweets, likedFixture.length);
    assert.equal(stats.body.tags.coverage_pct, 100);

    // Automated tagging is hidden where its package isn't installed, as here.
    const tagging = await request(freshStore, 'https://example.test/api/automated-tagging');
    assert.equal(tagging.body.installed, false);
    assert.equal(tagging.body.values.enabled, false);

    const startedAt = 1_000_000;
    let clock = startedAt;
    const activityStore = api.createStore(fixture, {now: () => clock, config: demoConfig, seedLastActivity: true});
    const status = () => request(activityStore, 'https://example.test/api/v1/status');
    const jobs = () => request(activityStore, 'https://example.test/api/jobs');
    const startJob = key => request(activityStore, `https://example.test/api/jobs/${key}/run`, {method: 'POST', body: JSON.stringify({options: {}})});
    // Runs come in the API's shape: ISO times to the millisecond, steps under progress.
    const steps = run => run.progress.steps;
    const seconds = iso => Date.parse(iso) / 1000;
    const elapsed = run => seconds(run.finished_at ?? run.updated_at) - seconds(run.started_at);
    const closeMs = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.0011, `${actual} != ${expected}`);
    const seeded = (await status()).body;
    assert.equal(seeded.run, null);
    assert.equal(seeded.last_run.state, 'succeeded');
    closeMs(elapsed(seeded.last_run), 41.11);
    const initialJobs = (await jobs()).body;
    assert.equal(initialJobs.jobs.length, demoConfig.jobs.length);
    assert.ok(!initialJobs.jobs.some(job => job.key === 'tagging'));
    for (const job of initialJobs.jobs) {
        const spec = demoConfig.jobs.find(item => item.key === job.key);
        assert.deepEqual(job.options, spec.options);
        assert.deepEqual(job.defaults, spec.defaults);
        assert.equal(job.command, spec.command);
    }
    assert.equal(initialJobs.jobs.find(job => job.key === 'threads').available, false);
    assert.match(initialJobs.jobs.find(job => job.key === 'threads').unavailable_reason, /Demo replay/);
    assert.equal((await startJob('threads')).response.status, 409);
    assert.equal((await startJob('missing')).response.status, 404);
    assert.equal((await startJob('tagging')).response.status, 404);
    assert.equal((await request(activityStore, 'https://example.test/api/jobs/sync/run', {method: 'POST', body: JSON.stringify({options: {limit: 1}})})).response.status, 422);
    assert.equal((await startJob('sync')).response.status, 202);
    assert.equal((await startJob('sync')).response.status, 409);
    const expectedKeys = ['preflight:bookmarks,likes', 'sync:bookmarks:head', 'sync:likes:head', 'threads', 'articles', 'media', 'urls'];
    const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
    for (const [offset, key, began] of [[0, expectedKeys[0], 0], [1, expectedKeys[1], 0.62], [2, 'threads', 1.925], [37, 'media', 29.99]]) {
        clock = startedAt + offset;
        const current = (await status()).body.run;
        assert.equal(current.progress.active_step, key);
        assert.deepEqual(steps(current).map(step => step.key), expectedKeys);
        closeMs(elapsed(current), offset);
        assert.equal((await jobs()).body.jobs.find(job => job.key === 'sync').state, 'running');
        const step = steps(current).find(step => step.state === 'active');
        close(step.elapsed_seconds, offset - began);
        if (offset === 2) assert.match(step.activity, /Loading archived/);
        if (offset === 37) {
            // Items land one at a time between readings of 14 at 36.82 s and 18 at 37.03 s.
            assert.equal(step.completed, 17);
            // The 17th item lands a quarter of the way from 36.82 s to 37.03 s.
            closeMs(seconds(step.progress_at) - startedAt, 36.82 + 0.21 * 3 / 4);
            assert.ok(step.rate > 0 && step.eta_seconds > 0);
            assert.equal((await jobs()).body.jobs.find(job => job.key === 'media').state, 'in_sync');
        }
    }
    // The thread total stays unknown until candidate selection ends at 8.08 s.
    clock = startedAt + 8;
    assert.equal(steps((await status()).body.run)[3].total, 0);
    clock = startedAt + 8.5;
    assert.equal(steps((await status()).body.run)[3].total, 7);
    clock = startedAt + 42;
    const completed = (await status()).body.last_run;
    assert.equal(completed.state, 'succeeded');
    closeMs(elapsed(completed), 41.11);
    [0.61, 0.75, 0.53, 27.965, 0.1, 8.03, 2.98].forEach((stepSeconds, index) => close(steps(completed)[index].elapsed_seconds, stepSeconds));
    assert.deepEqual(steps(completed).find(step => step.key === 'threads').metrics, {expanded: 6, already_known: 15936, failed: 1});
    const mediaMetrics = steps(completed).find(step => step.key === 'media').metrics;
    assert.deepEqual([mediaMetrics.downloaded, mediaMetrics.failed, mediaMetrics.avatars], [30, 3, 2]);
    assert.equal((mediaMetrics.downloaded_bytes / 1048576).toFixed(1), '21.4');
    assert.deepEqual(completed.progress.issues.map(issue => [issue.step, issue.count]), [['threads', 1], ['media', 3]]);
    assert.deepEqual(steps(completed).filter(step => step.state === 'skipped').map(step => step.key), ['articles']);
    assert.ok(!steps(completed).some(step => step.key === 'tagging'));
    assert.equal(completed.summary, '4 new likes · 6 threads expanded · 32 items downloaded · 3 link previews updated');
    assert.equal((await jobs()).body.jobs.find(job => job.key === 'sync').last_run.run_id, completed.run_id);

    // Check runs one FxTwitter pass over saved and unavailable tweets, then X login lookups.
    const checkStart = clock;
    assert.equal((await startJob('check')).response.status, 202);
    for (const offset of [0, 0.1, 0.3, 1, 3, 5, 10, 11.4, 11.5, 12, 14, 14.8]) {
        clock = checkStart + offset;
        const current = (await status()).body.run;
        assert.equal(current.job, 'check');
        assert.equal(current.progress.active_step, offset < 0.29 ? 'check:prepare' : offset < 11.43 ? 'check:saves' : 'resurrection');
        const step = steps(current).find(step => step.state === 'active');
        assert.ok(step.completed <= step.total || step.total === 0);
        if (step.key === 'check:saves') assert.equal(Object.values(step.metrics).reduce((sum, n) => sum + n, 0), step.completed);
        if (step.rate) assert.ok(Math.abs(step.eta_seconds - (step.total - step.completed) / step.rate) < 1e-8);
    }
    clock = checkStart + 10.001;
    assert.equal(steps((await status()).body.run)[1].completed, 100);
    // Results land one at a time: sampled every 10 ms, the count never moves by more than one.
    let previous = 0;
    for (let offset = 0.3; offset < 11.43; offset += 0.01) {
        clock = checkStart + offset;
        const count = steps((await status()).body.run)[1].completed;
        assert.ok(count - previous <= 1 && count >= previous, `${previous} -> ${count} at ${offset}`);
        previous = count;
    }
    clock = checkStart + 15;
    const checked = (await status()).body.last_run;
    closeMs(elapsed(checked), 14.9);
    assert.deepEqual(steps(checked).map(step => step.key), ['check:prepare', 'check:saves', 'resurrection']);
    [0.29, 11.14, 3.47].forEach((stepSeconds, index) => close(steps(checked)[index].elapsed_seconds, stepSeconds));
    assert.deepEqual(steps(checked).map(step => step.total), [0, 116, 2]);
    assert.deepEqual(steps(checked)[1].metrics, {still_available: 92, restored: 2, unavailable: 10, retry_later: 1, protected: 4, failed: 7});
    assert.deepEqual(checked.progress.issues.map(issue => [issue.step, issue.count]), [['check:saves', 7]]);
    assert.deepEqual(steps(checked)[2].metrics, {restored: 0, still_unavailable: 2, retry_later: 0, remaining_due: 1});
    assert.equal(checked.summary, '116 checked through FxTwitter · 2 restored · X login: 2 checked, 0 restored');

    // Queue contracts, duplicate protection, natural and stopped handoffs.
    const started = (await startJob('sync')).body.run;
    assert.deepEqual([started.job, started.state], ['sync', 'running']);
    const waiting = (await startJob('check')).body;
    assert.ok(waiting.queue.run_id);
    assert.deepEqual(waiting, {run: null, queue: {job: 'check', run_id: waiting.queue.run_id, origin: 'web', position: 1, queued_at: new Date(clock * 1000).toISOString(), retry_at: null, removable: true}});
    assert.equal((await startJob('check')).response.status, 409);
    assert.equal((await jobs()).body.jobs.find(job => job.key === 'check').queue.position, 1);
    const unqueued = await activityStore.handle('https://example.test/api/jobs/check/queue?run_id=' + waiting.queue.run_id, {method: 'DELETE'});
    assert.deepEqual([unqueued.status, await unqueued.text()], [204, '']);
    assert.equal((await request(activityStore, 'https://example.test/api/jobs/check/queue?run_id=' + waiting.queue.run_id, {method: 'DELETE'})).response.status, 409);
    const resubmitted = (await startJob('check')).body.queue;
    assert.notEqual(resubmitted.run_id, waiting.queue.run_id);
    const pending = await request(activityStore, 'https://example.test/api/v1/runs/' + resubmitted.run_id);
    assert.equal(pending.body.state, 'queued');
    const queuedAt = clock;
    clock += 51.11;
    let current = (await status()).body.run;
    assert.equal(current.run_id, resubmitted.run_id);
    assert.equal(current.job, 'check');
    closeMs(seconds(current.started_at), queuedAt + 41.11);
    closeMs(elapsed(current), 10);
    const queuedSync = (await startJob('sync')).body.queue;
    assert.deepEqual((await status()).body.queue, [{job: 'sync', run_id: queuedSync.run_id, origin: 'web', position: 1, queued_at: new Date(clock * 1000).toISOString(), retry_at: null, removable: true}]);
    const stoppedRun = current.run_id;
    const stopRun = runId => request(activityStore, `https://example.test/api/activity/runs/${runId}/stop`, {method: 'POST'});
    const stopResult = await stopRun(stoppedRun);
    assert.deepEqual([stopResult.body.run.run_id, stopResult.body.run.state], [stoppedRun, 'stopped']);
    assert.equal((await stopRun(stoppedRun)).response.status, 409, 'a finished run cannot be stopped');
    const syncRun = (await status()).body.run;
    assert.equal(syncRun.job, 'sync');
    assert.equal(syncRun.run_id, queuedSync.run_id);
    const stoppedCheck = (await jobs()).body.jobs.find(job => job.key === 'check').last_run;
    assert.equal(stoppedCheck.state, 'stopped');
    closeMs(elapsed(stoppedCheck), 10);
    assert.deepEqual(steps(stoppedCheck).map(step => step.state), ['complete', 'failed', 'skipped']);
    assert.equal(steps(stoppedCheck)[2].elapsed_seconds, 0);
    clock += 50;
    closeMs(elapsed((await jobs()).body.jobs.find(job => job.key === 'check').last_run), 10);
    // The queued sync has finished by now, so it can't be stopped.
    assert.equal((await status()).body.run, null);
    assert.equal((await status()).body.last_run.run_id, syncRun.run_id);
    assert.deepEqual((await status()).body.queue, []);
    assert.equal((await stopRun(syncRun.run_id)).response.status, 409);

    // Logs preserve incremental offsets and every completed run remains inspectable.
    const logStore = api.createStore(fixture, {now: () => clock, config: demoConfig});
    const logRun = (await request(logStore, 'https://example.test/api/jobs/sync/run', {method: 'POST', body: '{}'})).body.run.run_id;
    const readLive = async offset => {
        const response = await logStore.handle(`https://example.test/api/activity/runs/${logRun}/log?offset=${offset}`);
        return {text: await response.text(), next: Number(response.headers.get('X-Log-Offset'))};
    };
    clock += 10;
    const early = await readLive(0);
    clock += 10;
    const later = await readLive(early.next);
    const whole = await (await logStore.handle(`https://example.test/api/activity/runs/${logRun}/log`)).text();
    assert.equal(early.text + later.text, whole);
    assert.match(early.text, /^DEMO REPLAY:.*recorded timing.*No Twitter\/X or model requests/m);
    // Transitions shorter than a poll interval are still logged, on the run's clock.
    assert.match(early.text, /^\[  0\.00s\] Prepare: Checking archive ownership/m);
    assert.match(early.text, /^\[  8\.08s\] Threads: 0\/7 candidates · 4 saved tweets · 3 quotes$/m);
    assert.match(early.text, /^\[  8\.73s\] Threads: Expanding conversations · 1\/7 candidates · 1 expanded · 15,936 skipped · 0 failed$/m);
    assert.match(later.text, /^\[ 19\.44s\] Threads: Expanding conversations · 4\/7 candidates/m);
    assert.ok(!/Automated tags|tweetnook tag|api_key/.test(whole));
    const runs = (await request(activityStore, 'https://example.test/api/v1/runs?limit=100')).body.runs;
    assert.equal(new Set(runs.map(run => run.run_id)).size, runs.length);
    assert.ok(runs.length >= 6);
    assert.ok(runs.every(run => ['tweetnook sync', 'tweetnook check'].includes(run.command) && run.origin === 'demo'));
    assert.ok(runs.every(run => !('progress' in run)), 'the list holds summaries');
    for (const run of runs) {
        const detail = (await request(activityStore, `https://example.test/api/v1/runs/${run.run_id}`)).body;
        assert.equal(detail.run_id, run.run_id);
        assert.ok(steps(detail).length > 0);
        const response = await activityStore.handle(`https://example.test/api/activity/runs/${run.run_id}/log?offset=0`);
        const text = await response.text(), next = Number(response.headers.get('X-Log-Offset'));
        assert.match(text, /^DEMO REPLAY:/);
        assert.equal(next, new TextEncoder().encode(text).length);
        assert.equal(await (await activityStore.handle(`https://example.test/api/activity/runs/${run.run_id}/log?offset=${next}`)).text(), '');
        assert.equal(await (await activityStore.handle(`https://example.test/api/activity/runs/${run.run_id}/log?offset=${next + 100}`)).text(), text);
    }
    assert.equal((await activityStore.handle('https://example.test/api/v1/runs/missing')).status, 404);
    const serverLog = await (await activityStore.handle('https://example.test/api/activity/server-log?full=1')).text();
    assert.match(serverLog, /^DEMO REPLAY:/);
    assert.match(serverLog, /^\d{4}-\d\d-\d\dT[\d:.]+Z uvicorn: Started server process$/m);

    // Changing settings leaves cached browsing tags intact.
    const collectionStore = api.createStore(fixture, {now: () => clock, config: demoConfig});
    await request(collectionStore, 'https://example.test/api/config', {method: 'POST', body: JSON.stringify({changes: {'sync.collections': ['tweets']}})});
    await request(collectionStore, 'https://example.test/api/jobs/sync/run', {method: 'POST', body: '{}'});
    assert.deepEqual(collectionStore.snapshot().tweets.map(tweet => tweet.tags), fixture.tweets.map(tweet => tweet.tags));

    // Notices: a sample that can be dismissed.
    const notices = await request(activityStore, 'https://example.test/api/notices');
    assert.equal(notices.body.notices.filter(notice => !notice.dismissed).length, 1);
    // Each write answers with the inbox after it, as the server does.
    const dismissed = await request(activityStore, 'https://example.test/api/notices/dismiss', {method: 'POST', body: JSON.stringify({ids: [notices.body.notices[0].id]})});
    assert.equal(dismissed.body.notices[0].dismissed, true);
    assert.deepEqual((await request(activityStore, 'https://example.test/api/notices')).body, dismissed.body);
    // Dismissing all of them, where the notice is still unread.
    const unreadStore = api.createStore(fixture, {now: () => clock, config: demoConfig});
    const unread = (await request(unreadStore, 'https://example.test/api/notices')).body.notices;
    assert.deepEqual(unread.map(notice => notice.dismissed), [false]);
    const allDismissed = await request(unreadStore, 'https://example.test/api/notices/dismiss-all', {method: 'POST'});
    assert.deepEqual(allDismissed.body, {notices: unread.map(notice => ({...notice, dismissed: true})), version: 0});
    assert.deepEqual((await request(unreadStore, 'https://example.test/api/notices')).body, allDismissed.body);
    assert.deepEqual((await request(activityStore, 'https://example.test/api/notices/dismissed', {method: 'DELETE'})).body, {notices: [], version: 0});

    // Configuration: served only when the schema is provided; saves stay in this session.
    assert.equal((await api.createStore(fixture).handle('https://example.test/api/config')).status, 404);
    const configStore = api.createStore(fixture, {config: demoConfig});
    assert.deepEqual((await request(configStore, 'https://example.test/api/config/schema')).body, demoConfig.schema);
    assert.deepEqual((await request(configStore, 'https://example.test/api/config/defaults')).body, demoConfig.defaults);
    const config = await request(configStore, 'https://example.test/api/config');
    assert.deepEqual(config.body, {values: demoConfig.defaults, explicit: []});
    const savedCollections = await request(configStore, 'https://example.test/api/config', {
        method: 'POST',
        body: JSON.stringify({changes: {'sync.collections': ['tweets', 'bookmarks'], 'web.port': 9000}}),
    });
    assert.deepEqual(savedCollections.body.values.sync.collections, ['bookmarks', 'tweets']);
    assert.equal(savedCollections.body.values.web.port, 9000);
    assert.deepEqual(savedCollections.body.explicit, ['sync.collections', 'web.port']);
    const reset = await request(configStore, 'https://example.test/api/config', {
        method: 'POST',
        body: JSON.stringify({changes: {'web.port': null}}),
    });
    assert.equal(reset.body.values.web.port, demoConfig.defaults.web.port);
    assert.deepEqual(reset.body.explicit, ['sync.collections']);
    const empty = await configStore.handle('https://example.test/api/config', {
        method: 'POST',
        body: JSON.stringify({changes: {'sync.collections': []}}),
    });
    assert.equal(empty.status, 400);

    // Schedule: the same short label and description the scheduler gives.
    const daily = await request(freshStore, 'https://example.test/api/activity/schedule');
    assert.equal(daily.body.label, 'Daily at 3:00 AM');
    assert.equal(daily.body.description, 'Every day · randomized delay');
    assert.ok(daily.body.next_run_at > Date.now() / 1000);
    const weekly = await request(freshStore, 'https://example.test/api/activity/schedule', {
        method: 'PUT',
        body: JSON.stringify({cadence: 'weekly', weekday: 0, time: '00:30'}),
    });
    assert.equal(weekly.body.label, 'Mondays at 12:30 AM');
    const hourly = await request(freshStore, 'https://example.test/api/activity/schedule', {
        method: 'PUT',
        body: JSON.stringify({cadence: 'hours', every_hours: 1}),
    });
    assert.equal(hourly.body.label, 'Every hour');

    const schedule = await request(freshStore, 'https://example.test/api/activity/schedule', {
        method: 'PUT',
        body: JSON.stringify({enabled: false}),
    });
    assert.equal(schedule.body.config.enabled, false);
    assert.equal(schedule.body.configured, false);

    console.log('demo API tests passed');
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
