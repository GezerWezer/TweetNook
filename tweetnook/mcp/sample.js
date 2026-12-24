'use strict';

// A first run's tagging sample in an MCP client's chat (agent tagging's show_sample): one post
// at a time as the app's card, with the description and tags the agent gave it below, or all of
// them as a list to scan. The user can cross out tags and write a note on each post. It all goes
// to the agent at once, as a chat message of theirs: nothing here changes a tag itself.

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

// The note belongs to the card above it, but sits outside the part that is redrawn, which would
// lose the caret as pictures arrive. Plain fields, since a sandboxed frame may not submit a form.
const SAMPLE_FEEDBACK = `<div class="sample-note">
    <div class="nook-field"><textarea data-sample-note rows="1" maxlength="1000" aria-label="Your note on this post" placeholder="Anything to change on this post? Cross out tags that are wrong."></textarea></div>
</div>
<div class="sample-feedback">
    <div class="sample-send">
        <span class="sample-detail" role="status"></span>
        <button type="button" class="nook-button is-primary" data-sample-send>Send all feedback</button>
    </div>
    <div class="nook-field" data-sample-copy hidden><textarea readonly rows="4" aria-label="Feedback to copy"></textarea></div>
</div>`;

// Names a tag of the sample: its post's place in it, and its own among the post's tags.
const sampleTagKey = (index, at) => `${index}:${at}`;

// What the agent wrote about a post. `feedback` holds the user's: the tags they crossed out, by
// key, and their notes, by the post's place in the sample. It is null where they can't give any.
function renderSampleNotes(post, index, feedback) {
    const { tags = [], description = '' } = post.tags || {};
    const crossed = feedback?.crossed;
    const capsule = (tag, at) => {
        if (!crossed) return html`<span class="sample-tag">${tag}</span>`;
        const key = sampleTagKey(index, at);
        return html`<button type="button" class="sample-tag" data-sample-tag="${key}" aria-pressed="${String(crossed.has(key))}" aria-label="${`Cross out ${tag}`}"><span>${tag}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.6 12 5.3 6.7l1.4-1.4 5.3 5.3 5.3-5.3 1.4 1.4-5.3 5.3 5.3 5.3-1.4 1.4-5.3-5.3-5.3 5.3-1.4-1.4z"/></svg></button>`;
    };
    return html`${description ? html`<p dir="auto" class="sample-description">${description}</p>` : ''}${tags.length
        ? html`<ul class="sample-tags" aria-label="Tags">${tags.map((tag, at) => html`<li dir="auto">${capsule(tag, at)}</li>`)}</ul>`
        : html`<p class="sample-detail sample-untagged">No tags</p>`}`;
}

// A post's card with the notes below it, and the cards of the posts it quotes, by ID.
function renderSampleCard(post, images, index = 0, feedback = null) {
    const { cards: [card], quotes } = renderChatCards([post], images);
    return {
        card: String(html`<div class="sample-post">${rawHTML(card)}<section class="sample-notes" aria-label="Description and tags">${renderSampleNotes(post, index, feedback)}</section></div>`),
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

// A post in the list: enough of it to judge its tags by, then the notes. The user's own is only
// shown here: they write it on the card, which the row opens.
function renderSampleRow(post, images, postUrl, index, feedback = null) {
    const app = chatCardRenderer(images);
    const retweet = app.getRetweet(post);
    const tweet = retweet ? app.formatRetweetToTweet(post, retweet) : post;
    const quote = app.getQuoteTweet(tweet);
    const text = app.formatText(tweet, true) || escapeHTML(app.articleForTweet(tweet)?.title);
    const quoted = quote && !app.isPlaceholderTweet(quote)
        ? html`<div dir="auto" class="sample-quote"><span class="sample-detail">${`@${quote.author?.username || 'unknown'}`}</span> ${quote.text || app.articleForTweet(quote)?.title || ''}</div>`
        : '';
    const thumbnail = app.renderQuoteThumbnail(sampleMedia(tweet)).replaceAll(' loading="lazy"', '');
    const note = feedback?.notes.get(index)?.trim();
    return String(html`${[
        html`<article class="sample-row hover-bg" data-sample-row="${index}"><div class="sample-words">`,
        html`<div class="sample-byline"><span class="sample-name">${tweet.author?.display_name || 'Unknown'}</span>`,
        html` <a class="sample-detail" href="${httpURL(postUrl?.replace('{id}', post.tweet_id))}" title="Open in TweetNook">${rawHTML(app.dateLabel(tweet.created_at))}</a></div>`,
        text ? html`<div dir="auto" class="sample-text">${rawHTML(text)}</div>` : '',
        quoted,
        renderSampleNotes(post, index, feedback),
        note ? html`<p dir="auto" class="sample-own-note"><span class="sample-detail">Your note:</span> ${note}</p>` : '',
        html`</div>${thumbnail ? html`<div class="sample-media">${rawHTML(thumbnail)}</div>` : ''}</article>`,
    ]}`);
}

// A line of the chat message for each post the user crossed a tag out on or wrote a note for.
function sampleFeedbackLines(posts, { crossed, notes }) {
    return posts.flatMap((post, index) => {
        const tags = (post.tags?.tags || []).filter((_tag, at) => crossed.has(sampleTagKey(index, at)));
        const note = (notes.get(index) || '').trim().replace(/\s+/g, ' ');
        const changes = [
            tags.length ? `remove ${tags.map(tag => `"${tag}"`).join(', ')}` : '',
            note ? `note: ${note}` : '',
        ].filter(Boolean);
        return changes.length ? [`- https://x.com/i/status/${post.tweet_id}: ${changes.join('; ')}`] : [];
    });
}

// Runs the note field and the button that sends everything. `changed` is called when a tag is
// crossed out or put back, and `showNote` with the place of the post whose card is shown, or
// null for none.
function runSampleFeedback(container, { posts, feedback, sendMessage }) {
    const note = container.querySelector('[data-sample-note]');
    const noteBox = container.querySelector('.sample-note');
    const send = container.querySelector('[data-sample-send]');
    const status = container.querySelector('.sample-feedback [role="status"]');
    const copy = container.querySelector('[data-sample-copy]');
    let shown = null;
    let sending = false;
    let taken = null;
    let refused = null;

    const compose = lines => (lines.length ? `Feedback on the tagging sample:\n${lines.join('\n')}` : '');

    function changed() {
        const lines = sampleFeedbackLines(posts, feedback);
        const message = compose(lines);
        // A message already passed on isn't sent twice, and one refused is there to copy; either
        // way only until the feedback changes.
        const isTaken = message !== '' && message === taken;
        const isRefused = message !== '' && message === refused;
        send.disabled = sending || !message || isTaken;
        copy.hidden = !isRefused;
        if (isRefused) copy.querySelector('textarea').value = message;
        if (sending) status.textContent = 'Sending…';
        // Some apps send the message, and others only put it in the message box.
        else if (isTaken) status.textContent = 'Added to the chat. If it is waiting in the message box, send it from there.';
        else if (isRefused) status.textContent = 'This app didn\'t take it. Try again, or copy it into the chat:';
        else status.textContent = lines.length ? `Feedback on ${lines.length} ${lines.length === 1 ? 'post' : 'posts'}` : '';
    }

    function showNote(index) {
        shown = index;
        noteBox.hidden = index === null;
        note.value = feedback.notes.get(index) || '';
    }

    send.addEventListener('click', async () => {
        const message = compose(sampleFeedbackLines(posts, feedback));
        sending = true;
        changed();
        try {
            await sendMessage(message);
            [taken, refused] = [message, null];
        } catch {
            refused = message;
        }
        sending = false;
        changed();
    });
    note.addEventListener('input', () => {
        feedback.notes.set(shown, note.value);
        changed();
    });
    changed();
    return { changed, showNote };
}

// Runs the sample in `container`. `fetchPictures(postId)` gets a post's pictures from the server,
// or is null where the host doesn't pass a view's requests on; `sendMessage(text)` posts to the
// chat as the user, or is null where the host won't; `drawn(body, quotes)` readies what was
// drawn, as the page does for any card.
function showSample(container, { posts, postUrl, fetchPictures, sendMessage, drawn }) {
    container.innerHTML = sendMessage ? SAMPLE_BAR + SAMPLE_FEEDBACK : SAMPLE_BAR;
    const feedback = sendMessage ? { crossed: new Set(), notes: new Map() } : null;
    const box = feedback ? runSampleFeedback(container, { posts, feedback, sendMessage }) : null;
    const body = container.querySelector('.sample-body');
    const count = container.querySelector('.sample-count');
    const steps = [...container.querySelectorAll('[data-sample-step]')];
    const views = [...container.querySelectorAll('[data-sample-view]')];
    const pictures = new Map();
    const asked = new Map();
    let at = 0;
    let listing = false;

    const imagesOf = index => pictures.get(index) || PENDING_IMAGES;
    const renderRow = index => renderSampleRow(posts[index], imagesOf(index), postUrl, index, feedback);

    // Pictures arriving redraw what they belong to, and a tag there keeps the keyboard's focus.
    function keepingFocus(redraw) {
        const held = body.querySelector('[data-sample-tag]:focus')?.dataset.sampleTag;
        redraw();
        if (held) body.querySelector(`[data-sample-tag="${held}"]`)?.focus({ preventScroll: true });
    }

    // Each post's pictures are asked for once; one that fails is asked for again when the post is
    // next shown.
    function ask(index) {
        if (!fetchPictures || !posts[index] || asked.has(index)) return asked.get(index);
        const asking = fetchPictures(posts[index].tweet_id).then(images => {
            pictures.set(index, images);
            if (listing) {
                const row = body.querySelector(`[data-sample-row="${index}"]`);
                if (row) keepingFocus(() => { row.outerHTML = renderRow(index); });
            } else if (index === at) {
                keepingFocus(drawCard);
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
        const { card, quotes } = renderSampleCard(posts[at], imagesOf(at), at, feedback);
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
        box?.showNote(listing ? null : at);
        if (!listing) {
            drawCard();
            // The next post's come early, so stepping to it shows them at once.
            ask(at);
            ask(at + 1);
            return;
        }
        tweetNookDisposeGalleries(body);
        body.innerHTML = posts.map((_post, index) => renderRow(index)).join('');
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
    // A tag is crossed out or put back, and anywhere else on a row opens its post's card.
    body.addEventListener('click', event => {
        const tag = event.target.closest('[data-sample-tag]');
        if (tag) {
            const key = tag.dataset.sampleTag;
            if (!feedback.crossed.delete(key)) feedback.crossed.add(key);
            tag.setAttribute('aria-pressed', String(feedback.crossed.has(key)));
            box.changed();
            return;
        }
        const row = event.target.closest('[data-sample-row]');
        if (!row) return;
        at = Number(row.dataset.sampleRow);
        listing = false;
        draw();
    });
    draw();
}
