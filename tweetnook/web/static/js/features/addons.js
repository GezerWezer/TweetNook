/**
 * Settings > Add-ons: optional features that stay off until they're set up. A row opens the
 * add-on's setup, a page of Setup's shown over Settings (features/setup-extras.js), until that's
 * done, and from then on the add-on's own page, nested under the list as a run is under Logs.
 *
 * OCR reads the text in images and videos with PP-OCRv6: its page changes the detector and adds or
 * removes languages, which the server keeps as script packs. Automated tagging tags posts with
 * Gemini; its page is its own fragment (settings/automated-tagging.html). Agent search is
 * only a connection to the archive's MCP server (features/mcp-setup.js); Agent tagging's state and
 * methods are in features/agent-tagging.js.
 */

const NOOK_ADDON_TITLES = { ocr: 'OCR', 'automated-tagging': 'Automated tagging', 'agent-search': 'Agent search', 'agent-tagging': 'Agent tagging' };
const NOOK_OCR_JOB_TITLE = 'tweetnook ocr run';
const NOOK_OCR_POLL_MS = 1500;

function nookAddonTitle(key) {
    return NOOK_ADDON_TITLES[key] || 'Add-ons';
}

function nookAddonsPage() {
    return {
        ...nookOcrMethods(),
        ...nookAgentTagging(),

        init() {
            const refresh = () => {
                this.refreshOcr();
                if (!this.ocrVisible()) return;
                this.refreshAgent();
                this.loadMcpAccess();
            };
            this.$watch('showSettingsModal', refresh);
            this.$watch('settingsTab', refresh);
            // An add-on's setup may have changed what its page shows.
            this.$watch('showSetupModal', refresh);
            this.$watch('nookAddon', () => {
                this.ocrConfirm = '';
                this.ocrLanguageSearch = '';
                // The archive may have new posts since the counts were fetched.
                if (this.nookAddon === 'ocr' && this.ocr) {
                    this.ocrLanguages = null;
                    this.fetchOcrLanguages();
                }
                this.agentUndoError = '';
                // Its page can be opened from elsewhere in Settings, without the list.
                if (this.nookAddon === 'agent-tagging') this.refreshAgent();
                if (this.nookAddon === 'agent-search') this.openMcpAccess('search');
                if (this.nookAddon === 'agent-tagging') this.openMcpAccess('tagging');
            });
            // Settings can open straight onto this page, or onto one of its add-ons.
            refresh();
            this.$watch('nookAddonRequested', () => this.openRequested());
            this.openRequested();
        },

        openRequested() {
            const key = this.nookAddonRequested;
            this.nookAddonRequested = '';
            if (key) this.open(key);
        },

        // While a setup is open over the list, its own page does the polling.
        ocrVisible() {
            return this.showSettingsModal && this.settingsTab === 'addons' && !this.showSetupModal;
        },

        ocrPageOpen() {
            return this.nookAddon === 'ocr';
        },

        async open(key) {
            // A row can be clicked before its state is in.
            if (this.setUp(key) === null) await this.loadState(key);
            const setUp = this.setUp(key);
            if (setUp === null) return;  // It couldn't be loaded, and the list says so.
            if (!setUp) {
                this.openAddonSetup(key);
                return;
            }
            this.nookAddon = key;
            if (key === 'automated-tagging') this.fetchAutomatedTagging();
            this.nookDetailScrolled = false;
            this.$nextTick(() => document.querySelector('.nook-detail-header h2')?.focus());
        },

        // Whether an add-on is set up, so it opens its page rather than its setup; null until known.
        setUp(key) {
            if (key === 'ocr') return this.ocr && !this.ocrSettingUp();
            if (key === 'automated-tagging') {
                // The saved key, not the page's unsaved edits.
                return this.automatedTaggingOriginal && this.automatedTaggingInstalled && !!this.automatedTaggingOriginal.api_key;
            }
            if (this.setupData?.addons?.includes(key)) return true;
            // An agent that got through, or has tagged, is connected even if this setup wasn't finished.
            if (this.mcpConnected(key === 'agent-tagging' ? 'tagging' : 'search')) return true;
            if (key === 'agent-tagging' && !this.agent) return null;
            if (key === 'agent-tagging' && (this.agent.tagged || this.agent.claimed)) return true;
            return this.setupData && (this.accessData || this.accessError) ? false : null;
        },

        async loadState(key) {
            if (key === 'ocr') return this.refreshOcr();
            if (key === 'automated-tagging') return this.fetchAutomatedTagging();
            await Promise.all([this.setupData ? null : this.fetchSetup(), this.refreshAgent(), this.loadMcpAccess()]);
        },

        back() {
            nookSettingsBack(this);
        },

        // A row's state: what the add-on is doing once it's set up.
        addonState(key) {
            if (key === 'ocr' && this.ocrRunning()) return { kind: 'running', label: 'Reading' };
            if (key === 'ocr' && this.ocrSetupDownload()) return { kind: 'running', label: 'Setting up' };
            const setUp = this.setUp(key);
            if (setUp === null) return { kind: '', label: 'Loading…' };
            if (!setUp) return { kind: '', label: 'Not set up' };
            if (key === 'automated-tagging') return { kind: '', label: this.automatedTaggingOriginal.enabled ? 'On' : 'Off' };
            if (key === 'agent-tagging') return this.agentState();
            return { kind: '', label: key === 'agent-search' && this.mcpConnected('search') ? 'Connected' : 'Set up' };
        },
    };
}

// OCR's state and actions, shared by its Add-ons page and its setup. The host defines
// ocrVisible(): OCR fetches and polls only while it is true. It also defines ocrPageOpen(), whether
// OCR's own page is showing: only that lists the languages, and counting their posts reads the
// whole archive.
function nookOcrMethods() {
    return {
        ocr: null,
        ocrError: '',
        ocrBusy: '',
        ocrConfirm: '',
        ocrTimer: null,
        // The languages OCR can read, with the archive's posts in each; fetched once a visit.
        ocrLanguages: null,
        ocrLanguageSearch: '',
        // The languages ticked in Setup, kept here until its download starts.
        ocrSetupPacks: [],
        ocrSetupDrafted: false,

        async refreshOcr() {
            clearTimeout(this.ocrTimer);
            this.ocrTimer = null;
            if (!this.ocrVisible()) return;
            try {
                const response = await fetch('/api/ocr');
                if (!response.ok) throw new Error('Could not load OCR settings');
                this.ocr = await response.json();
                this.ocrError = '';
                if (!this.ocrLanguages && this.ocrPageOpen()) this.fetchOcrLanguages();
            } catch (error) {
                this.ocrError = error.message;
            }
            // Downloads report progress only while someone is looking.
            if (this.ocrVisible() && this.ocr?.download?.running) {
                this.ocrTimer = setTimeout(() => this.refreshOcr(), NOOK_OCR_POLL_MS);
            }
        },

        ocrRunning() {
            return this.activity?.command === NOOK_OCR_JOB_TITLE;
        },

        ocrDownloading(key) {
            const download = this.ocr?.download;
            return !!download?.running && (key === undefined || download.key === key);
        },

        // Setup until the model is downloaded, and while Setup's download runs.
        ocrSettingUp() {
            return !this.ocr?.model.downloaded || !!this.ocrSetupDownload();
        },

        ocrSetupDownload() {
            const download = this.ocr?.download;
            return download?.running && download.setup ? download : null;
        },

        ocrSetupFailure() {
            const download = this.ocr?.download;
            return download && !download.running && download.setup ? download.error || '' : '';
        },

        // A model download started from the Model section, after setup.
        ocrModelDownload() {
            const download = this.ocr?.download;
            return download?.running && !download.setup && download.key.startsWith('model:') ? download : null;
        },

        // RapidOCR ships the size being switched to, so its files are only copied into place.
        ocrModelCopying() {
            const download = this.ocrModelDownload();
            return !!download && !download.total && !this.ocrMegabytes(download.key);
        },

        ocrModelFailure() {
            const download = this.ocr?.download;
            return download && !download.running && !download.setup && download.key.startsWith('model:') ? download.error || '' : '';
        },

        // A language's pack downloading after setup.
        ocrPackDownload() {
            const download = this.ocr?.download;
            return download?.running && !download.setup && !download.key.startsWith('model:') ? download : null;
        },

        ocrPackFailure() {
            const download = this.ocr?.download;
            return download && !download.running && !download.setup && !download.key.startsWith('model:') ? download.error || '' : '';
        },

        ocrPackLabel(key) {
            return this.ocr?.packs.find(pack => pack.key === key)?.label || key;
        },

        ocrPackInstalled(key) {
            return !!this.ocr?.packs.find(pack => pack.key === key)?.downloaded;
        },

        ocrModelBusy() {
            return this.ocrBusy === 'model' || !!this.ocr?.download?.running;
        },

        ocrDetectorState(detector) {
            if (this.ocrDownloading(detector.model_key)) return 'Downloading';
            if (this.ocr.model.detector === detector.size) return detector.downloaded ? 'In use' : 'Not downloaded';
            return detector.downloaded ? 'Downloaded' : `${detector.megabytes} MB`;
        },

        chooseOcrDetector(detector) {
            if (this.ocr.model.detector === detector.size && detector.downloaded) return;
            this.chooseOcrModel(detector.size);
        },

        // Puts a detector size in use, downloading it first; the server switches once it is complete.
        async chooseOcrModel(size) {
            this.ocrBusy = 'model';
            this.ocrError = '';
            try {
                const response = await fetch('/api/ocr/model', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ detector: size }),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not change the model'));
            } catch (error) {
                this.ocrError = error.message;
            } finally {
                this.ocrBusy = '';
            }
            await this.refreshOcr();
        },

        async removeUnusedOcr() {
            this.ocrConfirm = '';
            this.ocrBusy = 'model';
            this.ocrError = '';
            try {
                const response = await fetch('/api/ocr/unused', { method: 'DELETE' });
                if (!response.ok) {
                    const data = await response.json().catch(() => ({}));
                    throw new Error(apiErrorMessage(data, 'Could not remove the model sizes'));
                }
            } catch (error) {
                this.ocrError = error.message;
            } finally {
                this.ocrBusy = '';
            }
            await this.refreshOcr();
        },

        ocrPercent() {
            const download = this.ocr?.download;
            if (!download?.total) return 0;
            return Math.min(100, Math.round((100 * download.done) / download.total));
        },

        ocrDownloadLabel(what = '') {
            const download = this.ocr?.download;
            if (!download) return '';
            const megabytes = bytes => (bytes / 1e6).toFixed(1);
            const name = what ? `Downloading ${what}` : 'Downloading';
            return download.total
                ? `${name} · ${megabytes(download.done)} of ${megabytes(download.total)} MB`
                : `${name} · ${megabytes(download.done)} MB`;
        },

        async fetchOcrLanguages() {
            try {
                const response = await fetch('/api/ocr/languages');
                if (!response.ok) throw new Error('Could not load the languages');
                this.ocrLanguages = (await response.json()).languages;
            } catch (error) {
                this.ocrError = error.message;
                return;
            }
            // Setup starts from the archive's own languages.
            if (!this.ocrSetupDrafted && this.ocr) {
                const packs = this.ocrLanguages.filter(language => language.suggested && language.pack).map(language => language.pack);
                packs.push(...this.ocr.packs.filter(pack => pack.downloaded).map(pack => pack.key));
                this.ocrSetupPacks = [...new Set(packs)];
                this.ocrSetupDrafted = true;
            }
        },

        // The languages the search matches, by name or by their script's name.
        ocrLanguageRows() {
            const query = this.ocrLanguageSearch.trim().toLowerCase();
            return (this.ocrLanguages || []).filter(language => !query
                || language.name.toLowerCase().includes(query)
                || (language.pack && this.ocrPackLabel(language.pack).toLowerCase().includes(query)));
        },

        ocrLanguageChecked(language) {
            if (!language.pack) return true;
            if (this.ocrSettingUp()) return this.ocrSetupPacks.includes(language.pack);
            return this.ocrPackInstalled(language.pack) || this.ocrDownloading(language.pack);
        },

        // The model's own languages can't be turned off; the rest wait for a download or change.
        ocrLanguageLocked(language) {
            if (!language.pack) return true;
            if (this.ocrSettingUp()) return this.ocrModelBusy();
            return this.ocrDownloading() || !!this.ocrBusy;
        },

        toggleOcrLanguage(language) {
            if (this.ocrLanguageLocked(language)) return;
            const pack = language.pack;
            if (this.ocrSettingUp()) {
                this.ocrSetupPacks = this.ocrSetupPacks.includes(pack)
                    ? this.ocrSetupPacks.filter(key => key !== pack)
                    : [...this.ocrSetupPacks, pack];
            } else if (this.ocrPackInstalled(pack)) {
                this.removeOcrPack(pack);
            } else {
                this.downloadOcr(pack);
            }
        },

        ocrLanguageNote(language) {
            const parts = [];
            if (language.posts) parts.push(`${language.posts.toLocaleString()} saved ${language.posts === 1 ? 'post' : 'posts'}`);
            const sharing = language.pack && (this.ocrLanguages || []).filter(other => other.pack === language.pack).length > 1;
            if (sharing) parts.push(`${this.ocrPackLabel(language.pack)} script`);
            return parts.join(' · ');
        },

        // What a model or pack would still download, in MB: 0 when its files are saved or RapidOCR
        // ships them.
        ocrMegabytes(key) {
            const entry = key.startsWith('model:')
                ? this.ocr.detectors.find(detector => detector.model_key === key)
                : this.ocr.packs.find(pack => pack.key === key);
            return entry?.megabytes || 0;
        },

        // What Setup's button would download, in MB: 0 when it only turns OCR on.
        ocrLanguageState(language) {
            if (!language.pack) return 'Included';
            if (this.ocrPackDownload()?.key === language.pack) return 'Downloading';
            return '';
        },

        ocrAddedLanguages() {
            return (this.ocrLanguages || []).filter(language => language.pack && this.ocrLanguageChecked(language)).length;
        },

        ocrSetupMegabytes() {
            if (!this.ocr) return 0;
            const detector = this.ocr.detectors.find(entry => entry.size === this.ocr.model.detector);
            let total = detector && !detector.downloaded ? detector.megabytes : 0;
            for (const pack of this.ocr.packs) {
                if (this.ocrSetupPacks.includes(pack.key) && !pack.downloaded) total += pack.megabytes;
            }
            return Math.round(total);
        },

        // Setup's download as a whole, in MB: what's saved, and the total so far known. A file's
        // size is known once it starts; until then the catalog's estimate stands in. The total is
        // 0 while RapidOCR's own files are copied and nothing is to be downloaded.
        ocrSetupProgress() {
            const download = this.ocrSetupDownload();
            if (!download) return null;
            const index = download.keys.indexOf(download.key);
            const later = download.keys.slice(index + 1).reduce((sum, key) => sum + this.ocrMegabytes(key) * 1e6, 0);
            const current = download.total ?? this.ocrMegabytes(download.key) * 1e6;
            const done = download.finished + download.done;
            return { done: done / 1e6, total: Math.max(done, download.finished + current + later) / 1e6 };
        },

        ocrSetupPercent() {
            const progress = this.ocrSetupProgress();
            return progress?.total ? Math.min(100, Math.round((100 * progress.done) / progress.total)) : 0;
        },

        // Gets the detector in use and the ticked languages; the next sync reads with them.
        async startOcrSetup() {
            this.ocrBusy = 'setup';
            this.ocrError = '';
            try {
                const response = await fetch('/api/ocr/setup', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ detector: this.ocr.model.detector, packs: this.ocrSetupPacks }),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not start the download'));
            } catch (error) {
                this.ocrError = error.message;
            } finally {
                this.ocrBusy = '';
            }
            await this.refreshOcr();
        },

        async downloadOcr(key) {
            this.ocrBusy = key;
            this.ocrError = '';
            try {
                const response = await fetch(`/api/ocr/models/${encodeURIComponent(key)}`, { method: 'POST' });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not start the download'));
            } catch (error) {
                this.ocrError = error.message;
            } finally {
                this.ocrBusy = '';
            }
            await this.refreshOcr();
        },

        async removeOcrPack(key) {
            this.ocrConfirm = '';
            this.ocrBusy = key;
            this.ocrError = '';
            try {
                const response = await fetch(`/api/ocr/models/${encodeURIComponent(key)}`, { method: 'DELETE' });
                if (!response.ok) {
                    const data = await response.json().catch(() => ({}));
                    throw new Error(apiErrorMessage(data, 'Could not remove the language'));
                }
            } catch (error) {
                this.ocrError = error.message;
            } finally {
                this.ocrBusy = '';
            }
            await this.refreshOcr();
        },

    };
}
