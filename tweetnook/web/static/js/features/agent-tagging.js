/**
 * Settings > Add-ons > Agent tagging: how far an AI agent has tagged the archive, the prompt
 * that starts a run, the owner's preferences agents get after the built-in rules, and the cleanup
 * plans agents propose, which change nothing until the owner applies them here. Connecting an
 * agent is features/mcp-setup.js's.
 *
 * Its state and methods join the Add-ons page's component (features/addons.js), whose list
 * row shows the same status.
 */

function nookAgentTagging() {
    return {
        agent: null,
        agentPlans: [],
        agentError: '',
        agentBusy: '',
        agentConfirm: null,
        // Change numbers to leave out of each plan: { [planId]: [number, ...] }.
        agentSkipped: {},
        agentOutcome: null,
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
                const [status, plans] = await Promise.all([
                    fetch('/api/agent-tagging/status'),
                    fetch('/api/agent-tagging/cleanup-plans'),
                ]);
                if (!status.ok || !plans.ok) throw new Error('Could not load agent tagging');
                this.agent = await status.json();
                this.agentPlans = (await plans.json()).plans.filter(plan => plan.state === 'pending');
                this.agentError = '';
            } catch (error) {
                this.agentError = error.message;
            }
        },

        agentState() {
            const agent = this.agent;
            if (!agent) return { kind: 'loading', label: 'Loading…' };
            if (agent.pending_plan) return { kind: 'setup', label: 'Plan to review' };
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

        agentPlanHeading(plan) {
            const day = new Date(plan.created_at * 1000).toLocaleDateString();
            const who = plan.client ? ` by ${plan.client}` : '';
            return `Proposed${who} on ${day}: ${plan.changes.length} ${plan.changes.length === 1 ? 'change' : 'changes'}. Untick any to leave out.`;
        },

        agentChangeText(change) {
            const into = change.into ? ` → ${change.into}` : '';
            const posts = `${change.posts.toLocaleString()} ${change.posts === 1 ? 'post' : 'posts'}`;
            return `${nookAgentAction(change.action)} ${change.tag}${into} (${posts})`;
        },

        agentIncluded(plan, number) {
            return !(this.agentSkipped[plan.id] || []).includes(number);
        },

        agentToggle(plan, number, included) {
            const skipped = new Set(this.agentSkipped[plan.id] || []);
            if (included) skipped.delete(number);
            else skipped.add(number);
            this.agentSkipped = { ...this.agentSkipped, [plan.id]: [...skipped].sort((a, b) => a - b) };
        },

        agentApplyCount(plan) {
            return plan.changes.length - (this.agentSkipped[plan.id] || []).length;
        },

        async decideAgentPlan(plan, decision) {
            this.agentConfirm = null;
            this.agentBusy = `${decision}:${plan.id}`;
            this.agentError = '';
            let failure = '';
            try {
                const apply = decision === 'apply';
                const response = await fetch(`/api/agent-tagging/cleanup-plans/${plan.id}/${decision}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: apply ? JSON.stringify({ skip: this.agentSkipped[plan.id] || [] }) : undefined,
                });
                const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, `Could not ${decision} the plan`));
                this.agentOutcome = apply ? { plan: plan.id, lines: data.outcome } : null;
                const { [plan.id]: _decided, ...skipped } = this.agentSkipped;
                this.agentSkipped = skipped;
            } catch (error) {
                failure = error.message;
            } finally {
                this.agentBusy = '';
            }
            await this.refreshAgent();
            // After the refresh, which clears an earlier load error.
            if (failure) this.agentError = failure;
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
