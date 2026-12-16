/**
 * Settings > Add-ons: optional features that stay off until something is set up, each a card
 * that opens its own page nested under the list, as a run opens under Logs.
 *
 * OCR reads the text in images and videos with PP-OCRv6. Until its model is downloaded its page
 * is a setup: the detector's size and the languages to read, ticked from the archive's own posts,
 * downloaded together; syncs read once they're in. Afterwards the same choices change the detector
 * and add or remove languages, which the server keeps as script packs. The page also shows how
 * much of the archive is read and starts the OCR job. Automated tagging tags
 * posts with Gemini; its page is its own fragment (settings/automated-tagging.html).
 * Agent tagging's state and methods are in features/agent-tagging.js.
 */

const NOOK_ADDON_TITLES = { ocr: 'OCR', 'automated-tagging': 'Automated tagging', 'agent-tagging': 'Agent tagging' };
const NOOK_OCR_JOB_TITLE = 'tweetnook ocr run';
const NOOK_OCR_POLL_MS = 1500;
// A run can finish before the activity status ever shows it, so the page keeps polling a while.
const NOOK_OCR_RUN_GRACE_MS = 5000;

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
                if (this.ocrVisible()) this.refreshAgent();
            };
            this.$watch('showSettingsModal', refresh);
            this.$watch('settingsTab', refresh);
            this.$watch('nookAddon', () => {
                this.ocrConfirm = '';
                this.ocrNotice = '';
                this.ocrLanguageSearch = '';
                // The archive may have new posts since the counts were fetched.
                if (this.nookAddon === 'ocr' && this.ocr) {
                    this.ocrLanguages = null;
                    this.fetchOcrLanguages();
                }
                this.agentConfirm = null;
                this.agentOutcome = null;
                this.agentCopied = false;
            });
            refresh();  // Settings can open straight onto this page.
        },

        ocrVisible() {
            return this.showSettingsModal && this.settingsTab === 'addons';
        },

        open(key) {
            this.nookAddon = key;
            if (key === 'automated-tagging') this.fetchAutomatedTagging();
            this.nookDetailScrolled = false;
            this.$nextTick(() => document.querySelector('.nook-detail-header h2')?.focus());
        },

        back() {
            nookSettingsBack(this);
        },

        taggingState() {
            if (!this.automatedTaggingInstalled) return { kind: 'off', label: 'Not installed' };
            // The saved setting, not the page's unsaved edits.
            return this.automatedTaggingOriginal?.enabled ? { kind: 'ready', label: 'On' } : { kind: 'off', label: 'Off' };
        },
    };
}

// OCR's state and actions, shared by its Add-ons page and Setup's extras. The host defines
// ocrVisible(): OCR fetches and polls only while it is true.
function nookOcrMethods() {
    return {
        ocr: null,
        ocrError: '',
        ocrBusy: '',
        ocrConfirm: '',
        ocrNotice: '',
        ocrTimer: null,
        ocrRunStartedAt: 0,
        // The languages OCR can read, with the archive's posts in each; fetched once a visit.
        ocrLanguages: null,
        ocrLanguageSearch: '',
        // Setup's choices, kept here until its download starts.
        ocrSetupDetector: 'tiny',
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
                if (!this.ocrLanguages) this.fetchOcrLanguages();
            } catch (error) {
                this.ocrError = error.message;
            }
            // Downloads and runs report progress only while someone is looking.
            const reading = this.ocrRunning() || Date.now() - this.ocrRunStartedAt < NOOK_OCR_RUN_GRACE_MS;
            if (this.ocrRunning()) this.ocrNotice = '';
            if (this.ocrVisible() && (this.ocr?.download?.running || reading)) {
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

        ocrState() {
            const ocr = this.ocr;
            if (!ocr) return { kind: 'loading', label: 'Loading…' };
            if (this.ocrRunning()) return { kind: 'running', label: 'Reading' };
            if (this.ocrSetupDownload()) return { kind: 'running', label: 'Setting up' };
            if (!ocr.model.downloaded) {
                return this.ocrModelDownload()
                    ? { kind: 'running', label: 'Downloading' }
                    : { kind: 'setup', label: 'Needs setup' };
            }
            return { kind: 'ready', label: 'Ready' };
        },

        ocrSummary() {
            const coverage = this.ocr?.coverage;
            if (!this.ocr) return '';
            if (!this.ocr.model.downloaded) return 'Download the model to start reading.';
            if (!coverage?.files) return 'No downloaded images or videos to read yet.';
            return `${coverage.read.toLocaleString()} of ${coverage.files.toLocaleString()} files read`;
        },

        ocrDetail() {
            const coverage = this.ocr?.coverage;
            if (!coverage) return '';
            const parts = [];
            if (coverage.pending) parts.push(`${coverage.pending.toLocaleString()} left, images first`);
            if (coverage.failed) parts.push(`${coverage.failed.toLocaleString()} couldn't be read`);
            return parts.join(' · ');
        },

        // A share of the files OCR reads, as a percentage for the coverage meter.
        ocrShare(kind) {
            const coverage = this.ocr?.coverage;
            if (!coverage?.files) return 0;
            const count = kind === 'failed' ? coverage.failed : coverage.read - coverage.failed;
            return (100 * count) / coverage.files;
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

        ocrDetectorChecked(detector) {
            return this.ocrSettingUp() ? this.ocrSetupDetector === detector.size : this.ocr.model.detector === detector.size;
        },

        pickOcrDetector(detector) {
            if (this.ocrSettingUp()) this.ocrSetupDetector = detector.size;
            else this.chooseOcrDetector(detector);
        },

        ocrDetectorState(detector) {
            if (this.ocrSettingUp()) return detector.downloaded ? 'Downloaded' : `${detector.megabytes} MB`;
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

        ocrSetupLabel() {
            const progress = this.ocrSetupProgress();
            return progress ? `Downloading · ${progress.done.toFixed(1)} of ${progress.total.toFixed(1)} MB` : '';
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
            // Setup starts from the archive's own languages and the detector in use.
            if (!this.ocrSetupDrafted && this.ocr) {
                const packs = this.ocrLanguages.filter(language => language.suggested && language.pack).map(language => language.pack);
                packs.push(...this.ocr.packs.filter(pack => pack.downloaded).map(pack => pack.key));
                this.ocrSetupPacks = [...new Set(packs)];
                this.ocrSetupDetector = this.ocr.model.detector;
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

        ocrLanguageState(language) {
            if (!language.pack) return 'Included';
            if (this.ocrPackDownload()?.key === language.pack) return 'Downloading';
            return '';
        },

        ocrAddedLanguages() {
            return (this.ocrLanguages || []).filter(language => language.pack && this.ocrLanguageChecked(language)).length;
        },

        ocrSetupMegabytes() {
            const detector = this.ocr.detectors.find(entry => entry.size === this.ocrSetupDetector);
            let total = detector && !detector.downloaded ? detector.megabytes : 0;
            for (const pack of this.ocr.packs) {
                if (this.ocrSetupPacks.includes(pack.key) && !pack.downloaded) total += pack.megabytes;
            }
            return Math.round(total);
        },

        // Setup's download as a whole, in MB: what's saved, and the total so far known. A file's
        // size is known once it starts; until then the catalog's estimate stands in.
        ocrSetupProgress() {
            const download = this.ocrSetupDownload();
            if (!download) return null;
            const estimate = key => key.startsWith('model:')
                ? this.ocr.detectors.find(entry => entry.model_key === key)?.megabytes || 0
                : this.ocr.packs.find(pack => pack.key === key)?.megabytes || 0;
            const index = download.keys.indexOf(download.key);
            const later = download.keys.slice(index + 1).reduce((sum, key) => sum + estimate(key) * 1e6, 0);
            const current = download.total ?? estimate(download.key) * 1e6;
            const done = download.finished + download.done;
            return { done: done / 1e6, total: Math.max(done, download.finished + current + later) / 1e6 };
        },

        ocrSetupPercent() {
            const progress = this.ocrSetupProgress();
            return progress?.total ? Math.min(100, Math.round((100 * progress.done) / progress.total)) : 0;
        },

        // Downloads the detector and the ticked languages; the next sync reads with them.
        async startOcrSetup() {
            this.ocrBusy = 'setup';
            this.ocrError = '';
            try {
                const response = await fetch('/api/ocr/setup', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ detector: this.ocrSetupDetector, packs: this.ocrSetupPacks }),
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

        async runOcr(options = {}) {
            this.ocrBusy = 'run';
            this.ocrError = '';
            this.ocrNotice = '';
            try {
                const response = await fetch('/api/jobs/ocr/run', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ options }),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not start reading'));
                // A started run shows on the button and the card; a queued one wouldn't.
                this.ocrNotice = data.queue ? 'Queued: it starts after the job that is running.' : '';
                this.ocrRunStartedAt = Date.now();
                await this.fetchActivityStatus(true);
            } catch (error) {
                this.ocrError = error.message;
            } finally {
                this.ocrBusy = '';
            }
            await this.refreshOcr();
        },
    };
}
