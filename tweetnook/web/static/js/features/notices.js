/**
 * Notices the server raises, listed under Settings → Notifications: opening and dismissing them.
 */

function noticeMethods() {
    return {
        notices: [],
        noticesVersion: null,

        // The badges count problems, as the list shows them, not every time one was reported.
        get noticeCount() {
            return this.noticeGroups(false).length;
        },

        // A job that fails the same way on every run reports it each time. Those share one
        // entry, which stands for the latest and carries the ids of all of them.
        noticeGroups(dismissed) {
            const groups = new Map();
            for (const notice of this.notices) {
                if (!!notice.dismissed !== dismissed) continue;
                const key = JSON.stringify([notice.title, notice.message, notice.action]);
                const group = groups.get(key);
                if (group) group.ids.push(notice.id);
                else groups.set(key, { ...notice, ids: [notice.id] });
            }
            return [...groups.values()];
        },

        // A failed run's notice is titled with its command, as run history is.
        noticeHeading(notice) {
            const title = String(notice.title || '');
            const heading = title.startsWith('tweetnook ') ? `${nookRunTitle(title)} failed` : title;
            return notice.ids.length > 1 ? `${heading} ${notice.ids.length} times` : heading;
        },

        // Names the place openNotice() goes to.
        noticeActionLabel(notice) {
            if (notice.action === 'activity') return notice.run_id ? 'View log' : 'Open Jobs';
            if (notice.action === 'agent-tagging') return 'Set up agent tagging';
            return notice.action === 'schedule' ? 'Open Sync' : 'Open Setup';
        },

        async fetchNotices() {
            try {
                await this.applyNoticesResponse(await fetch('/api/notices'));
            } catch (_) { /* The next notices event retries. */ }
        },

        // Writes answer with the inbox too, carrying the version of their own change, so the
        // notices event that follows doesn't fetch it again. A write's answer older than the
        // list already shown (a notice raised meanwhile) is dropped; a fetch always applies,
        // since a restarted server counts versions from zero again.
        async applyNoticesResponse(response, write = false) {
            if (!response.ok) return;
            const data = await response.json();
            if (write && this.noticesVersion !== null && data.version < this.noticesVersion) return;
            this.notices = data.notices || [];
            this.noticesVersion = data.version ?? null;
        },

        // The event stream's `notices` event says when the list changed.
        applyNoticesVersion(version) {
            if (version !== this.noticesVersion) this.fetchNotices();
        },

        async dismissNotices(ids) {
            await this.applyNoticesResponse(await fetch('/api/notices/dismiss', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids }),
            }), true);
        },

        async dismissAllNotices() {
            await this.applyNoticesResponse(await fetch('/api/notices/dismiss-all', { method: 'POST' }), true);
        },

        async clearDismissedNotices() {
            await this.applyNoticesResponse(await fetch('/api/notices/dismissed', { method: 'DELETE' }), true);
        },

        // Notices raised by a run open that run's log in Settings → Logs.
        openNoticeLog(notice) {
            nookSettingsNavigate(this, 'logs');
            this.nookLogOpenRunId = notice.run_id;
        },

        openNotice(notice) {
            if (notice.action === 'activity') {
                if (notice.run_id) this.openNoticeLog(notice);
                else this.openActivityDrawer();
                return;
            }
            if (notice.action === 'agent-tagging') {
                nookOpenAddon(this, notice.action);
                return;
            }
            if (notice.action !== 'schedule') {
                this.openSetup();
                return;
            }
            this.openSettings();
            nookSettingsNavigate(this, 'sync');
        },
    };
}
