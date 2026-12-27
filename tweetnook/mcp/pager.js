'use strict';

// Steps through posts one card at a time in an MCP client's chat: show_posts' cards, and the
// pager and picture loading a tagging sample (sample.js) shares with them.

// A post's pictures arrive after the post, and until then each is a clear pixel: the app draws a
// picture it has no source for as one that was never downloaded.
const CLEAR_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const PENDING_IMAGES = new Proxy({}, { get: () => CLEAR_PIXEL });

const CHAT_PAGER = `<div class="chat-pager">
    <button type="button" class="nook-icon-button" data-chat-step="-1" aria-label="Previous post"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5 1.4-1.4L10.8 12l5.1-5.1z"/></svg></button>
    <span class="chat-count" role="status"></span>
    <button type="button" class="nook-icon-button" data-chat-step="1" aria-label="Next post"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5-1.4-1.4 5.1-5.1-5.1-5.1z"/></svg></button>
</div>`;

// The posts' pictures, by each post's place. `inlined` holds those that came with the posts, by
// post ID; `fetchPictures(postId)` gets the rest from the server, or is null where the host
// doesn't pass a view's requests on. `arrived(index)` is called as a post's come in.
function postPictures(posts, fetchPictures, arrived, inlined = {}) {
    const pictures = new Map();
    const asked = new Map();
    posts.forEach((post, index) => {
        const images = inlined[post.tweet_id];
        if (!images) return;
        pictures.set(index, images);
        asked.set(index, Promise.resolve());
    });

    // Each post's pictures are asked for once; one that fails is asked for again when the post is
    // next shown.
    function ask(index) {
        if (!fetchPictures || !posts[index] || asked.has(index)) return asked.get(index);
        const asking = fetchPictures(posts[index].tweet_id).then(images => {
            pictures.set(index, images);
            arrived(index);
        }).catch(() => { asked.delete(index); });
        asked.set(index, asking);
        return asking;
    }

    return { imagesOf: index => pictures.get(index) || PENDING_IMAGES, ask };
}

// Shows `posts` in `container`, one card at a time, with arrows when there is more than one.
// `pictures` and `fetchPictures` are postPictures'; `drawn(body, quotes)` readies what was
// drawn, as the page does for any card.
function showPosts(container, { posts, pictures, fetchPictures, drawn }) {
    const bar = posts.length > 1 ? `<div class="chat-bar">${CHAT_PAGER}</div>` : '';
    container.innerHTML = `${bar}<div class="chat-body"></div>`;
    const body = container.querySelector('.chat-body');
    const count = container.querySelector('.chat-count');
    const steps = [...container.querySelectorAll('[data-chat-step]')];
    let at = 0;

    const { imagesOf, ask } = postPictures(posts, fetchPictures, index => {
        if (index === at) drawCard();
    }, pictures);

    function drawCard() {
        const { cards: [card], quotes } = renderChatCards([posts[at]], imagesOf(at));
        tweetNookDisposeGalleries(body);
        body.innerHTML = card;
        drawn(body, quotes);
    }

    function draw() {
        if (count) count.textContent = `${at + 1} of ${posts.length}`;
        for (const step of steps) step.disabled = !posts[at + Number(step.dataset.chatStep)];
        drawCard();
        // The next post's come early, so stepping to it shows them at once.
        ask(at);
        ask(at + 1);
    }

    for (const step of steps) step.addEventListener('click', () => { at += Number(step.dataset.chatStep); draw(); });
    draw();
}
