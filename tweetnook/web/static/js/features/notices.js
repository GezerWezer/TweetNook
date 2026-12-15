/**
 * Notices the server raises, listed under Settings → Notifications: opening and dismissing them.
 */

function noticeMethods() {
    return {
        notices: [],
        noticesVersion: null,

        get noticeCount() {
            return this.notices.filter(n => !n.dismissed).length;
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

        async dismissNotice(id) {
            await this.applyNoticesResponse(await fetch(`/api/notices/${encodeURIComponent(id)}/dismiss`, { method: 'POST' }), true);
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
            if (notice.action === 'addons') {
                nookOpenExtras(this);
                return;
            }
            if (notice.action === 'activity') {
                if (notice.run_id) this.openNoticeLog(notice);
                else this.openActivityDrawer();
                return;
            }
            if (notice.action !== 'schedule') {
                this.openSetup();
                return;
            }
            this.openSettings();
            nookSettingsNavigate(this, 'schedule');
        },
    };
}
