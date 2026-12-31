/**
 * How the Jobs panel describes a job: durations, sizes and times,
 * step progress and states, issues, run summaries and the schedule line.
 */

function activityViewMethods() {
    return {
        activityScheduleDayText() {
            const schedule = this.activitySchedule || {};
            if (!schedule.enabled) return schedule.relative || 'Not scheduled';

            const nextRunAt = Number(schedule.next_run_at);
            if (Number.isFinite(nextRunAt) && nextRunAt > 0) {
                const now = new Date();
                const next = new Date(nextRunAt * 1000);
                const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                const nextDay = new Date(next.getFullYear(), next.getMonth(), next.getDate());
                const dayOffset = Math.round((nextDay - today) / 86400000);
                if (dayOffset === 0) return 'Today';
                if (dayOffset === 1) return 'Tomorrow';
                return next.toLocaleDateString('en-US', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                });
            }

            const dateLabel = String(schedule.date || '').split('·')[0].trim();
            return dateLabel || 'Scheduled';
        },

        activityScheduleTimeText() {
            const schedule = this.activitySchedule || {};
            if (!schedule.enabled) return '';

            const configuredTime = String(schedule.config?.time || '');
            const configuredMatch = configuredTime.match(/^(\d{2}):(\d{2})$/);
            if (configuredMatch && schedule.config?.cadence !== 'hours') {
                const hour = Number(configuredMatch[1]);
                const minute = configuredMatch[2];
                const period = hour >= 12 ? 'PM' : 'AM';
                const displayHour = hour % 12 || 12;
                const prefix = schedule.config?.randomize_time ? 'around' : 'at';
                return `${prefix} ${displayHour}:${minute} ${period}`;
            }

            const displayedTime = String(schedule.date || '')
                .match(/\b\d{1,2}:\d{2}\s*[AP]M\b/i)?.[0];
            return displayedTime ? `at ${displayedTime.toUpperCase()}` : '';
        },

        formatActivityDuration(seconds) {
            const whole = Math.max(Math.round(Number(seconds) || 0), 0);
            const hours = Math.floor(whole / 3600);
            const minutes = Math.floor((whole % 3600) / 60);
            const remainder = whole % 60;
            return hours
                ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
                : `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
        },

        formatActivityBytes(value) {
            const bytes = Math.max(Number(value) || 0, 0);
            if (bytes < 1024) return `${bytes.toLocaleString()} B`;
            const units = ['KiB', 'MiB', 'GiB', 'TiB'];
            let amount = bytes / 1024;
            let index = 0;
            while (amount >= 1024 && index < units.length - 1) {
                amount /= 1024;
                index += 1;
            }
            return `${amount.toFixed(amount >= 10 ? 1 : 2)} ${units[index]}`;
        },

        activitySegmentState(page) {
            if (this.displayActivity?.state === 'stopped' && page?.state === 'failed') return 'cancelled';
            return page?.state || 'pending';
        },

        activitySteps() {
            return runSteps(this.displayActivity);
        },

        // The availability check shares the sync drawer; its wording follows the run.
        activityIsCheck(run = this.displayActivity) {
            return !this.activityStartPending && run?.job === 'check';
        },

        activityCommandLabel() {
            const pending = this.activityStartingKind || 'sync';
            const rawTitle = String(
                this.activityStartPending && this.activityStartingKind
                    ? `tweetnook ${pending}`
                    : this.displayActivity?.command || `tweetnook ${pending}`
            );
            const command = rawTitle.replace(/^tweetnook\s+/i, '').trim().toLowerCase();
            const labels = {
                sync: 'Archive Sync',
                enrich: 'First Sync',
                import: 'Archive Import',
                'import enrich': 'First Sync',
                'import x-archive': 'Archive Import',
                'threads expand': 'Thread Expansion',
                check: 'Availability Check',
                'articles refresh': 'Article Refresh',
                'media download': 'Media Download',
                unfurl: 'Link Preview Refresh',
                tag: 'Automated Tagging',
                'ocr run': 'OCR',
                migrate: 'Archive Migration',
            };
            return labels[command] || rawTitle.replace(/^tweetnook\s+/i, '') || 'Activity';
        },

        activityIssues() {
            return this.displayActivity?.progress?.issues || [];
        },

        activityIssueCount() {
            return this.activityIssues().reduce(
                (total, issue) => total + Math.max(Number(issue.count) || 1, 1),
                0,
            );
        },

        activityHeaderText() {
            if (this.activity || this.activityStartPending) return this.activityCommandLabel() + ' in progress…';
            const last = this.lastActivity;
            const noun = this.activityIsCheck(last) ? 'Check' : !last?.command || ['sync', 'enrich'].includes(last.job) ? 'Sync' : 'Job';
            if (last?.state === 'stopped') return `${noun} stopped — open Activity`;
            if (last?.state === 'failed') return `${noun} failed — open Activity`;
            if (last && last.state !== 'succeeded') return `${noun} interrupted — open Activity`;
            return this.lastSyncFormatted ? 'Synced ' + this.lastSyncFormatted : 'Open the Jobs panel to start a sync.';
        },
    };
}
