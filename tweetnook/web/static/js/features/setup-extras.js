/**
 * Setup's extras: after Finish, an uncounted page offers the optional features before the
 * completion page. Each row opens a short setup of its own in the dialog, which returns to the
 * list when it's done. Settings has the same features afterwards: Add-ons for OCR, Access for an
 * agent's app password.
 *
 * OCR uses the Add-ons page's methods (nookOcrMethods); the agent page makes an app password
 * with Access's methods.
 */

function setupExtrasMethods() {
    return {
        ...nookOcrMethods(),

        ocrVisible() {
            return this.showSetupModal && this.setupExtrasVisible;
        },

        // What each row shows, fetched when the page opens.
        loadSetupExtras() {
            this.refreshOcr();
            this.fetchAccess();
        },

        openSetupExtra(key) {
            this.setupDirection = 'forward';
            this.setupExtra = key;
            if (key === 'ocr') {
                // The import may have brought in more posts since the counts were fetched.
                this.ocrLanguageSearch = '';
                this.ocrLanguages = null;
                this.ocrSetupDrafted = false;
                this.refreshOcr();
            } else if (key === 'agent') {
                this.fetchAccess();
            }
            this.$nextTick?.(() => document.getElementById(`setup-extra-title-${key}`)?.focus({ preventScroll: true }));
        },

        closeSetupExtra() {
            const key = this.setupExtra;
            this.setupDirection = 'back';
            this.setupExtra = '';
            // An app password is shown once; coming back forgets it, as leaving Access does.
            if (key === 'agent') this.accessNewAppPassword = '';
            this.$nextTick?.(() => document.querySelector(`[data-setup-extra="${key}"]`)?.focus({ preventScroll: true }));
        },

        continueFromExtras() {
            this.setupExtra = '';
            this.setupExtrasVisible = false;
            this.showSetupCompletion();
        },

        // A row's state on the list: '' until it's set up.
        setupExtraState(key) {
            if (key === 'ocr') {
                if (this.ocrSetupDownload()) return `Downloading · ${this.ocrPercent()}%`;
                if (this.ocrSetupFailure()) return 'Download failed';
                return this.ocr?.model.downloaded ? 'Set up' : '';
            }
            return this.accessData?.app_password || this.accessData?.read_only_app_password ? 'Set up' : '';
        },

        setupExtraDone(key) {
            return this.setupExtraState(key) === 'Set up';
        },

        // OCR shows its choices until it's set up or downloading; then only where it stands.
        setupOcrChoosing() {
            return !!this.ocr && !this.ocr.model.downloaded && !this.ocrSetupDownload();
        },

        setupOcrImporting() {
            return this.setupData?.archive?.initialization_state === 'running';
        },

        async startSetupOcr() {
            await this.startOcrSetup();
            if (!this.ocrError) this.closeSetupExtra();
        },

        setupAgentHasPassword() {
            return !!this.selectedAppPassword();
        },
    };
}
