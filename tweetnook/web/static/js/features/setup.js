/**
 * Setup's place in the app: whether Setup is open or required, the setup status and
 * archive readiness, the current step, the completion screen, and loading the archive's
 * resources once it is ready. The dialog's own forms are in setup-dialog.js.
 */

const SETUP_LOAD_ERROR = 'Could not load setup';

function setupMethods() {
    return {
        showSetupModal: false,

        setupData: null,
        archiveReady: null,
        archiveResourcesLoaded: false,
        setupForced: false,
        setupRerun: false,
        setupCompletionVisible: false,
        // The extras page after step 4, and the extra open on it ('' for the list).
        setupExtrasVisible: false,
        setupExtra: '',
        // The add-on whose setup Settings opened: that extra alone, over Settings.
        setupAddon: '',
        // The extras list as a one-time popup, for an install that finished Setup before add-ons.
        setupUpdate: false,
        setupUpdateDismissed: false,
        setupFlowStep: 1,
        setupDirection: 'forward',
        setupFinishing: false,
        setupError: '',
        setupPollError: '',
        setupPolling: false,

        setupAuth: null,
        setupStepResumed: false,
        setupAuthEdited: false,

        openSetup() {
            if (this.isDemo) return;
            this.setupCompletionVisible = false;
            this.setupExtrasVisible = false;
            this.setupExtra = '';
            this.setupAddon = '';
            this.setupUpdate = false;
            if (this.setupData?.completed) this.setupRerun = true;
            this.showSetupModal = true;
            this.showSettingsModal = false;
            this.fetchSetup();
        },

        // Step 4's Continue leads here, then Finish setup to the completion page.
        showSetupExtras() {
            this.setupExtra = '';
            this.setupExtrasVisible = true;
            this.showSetupModal = true;
            this.showSettingsModal = false;
            this.$nextTick?.(() => {
                const content = document.querySelector('.setup-modal-content');
                if (content) content.scrollTop = 0;
                document.getElementById('setup-extras-title')?.focus({ preventScroll: true });
            });
        },

        // Only a desktop shows the popup, over nothing else. A phone or tablet leaves it unseen, so
        // it still opens on the next visit from a desktop.
        setupUpdateFits() {
            return !this.setupUpdateDismissed && !this.showSetupModal && !this.showSettingsModal
                && window.matchMedia('(min-width: 768px) and (pointer: fine)').matches;
        },

        showSetupUpdate() {
            this.setupUpdate = true;
            this.showSetupExtras();
        },

        // Closing the popup in any way is enough: the server records it, so it won't show again
        // in any browser. If that can't be saved, it stays closed here until the next visit.
        async closeSetupUpdate() {
            this.setupUpdate = false;
            this.setupUpdateDismissed = true;
            this.setupExtrasVisible = false;
            this.showSetupModal = false;
            try {
                await fetch('/api/setup/extras/done', { method: 'POST' });
            } catch (error) {
                console.warn('Could not record the update popup as seen', error);
            }
        },

        // Settings > Add-ons opens an add-on that isn't set up on its own page here, and its
        // Settings page once that's done.
        openAddonSetup(key) {
            this.setupAddon = key;
            this.setupExtra = key;
            this.setupCompletionVisible = false;
            this.setupExtrasVisible = true;
            this.showSetupModal = true;
            if (!this.setupData) this.fetchSetup();
        },

        closeAddonSetup(done = false) {
            const key = this.setupAddon;
            this.setupAddon = '';
            this.setupExtra = '';
            this.setupExtrasVisible = false;
            this.showSetupModal = false;
            if (done) this.nookAddon = key;
            const target = done ? '.nook-detail-header h2'
                : this.nookAddon ? '[data-addon-setup]' : `#nook-settings-detail [data-addon="${key}"]`;
            this.$nextTick?.(() => document.querySelector(target)?.focus());
        },

        showSetupCompletion() {
            this.setupCompletionVisible = true;
            this.showSetupModal = true;
            this.showSettingsModal = false;
            this.$nextTick?.(() => {
                const content = document.querySelector('.setup-modal-content');
                if (content) content.scrollTop = 0;
                document.getElementById('setup-completion-title')?.focus({ preventScroll: true });
            });
        },

        // Until Setup finishes the scheduler is not running and its API is gated, so
        // the first run reads and saves the schedule through Setup's own endpoint.
        async loadSetupSchedule() {
            if (this.setupData?.completed) {
                await Promise.all([this.fetchScheduleSettings(), nookLoadSyncCollections(this)]);
                return;
            }
            this.scheduleError = '';
            try {
                const response = await fetch('/api/setup/schedule');
                if (!response.ok) throw new Error('Could not load schedule');
                const data = await response.json();
                this.scheduleSettings = data;
                this.scheduleForm = this.normalizeScheduleConfig(data.config);
                this.scheduleOriginal = JSON.parse(JSON.stringify(this.scheduleForm));
                if (Array.isArray(data.collections) && data.collections.length) this.nookSyncCollections = data.collections;
            } catch (error) {
                this.scheduleError = error.message;
            }
        },

        // A first-run reload returns to the first unfinished step instead of step 1.
        resumeSetupStep() {
            if (this.setupStepResumed || !this.setupForced || !this.setupData) return;
            this.setupStepResumed = true;
            const archive = this.setupData.archive || {};
            if (!archive.initialization_mode) return;
            this.setupFlowStep = this.setupData.auth?.verified ? 3 : 2;
        },

        // Developer replay source (serve --dev-tools): this install's Twitter/X traffic
        // goes to another TweetNook archive. The server keeps the password masked.
        get setupReplayConnected() {
            return !!this.setupData?.dev?.replay?.connected;
        },

        // Setup again, from its first step or the one named (2 connects X).
        rerunSetup(step = 1) {
            if (this.isDemo) return;
            this.setupFlowStep = step;
            this.setupDirection = 'forward';
            this.setupRerun = true;
            this.settingsTab = 'access';
            this.openSetup();
        },

        get setupProgressMessage() {
            const archive = this.setupData?.archive;
            if (!archive) return '';
            if (archive.upgrade_error) return archive.upgrade_error;
            if (archive.initialization_state === 'running') return this.activity?.summary || 'Importing your archive locally in the background…';
            if (['failed', 'interrupted'].includes(archive.initialization_state)) return 'Archive setup needs attention. Retry the import or migration.';
            if (archive.followup_state === 'failed' || archive.enrichment_state === 'failed') return 'Saved posts are available to browse. Preparation did not finish; open Activity to review the error and resume.';
            if (archive.followup_state === 'running' && archive.details_complete) return 'Imported details are complete. Sync and follow-up work are still running.';
            if (archive.media_state === 'running') return 'Your archive is imported. Media is downloading in the background.';
            if (archive.followup_state === 'running') return 'Your first sync is running in the background.';
            if (archive.followup_state === 'waiting_for_auth') return 'Import complete. Connect Twitter/X to start your first sync.';
            if (archive.followup_state === 'waiting_for_worker') return 'Your first sync will start when the active task finishes.';
            if (archive.ready) return 'Your archive is ready to browse.';
            return 'Start by importing your official Twitter/X archive.';
        },

        async fetchSetup() {
            if (this.isDemo) return;
            if (this.setupPolling || this.setupFinishing) return;
            this.setupPolling = true;
            try {
                const response = await fetch('/api/setup');
                if (!response.ok) throw new Error(SETUP_LOAD_ERROR);
                const data = await response.json();
                // A transient polling failure (HTTP or network error) should not outlive the next successful poll.
                if (this.setupPollError && this.setupError === this.setupPollError) this.setupError = '';
                this.setupPollError = '';
                // Polling every few seconds; keep unchanged parts so their bindings stay put.
                this.setupData = this.setupData ? reconcileActivityValue(this.setupData, data) : data;
                if (!this.setupAuth) this.setupAuth = JSON.parse(JSON.stringify(data.auth.values));
                else if (!this.setupAuthEdited && !this.setupAuth.user_id && data.auth.values.user_id) {
                    this.setupAuth.user_id = data.auth.values.user_id;
                }
                this.archiveReady = !!data.archive.ready;
                this.setupForced = !!data.required;
                // The extras page is the walkthrough's last step: a reload, or another tab,
                // returns to it until someone moves past it. A poll sent before Continue can
                // still report it pending, so the completion page isn't left for it.
                if (data.completed && data.extras_pending && !this.setupExtrasVisible && !this.setupCompletionVisible) {
                    this.showSetupExtras();
                }
                if (data.introduce_addons && this.archiveReady && this.setupUpdateFits()) this.showSetupUpdate();
                if (this.setupForced) {
                    this.showSetupModal = true;
                    this.showSettingsModal = false;
                    this.resumeSetupStep();
                }
                if (this.archiveReady && !this.setupForced && !this.archiveResourcesLoaded) {
                    await this.loadArchiveResources();
                }
            } catch (error) {
                const message = error.message || SETUP_LOAD_ERROR;
                this.setupPollError = message;
                this.setupError = message;
            } finally {
                this.setupPolling = false;
            }
        },

        // Runs once, when Setup status or the first feed page shows the archive is ready.
        async loadArchiveResources() {
            if (this.archiveResourcesLoaded) return;
            this.archiveResourcesLoaded = true;
            const feed = this.fetchTweets();
            // Asks once the feed is in, so its queries do not slow the feed on the server.
            const resources = feed.then(() => this.fetchAutomatedTagging());
            const pendingRoute = this.pendingRoute;
            const pendingRouteState = this.pendingRouteState;
            if (pendingRoute) {
                this.pendingRoute = null;
                this.pendingRouteState = null;
                // A linked conversation needs none of these; open it now. A list
                // restores its scroll position, so it waits for its tweets unless
                // another route was opened meanwhile.
                if (pendingRoute.viewMode === 'list') await feed;
                if (pendingRoute.viewMode !== 'list' || this.routeKey(this.activeRoute) === 'list') {
                    await this.applyRoute(pendingRoute, { state: pendingRouteState });
                }
            }
            await resources;
        },
    };
}
