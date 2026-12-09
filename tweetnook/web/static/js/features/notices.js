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
                const response = await fetch('/api/notices');
                if (!response.ok) return;
                const data = await response.json();
                this.notices = data.notices || [];
                this.noticesVersion = data.version ?? null;
            } catch (_) { /* The next notices event retries. */ }
        },

        // The event stream's `notices` event says when the list changed.
        applyNoticesVersion(version) {
            if (version !== this.noticesVersion) this.fetchNotices();
        },

        async dismissNotice(id) {
            const response = await fetch(`/api/notices/${encodeURIComponent(id)}/dismiss`, { method: 'POST' });
            if (response.ok) this.notices = this.notices.map(n => n.id === id ? {...n, dismissed: true} : n);
        },

        async dismissAllNotices() {
            const response = await fetch('/api/notices/dismiss-all', { method: 'POST' });
            if (response.ok) this.notices = this.notices.map(n => ({...n, dismissed: true}));
        },

        async clearDismissedNotices() {
            const response = await fetch('/api/notices/dismissed', { method: 'DELETE' });
            if (response.ok) this.notices = this.notices.filter(n => !n.dismissed);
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
            if (notice.action !== 'schedule') {
                this.openSetup();
                return;
            }
            this.openSettings();
            nookSettingsNavigate(this, 'schedule');
        },
    };
}
