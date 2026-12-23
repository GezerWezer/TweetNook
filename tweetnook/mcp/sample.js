'use strict';

// A first run's tagging sample in an MCP client's chat (agent tagging's show_sample): one post
// at a time as the app's card, with the description and tags the agent gave it below, or all of
// them as a list to scan.

// A post's pictures arrive after the post, and until then each is a clear pixel: the app draws a
// picture it has no source for as one that was never downloaded.
const CLEAR_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const PENDING_IMAGES = new Proxy({}, { get: () => CLEAR_PIXEL });

const SAMPLE_BAR = `<div class="sample-bar">
    <div class="sample-pager">
        <button type="button" class="nook-icon-button" data-sample-step="-1" aria-label="Previous post"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5 1.4-1.4L10.8 12l5.1-5.1z"/></svg></button>
        <span class="sample-count" role="status"></span>
        <button type="button" class="nook-icon-button" data-sample-step="1" aria-label="Next post"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5-1.4-1.4 5.1-5.1-5.1-5.1z"/></svg></button>
    </div>
    <div class="nook-segmented" role="group" aria-label="View">
        <button type="button" data-sample-view="cards">Cards</button>
        <button type="button" data-sample-view="list">List</button>
    </div>
</div>
<div class="sample-body"></div>`;

// What the agent wrote about a post.
function renderSampleNotes(post) {
    const { tags = [], description = '' } = post.tags || {};
    return html`${description ? html`<p dir="auto" class="sample-description">${description}</p>` : ''}${tags.length
        ? html`<ul class="sample-tags" aria-label="Tags">${tags.map(tag => html`<li dir="auto">${tag}</li>`)}</ul>`
        : html`<p class="sample-detail sample-untagged">No tags</p>`}`;
}

// A post's card with the notes below it, and the cards of the posts it quotes, by ID.
function renderSampleCard(post, images) {
    const { cards: [card], quotes } = renderChatCards([post], images);
    return {
        card: String(html`<div class="sample-post">${rawHTML(card)}<section class="sample-notes" aria-label="Description and tags">${renderSampleNotes(post)}</section></div>`),
        quotes,
    };
}

// The pictures a row's thumbnail shows: the post's own, else its Article's cover, its link's
// picture, or those of the post it quotes.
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

// A post in the list: enough of it to judge its tags by, then the notes.
function renderSampleRow(post, images, postUrl, index) {
    const app = chatCardRenderer(images);
    const retweet = app.getRetweet(post);
    const tweet = retweet ? app.formatRetweetToTweet(post, retweet) : post;
    const quote = app.getQuoteTweet(tweet);
    const text = app.formatText(tweet, true) || escapeHTML(app.articleForTweet(tweet)?.title);
    const quoted = quote && !app.isPlaceholderTweet(quote)
        ? html`<div dir="auto" class="sample-quote"><span class="sample-detail">${`@${quote.author?.username || 'unknown'}`}</span> ${quote.text || app.articleForTweet(quote)?.title || ''}</div>`
        : '';
    const thumbnail = app.renderQuoteThumbnail(sampleMedia(tweet)).replaceAll(' loading="lazy"', '');
    return String(html`${[
        html`<article class="sample-row hover-bg" data-sample-row="${index}"><div class="sample-words">`,
        html`<div class="sample-byline"><span class="sample-name">${tweet.author?.display_name || 'Unknown'}</span>`,
        html` <a class="sample-detail" href="${httpURL(postUrl?.replace('{id}', post.tweet_id))}" title="Open in TweetNook">${rawHTML(app.dateLabel(tweet.created_at))}</a></div>`,
        text ? html`<div dir="auto" class="sample-text">${rawHTML(text)}</div>` : '',
        quoted,
        renderSampleNotes(post),
        html`</div>${thumbnail ? html`<div class="sample-media">${rawHTML(thumbnail)}</div>` : ''}</article>`,
    ]}`);
}

// Runs the sample in `container`. `fetchPictures(postId)` gets a post's pictures from the server,
// or is null where the host doesn't pass a view's requests on; `drawn(body, quotes)` readies what
// was drawn, as the page does for any card.
function showSample(container, { posts, postUrl, fetchPictures, drawn }) {
    container.innerHTML = SAMPLE_BAR;
    const body = container.querySelector('.sample-body');
    const count = container.querySelector('.sample-count');
    const steps = [...container.querySelectorAll('[data-sample-step]')];
    const views = [...container.querySelectorAll('[data-sample-view]')];
    const pictures = new Map();
    const asked = new Map();
    let at = 0;
    let listing = false;

    const imagesOf = index => pictures.get(index) || PENDING_IMAGES;

    // Each post's pictures are asked for once; one that fails is asked for again when the post is
    // next shown.
    function ask(index) {
        if (!fetchPictures || !posts[index] || asked.has(index)) return asked.get(index);
        const asking = fetchPictures(posts[index].tweet_id).then(images => {
            pictures.set(index, images);
            if (listing) {
                const row = body.querySelector(`[data-sample-row="${index}"]`);
                if (row) row.outerHTML = renderSampleRow(posts[index], images, postUrl, index);
            } else if (index === at) {
                drawCard();
            }
        }).catch(() => { asked.delete(index); });
        asked.set(index, asking);
        return asking;
    }

    // A few at a time, from the top, for as long as the list is open.
    function askForAll() {
        let next = 0;
        const work = async () => { while (listing && next < posts.length) await ask(next++); };
        for (let worker = 0; worker < 3; worker++) work();
    }

    function drawCard() {
        const { card, quotes } = renderSampleCard(posts[at], imagesOf(at));
        tweetNookDisposeGalleries(body);
        body.innerHTML = card;
        drawn(body, quotes);
    }

    function draw() {
        count.textContent = listing ? `${posts.length} posts` : `${at + 1} of ${posts.length}`;
        for (const step of steps) {
            step.hidden = listing;
            step.disabled = !posts[at + Number(step.dataset.sampleStep)];
        }
        for (const view of views) view.setAttribute('aria-pressed', String((view.dataset.sampleView === 'list') === listing));
        if (!listing) {
            drawCard();
            // The next post's come early, so stepping to it shows them at once.
            ask(at);
            ask(at + 1);
            return;
        }
        tweetNookDisposeGalleries(body);
        body.innerHTML = posts.map((post, index) => renderSampleRow(post, imagesOf(index), postUrl, index)).join('');
        drawn(body, {});
        askForAll();
    }

    for (const step of steps) step.addEventListener('click', () => { at += Number(step.dataset.sampleStep); draw(); });
    for (const view of views) {
        view.addEventListener('click', () => {
            const list = view.dataset.sampleView === 'list';
            if (list === listing) return;
            listing = list;
            draw();
        });
    }
    // A row opens its post's card.
    body.addEventListener('click', event => {
        const row = event.target.closest('[data-sample-row]');
        if (!row) return;
        at = Number(row.dataset.sampleRow);
        listing = false;
        draw();
    });
    draw();
}
