/**
 * Where Post details appears: a popover beside the column its post is in, with an arrow
 * pointing at that post. Where neither side has room it hangs from the button that opened it,
 * and on a phone it's a sheet. Its fields and methods join tagDialog()'s component
 * (features/tag-dialog.js).
 *
 * Its size never depends on what it holds, so changing tabs, editing and stepping into the
 * quoted post move nothing. Beside the post the page stays live: the feed scrolls, the arrow
 * follows the post, and the post's own video plays. Scrolled out of sight, the post takes the
 * popover with it.
 */

const TAG_POPOVER = {
    width: 360, height: 480,
    // Narrower than this beside the column, it hangs from its button instead.
    narrowest: 312,
    // Between it and the window, and between it and what it points at.
    edge: 12, arrow: 10,
    // The arrow stays clear of the rounded corners.
    corner: 28,
    // Hanging from a button with little room either way, it covers the button before it's
    // shorter than this.
    shortest: 280,
    phone: 600,
    // The bar over the feed, which a post can be hidden behind.
    header: 56,
    // How soon after opening a second click still belongs to a double-click, in milliseconds.
    settle: 500,
};

const tagClamp = (value, low, high) => Math.max(low, Math.min(value, high));

/**
 * The popover's box and the side of its target it's on, in viewport pixels. `anchor` is the
 * button it points at and `column` the column that holds it, as client rects.
 */
function placeTagPopover({ anchor, column, width, height }) {
    const { edge, arrow, corner } = TAG_POPOVER;
    if (width < TAG_POPOVER.phone) return { side: 'sheet' };
    const tall = Math.min(TAG_POPOVER.height, height - 2 * edge);
    const room = { right: width - column.right - arrow - edge, left: column.left - arrow - edge };
    const beside = ['right', 'left'].find(side => room[side] >= TAG_POPOVER.narrowest);
    if (beside) {
        const wide = Math.min(TAG_POPOVER.width, room[beside]);
        return {
            side: beside, width: wide, height: tall,
            left: beside === 'right' ? column.right + arrow : column.left - arrow - wide,
            top: tagClamp((anchor.top + anchor.bottom) / 2 - corner, edge, height - edge - tall),
        };
    }
    const below = height - anchor.bottom - arrow - edge;
    const above = anchor.top - arrow - edge;
    const side = below >= Math.min(tall, above) ? 'below' : 'above';
    const fits = tagClamp(side === 'below' ? below : above, Math.min(tall, TAG_POPOVER.shortest), tall);
    const wide = Math.min(TAG_POPOVER.width, width - 2 * edge);
    return {
        side, width: wide, height: fits,
        left: tagClamp((anchor.left + anchor.right) / 2 - wide + corner, edge, width - edge - wide),
        top: tagClamp(side === 'below' ? anchor.bottom + arrow : anchor.top - arrow - fits, edge, height - edge - fits),
    };
}

/**
 * How far along the popover's edge the arrow sits, or null when the post isn't beside it.
 * It points at the button, or once that has scrolled away at the nearest part of the post.
 */
function tagPopoverArrow(box, anchor, post) {
    const { corner } = TAG_POPOVER;
    if (box.side === 'below' || box.side === 'above') {
        return tagClamp((anchor.left + anchor.right) / 2 - box.left, corner, box.width - corner);
    }
    const at = tagClamp((anchor.top + anchor.bottom) / 2, box.top + corner, box.top + box.height - corner);
    return at >= post.top && at <= post.bottom ? at - box.top : null;
}

function tagPopoverMethods() {
    let anchor = null;
    // Finds the button again after the feed has let its card go and drawn it anew.
    let findAnchor = () => null;
    let box = null;
    let frame = 0;
    let openedAt = 0;
    // Whether the mouse went down inside, however far it then goes.
    let pressedInside = false;
    // The touch that may be pulling the sheet down.
    let pull = null;
    return {
        // right, left, below, above, or sheet on a phone.
        tagPopoverSide: 'sheet',

        // Only beside the post does the page stay live.
        tagPopoverModal() {
            return !['right', 'left'].includes(this.tagPopoverSide);
        },

        watchTagPopover() {
            window.addEventListener('pointerdown', event => {
                pressedInside = this.tagModalOpen && Boolean(event.target?.closest?.('.nook-td-layer'));
            }, true);
            window.addEventListener('click', event => this.tagOutsideClick(event, pressedInside), true);
            window.addEventListener('resize', () => this.tagModalOpen && this.placeTagModal());
            window.addEventListener('scroll', () => {
                if (!this.tagModalOpen || frame) return;
                frame = requestAnimationFrame(() => {
                    frame = 0;
                    this.tagPostMoved();
                });
            }, { capture: true, passive: true });
        },

        openTagPopover(button) {
            const popover = this.$refs?.tagPopover;
            const from = this.tagModalOpen || this.tagModalLeaving ? this.tagPostElement() : null;
            openedAt = Date.now();
            anchor = button || document.querySelector('.app-column');
            const card = anchor?.closest?.('.feed-card')?.dataset.tweetId;
            const action = anchor?.dataset?.action;
            findAnchor = () => (card && action ? this.feedCard(card)?.querySelector(`[data-action="${action}"]`) : null);
            popover?.style.removeProperty('--td-pull');
            this.placeTagModal();
            if (!from || from === this.tagPostElement()) return;
            // Still up from another post, it grows out of this one as it did there.
            popover.style.animation = 'none';
            void popover.offsetWidth;
            popover.style.animation = '';
        },

        // Its post is on the move. An editor stays up without it, with what's been typed.
        tagPostMoved() {
            if (!this.tagModalOpen) return;
            this.pointTagPopover();
            if (this.tagPopoverModal() || this.isEditingTags || this.tagDeleteConfirm) return;
            const at = this.tagPostElement()?.getBoundingClientRect();
            if (at && (at.bottom < TAG_POPOVER.header || at.top > window.innerHeight)) this.closeTagModal();
        },

        // The wheel over the popover never scrolls the feed behind, which could take the post,
        // and the popover with it, away from under the pointer.
        tagPopoverWheel(event) {
            if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
            for (let element = event.target; element && element !== this.$refs.tagPopover; element = element.parentElement) {
                if (element.scrollHeight > element.clientHeight && /auto|scroll/.test(getComputedStyle(element).overflowY)) return;
            }
            event.preventDefault();
        },

        // The feed may have redrawn the post's card, without what was marked on it.
        tagAnchor() {
            const redrawn = !anchor?.isConnected && findAnchor();
            if (redrawn) {
                anchor = redrawn;
                this.linkTagMedia();
            }
            return anchor;
        },

        // The post the popover points at, as the page shows it.
        tagPostElement() {
            const button = this.tagAnchor();
            return button?.closest?.('.feed-card, [data-thread-main], [data-thread-id]') || null;
        },

        // What the arrow points at: the button, or once the quoted post is open its card.
        tagPointed() {
            const button = this.tagAnchor();
            const post = this.tagPostElement();
            const quote = this.tagModalDepth ? post?.querySelector('.quote-card') : null;
            return quote ? { target: quote, within: quote } : { target: button, within: post || button };
        },

        placeTagModal() {
            let button = this.tagAnchor();
            // The feed is between two lists, so the button isn't on the page to measure.
            if (button && !button.isConnected) button = document.querySelector('.app-column');
            if (!button?.getBoundingClientRect) return;
            const column = button.closest('.nook-detail-panel, .app-column') || button;
            box = placeTagPopover({
                anchor: button.getBoundingClientRect(), column: column.getBoundingClientRect(),
                width: document.documentElement.clientWidth, height: window.innerHeight,
            });
            this.tagPopoverSide = box.side;
            document.body.style.overflow = this.tagPopoverModal() ? 'hidden' : '';
            const popover = this.$refs?.tagPopover;
            if (!popover) return;
            // On whole pixels, since text shows through the seams of a pinned row between them.
            for (const name of ['left', 'top', 'width', 'height']) {
                popover.style[name] = box.side === 'sheet' ? '' : `${Math.round(box[name])}px`;
            }
            this.pointTagPopover();
        },

        pointTagPopover() {
            const popover = this.$refs?.tagPopover;
            if (!popover || !box || box.side === 'sheet') return;
            const beside = !this.tagPopoverModal();
            const { target, within } = beside ? this.tagPointed() : { target: this.tagAnchor(), within: this.tagAnchor() };
            const at = target.isConnected ? tagPopoverArrow(box, target.getBoundingClientRect(), within.getBoundingClientRect()) : null;
            popover.classList.toggle('is-adrift', at === null);
            if (at !== null) popover.style.setProperty('--td-arrow', `${at}px`);
        },

        // The sheet can be pulled down and away, by its head or by a page that is at its top.
        tagSheetStart(event) {
            pull = null;
            if (this.tagPopoverSide !== 'sheet' || event.touches.length !== 1 || event.target.closest('input, textarea')) return;
            const { clientX: x, clientY: y } = event.touches[0];
            pull = { x, y, by: 0, last: y, at: event.timeStamp, speed: 0, pulling: false, page: event.target.closest('.nook-td-page') };
        },

        tagSheetMove(event) {
            if (!pull) return;
            const { clientX, clientY } = event.touches[0];
            const across = Math.abs(clientX - pull.x);
            const down = clientY - pull.y;
            const popover = this.$refs.tagPopover;
            if (!pull.pulling) {
                if (Math.max(across, Math.abs(down)) < 8) return;
                if (down <= across || pull.page?.scrollTop > 0) {
                    pull = null;
                    return;
                }
                pull.pulling = true;
                popover.classList.add('is-pulled');
            }
            if (event.cancelable) event.preventDefault();
            const elapsed = event.timeStamp - pull.at;
            if (elapsed > 0) pull.speed = (clientY - pull.last) / elapsed;
            Object.assign(pull, { by: Math.max(0, down), last: clientY, at: event.timeStamp });
            popover.style.setProperty('--td-pull', `${pull.by}px`);
        },

        // Far enough, or a flick, closes it. Otherwise it goes back up, as it does over
        // unsaved edits.
        tagSheetEnd(event) {
            const ended = pull;
            pull = null;
            if (!ended?.pulling) return;
            const popover = this.$refs.tagPopover;
            popover.classList.remove('is-pulled');
            const flicked = ended.by > 24 && ended.speed > .5 && event.timeStamp - ended.at < 100;
            const away = event.type !== 'touchcancel' && (ended.by > 100 || flicked);
            if (!away || this.tagHasUnsaved()) popover.style.removeProperty('--td-pull');
            if (away) this.dismissTagModal();
        },

        // A click anywhere else closes the popover. That's all it does unless it was on a
        // control, so closing never opens the post that happened to be under the pointer.
        // Playing the post's own video, or moving through its pictures, leaves it up, as does
        // choosing one of them to read.
        tagOutsideClick(event, fromInside = false) {
            const target = event.target;
            if (!this.tagModalOpen || !target?.closest || target.closest('.nook-td-layer')) return;
            const swallow = () => {
                event.preventDefault();
                event.stopPropagation();
            };
            // The end of a drag that began inside, as selecting its text does, or the rest of
            // the double-click that opened it.
            if (fromInside || (event.detail > 1 && Date.now() - openedAt < TAG_POPOVER.settle)) return swallow();
            const inPost = this.tagPostElement()?.contains(target);
            const item = this.tagMediaAt(target);
            if (item >= 0) this.tagMediaPick(item);
            if (inPost && target.closest('.media-video-player, .media-gif-indicator, .media-carousel-arrow')) return;
            if (item >= 0) return swallow();
            if (this.tagHasUnsaved()) swallow();
            else if (!target.closest('a, button, input, textarea, label, video, [role="button"], [onclick]')) {
                swallow();
                // The end of a drag that selected some of the post to copy.
                if (inPost && window.getSelection?.()?.isCollapsed === false) return;
            }
            this.dismissTagModal();
        },
    };
}
