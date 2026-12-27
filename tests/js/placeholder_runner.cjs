'use strict';

// The notice a post's placeholder shows for each reason on stdin, for the server's tests.

const fs = require('node:fs');
const { appScripts } = require('./page_scripts.cjs');
const { browserContext, immediateComponent, loadScripts, parseFakeHTML } = require('./web_harness.cjs');

const { tweetApp } = loadScripts(browserContext(), appScripts(), '({tweetApp})');
const app = immediateComponent(tweetApp());
const notices = {};
for (const reason of JSON.parse(fs.readFileSync(0, 'utf8'))) {
    const post = { tweet_id: '1', placeholder: true, availability: { state: 'unavailable', reason } };
    notices[reason] = parseFakeHTML(app.renderTweetPlaceholder(post))[0].textContent;
}
process.stdout.write(JSON.stringify(notices));
