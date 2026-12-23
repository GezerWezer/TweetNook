/**
 * Settings > Add-ons > Agent tagging: how far an AI agent has tagged the archive, the prompt
 * that starts a run, the owner's preferences agents get after the built-in rules, and what agents'
 * cleanups did to the tags, which the owner can undo here. Connecting an agent is
 * features/mcp-setup.js's.
 *
 * Its state and methods join the Add-ons page's component (features/addons.js), whose list
 * row shows the same status.
 */

function nookAgentTagging() {
    return {
        agent: null,
        agentError: '',
        agentCleanups: [],
        // The undo being saved: a cleanup's ID, and its change's number unless it is all of them.
        agentUndoBusy: '',
        agentUndoError: '',
        // The saved preferences and the built-in rules, and the text being edited.
        agentPrefs: null,
        agentPrefsDraft: '',
        agentPrefsBusy: false,
        agentPrefsError: '',
        agentPrefsSaved: false,

        async refreshAgent() {
            this.loadMcpAccess();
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
            if (!agent) return { kind: 'loading', label: 'Loading…' };
            if (agent.claimed) return { kind: 'running', label: 'Tagging' };
            if (!agent.tagged) return { kind: 'off', label: 'Not connected' };
            return { kind: 'ready', label: `${agent.tagged.toLocaleString()} tagged` };
        },

        agentTotal() {
            return this.agent ? this.agent.tagged + this.agent.left : 0;
        },

        agentSummary() {
            if (!this.agent) return '';
            if (!this.agentTotal()) return 'No posts to tag yet.';
            return `${this.agent.tagged.toLocaleString()} of ${this.agentTotal().toLocaleString()} posts tagged`;
        },

        agentDetail() {
            const agent = this.agent;
            if (!agent) return '';
            const parts = [];
            if (agent.claimed) parts.push(`${agent.claimed.toLocaleString()} being tagged now`);
            if (agent.audited) parts.push(`${agent.audited.toLocaleString()} audited`);
            if (agent.new_tags_since_cleanup) {
                parts.push(`${agent.new_tags_since_cleanup.toLocaleString()} new tags since the last cleanup`);
            }
            return parts.join(' · ');
        },

        agentPercent() {
            const total = this.agentTotal();
            return total ? (100 * this.agent.tagged) / total : 0;
        },

        async loadAgentPreferences() {
            try {
                const response = await fetch('/api/agent-tagging/preferences');
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not load your tagging preferences'));
                // Asked once they arrive: the owner may have been typing meanwhile.
                const editing = this.agentPrefsDirty();
                this.agentPrefs = { instructions: data.instructions || '', rules: nookAgentRules(data.default_rules) };
                if (!editing) this.agentPrefsDraft = this.agentPrefs.instructions;
                this.agentPrefsError = '';
            } catch (error) {
                this.agentPrefsError = error.message;
            }
        },

        // Spaces around the text don't count: the server trims them.
        agentPrefsDirty() {
            return !!this.agentPrefs && this.agentPrefsDraft.trim() !== this.agentPrefs.instructions;
        },

        agentPrefsState() {
            if (this.agentPrefsDirty()) return 'Unsaved changes';
            return this.agentPrefsSaved ? 'Saved' : '';
        },

        resetAgentPreferences() {
            this.agentPrefsDraft = this.agentPrefs.instructions;
            this.agentPrefsError = '';
        },

        // Empties the box only, so a slip can be discarded; saving it removes the preferences.
        clearAgentPreferences() {
            this.agentPrefsDraft = '';
            this.agentPrefsSaved = false;
        },

        async saveAgentPreferences() {
            if (this.agentPrefsBusy || !this.agentPrefsDirty()) return;
            this.agentPrefsBusy = true;
            this.agentPrefsError = '';
            try {
                const response = await fetch('/api/agent-tagging/preferences', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ instructions: this.agentPrefsDraft.trim() || null }),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not save your tagging preferences'));
                this.agentPrefs = { ...this.agentPrefs, instructions: data.instructions || '' };
                this.agentPrefsDraft = this.agentPrefs.instructions;
                this.agentPrefsSaved = true;
            } catch (error) {
                this.agentPrefsError = error.message;
            } finally {
                this.agentPrefsBusy = false;
            }
        },

        agentCleanupHeading(cleanup) {
            const day = new Date(cleanup.created_at * 1000).toLocaleDateString();
            const who = cleanup.client ? ` by ${cleanup.client}` : '';
            const count = cleanup.changes.length;
            return `Cleaned${who} on ${day}: ${count.toLocaleString()} ${count === 1 ? 'change' : 'changes'}`;
        },

        agentChangeText(change) {
            const into = change.into ? ` → ${change.into}` : '';
            // A cleanup recorded before its posts were counted has none.
            const posts = change.posts === null ? ''
                : ` (${change.posts.toLocaleString()} ${change.posts === 1 ? 'post' : 'posts'})`;
            return `${nookAgentAction(change.action)} ${change.tag}${into}${posts}`;
        },

        // One change left to undo has its own button.
        agentCanUndoAll(cleanup) {
            return cleanup.undoable && cleanup.changes.filter(change => !change.undone).length > 1;
        },

        agentUndoKey(cleanup, number = null) {
            return `${cleanup.id}:${number ?? 'all'}`;
        },

        async undoAgentCleanup(cleanup, number = null) {
            if (this.agentUndoBusy) return;
            this.agentUndoBusy = this.agentUndoKey(cleanup, number);
            this.agentUndoError = '';
            try {
                const response = await fetch(`/api/agent-tagging/cleanups/${cleanup.id}/undo`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(number === null ? {} : { number }),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not undo the cleanup'));
                this.agentCleanups = this.agentCleanups.map(item => (item.id === data.id ? data : item));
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

// The rules come wrapped at a fixed width, which would break every line twice in a narrower box.
// Joins each paragraph and list item back into one line for the page to wrap.
function nookAgentRules(rules) {
    return rules.replace(/([^\n])\n(?!\n|- |\d+\. |$)\s*/g, '$1 ').trim();
}

function nookAgentAction(action) {
    return { merge: 'Merge', rename: 'Rename', drop: 'Drop' }[action] || action;
}
