/**
 * Setup's extras: after Finish, an uncounted page offers the optional features before the
 * completion page. Each row opens a short setup of its own in the dialog, which returns to the
 * list when it's done. Settings has the same features afterwards in Add-ons, except automated
 * tagging, which needs a package installed and a Gemini key first.
 *
 * OCR uses the Add-ons page's methods (nookOcrMethods): Setup asks only for the languages,
 * downloads the model with them, and leaves the reading to the next sync. The two agent pages
 * connect to the archive's and agent tagging's MCP servers (features/mcp-setup.js); agent
 * tagging first explains how it works and how its runs start, on pages of their own.
 */

// Agent tagging's pages in Setup: what it does, how its runs start and split up, then connecting.
const NOOK_SETUP_TAGGING_STEPS = ['intro', 'quirks', 'connect'];

function setupExtrasMethods() {
    const ocr = nookOcrMethods();
    return {
        ...ocr,
        // Whether Setup's OCR download is running, for Nook's spinner (setup-nook.js).
        setupOcrDownloading: false,
        // Agent tagging's page, in NOOK_SETUP_TAGGING_STEPS.
        setupTaggingStep: 'intro',

        // Also returns to the list once a download started from OCR's page finishes there.
        async refreshOcr() {
            await ocr.refreshOcr.call(this);
            const downloading = !!this.ocrSetupDownload();
            const finished = this.setupOcrDownloading && !downloading && this.ocr?.model.downloaded;
            this.setupOcrDownloading = downloading;
            if (finished && this.setupExtra === 'ocr') this.closeSetupExtra();
        },

        ocrVisible() {
            return this.showSetupModal && this.setupExtrasVisible;
        },

        // What each row shows, fetched when the page opens.
        loadSetupExtras() {
            this.refreshOcr();
        },

        openSetupExtra(key) {
            this.setupDirection = 'forward';
            this.setupExtra = key;
            if (key === 'tagging') this.setupTaggingStep = 'intro';
            if (key === 'ocr') {
                // The import may have brought in more posts since the counts were fetched. A
                // download under way keeps the languages it is fetching.
                this.ocrLanguageSearch = '';
                if (!this.ocrSetupDownload()) {
                    this.ocrLanguages = null;
                    this.ocrSetupDrafted = false;
                }
                this.refreshOcr();
            } else if (this.setupMcpPage()) {
                this.openMcpAccess(this.setupMcpPage());
            }
            const title = key === 'tagging' ? 'setup-extra-title-tagging-intro' : `setup-extra-title-${key}`;
            this.$nextTick?.(() => document.getElementById(title)?.focus({ preventScroll: true }));
        },

        // Whether agent tagging shows one of its explainer pages, which lead on with Next.
        setupTaggingExplainer() {
            return this.setupExtra === 'tagging' && this.setupTaggingStep !== 'connect';
        },

        nextSetupTagging() {
            this.showSetupTaggingStep(NOOK_SETUP_TAGGING_STEPS.indexOf(this.setupTaggingStep) + 1, 'forward');
        },

        // The "Good to know" page's animation is Nook's, so it shows only while Nook may move:
        // Appearance's Nook motion set to animate, or matching a device that doesn't reduce motion.
        setupTaggingFigureShown() {
            return this.nookMotionMode === 'animate' || (this.nookMotionMode === 'system' && !this.nookMotionReduced);
        },

        setupTaggingFigurePlaying() {
            return this.showSetupModal && this.setupExtrasVisible && this.setupExtra === 'tagging'
                && this.setupTaggingStep === 'quirks' && this.setupTaggingFigureShown();
        },

        // Back steps through tagging's pages before the list; every other page returns to the list.
        backFromSetupExtra() {
            const index = NOOK_SETUP_TAGGING_STEPS.indexOf(this.setupTaggingStep);
            if (this.setupExtra !== 'tagging' || index === 0) return this.closeSetupExtra();
            this.showSetupTaggingStep(index - 1, 'back');
        },

        showSetupTaggingStep(index, direction) {
            this.setupDirection = direction;
            this.setupTaggingStep = NOOK_SETUP_TAGGING_STEPS[index];
            const title = this.setupTaggingStep === 'connect' ? 'setup-extra-title-tagging' : `setup-extra-title-tagging-${this.setupTaggingStep}`;
            this.$nextTick?.(() => document.getElementById(title)?.focus({ preventScroll: true }));
        },

        closeSetupExtra() {
            const key = this.setupExtra;
            this.setupDirection = 'back';
            this.setupExtra = '';
            this.$nextTick?.(() => document.querySelector(`[data-setup-extra="${key}"]`)?.focus({ preventScroll: true }));
        },

        // The first time through, the extras page is the walkthrough's last step and can't be
        // closed; Setup is finished once the user moves past it.
        setupExtrasLocked() {
            return this.setupExtrasVisible && !!this.setupData?.extras_pending;
        },

        async continueFromExtras() {
            if (this.setupData?.extras_pending) {
                try {
                    const response = await fetch('/api/setup/extras/done', { method: 'POST' });
                    if (!response.ok) {
                        const failure = await response.json().catch(() => ({}));
                        throw new Error(apiErrorMessage(failure, 'Could not finish Setup'));
                    }
                } catch (error) {
                    this.setupError = error.message;
                    return;
                }
                this.setupData = { ...this.setupData, extras_pending: false };
            }
            this.setupError = '';
            this.setupExtra = '';
            this.setupExtrasVisible = false;
            this.showSetupCompletion();
        },

        // A row's state on the list: '' until it's set up.
        setupExtraState(key) {
            if (key === 'ocr') {
                if (this.ocrSetupDownload()) return `Downloading · ${this.ocrSetupPercent()}%`;
                if (this.ocrSetupFailure()) return 'Download failed';
                return this.ocr?.model.downloaded ? 'Set up' : '';
            }
            if (this.setupMcpPage(key)) return this.mcpCopied[this.setupMcpPage(key)] ? 'Set up' : '';
            return '';
        },

        // The connection page an agent extra shows, by default the open one's; '' for OCR.
        setupMcpPage(key = this.setupExtra) {
            return { agent: 'setup', tagging: 'setupTagging' }[key] || '';
        },

        setupExtraDone(key) {
            return this.setupExtraState(key) === 'Set up';
        },

        // OCR's page lists the languages until the model is in, including while it downloads.
        setupOcrChoosing() {
            return !!this.ocr && (!this.ocr.model.downloaded || !!this.ocrSetupDownload());
        },

        setupOcrImporting() {
            return this.setupData?.archive?.initialization_state === 'running';
        },

        setupOcrButtonLabel() {
            const progress = this.ocrSetupProgress();
            if (progress) return `Downloading ${progress.done.toFixed(1)}/${progress.total.toFixed(1)} MB`;
            return this.ocrBusy === 'setup' ? 'Starting…' : 'Set up';
        },

        // What Set up commits to, beside it; while the download runs the button counts it instead.
        setupOcrFooterNote() {
            const megabytes = this.ocr && !this.ocrSetupDownload() ? this.ocrSetupMegabytes() : 0;
            return megabytes ? `PP-OCRv6 · ${megabytes} MB` : 'PP-OCRv6';
        },

        // The model downloads with the languages; once it's in, the page returns to the list.
        async startSetupOcr() {
            await this.startOcrSetup();
            if (this.ocrError) return;
            this.setupOcrDownloading = !!this.ocrSetupDownload();
            if (this.ocr?.model.downloaded && !this.setupOcrDownloading) this.closeSetupExtra();
        },
    };
}
