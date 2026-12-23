/**
 * Settings > Add-ons > Agent tagging: the owner's preferences agents get after the built-in
 * rules, and what agents' cleanups did to the tags, which the owner can undo here. Connecting an
 * agent is Setup's (features/setup-extras.js) and features/mcp-setup.js's.
 *
 * Its state and methods join the Add-ons page's component (features/addons.js), whose list
 * row shows how far tagging has come.
 */

// A cleanup can make hundreds of changes; each shows this many rows until asked for the rest.
const NOOK_AGENT_ROWS_SHOWN = 20;
// How long the preferences say they were saved, and offer to put back a deleted one.
const NOOK_AGENT_SAVED_MS = 2000;
const NOOK_AGENT_UNDO_MS = 8000;

let nookAgentPrefId = 0;
function nookAgentPref(text) {
    return { id: ++nookAgentPrefId, text };
}

// Preferences are saved as text, one to a line. An agent, or a pasted list, may have marked its
// lines as a list already.
function nookAgentPrefLines(text) {
    return text.split(/\n+/).map(line => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
}

// The name an agent goes by, from what its client reports, such as "claude-code 2.1.0".
function nookAgentName(client) {
    const name = client.replace(/\s+v?\d\S*$/, '').replace(/-mcp-client$/, '');
    return /^[a-z0-9-]+$/.test(name) ? name.replace(/(^|-)([a-z])/g, (_, gap, letter) => (gap && ' ') + letter.toUpperCase()) : name;
}

function nookAgentTagging() {
    return {
        agent: null,
        agentError: '',
        agentCleanups: [],
        // The IDs of the cleanups that are open, and of those showing every row.
        agentOpenCleanups: [],
        agentWholeCleanups: [],
        // The undo being saved: a cleanup's ID, with its row's key unless it is all of them.
        agentUndoBusy: '',
        agentUndoError: '',
        // The preferences' lines, and their text as saved; null until they load.
        agentPrefs: null,
        agentPrefsSaved: '',
        agentPrefsSaving: false,
        agentPrefsEditing: false,
        agentPrefsError: '',
        // What the heading says beside the buttons, and the deleted line its Undo puts back.
        agentPrefsNote: '',
        agentPrefRemoved: null,
        agentPrefsTimer: null,

        async refreshAgent() {
            // An agent can save preferences from its chat, so a page opened again reads them anew.
            if (this.nookAddon === 'agent-tagging') this.loadAgentPreferences();
            try {
                const [status, cleanups] = await Promise.all([
                    fetch('/api/agent-tagging/status'),
                    fetch('/api/agent-tagging/cleanups'),
                ]);
                if (!status.ok || !cleanups.ok) throw new Error('Could not load agent tagging');
                this.agent = await status.json();
                this.agentCleanups = (await cleanups.json()).cleanups;
                this.agentError = '';
            } catch (error) {
                this.agentError = error.message;
            }
        },

        agentState() {
            const agent = this.agent;
            if (!agent) return { kind: '', label: 'Loading…' };
            if (agent.claimed) return { kind: 'running', label: 'Tagging' };
            return { kind: '', label: agent.tagged ? `${agent.tagged.toLocaleString()} tagged` : 'Set up' };
        },

        async loadAgentPreferences() {
            try {
                const response = await fetch('/api/agent-tagging/preferences');
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not load your tagging preferences'));
                // Asked once they arrive: the owner may have been typing meanwhile.
                if (!this.agentPrefs || (!this.agentPrefsEditing && !this.agentPrefsChanged())) {
                    this.showAgentPreferences(nookAgentPrefLines(data.instructions || ''));
                }
                this.agentPrefsError = '';
            } catch (error) {
                this.agentPrefsError = error.message;
            }
        },

        // An empty list has one empty line, to type the first preference in.
        showAgentPreferences(lines) {
            this.agentPrefs = (lines.length ? lines : ['']).map(nookAgentPref);
            this.agentPrefsSaved = this.agentPrefsText();
        },

        agentPrefsText() {
            return (this.agentPrefs || []).map(pref => pref.text.trim()).filter(Boolean).join('\n');
        },

        agentPrefsChanged() {
            return this.agentPrefsText() !== this.agentPrefsSaved;
        },

        // Every edit saves as its line is left. One made while another saves goes out after it.
        async saveAgentPreferences() {
            if (this.agentPrefsSaving) return;
            this.agentPrefsSaving = true;
            this.agentPrefsError = '';
            try {
                while (this.agentPrefsChanged()) {
                    const text = this.agentPrefsText();
                    const response = await fetch('/api/agent-tagging/preferences', {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ instructions: text || null }),
                    });
                    const data = await response.json().catch(() => ({}));
                    if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not save your tagging preferences'));
                    this.agentPrefsSaved = text;
                    if (!this.agentPrefRemoved) this.noteAgentPreferences('Saved');
                }
            } catch (error) {
                this.agentPrefsError = error.message;
            } finally {
                this.agentPrefsSaving = false;
            }
        },

        noteAgentPreferences(note, removed = null) {
            clearTimeout(this.agentPrefsTimer);
            this.agentPrefsNote = note;
            this.agentPrefRemoved = removed;
            this.agentPrefsTimer = setTimeout(() => {
                this.agentPrefsNote = '';
                this.agentPrefRemoved = null;
            }, removed ? NOOK_AGENT_UNDO_MS : NOOK_AGENT_SAVED_MS);
        },

        // Editing shows each line's delete button; clicking into a line starts it as well. On touch
        // the cursor waits for a tap, so the keyboard doesn't cover the list.
        editAgentPreferences() {
            this.agentPrefsEditing = true;
            if (window.matchMedia('(hover: hover)').matches) this.focusAgentPref(this.agentPrefs.at(-1));
        },

        doneAgentPreferences() {
            document.activeElement?.blur();
            this.agentPrefsEditing = false;
        },

        // Goes to the empty line, or to a new one at the end.
        addAgentPref() {
            let empty = this.agentPrefs.find(pref => !pref.text);
            if (!empty) this.agentPrefs.push(empty = nookAgentPref(''));
            this.focusAgentPref(empty);
        },

        // Enter works as in a note: the text after the cursor moves to a new line below.
        splitAgentPref(pref, cursor) {
            if (!pref.text.trim()) return;
            const rest = nookAgentPref(cursor ? pref.text.slice(cursor).trim() : '');
            if (cursor) pref.text = pref.text.slice(0, cursor).trim();
            this.agentPrefs.splice(this.agentPrefIndex(pref) + (cursor ? 1 : 0), 0, rest);
            this.focusAgentPref(rest, 0);
        },

        // A pasted list becomes a line each.
        pasteAgentPrefs(pref, event) {
            const lines = nookAgentPrefLines(event.clipboardData.getData('text'));
            if (lines.length < 2) return;
            event.preventDefault();
            const added = lines.map(nookAgentPref);
            this.agentPrefs.splice(this.agentPrefIndex(pref) + (pref.text ? 1 : 0), pref.text ? 0 : 1, ...added);
            this.focusAgentPref(added.at(-1));
            this.saveAgentPreferences();
        },

        // Leaving a line saves it, and an empty one goes unless it's the only one. Removing the
        // line being edited leaves it too, when it's already off the list; and switching to
        // another window isn't leaving it, though the browser says so.
        leaveAgentPref(pref, element) {
            if (element === document.activeElement) return;
            pref.text = pref.text.trim();
            const index = this.agentPrefIndex(pref);
            if (!pref.text && index >= 0 && this.agentPrefs.length > 1) this.agentPrefs.splice(index, 1);
            this.saveAgentPreferences();
        },

        removeAgentPref(pref, { focus = false } = {}) {
            const index = this.agentPrefIndex(pref);
            if (index < 0) return;
            const next = this.agentPrefs[index - 1] || this.agentPrefs[index + 1];
            this.agentPrefs.splice(index, 1);
            if (!this.agentPrefs.length) this.agentPrefs.push(nookAgentPref(''));
            if (pref.text) this.noteAgentPreferences('Removed', { pref, index });
            if (focus && next) this.focusAgentPref(next);
            this.saveAgentPreferences();
        },

        restoreAgentPref() {
            const { pref, index } = this.agentPrefRemoved;
            this.agentPrefRemoved = null;
            this.agentPrefs = this.agentPrefs.filter(other => other.text);
            this.agentPrefs.splice(index, 0, pref);
            this.saveAgentPreferences();
        },

        agentPrefIndex(pref) {
            return this.agentPrefs.findIndex(other => other.id === pref.id);
        },

        // Looked up from the document: a handler whose own line was just removed has no $root.
        focusAgentPref(pref, cursor = pref.text.length) {
            this.$nextTick(() => {
                const field = document.querySelector(`[data-pref="${pref.id}"]`);
                field?.focus();
                field?.setSelectionRange(cursor, cursor);
            });
        },

        // Grows a line's field with its text.
        fitAgentPref(element) {
            element.style.height = 'auto';
            element.style.height = `${element.scrollHeight}px`;
        },

        agentCleanupWhen(cleanup) {
            const at = cleanup.created_at * 1000, date = new Date(at), yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            const day = date.toDateString() === new Date().toDateString() ? 'Today'
                : date.toDateString() === yesterday.toDateString() ? 'Yesterday'
                    : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
            return `${day}, ${nookClock(at)}`;
        },

        // What a closed cleanup says: how many tags it changed, and how many of those were undone.
        agentCleanupSummary(cleanup) {
            const count = cleanup.changes.length, undone = cleanup.changes.filter(change => change.undone).length;
            const tags = `${count.toLocaleString()} ${count === 1 ? 'tag' : 'tags'}`;
            const state = !undone ? '' : undone === count ? ' · Undone' : ` · ${undone.toLocaleString()} undone`;
            return (cleanup.client ? `${nookAgentName(cleanup.client)} tidied ${tags}` : `Tidied ${tags}`) + state;
        },

        toggleAgentCleanup(cleanup) {
            this.agentOpenCleanups = this.agentOpenCleanups.includes(cleanup.id)
                ? this.agentOpenCleanups.filter(id => id !== cleanup.id) : [...this.agentOpenCleanups, cleanup.id];
        },

        // A row holds every tag that became the same one; a dropped tag has its own. Each says itself
        // what can be undone. An expression reading both the cleanup and the row would miss an undo:
        // Alpine runs it once per flush, and the cleanup's new value reaches it before the row's.
        agentRows(cleanup) {
            const rows = new Map();
            for (const change of cleanup.changes) {
                const key = change.into ? `into:${change.into}` : `drop:${change.number}`;
                if (!rows.has(key)) rows.set(key, { key, into: change.into, tags: [], numbers: [] });
                const row = rows.get(key);
                row.tags.push({ number: change.number, name: change.tag, undone: change.undone, detail: this.agentChangeDetail(change) });
                if (!change.undone) row.numbers.push(change.number);
            }
            return [...rows.values()].map(row => ({ ...row, undone: !row.numbers.length, canUndo: cleanup.undoable && !!row.numbers.length }));
        },

        agentShownRows(cleanup) {
            const rows = this.agentRows(cleanup);
            return this.agentWholeCleanups.includes(cleanup.id) ? rows : rows.slice(0, NOOK_AGENT_ROWS_SHOWN);
        },

        agentRowsHidden(cleanup) {
            return this.agentRows(cleanup).length - this.agentShownRows(cleanup).length;
        },

        // A row in words, for its Undo button.
        agentRowText(row) {
            const names = row.tags.map(tag => tag.name).join(', ');
            return row.into ? `${names} to ${row.into}` : `${names} removed`;
        },

        agentChangeDetail(change) {
            // A cleanup recorded before its posts were counted has none.
            const posts = change.posts === null ? ''
                : `${change.posts.toLocaleString()} ${change.posts === 1 ? 'post' : 'posts'}`;
            return [posts, change.why].filter(Boolean).join(' · ');
        },

        // One row left to undo has its own button.
        agentCanUndoAll(cleanup) {
            return this.agentRows(cleanup).filter(row => row.canUndo).length > 1;
        },

        agentUndoKey(cleanup, row = null) {
            return `${cleanup.id}:${row?.key ?? 'all'}`;
        },

        // The server undoes one tag's change, or the whole cleanup, at a time.
        async undoAgentCleanup(cleanup, row = null) {
            if (this.agentUndoBusy) return;
            this.agentUndoBusy = this.agentUndoKey(cleanup, row);
            this.agentUndoError = '';
            try {
                for (const request of row ? row.numbers.map(number => ({ number })) : [{}]) {
                    const response = await fetch(`/api/agent-tagging/cleanups/${cleanup.id}/undo`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(request),
                    });
                    const data = await response.json().catch(() => ({}));
                    if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not undo the cleanup'));
                    this.agentCleanups = this.agentCleanups.map(item => (item.id === data.id ? data : item));
                }
            } catch (error) {
                this.agentUndoError = error.message;
                // It may have been undone in another tab, so show how it stands.
                await this.refreshAgent();
            } finally {
                this.agentUndoBusy = '';
            }
        },
    };
}
