/**
 * Post details: one post's tags and description, viewed and edited, with tabs for the text in
 * its media (features/tag-dialog-media.js) and its history (features/post-history.js), in a
 * popover that points at the post (features/tag-popover.js). The post it quotes opens in
 * place, as a page to come back from. Its own Alpine component (x-data="tagDialog()" in
 * fragments/tag-dialog.html), opened by the app's open-tag-dialog event.
 */

// How long closing takes to show: the longest of .is-leaving's transitions.
const TAG_DIALOG_LEAVE_MS = 200;

function tagDialog() {
    let closeTimer = null;
    let autocompleteRequest = 0;
    let dialogGeneration = 0;
    // The post as last found, which stays up if the feed reloads under the dialog.
    let shownTweet = null;
    // The posts to go back to from a quoted one: what showTagPost() needs for each.
    const trail = [];
    return {
        ...tagPopoverMethods(),
        ...tagDialogMediaMethods(),
        ...postHistoryMethods(),
        tagModalOpen: false,
        // Closed, but still fading out. One click can close the popover and open it on another
        // post, which Alpine's own transitions report as an error.
        tagModalLeaving: false,
        tagModalData: null,
        tagModalTweetId: null,
        // How many quoted posts deep the page shown is.
        tagModalDepth: 0,

        isEditingTags: false,
        editableTags: [],
        editableDescription: '',
        tagSearchQuery: '',
        tagAutocompleteOptions: [],
        tagSearchDropdown: false,
        tagOptionIndex: -1,
        tagDeleteConfirm: false,
        tagSaving: false,
        tagError: '',
        tagConfirmError: '',
        tagFocusTarget: 'tags',

        init() {
            window.addEventListener('open-tag-dialog', event => {
                this.showTagDialog(event.detail);
            });
            this.watchTagPopover();
        },

        showTagDialog({ tweetId, tagsData, tab, section, anchor }) {
            // The page stays live beside the popover, so another post can ask for it.
            if (this.tagModalOpen && this.tagHasUnsaved()) {
                this.keepTagEdits();
                return;
            }
            trail.length = 0;
            this.tagModalDepth = 0;
            this.openTagPopover(anchor);
            this.showTagPost({ tweetId, tagsData, tab, section });
            this.tagModalOpen = true;
        },

        // `tweet` stands in for the post while no loaded copy has it.
        showTagPost({ tweetId, tagsData, tab, section, tweet = null }) {
            dialogGeneration++;
            const normalizedData = {
                description: typeof tagsData?.description === 'string' ? tagsData.description : '',
                tags: Array.isArray(tagsData?.tags) ? [...tagsData.tags] : [],
            };
            if (closeTimer) clearTimeout(closeTimer);
            this.tagModalLeaving = false;
            shownTweet = tweet;
            this.tagModalTweetId = tweetId;
            this.tagModalData = normalizedData;
            this.openTagMedia(this.tagModalTweet());
            this.openPostHistory(tab, section);
            this.isEditingTags = false;
            this.editableTags = [...normalizedData.tags];
            this.editableDescription = normalizedData.description;
            this.tagSearchQuery = '';
            this.tagSearchDropdown = false;
            this.tagOptionIndex = -1;
            this.tagDeleteConfirm = false;
            this.tagSaving = false;
            this.tagError = '';
            this.tagConfirmError = '';
            for (const page of [this.$refs?.tagDetails, this.$refs?.tagText]) {
                if (page) page.scrollTop = 0;
            }
        },

        openTagQuote() {
            const quote = this.getQuoteTweet(this.tagModalTweet());
            const id = this.getTweetId(quote);
            if (!id) return;
            trail.push({ tweetId: this.tagModalTweetId, tagsData: this.tagModalData, tweet: shownTweet });
            this.tagModalDepth = trail.length;
            this.showTagPost({ tweetId: id, tagsData: quote.tags, tweet: quote });
            this.slideTagPage(1);
            this.focusTagDialogControl('nook-td-back');
        },

        closeTagQuote() {
            const from = trail.pop();
            if (!from) return;
            this.tagModalDepth = trail.length;
            this.showTagPost(from);
            this.slideTagPage(-1);
            this.focusTagDialogControl('nook-td-quote');
        },

        // The page comes in from the side it was opened towards, and the arrow moves to the post
        // it's about.
        slideTagPage(from) {
            const popover = this.$refs?.tagPopover;
            popover?.classList.add('is-stepping');
            setTimeout(() => popover?.classList.remove('is-stepping'), 250);
            this.pointTagPopover();
            if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
            this.$refs?.tagPages?.animate?.([{ transform: `translateX(${from * 48}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
                { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
        },

        closeTagModal() {
            dialogGeneration++;
            this.tagModalOpen = false;
            this.tagSaving = false;
            this.tagDeleteConfirm = false;
            this.closeTagMedia();
            document.body.style.overflow = '';
            if (closeTimer) clearTimeout(closeTimer);
            this.tagModalLeaving = true;
            closeTimer = setTimeout(() => {
                this.tagModalLeaving = false;
                this.clearTagMedia();
                this.tagModalData = null;
                this.tagModalTweetId = null;
                this.isEditingTags = false;
                this.editableTags = [];
                this.editableDescription = '';
                this.tagSearchDropdown = false;
                this.tagSearchQuery = '';
                closeTimer = null;
            }, TAG_DIALOG_LEAVE_MS);
        },

        tagModalHasContent() {
            return Boolean(this.tagModalData?.tags?.length || this.tagModalData?.description);
        },

        // The loaded post the dialog is about, which a repost or a quoting post may hold.
        tagModalTweet() {
            if (!this.tagModalTweetId) return null;
            let found = null;
            this.eachLoadedCopy(this.tagModalTweetId, (copy, shown) => { found = found || shown; });
            shownTweet = found || shownTweet;
            return shownTweet;
        },

        tagIsDirty() {
            const saved = this.tagModalData || { tags: [], description: '' };
            return this.editableTags.length !== saved.tags.length
                || this.editableTags.some((tag, i) => tag !== saved.tags[i])
                || this.editableDescription !== saved.description
                || Boolean(this.tagSearchQuery.trim());
        },

        // Focuses a dialog control once x-show has made it visible.
        focusTagDialogControl(id, tries = 12) {
            const el = document.getElementById(id);
            if (el && el.getClientRects().length) {
                el.focus();
                if (id === 'nook-td-desc') el.setSelectionRange(el.value.length, el.value.length);
            } else if (tries > 0) {
                setTimeout(() => this.focusTagDialogControl(id, tries - 1), 16);
            }
        },

        startEditingTags(focusTarget = 'tags') {
            this.tagFocusTarget = focusTarget;
            this.isEditingTags = true;
            this.editableTags = [...(this.tagModalData?.tags || [])];
            this.editableDescription = this.tagModalData?.description || '';
            this.tagSearchQuery = '';
            this.tagSearchDropdown = false;
            this.tagOptionIndex = -1;
            this.tagError = '';
        },

        // Cancel discards edits and returns to the view.
        cancelEditingTags() {
            if (this.tagSaving) return;
            this.isEditingTags = false;
            this.tagSearchDropdown = false;
            this.tagSearchQuery = '';
            this.tagOptionIndex = -1;
            this.tagError = '';
        },

        tagHasUnsaved() {
            return this.tagSaving || (this.isEditingTags && this.tagIsDirty());
        },

        // Closes it for a click outside, a pull down or Escape, unless edits would be lost.
        dismissTagModal() {
            if (this.tagHasUnsaved()) this.keepTagEdits();
            else this.closeTagModal();
        },

        // Shakes its head, and says what to do about the edits.
        keepTagEdits() {
            if (this.tagSaving) return;
            this.tagError = 'Save first, or go back to discard.';
            if (this.$refs?.tagDetails) this.$refs.tagDetails.scrollTop = 0;
            if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
            this.$refs?.tagPopover?.animate?.({ translate: ['0', '-6px', '5px', '-3px', '0'] }, { duration: 280, easing: 'ease-out' });
        },

        // Escape closes the innermost layer first; Cmd/Ctrl+Enter saves the editor.
        tagDialogKeydown(event) {
            if (this.tagMediaKeydown(event)) {
                event.preventDefault();
                return;
            }
            if (event.key === 'Escape') {
                event.preventDefault();
                this.tagDialogEscape();
            } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && this.isEditingTags && !this.tagDeleteConfirm) {
                event.preventDefault();
                this.saveTags();
            }
        },

        tagDialogEscape() {
            if (this.tagDeleteConfirm) this.closeDeleteConfirm();
            else if (this.tagSearchDropdown && this.tagSuggestions().length) {
                this.tagSearchDropdown = false;
                this.tagOptionIndex = -1;
            } else if (this.isEditingTags && !this.tagHasUnsaved()) this.cancelEditingTags();
            else this.dismissTagModal();
        },

        tagDeleteLabel() {
            const hasTags = Boolean(this.tagModalData?.tags?.length);
            const hasDescription = Boolean(this.tagModalData?.description);
            if (hasTags && hasDescription) return 'Delete tags and description';
            return hasTags ? 'Delete tags' : 'Delete description';
        },

        tagDeleteCopy() {
            const count = this.tagModalData?.tags?.length || 0;
            const parts = [];
            if (count) parts.push(count === 1 ? '1 tag' : `${count} tags`);
            if (this.tagModalData?.description) parts.push('the description');
            return `This removes ${parts.join(' and ')} from this tweet. Other tweets keep their tags. This can’t be undone.`;
        },

        requestDeleteTags() {
            this.tagConfirmError = '';
            this.tagDeleteConfirm = true;
            this.focusTagDialogControl('nook-td-confirm-cancel');
        },

        closeDeleteConfirm() {
            if (this.tagSaving) return;
            this.tagDeleteConfirm = false;
            this.focusTagDialogControl('nook-td-delete');
        },

        searchForTag(tag) {
            this.closeTagModal();
            this.searchQuery = 'tag:' + (/\s/.test(tag) ? `"${tag}"` : tag);
            this.search();
        },

        tagCountLabel(count) {
            return count === 1 ? '1 tweet' : `${Number(count || 0).toLocaleString()} tweets`;
        },

        // Suggestion label with the typed text in bold.
        tagOptionHtml(tag) {
            const query = this.tagSearchQuery.trim();
            const at = query ? tag.toLowerCase().indexOf(query.toLowerCase()) : -1;
            if (at < 0) return this.escapeHTML(tag);
            return this.escapeHTML(tag.slice(0, at))
                + '<b>' + this.escapeHTML(tag.slice(at, at + query.length)) + '</b>'
                + this.escapeHTML(tag.slice(at + query.length));
        },

        // Existing tags not already on the tweet, then an "Add new tag" row for unknown text.
        tagSuggestions() {
            const query = this.tagSearchQuery.trim().replace(/\s+/g, ' ');
            const folded = query.toLowerCase();
            const added = new Set(this.editableTags.map(tag => tag.toLowerCase()));
            const known = this.tagAutocompleteOptions || [];
            const options = known
                .filter(opt => !added.has(opt.tag.toLowerCase()) && (!folded || opt.tag.toLowerCase().includes(folded)))
                .map(opt => ({ tag: opt.tag, count: opt.count, isNew: false }));
            if (query && !known.some(opt => opt.tag.toLowerCase() === folded) && !added.has(folded)) {
                options.push({ tag: query, count: 0, isNew: true });
            }
            return options;
        },

        openTagSuggestions() {
            this.tagSearchDropdown = true;
            this.tagOptionIndex = -1;
            this.fetchTagAutocomplete(this.tagSearchQuery);
        },

        // Keeps the suggestion menu and its active row inside the dialog's scroll area.
        revealTagOptions() {
            const list = this.$refs?.tagOptions;
            if (!list || !list.getClientRects().length) return;
            const active = this.tagOptionIndex >= 0 && document.getElementById('nook-td-option-' + this.tagOptionIndex);
            (active || list).scrollIntoView({ block: 'nearest' });
        },

        pickTagSuggestion(opt) {
            this.addEditableTag(opt.tag);
            this.tagSearchDropdown = false;
            this.tagOptionIndex = -1;
            this.$refs?.tagSearchInput?.focus();
        },

        // Returns the removed tag's position so focus can move to its neighbour.
        removeEditableTag(tag) {
            const index = this.editableTags.indexOf(tag);
            if (index >= 0) this.editableTags = this.editableTags.filter(t => t !== tag);
            return index;
        },

        tagInputKeydown(event) {
            if (event.isComposing || event.keyCode === 229) return;
            const options = this.tagSuggestions();
            const open = this.tagSearchDropdown && options.length > 0;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const down = event.key === 'ArrowDown';
                if (!this.tagSearchDropdown) {
                    this.openTagSuggestions();
                    this.tagOptionIndex = down ? 0 : -1;
                    return;
                }
                if (!options.length) return;
                if (down) this.tagOptionIndex = (this.tagOptionIndex + 1) % options.length;
                else this.tagOptionIndex = this.tagOptionIndex <= 0 ? options.length - 1 : this.tagOptionIndex - 1;
                this.$nextTick?.(() => this.revealTagOptions());
            } else if (event.key === 'Enter') {
                if (event.metaKey || event.ctrlKey) return;
                event.preventDefault();
                if (open && this.tagOptionIndex >= 0) this.pickTagSuggestion(options[this.tagOptionIndex]);
                else if (this.tagSearchQuery.trim()) this.pickTagSuggestion({ tag: this.tagSearchQuery });
            } else if (event.key === 'Backspace' && !this.tagSearchQuery && this.editableTags.length) {
                event.preventDefault();
                this.editableTags = this.editableTags.slice(0, -1);
            } else if (event.key === 'Escape' && open) {
                event.preventDefault();
                event.stopPropagation();
                this.tagSearchDropdown = false;
                this.tagOptionIndex = -1;
            } else if (event.key === 'Tab') {
                this.tagSearchDropdown = false;
            }
        },

        async fetchTagAutocomplete(query) {
            const request = ++autocompleteRequest;
            try {
                const res = await fetch(`/api/v1/tags?q=${encodeURIComponent(query.trim())}`);
                if (res.ok && request === autocompleteRequest) {
                    const data = await res.json();
                    this.tagAutocompleteOptions = data.tags;
                    if (this.tagOptionIndex >= this.tagSuggestions().length) this.tagOptionIndex = -1;
                }
            } catch (_) {
                // Suggestions are optional: a failed lookup keeps the last list.
            }
        },

        addEditableTag(tag) {
            const trimmed = tag.trim().replace(/\s+/g, ' ');
            if(trimmed && !this.editableTags.find(t => t.toLowerCase() === trimmed.toLowerCase())) {
                this.editableTags.push(trimmed);
            }
            this.tagSearchQuery = '';
        },

        async saveTags() {
            if (this.tagSaving || !this.tagIsDirty()) return;
            // Text left in the tag field counts as a tag.
            if (this.tagSearchQuery.trim()) this.addEditableTag(this.tagSearchQuery);
            const generation = dialogGeneration;
            const tweetId = this.tagModalTweetId;
            const tags = [...this.editableTags];
            const description = this.editableDescription.trim();
            this.tagSaving = true;
            this.tagSearchDropdown = false;
            this.tagError = '';
            try {
                const res = await fetch(`/api/v1/tweets/${tweetId}/tags`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ tags, description })
                });
                if (!res.ok) throw new Error(`Server error: ${res.status}`);
                const { tags: savedData } = await res.json();
                this.updateTweetTagData(tweetId, savedData);
                // The request still updates its post, but a reopened editor owns
                // its own data, errors and pending state, even for the same post.
                if (generation !== dialogGeneration) return;
                if (savedData) {
                    this.tagModalData = savedData;
                    this.editableTags = [...savedData.tags];
                    this.editableDescription = savedData.description || '';
                    this.isEditingTags = false;
                } else {
                    this.closeTagModal();
                }
            } catch(e) {
                if (generation === dialogGeneration) {
                    this.tagError = 'Couldn’t save your changes. They’re still here, so you can try again.';
                }
            } finally {
                if (generation === dialogGeneration) this.tagSaving = false;
            }
        },

        // Runs from the dialog's Delete confirmation.
        async deleteTags() {
            if (!this.tagModalTweetId || this.tagSaving) return;
            const generation = dialogGeneration;
            const tweetId = this.tagModalTweetId;
            this.tagSaving = true;
            this.tagConfirmError = '';
            try {
                const res = await fetch(`/api/v1/tweets/${tweetId}/tags`, { method: 'DELETE' });
                if (!res.ok) throw new Error(`Server error: ${res.status}`);
                this.updateTweetTagData(tweetId, null);
                if (generation !== dialogGeneration) return;
                this.tagSaving = false;
                this.closeTagModal();
            } catch (e) {
                if (generation === dialogGeneration) {
                    this.tagConfirmError = 'Couldn’t delete. Nothing was changed. Try again.';
                }
            } finally {
                if (generation === dialogGeneration) this.tagSaving = false;
            }
        },
    };
}
