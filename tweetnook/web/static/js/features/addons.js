/**
 * Settings > Add-ons: optional features that stay off until something is set up, each a card
 * that opens its own page nested under the list, as a run opens under Logs.
 *
 * OCR reads the text in images and videos. Its page chooses and downloads the model and script
 * packs, shows how much of the archive is read, and starts the OCR job. Automated tagging tags
 * posts with Gemini; its page is its own fragment (settings/automated-tagging.html).
 */

const NOOK_ADDON_TITLES = { ocr: 'OCR', 'automated-tagging': 'Automated tagging' };
const NOOK_OCR_JOB_TITLE = 'tweetnook ocr run';
const NOOK_OCR_POLL_MS = 1500;
// A run can finish before the activity status ever shows it, so the page keeps polling a while.
const NOOK_OCR_RUN_GRACE_MS = 5000;

function nookAddonTitle(key) {
    return NOOK_ADDON_TITLES[key] || 'Add-ons';
}

function nookAddonsPage() {
    return {
        ocr: null,
        ocrError: '',
        ocrBusy: '',
        ocrConfirm: '',
        ocrNotice: '',
        ocrTimer: null,
        ocrRunStartedAt: 0,

        init() {
            const refresh = () => this.refreshOcr();
            this.$watch('showSettingsModal', refresh);
            this.$watch('settingsTab', refresh);
            this.$watch('nookAddon', () => {
                this.ocrConfirm = '';
                this.ocrNotice = '';
            });
            refresh();  // Settings can open straight onto this page.
        },

        visible() {
            return this.showSettingsModal && this.settingsTab === 'addons';
        },

        async refreshOcr() {
            clearTimeout(this.ocrTimer);
            this.ocrTimer = null;
            if (!this.visible()) return;
            try {
                const response = await fetch('/api/ocr');
                if (!response.ok) throw new Error('Could not load OCR settings');
                this.ocr = await response.json();
                this.ocrError = '';
            } catch (error) {
                this.ocrError = error.message;
            }
            // Downloads and runs report progress only while someone is looking.
            const reading = this.ocrRunning() || Date.now() - this.ocrRunStartedAt < NOOK_OCR_RUN_GRACE_MS;
            if (this.ocrRunning()) this.ocrNotice = '';
            if (this.visible() && (this.ocr?.download?.running || reading)) {
                this.ocrTimer = setTimeout(() => this.refreshOcr(), NOOK_OCR_POLL_MS);
            }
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
            if (!ocr.model.downloaded) {
                return this.ocrModelDownload()
                    ? { kind: 'running', label: 'Downloading' }
                    : { kind: 'setup', label: 'Needs setup' };
            }
            return { kind: 'ready', label: 'Ready' };
        },

        taggingState() {
            if (!this.automatedTaggingInstalled) return { kind: 'off', label: 'Not installed' };
            // The saved setting, not the page's unsaved edits.
            return this.automatedTaggingOriginal?.enabled ? { kind: 'ready', label: 'On' } : { kind: 'off', label: 'Off' };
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

        ocrInstalledPacks() {
            return (this.ocr?.packs || []).filter(pack => pack.downloaded).length;
        },

        // The model download running now, whichever sizes it is for.
        ocrModelDownload() {
            const download = this.ocr?.download;
            return download?.running && download.key.startsWith('model:') ? download : null;
        },

        ocrModelFailure() {
            const download = this.ocr?.download;
            return download && !download.running && download.key.startsWith('model:') ? download.error || '' : '';
        },

        ocrModelBusy() {
            return this.ocrBusy === 'model' || !!this.ocr?.download?.running;
        },

        ocrTierState(tier) {
            if (this.ocrDownloading(tier.model_key)) return 'Downloading';
            if (this.ocr.model.tier === tier.key) return tier.downloaded ? 'In use' : 'Not downloaded';
            return tier.downloaded ? 'Downloaded' : `${tier.megabytes} MB`;
        },

        chooseOcrTier(tier) {
            if (this.ocr.model.tier === tier.key && tier.downloaded) return;
            this.chooseOcrModel(tier.key);
        },

        // Puts a tier's model in use, downloading it first; the server switches once it is complete.
        async chooseOcrModel(tier) {
            this.ocrBusy = 'model';
            this.ocrError = '';
            try {
                const response = await fetch('/api/ocr/model', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ tier }),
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

        ocrDownloadLabel() {
            const download = this.ocr?.download;
            if (!download) return '';
            const megabytes = bytes => (bytes / 1e6).toFixed(1);
            return download.total
                ? `Downloading · ${megabytes(download.done)} of ${megabytes(download.total)} MB`
                : `Downloading · ${megabytes(download.done)} MB`;
        },

        ocrFailure(key) {
            const download = this.ocr?.download;
            return download && !download.running && download.key === key ? download.error || '' : '';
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
                    throw new Error(apiErrorMessage(data, 'Could not remove the pack'));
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
