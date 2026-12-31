/**
 * Post details' tabs, and its History: when the post was on X, missing or protected, then its
 * Community notes. Its fields and methods join tagDialog()'s component
 * (features/tag-dialog.js).
 *
 * Both lists are timelines of stretches, newest first: a stretch is a time in one state,
 * and rows under its heading say what happened in it. A row is only for a change. Checks
 * that found nothing new show as one, the latest, and an earlier stretch's heading already
 * dates the change that began it.
 */

const HISTORY_STATES = { available: 'on', unavailable: 'missing', protected: 'protected' };
const HISTORY_STATE_NAMES = { on: 'On X', missing: 'Missing from X', protected: 'Protected account' };
const HISTORY_SOURCES = { check: 'FxEmbed', fxtwitter: 'FxEmbed', login: 'Your login' };
// Why X doesn't show the post: while it lasts, and once it's over.
const HISTORY_REASONS = {
    protected_account: ['The account is protected.', 'The account was protected.'],
    suspended_account: ['The account is suspended.', 'The account was suspended.'],
    account_missing: ['The account no longer exists.', 'The account was gone.'],
    deleted_by_author: ['Deleted by its author.', 'Deleted by its author.'],
    archive_deleted: ['Deleted from X.', 'Deleted from X.'],
    withheld: ['Withheld in your location.', 'Withheld in your location.'],
    not_found: ['X can’t find it.', 'X couldn’t find it.'],
    unavailable_unknown: ['X gives no reason.', ''],
};
const HISTORY_DAY_MS = 864e5;
// A post is saved and its thread fetched moments apart; to the reader that's one event.
const HISTORY_SAVED_TOGETHER_MS = 6e5;

// Unchanged copies from X's XDS icon set, as the other features' icons are.
const HISTORY_ICONS = {
    on: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20m-1.37 11.54-1.96-1.78-1.34 1.48 3.54 3.22 5.41-6.84-1.56-1.24z"/></svg>', // checkmark-circle-fill
    missing: MISSING_ICON,
    protected: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1.5a5 5 0 0 1 5 5v.75q.33.08.64.23a5 5 0 0 1 2.38 2.38c.27.56.38 1.17.43 1.85q.06 1 .05 2.54.01 1.54-.05 2.54a5 5 0 0 1-.43 1.85 5 5 0 0 1-2.38 2.38c-.56.27-1.17.38-1.85.43q-1 .06-2.54.05h-2.5q-1.54.01-2.54-.05a5 5 0 0 1-1.85-.43 5 5 0 0 1-2.38-2.38 5 5 0 0 1-.43-1.85q-.06-1-.05-2.54-.01-1.54.05-2.54c.05-.68.16-1.29.43-1.85A5 5 0 0 1 7 7.25V6.5a5 5 0 0 1 5-5M9.5 15h5v-2h-5zM12 3.5a3 3 0 0 0-3 3v.51L10.75 7h3.9l.35.01V6.5a3 3 0 0 0-3-3"/></svg>', // lock-locked-fill
    note: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 12a6 6 0 0 1 6 6v2H6v-2a6 6 0 0 1 6-6m-6.24 1A8 8 0 0 0 4 18v1H0v-1a5 5 0 0 1 5-5zM19 13a5 5 0 0 1 5 5v1h-4v-1c0-1.9-.66-3.63-1.76-5zM4.25 5.5a3 3 0 1 1 0 6 3 3 0 0 1 0-6m15.5 0a3 3 0 1 1 0 6 3 3 0 0 1 0-6M12 3.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7"/></svg>', // the feed's note icon
    none: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 13H8v-2h8z"/><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20m0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16"/></svg>', // minus-circle
};

// The year shows only when it isn't this one, or for a date too far ahead to be read as next.
const historyDateFormat = (dates, options) => {
    const now = Date.now();
    const plain = dates.every(date => date.getFullYear() === new Date(now).getFullYear()
        || (date > now && date - now < 300 * HISTORY_DAY_MS));
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', ...(plain ? {} : { year: 'numeric' }), ...options });
};
const historyDay = date => historyDateFormat([date]).format(date);
const historyMoment = date => historyDateFormat([date], { hour: 'numeric', minute: '2-digit' }).format(date);
// A stretch with no end is still going.
function historyRange(from, to) {
    if (to) return historyDateFormat([from, to]).formatRange(from, to);
    const day = historyDay(from);
    return day === historyDay(new Date()) ? 'Today' : `${day} – today`;
}

/**
 * A post's life as stretches, newest first: { state, reason, from, to, rows, gap }. `to` is
 * the last time it was seen in that state. `gap` is the time before the next newer stretch,
 * when it changed without anyone seeing.
 */
function postTimeline(createdAt, history) {
    const time = value => {
        const date = value ? new Date(value) : null;
        return date && !Number.isNaN(date.getTime()) ? date : null;
    };
    const saved = event => event.via === 'archive';
    const events = (history?.events || [])
        // Notes have their own timeline, and a lookup that settled nothing changed nothing.
        .filter(event => time(event.at) && (saved(event) || HISTORY_STATES[event.status]))
        .map(event => ({ ...event, at: time(event.at) }));
    // A check that found nothing new isn't an event, only the status's last check.
    const checked = time(history?.status?.last_checked_at);
    if (checked && !events.some(event => event.via === 'check' && event.at >= checked)) {
        events.push({ at: checked, type: 'checked', via: 'check' });
    }
    // Oldest first; a post was saved before anything was noticed about it in the same moment.
    events.sort((a, b) => a.at - b.at || saved(b) - saved(a));

    const stretches = [];
    const open = (state, at) => {
        const previous = stretches.at(-1);
        if (previous) previous.gap = { from: previous.to, to: at };
        stretches.push({ state, reason: null, from: at, to: at, gap: null, rows: [] });
        return stretches.at(-1);
    };
    const posted = time(createdAt);
    if (posted) open('on', posted).rows.push({ at: posted, text: 'Posted' });

    let lastSave = null;
    let threadSaved = false;
    for (const event of events) {
        let current = stretches.at(-1);
        // Saving a post means it was on X; a routine check found whatever it was before.
        const state = HISTORY_STATES[event.status] || current?.state || (saved(event) ? 'on' : null);
        if (!state) continue;
        const reason = state === 'missing' && event.reason !== 'unavailable_unknown' ? event.reason || null : null;
        // A check that can't tell why doesn't end a stretch whose reason is known, and the
        // first to learn the reason explains the whole stretch.
        const opens = state !== current?.state || (reason && current.reason && reason !== current.reason);
        if (opens) current = open(state, event.at);
        current.reason = reason || current.reason;
        current.to = event.at;

        const row = { at: event.at, source: HISTORY_SOURCES[event.via] || '' };
        if (saved(event)) {
            const name = event.collection === 'tweets' ? 'your tweets' : event.collection;
            row.text = event.type === 'saved' && name ? `Saved to ${name}` : 'Saved with a related tweet';
            current.rows.push(row);
            lastSave = row;
            continue;
        }
        if (event.type === 'thread_saved' && !threadSaved) {
            threadSaved = true;
            if (lastSave && event.at - lastSave.at < HISTORY_SAVED_TOGETHER_MS) {
                lastSave.text += ', with its thread';
                continue;
            }
            row.text = 'Thread saved';
        } else {
            row.text = !opens || stretches.length === 1 ? 'Last checked'
                : { on: 'Back on X', missing: 'Found missing', protected: 'Found protected' }[state];
            row.routine = !opens;
            row.opens = opens;
        }
        current.rows.push(row);
    }

    const newest = stretches.at(-1);
    for (const stretch of stretches) {
        const latest = stretch.rows.at(-1);
        stretch.rows = stretch.rows
            .filter(row => (row.routine ? stretch === newest && row === latest : stretch === newest || !row.opens))
            .reverse();
    }
    if (newest) newest.current = true;
    return stretches.reverse();
}

/**
 * A post's Community notes as stretches, newest first: { state, from, to, note }. The state
 * is `note` while a version shows, `earlier` for one that was replaced or taken down, and
 * `none` for a time without one.
 */
function noteTimeline(versions) {
    const time = value => (value ? new Date(value) : null);
    const notes = (versions || []).map(version => ({
        state: version.current ? 'note' : 'earlier',
        from: time(version.first_seen_at),
        to: version.current ? null : time(version.removed_at),
        note: version,
    }));
    const stretches = [...notes];
    for (const { to } of notes) {
        // Versions can overlap, so a note's end leaves the post without one only when no
        // other was up at that moment.
        if (!to || stretches.some(stretch => stretch.state === 'none' && +stretch.from === +to)) continue;
        if (notes.some(other => (!other.from || other.from <= to) && (other.state === 'note' || other.to > to))) continue;
        const later = notes.map(other => other.from).filter(from => from > to);
        stretches.push({ state: 'none', from: to, to: later.length ? new Date(Math.min(...later)) : null, note: null });
    }
    return stretches.sort((a, b) => (b.state === 'note') - (a.state === 'note') || (b.from || 0) - (a.from || 0));
}

function historyStretchHtml({ state, icon, name, from, to, text = '', rows = '' }) {
    // A replaced note can lack a date at either end, so only a lasting state runs to today.
    let range = '';
    if (from && (to || state !== 'earlier')) range = historyRange(from, to);
    else if (from) range = historyDay(from);
    else if (to) range = `Until ${historyDay(to)}`;
    const exact = [from && historyMoment(from), to && historyMoment(to)].filter(Boolean).join(' – ');
    return html`<li class="nook-timeline-stretch is-${state}">
        <div class="nook-timeline-top">
            <div class="nook-timeline-head"><span class="nook-timeline-icon">${rawHTML(HISTORY_ICONS[icon])}</span><h4>${name}</h4><span class="nook-timeline-range" title="${exact}">${range}</span></div>
            ${text && html`<p class="nook-timeline-reason">${text}</p>`}
        </div>
        ${rows}
    </li>`;
}

function postHistoryMethods() {
    let request = 0;
    return {
        // The page shown: details, text or history.
        postTab: 'details',
        // { events, status, notes } once History has loaded.
        postHistory: null,
        postHistoryLoading: false,
        postHistoryError: '',
        // The part of History to bring into view once it has loaded: '' or notes.
        postHistorySection: '',

        openPostHistory(tab = 'details', section = '') {
            request++;
            this.postHistory = null;
            this.postHistoryLoading = false;
            this.postHistoryError = '';
            this.postHistorySection = section;
            this.showPostTab(tab);
        },

        // Text is only for a post with pictures or videos.
        postTabs() {
            return [
                ['details', 'Details'],
                ...(this.tagMediaItems.length ? [['text', 'Text']] : []),
                ['history', 'History'],
            ];
        },

        showPostTab(tab) {
            this.postTab = tab;
            // What Text marks on the post comes and goes with it. The item it starts on may be
            // further along the post than the first.
            this.linkTagMedia({ reveal: this.tagMediaIndex > 0 });
            // History loads on any tab, to be there by the time someone gets to it. After a
            // failure only its own tab tries again.
            if (this.postHistory || this.postHistoryLoading || (this.postHistoryError && tab !== 'history')) return;
            this.loadPostHistory();
        },

        // The arrow keys, Home and End move between the tabs, as on the archive's.
        postTabKeydown(event) {
            const tabs = this.postTabs().map(([tab]) => tab);
            const at = tabs.indexOf(this.postTab);
            const next = {
                ArrowRight: tabs[(at + 1) % tabs.length],
                ArrowLeft: tabs[(at - 1 + tabs.length) % tabs.length],
                Home: tabs[0],
                End: tabs.at(-1),
            }[event.key];
            if (!next) return;
            event.preventDefault();
            this.showPostTab(next);
            document.getElementById(`nook-td-tab-${next}`)?.focus();
        },

        async loadPostHistory() {
            if (this.isDemo) {
                this.postHistoryError = 'History isn’t available in the demo.';
                return;
            }
            const generation = ++request;
            const id = encodeURIComponent(this.tagModalTweetId);
            this.postHistoryLoading = true;
            this.postHistoryError = '';
            try {
                const [history, notes] = await Promise.all(['history', 'notes'].map(async part => {
                    const res = await fetch(`/api/v1/tweets/${id}/${part}`);
                    if (!res.ok) throw new Error(`Server error: ${res.status}`);
                    return res.json();
                }));
                // A reopened dialog shows its own post's history, never an older request's.
                if (generation !== request) return;
                this.postHistory = { events: history.events, status: history.status, notes: notes.versions };
                if (this.postHistorySection) {
                    // Only this page may scroll, not the feed behind it.
                    this.$nextTick(() => {
                        const page = document.getElementById('nook-td-page-history');
                        const section = document.getElementById('nook-td-notes');
                        if (page && section) page.scrollTop += section.getBoundingClientRect().top - page.getBoundingClientRect().top;
                    });
                }
            } catch (_) {
                if (generation === request) this.postHistoryError = 'Couldn’t load this tweet’s history.';
            } finally {
                if (generation === request) this.postHistoryLoading = false;
            }
        },

        postHistoryHtml() {
            if (!this.postHistory) return '';
            const stretches = postTimeline(this.tagModalTweet()?.created_at, this.postHistory);
            const nextCheck = this.postHistory.status?.next_login_check_at;
            const items = stretches.map((stretch, index) => {
                const reason = HISTORY_REASONS[stretch.reason] || HISTORY_REASONS.unavailable_unknown;
                const text = stretch.state !== 'missing' ? '' : [
                    reason[stretch.current ? 0 : 1],
                    stretch.current && nextCheck && new Date(nextCheck) > Date.now() && `Next check ${historyDay(new Date(nextCheck))}.`,
                ].filter(Boolean).join(' ');
                const rows = stretch.rows.map(row => html`<li class="nook-timeline-row"><span class="nook-timeline-text">${row.text}${row.source && html`<span class="nook-timeline-source">${row.source}</span>`}</span><time datetime="${row.at.toISOString()}">${historyMoment(row.at)}</time></li>`);
                return html`${historyStretchHtml({
                    state: stretch.state, icon: stretch.state, name: HISTORY_STATE_NAMES[stretch.state],
                    from: stretch.from, to: stretch.current ? null : stretch.to, text,
                    rows: rows.length > 0 && html`<ul class="nook-timeline-rows">${rows}</ul>`,
                })}${index + 1 < stretches.length && this.postHistoryGap(stretches[index + 1], index ? null : stretch)}`;
            });
            if (!items.length) return String(html`<p class="nook-td-section nook-td-empty">No history recorded yet.</p>`);
            return String(html`<section class="nook-td-section" aria-label="Availability"><ol class="nook-timeline">${items}</ol></section>${this.postNotesHtml()}`);
        },

        // The dotted time between two stretches. The one before the current state says how
        // long the change could have taken, unless that was a day or less.
        postHistoryGap({ gap, state }, into) {
            const days = Math.round((gap.to - gap.from) / HISTORY_DAY_MS);
            const change = { missing: 'Went missing', protected: 'Went private', on: 'Came back' }[into?.state];
            const named = into && into.state !== state && days > 1;
            return html`<li class="nook-timeline-gap">${named && html`<span class="nook-timeline-text">${`${change} in these ${days} days`}</span><span class="nook-timeline-range">${historyRange(gap.from, gap.to)}</span>`}</li>`;
        },

        postNotesHtml() {
            const stretches = noteTimeline(this.postHistory.notes);
            if (!stretches.length) return '';
            const names = { note: 'Current note', earlier: 'Earlier note', none: 'No note' };
            const items = stretches.map((stretch, index) => html`${historyStretchHtml({
                state: stretch.state, icon: stretch.note ? 'note' : 'none', name: names[stretch.state],
                from: stretch.from, to: stretch.to,
                rows: stretch.note && html`<div class="nook-timeline-note community-note-body">${rawHTML(this.formatCommunityNoteText({
                    text: stretch.note.text, links: noteVersionLinks(stretch.note),
                }))}</div>`,
            })}${index + 1 < stretches.length && html`<li class="nook-timeline-gap"></li>`}`);
            return html`<section class="nook-td-section nook-td-notes" id="nook-td-notes" aria-labelledby="nook-td-notes-heading">
                <div class="nook-td-section-head"><h3 id="nook-td-notes-heading">Community notes</h3></div>
                <ol class="nook-timeline">${items}</ol>
            </section>`;
        },
    };
}

// A version keeps X's raw link entities; the app's posts have them as start, end and url.
function noteVersionLinks(version) {
    return (version.entities || [])
        .map(entity => ({ start: entity.fromIndex, end: entity.toIndex, url: entity.ref?.url, expanded_url: entity.ref?.expanded_url }))
        .filter(link => link.url && link.end > link.start)
        .sort((a, b) => a.start - b.start);
}
