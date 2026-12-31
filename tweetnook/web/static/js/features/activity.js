/**
 * The server's status (`/status` and the event stream, with polling as its fallback): the
 * archive's counts and the Jobs panel's live state. Also starting and stopping jobs, the
 * drawer and its pages, and the runs listed in Settings > Logs.
 */

// The last sync's day, as the Analytics report writes it.
function formatSyncDay(value) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric', timeZone: 'UTC' });
}

function activityMethods() {
    // Transport state is deliberately outside Alpine's reactive component.
    let activityRequest = null;
    let activityStatusLoaded = false;
    let activityPollingEnabled = false;
    let activityClockTimer = null;
    let activityVisibilityHandler = null;
    let activityEventSource = null;
    let activityStreamReady = false;
    let activityStreamRetryTimer = null;
    let activityStreamWatchdog = null;
    let lastScheduleKey = null;
    let lastSetupKey = null;

    return {
        serverStatus: null,
        activity: null,
        lastActivity: null,
        activitySchedule: { configured: false, relative: 'Not configured', date: 'Use cron or a service timer' },
        activityStartPending: false,
        activityStartingKind: null,
        activityStartRunId: null,
        // A status request that failed. The next poll retries it, so it isn't shown.
        activityError: null,
        // Why a start, a stop or the list of runs failed, shown beside the control. A status
        // update leaves these alone, or the next poll would clear them before they are read.
        activityStartError: '',
        activityStopError: '',
        activityRunsError: '',
        feedUpdateAvailable: false,
        feedContentRevision: 0,
        activityDrawerOpen: false,
        activityShadeProgress: 0,
        activityNowSeconds: Math.floor(Date.now() / 1000),

        get displayActivity() {
            return this.activity || this.lastActivity;
        },

        // A `/status` response or `status` event.
        applyStatus(data) {
            this.serverStatus = data;
            const archive = data.archive || {};
            this.archiveEnrichmentIncomplete = archive.pending_enrichment || 0;
            const synced = formatSyncDay(archive.last_synced_at);
            if (synced) this.lastSyncFormatted = synced;
            this.applyActivityStatus(data);
            // Status carries the schedule's data; its wording comes from the Settings route.
            const scheduleKey = `${data.schedule?.enabled}|${data.schedule?.next_run_at}`;
            if (scheduleKey !== lastScheduleKey) {
                lastScheduleKey = scheduleKey;
                this.fetchActivitySchedule();
            }
            // Once Setup is done, its state changes when a job starts or ends or the archive
            // opens; startup has just fetched it.
            const setupKey = `${data.run?.run_id}|${data.last_run?.run_id}|${archive.state}`;
            if (lastSetupKey !== null && setupKey !== lastSetupKey) this.fetchSetup();
            lastSetupKey = setupKey;
        },

        async fetchActivitySchedule() {
            try {
                // Refused until Setup finishes, when no schedule runs; the default says so.
                const response = await fetch('/api/activity/schedule');
                if (response.ok) this.activitySchedule = reconcileActivityValue(this.activitySchedule, await response.json());
            } catch (_) { /* The next schedule change retries. */ }
        },

        activityStreamConnected() {
            return activityStreamReady;
        },

        applyActivityStatus(data) {
            const priorCommittedStages = new Set(runSteps(this.displayActivity)
                .filter(step => step.state === 'complete')
                .map(step => `${this.displayActivity.run_id}:${step.key}`));
            // A completed run returned on startup is history, not a new
            // change to the feed being loaded. Demo jobs only replay progress.
            const checkForNewContent = !this.isDemo && (activityStatusLoaded || data.run
                || Boolean(this.activity) || this.activityStartPending);
            activityStatusLoaded = true;
            this.activityNowSeconds = Math.floor(Date.now() / 1000);
            this.activityError = null;
            if (data.run) {
                this.activity = this.activity?.run_id === data.run.run_id
                    ? reconcileActivityValue(this.activity, data.run) : data.run;
                this.activityStartPending = false;
                this.activityStartingKind = null;
                this.activityStartRunId = null;
            } else {
                // A finished job can change any list or conversation.
                if (this.activity) this.discardCachedPages();
                const previous = this.activity;
                const interrupted = previous ? {
                    ...previous, state: 'interrupted',
                    summary: 'The worker ended before its final result was saved. Review Activity and check disk space before resuming.',
                    progress: {
                        ...previous.progress, active_step: null,
                        steps: runSteps(previous).map(step => step.state === 'active'
                            ? {...step, state: 'failed', reason: 'The worker ended before this step finished.'}
                            : step.state === 'pending' ? {...step, state: 'skipped'} : step),
                    },
                } : null;
                const lastActivity = data.last_run || interrupted || this.lastActivity;
                this.lastActivity = this.lastActivity?.run_id === lastActivity?.run_id
                    ? reconcileActivityValue(this.lastActivity, lastActivity) : lastActivity;
                this.activity = null;
            }
            const committed = data.run || data.last_run;
            if (checkForNewContent && runSteps(committed).some(step => step.state === 'complete'
                && (step.key?.startsWith('sync:') || ['archive-enrich', 'threads', 'resurrection', 'articles', 'media', 'urls'].includes(step.key))
                && !priorCommittedStages.has(`${committed.run_id}:${step.key}`))) {
                this.discardCachedPages();
                this.feedContentRevision++;
                this.feedUpdateAvailable = true;
                // Populate an empty open collection as soon as its stage commits.
                // Keep an occupied list stable while the user is reading it.
                if (this.archiveReady && !this.setupForced && this.viewMode === 'list' && !this.tweets.length) {
                    this.fetchTweets();
                }
            }
        },

        async fetchActivityStatus(force = false) {
            if (activityRequest && !force) return activityRequest.promise;
            activityRequest?.controller.abort();
            clearTimeout(this.activityPollTimer);
            this.activityPollTimer = null;
            const request = { controller: new AbortController(), promise: null };
            activityRequest = request;
            request.promise = (async () => {
                let timedOut = false;
                const timeout = setTimeout(() => {
                    timedOut = true;
                    request.controller.abort();
                }, 10000);
                try {
                    // index.html asks for the first status while the scripts load.
                    const response = await (takeStartupRequest('/api/v1/status')
                        || fetch('/api/v1/status', { signal: request.controller.signal }));
                    if (!response.ok) throw new Error('Could not load activity status');
                    const data = await response.json();
                    // An action refresh can supersede a slow request, even if
                    // its response body finishes after cancellation.
                    if (activityRequest !== request || request.controller.signal.aborted) return;
                    this.applyStatus(data);
                } catch (error) {
                    if (activityRequest === request) {
                        this.activityError = timedOut ? 'Activity status request timed out' : error.message;
                    }
                } finally {
                    clearTimeout(timeout);
                    if (activityRequest === request) {
                        activityRequest = null;
                        this.scheduleActivityPoll();
                    }
                }
            })();
            return request.promise;
        },

        closeActivityStream() {
            clearTimeout(activityStreamRetryTimer);
            activityStreamRetryTimer = null;
            clearTimeout(activityStreamWatchdog);
            activityStreamWatchdog = null;
            const source = activityEventSource;
            activityEventSource = null;
            activityStreamReady = false;
            source?.close();
        },

        armActivityStreamWatchdog(source) {
            clearTimeout(activityStreamWatchdog);
            activityStreamWatchdog = setTimeout(() => {
                if (activityEventSource !== source) return;
                source.close();
                source.onerror();
            }, 45000);
        },

        startActivityStream() {
            if (!activityPollingEnabled || document.hidden || this.isDemo
                || typeof window.EventSource !== 'function' || activityEventSource) return;
            clearTimeout(activityStreamRetryTimer);
            activityStreamRetryTimer = null;
            let source;
            try {
                // Same-origin EventSource carries the existing Web session / Basic login.
                source = new window.EventSource('/api/v1/events');
            } catch {
                this.scheduleActivityPoll();
                return;
            }
            activityEventSource = source;
            this.armActivityStreamWatchdog(source);
            source.onopen = () => {
                if (activityEventSource === source) this.armActivityStreamWatchdog(source);
            };
            source.addEventListener('heartbeat', () => {
                if (activityEventSource === source) this.armActivityStreamWatchdog(source);
            });
            source.addEventListener('notices', event => {
                if (activityEventSource !== source) return;
                try {
                    this.applyNoticesVersion(JSON.parse(event.data)?.version);
                } catch { /* The next notices event retries. */ }
            });
            source.addEventListener('status', event => {
                if (activityEventSource !== source || !activityPollingEnabled || document.hidden) return;
                try {
                    const data = JSON.parse(event.data);
                    if (!data?.archive || !('run' in data)) throw new Error('Invalid status');
                    activityStreamReady = true;
                    this.armActivityStreamWatchdog(source);
                    // A newer stream snapshot supersedes any in-flight action poll.
                    activityRequest?.controller.abort();
                    activityRequest = null;
                    clearTimeout(this.activityPollTimer);
                    this.activityPollTimer = null;
                    this.applyStatus(data);
                } catch {
                    source.close();
                    source.onerror();
                }
            });
            source.onerror = () => {
                if (activityEventSource !== source) return;
                activityStreamReady = false;
                clearTimeout(activityStreamWatchdog);
                activityStreamWatchdog = null;
                // Native reconnect handles transient disconnects. A terminal failure
                // (including an older server without SSE) retries with a quiet backoff.
                if (source.readyState === 2) {
                    this.closeActivityStream();
                    activityStreamRetryTimer = setTimeout(() => this.startActivityStream(), 15000);
                }
                this.scheduleActivityPoll();
            };
        },

        scheduleActivityPoll() {
            clearTimeout(this.activityPollTimer);
            this.activityPollTimer = null;
            if (!activityPollingEnabled || document.hidden || activityStreamReady) return;
            // The demo has no event stream, and its polls are local calls, so while a job
            // runs it polls about as often as the stream would push and counts move by one.
            const delay = this.activity || this.activityStartPending ? (this.isDemo ? 100 : 1000) : 5000;
            this.activityPollTimer = setTimeout(() => this.fetchActivityStatus(), delay);
        },

        startActivityPolling() {
            if (activityPollingEnabled) return;
            activityPollingEnabled = true;
            this.startActivityStream();
            activityVisibilityHandler = () => {
                if (document.hidden) {
                    this.closeActivityStream();
                    clearTimeout(this.activityPollTimer);
                    this.activityPollTimer = null;
                    activityRequest?.controller.abort();
                    activityRequest = null;
                } else {
                    this.activityNowSeconds = Math.floor(Date.now() / 1000);
                    // A reopened stream's first events bring status and notices up to date.
                    this.startActivityStream();
                    if (!activityEventSource) {
                        this.fetchActivityStatus(true);
                        this.fetchNotices();
                    }
                }
            };
            document.addEventListener('visibilitychange', activityVisibilityHandler);
            activityClockTimer = setInterval(() => {
                if (this.activity && !document.hidden) {
                    this.activityNowSeconds = Math.floor(Date.now() / 1000);
                }
            }, 1000);
            if (!document.hidden) this.fetchActivityStatus();
        },

        stopActivityPolling() {
            activityPollingEnabled = false;
            this.closeActivityStream();
            clearTimeout(this.activityPollTimer);
            this.activityPollTimer = null;
            clearInterval(activityClockTimer);
            if (activityVisibilityHandler) {
                document.removeEventListener('visibilitychange', activityVisibilityHandler);
                activityVisibilityHandler = null;
            }
            activityRequest?.controller.abort();
            activityRequest = null;
        },

        async fetchActivityRuns() {
            this.activityRunsLoading = true;
            try {
                const response = await fetch('/api/v1/runs?limit=100');
                if (!response.ok) throw new Error('Could not load activity logs');
                this.activityRuns = (await response.json()).runs || [];
                this.activityRunsError = '';
            } catch (error) {
                this.activityRunsError = error.message;
            } finally {
                this.activityRunsLoading = false;
            }
        },

        async startActivity(kind) {
            if (this.archiveReady === false || this.setupForced) return;
            if (this.activity || this.activityStartPending) return;
            this.activityStartPending = true;
            this.activityStartingKind = kind;
            this.activityStartError = '';
            try {
                const response = await fetch(`/api/jobs/${kind}/run`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ options: {} }),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not start sync'));
                this.activityStartRunId = data.run?.run_id || null;
                await this.fetchActivityStatus(true);
            } catch (error) {
                this.activityStartError = error.message;
                this.activityStartPending = false;
                this.activityStartingKind = null;
            }
        },

        async stopActivity() {
            const runId = this.activity?.run_id || this.activityStartRunId;
            if (!runId) return;
            this.activityStopError = '';
            try {
                const response = await fetch(`/api/activity/runs/${encodeURIComponent(runId)}/stop`, { method: 'POST' });
                if (!response.ok) {
                    const data = await response.json().catch(() => ({}));
                    throw new Error(apiErrorMessage(data, 'Could not stop task'));
                }
                await new Promise(resolve => setTimeout(resolve, 100));
                await this.fetchActivityStatus(true);
            } catch (error) {
                this.activityStopError = error.message;
            }
        },

        openActivityDrawer() {
            this.activityDrawerOpen = true;
            if (activityPollingEnabled) this.fetchActivityStatus();
        },

        toggleActivityDrawer() {
            if (this.activityDrawerOpen) {
                this.activityDrawerOpen = false;
                return;
            }
            this.openActivityDrawer();
        },

        activityRuns: [],
        activityRunsLoading: false,
        activityPollTimer: null,
    };
}
