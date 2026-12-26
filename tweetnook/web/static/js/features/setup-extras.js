/**
 * Setup's extras: a short setup for each add-on. After step 4, an uncounted page lists them before
 * the completion page, and each returns to the list when it's done. Settings > Add-ons opens one on
 * its own, over Settings, for an add-on that isn't set up yet (`setupAddon`), and shows the add-on's
 * page once it's done. Automated tagging is only set up there, where its package is installed: it
 * needs a Gemini key first.
 *
 * OCR uses the Add-ons page's methods (nookOcrMethods): Setup asks only for the languages,
 * downloads the model with them, and leaves the reading to the next sync. The two agent pages
 * connect to the archive's and agent tagging's MCP servers (features/mcp-setup.js); agent
 * tagging first explains how it works and how its runs start, on pages of their own.
 */

// Agent tagging's pages in Setup: what it does, how its runs start and split up, then connecting.
const NOOK_SETUP_TAGGING_STEPS = ['intro', 'quirks', 'connect'];
// The MCP server each agent extra connects to, as mcp-setup.js names its pages.
const NOOK_SETUP_MCP_PAGES = { 'agent-search': 'search', 'agent-tagging': 'tagging' };

function setupExtrasMethods() {
    const ocr = nookOcrMethods();
    return {
        ...ocr,
        // Whether Setup's OCR download is running, for Nook's spinner (setup-nook.js).
        setupOcrDownloading: false,
        // Agent tagging's page, in NOOK_SETUP_TAGGING_STEPS.
        setupTaggingStep: 'intro',
        // Automated tagging's key, until it's saved.
        setupGeminiKey: '',
        setupGeminiBusy: false,
        setupGeminiError: '',

        // Also finishes OCR's page once a download started from it does.
        async refreshOcr() {
            await ocr.refreshOcr.call(this);
            // Counting posts by language reads the whole archive, so only the page that lists them asks.
            if (this.ocr && !this.ocrLanguages && this.ocrVisible() && this.setupExtra === 'ocr') this.fetchOcrLanguages();
            const downloading = !!this.ocrSetupDownload();
            const finished = this.setupOcrDownloading && !downloading && this.ocr?.model.downloaded;
            this.setupOcrDownloading = downloading;
            if (finished && this.setupExtra === 'ocr') this.finishSetupExtra();
        },

        ocrVisible() {
            return this.showSetupModal && this.setupExtrasVisible;
        },

        // What each row shows, fetched when the page opens.
        loadSetupExtras() {
            this.refreshOcr();
            this.loadMcpAccess();
        },

        openSetupExtra(key) {
            this.setupDirection = 'forward';
            this.setupExtra = key;
            this.setupError = '';
            this.mcpManual = {};
            if (key === 'agent-tagging') this.setupTaggingStep = 'intro';
            if (key === 'automated-tagging') {
                this.setupGeminiKey = this.setupGeminiError = '';
                this.fetchAutomatedTagging();
            }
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
            const title = key === 'agent-tagging' ? 'setup-extra-title-agent-tagging-intro' : `setup-extra-title-${key}`;
            this.$nextTick?.(() => document.getElementById(title)?.focus({ preventScroll: true }));
        },

        // Whether the update popup tells someone still tagging with Gemini to switch. The notice has
        // the button for agent tagging's setup, so that row leaves the list meanwhile.
        setupTaggingRetired() {
            return this.setupUpdate && !!this.setupData?.automated_tagging?.active && !this.setupExtraDone('agent-tagging');
        },

        // Whether agent tagging shows one of its explainer pages, which lead on with Next.
        setupTaggingExplainer() {
            return this.setupExtra === 'agent-tagging' && this.setupTaggingStep !== 'connect';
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
            return this.showSetupModal && this.setupExtrasVisible && this.setupExtra === 'agent-tagging'
                && this.setupTaggingStep === 'quirks' && this.setupTaggingFigureShown();
        },

        // Back steps through tagging's pages before the list; every other page returns to the list.
        backFromSetupExtra() {
            const index = NOOK_SETUP_TAGGING_STEPS.indexOf(this.setupTaggingStep);
            if (this.setupExtra !== 'agent-tagging' || index === 0) return this.closeSetupExtra();
            this.showSetupTaggingStep(index - 1, 'back');
        },

        showSetupTaggingStep(index, direction) {
            this.setupDirection = direction;
            this.setupTaggingStep = NOOK_SETUP_TAGGING_STEPS[index];
            const title = 'setup-extra-title-agent-tagging' + (this.setupTaggingStep === 'connect' ? '' : `-${this.setupTaggingStep}`);
            this.$nextTick?.(() => document.getElementById(title)?.focus({ preventScroll: true }));
        },

        // The left button's label: back a page, or to the list. An add-on's setup has a close button
        // instead, so there it only steps back.
        setupExtraBackLabel() {
            if (!this.setupExtra) return '';
            if (this.setupAddon) return this.setupExtra === 'agent-tagging' && this.setupTaggingStep !== 'intro' ? 'Back' : '';
            return this.setupExtra === 'ocr' && this.setupOcrChoosing() && !this.setupOcrDownloading ? 'Not now' : 'Back';
        },

        closeSetupExtra() {
            if (this.setupAddon) {
                this.closeAddonSetup();
                return;
            }
            const key = this.setupExtra;
            this.setupDirection = 'back';
            this.setupExtra = '';
            this.$nextTick?.(() => document.querySelector(`[data-setup-extra="${key}"]`)?.focus({ preventScroll: true }));
        },

        // An extra is set up: back to the list, or on to its page in Settings.
        finishSetupExtra() {
            if (this.setupAddon) this.closeAddonSetup(true);
            else this.closeSetupExtra();
        },

        // Done on an agent's page. The agent may get through only later, in a new session, so the
        // server records that this was finished. For agent tagging it also turns Gemini off.
        async finishSetupAgent() {
            const key = this.setupExtra;
            const failed = 'Could not save this. Try again.';
            this.setupError = '';
            try {
                const response = await fetch(`/api/setup/addons/${key}/done`, { method: 'POST' });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, failed));
                this.setupData = { ...this.setupData, ...data };
                if (key === 'agent-tagging' && this.automatedTaggingOriginal?.enabled) this.fetchAutomatedTagging();
            } catch (error) {
                if (this.setupExtra === key) this.setupError = error.message || failed;
                return;
            }
            // Closing the page while it saved already left it.
            if (this.setupExtra === key) this.finishSetupExtra();
        },

        async finishSetupGemini() {
            const key = this.setupGeminiKey.trim();
            if (!key || this.setupGeminiBusy) return;
            this.setupGeminiBusy = true;
            this.setupGeminiError = '';
            try {
                const response = await fetch('/api/automated-tagging', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ values: { enabled: true, api_key: key } }),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not turn on automated tagging'));
                this.setupGeminiKey = '';
                await this.fetchAutomatedTagging();
            } catch (error) {
                this.setupGeminiError = error.message;
                return;
            } finally {
                this.setupGeminiBusy = false;
            }
            if (this.setupExtra === 'automated-tagging') this.finishSetupExtra();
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
                const progress = this.ocrSetupProgress();
                if (progress) return progress.total ? `Downloading · ${this.ocrSetupPercent()}%` : 'Turning on…';
                if (this.ocrSetupFailure()) return this.ocrSetupMegabytes() ? 'Download failed' : 'Couldn’t turn on';
                return this.ocr?.model.downloaded ? 'Set up' : '';
            }
            return this.setupData?.addons?.includes(key) || this.mcpConnected(NOOK_SETUP_MCP_PAGES[key]) ? 'Set up' : '';
        },

        // The server the open extra connects an agent to; '' for the others.
        setupMcpPage() {
            return NOOK_SETUP_MCP_PAGES[this.setupExtra] || '';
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

        // The button turns OCR on. It says Download only when that fetches something: RapidOCR
        // ships some sizes' files, and those are only copied.
        setupOcrButtonLabel() {
            const progress = this.ocrSetupProgress();
            if (progress?.total) return `Downloading ${progress.done.toFixed(1)}/${progress.total.toFixed(1)} MB`;
            const starting = this.ocrBusy === 'setup';
            if (!progress && this.ocrSetupMegabytes()) return starting ? 'Starting…' : 'Download';
            // Once the model is in, the button is still drawn for a frame before it hides.
            return progress || starting || this.ocr?.model.downloaded ? 'Turning on…' : 'Turn on';
        },

        // What Download commits to, beside it; while the download runs the button counts it instead.
        setupOcrFooterNote() {
            const megabytes = this.ocr && !this.ocrSetupDownload() ? this.ocrSetupMegabytes() : 0;
            return megabytes ? `PP-OCRv6 · ${megabytes} MB` : 'PP-OCRv6';
        },

        // The model is set up with the languages; once it's in, the page is done.
        async startSetupOcr() {
            await this.startOcrSetup();
            if (this.ocrError) return;
            this.setupOcrDownloading = !!this.ocrSetupDownload();
            if (this.setupExtra === 'ocr' && this.ocr?.model.downloaded && !this.setupOcrDownloading) this.finishSetupExtra();
        },
    };
}
