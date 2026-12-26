/**
 * Automated tagging settings: the Gemini connection and model, context and instructions,
 * the spending limit and its history, and a test run against one archived post.
 */

// Turning Paid on needs a spend limit, so until one is typed these wait on the page.
const NOOK_TAGGING_PAID = ['enabled', 'api_mode', 'google_search', 'daily_spend_limit_usd', 'unlimited_spend'];
const NOOK_TAGGING_INSTRUCTIONS_MAX = 4000;

function automatedTaggingMethods() {
    // Changes waiting for the request in flight, or for a spend limit.
    let waiting = {};
    return {
        automatedTaggingInstalled: false,
        automatedTagging: null,
        automatedTaggingOriginal: null,
        automatedTaggingContextInput: '',
        automatedTaggingInstructionInput: '',
        automatedTaggingModels: [],
        automatedTaggingAccounting: null,
        automatedTaggingSaving: false,
        automatedTaggingLoadingModels: false,
        automatedTaggingSpendAmount: null,
        automatedTaggingSpendPeriod: 'day',
        showAutomatedTaggingSpendModal: false,
        automatedTaggingSpendRange: '30d',
        automatedTaggingError: '',
        automatedTaggingTweetId: '',
        automatedTaggingTestTweet: null,
        automatedTaggingTesting: false,
        automatedTaggingTestResult: null,
        automatedTaggingTestError: '',

        automatedTaggingSpendPeriodDays(period) {
            return {
                day: 1,
                week: 7,
                month: 30,
                year: 365,
            }[period] || 1;
        },

        // The saved limit is a day's; the page shows it for the period picked, to the cent.
        syncAutomatedTaggingSpendState() {
            const daily = Number(this.automatedTagging?.daily_spend_limit_usd);
            const amount = daily * this.automatedTaggingSpendPeriodDays(this.automatedTaggingSpendPeriod);
            this.automatedTaggingSpendAmount = amount > 0 ? Number(amount.toFixed(amount < 0.01 ? 6 : 2)) : null;
        },

        setAutomatedTaggingSpendPeriod(period) {
            this.automatedTaggingSpendPeriod = period;
            this.syncAutomatedTaggingSpendState();
        },

        setAutomatedTaggingSpendAmount(input) {
            const amount = Number(input.value);
            if (!input.checkValidity() || (!input.value && this.automatedTagging.unlimited_spend)) {
                input.value = this.automatedTaggingSpendAmount ?? '';
                return;
            }
            const daily = amount ? Number((amount / this.automatedTaggingSpendPeriodDays(this.automatedTaggingSpendPeriod)).toFixed(6)) : null;
            this.automatedTaggingSpendAmount = amount || null;
            // A limit does nothing while config.toml says spending is unlimited.
            this.changeAutomatedTagging({ daily_spend_limit_usd: daily, unlimited_spend: false });
        },

        automatedTaggingNeedsLimit() {
            const values = this.automatedTagging;
            return !!values?.enabled && values.api_mode === 'paid' && !values.unlimited_spend && !values.daily_spend_limit_usd;
        },

        openAutomatedTaggingSpendHistory() {
            this.automatedTaggingSpendRange = '30d';
            this.showAutomatedTaggingSpendModal = true;
            this.$nextTick(() => this.$refs.automatedTaggingSpendClose?.focus());
        },

        closeAutomatedTaggingSpendHistory() {
            this.showAutomatedTaggingSpendModal = false;
            this.$nextTick(() => this.$refs.automatedTaggingSpendButton?.focus());
        },

        automatedTaggingSpendRangeDays() {
            if (this.automatedTaggingSpendRange === 'lifetime') return null;
            return {
                '7d': 7,
                '30d': 30,
                '3m': 90,
                '1y': 365,
            }[this.automatedTaggingSpendRange] || 30;
        },

        automatedTaggingSpendHistory() {
            if (this.automatedTaggingSpendRange === 'lifetime') {
                return this.automatedTaggingAccounting?.lifetime_spend_history || [];
            }
            const history = this.automatedTaggingAccounting?.spend_history || [];
            return history.slice(-this.automatedTaggingSpendRangeDays());
        },

        automatedTaggingSpendChartData() {
            const history = this.automatedTaggingSpendHistory();
            const groupSize = history.length > 60 ? Math.ceil(history.length / 52) : 1;
            const grouped = [];
            for (let index = 0; index < history.length; index += groupSize) {
                const items = history.slice(index, index + groupSize);
                grouped.push({
                    date: items[0]?.date,
                    endDate: items.at(-1)?.date,
                    interval: items[0]?.interval || 'day',
                    estimated_cost_usd: items.reduce(
                        (sum, item) => sum + Number(item.estimated_cost_usd || 0),
                        0,
                    ),
                    requests: items.reduce((sum, item) => sum + Number(item.requests || 0), 0),
                });
            }
            return grouped;
        },

        automatedTaggingSpendRangeTotal() {
            const total = this.automatedTaggingSpendHistory().reduce(
                (sum, item) => sum + Number(item.estimated_cost_usd || 0),
                0,
            );
            return Number(total.toFixed(12));
        },

        automatedTaggingSpendRangeRequests() {
            return this.automatedTaggingSpendHistory().reduce(
                (sum, item) => sum + Number(item.requests || 0),
                0,
            );
        },

        automatedTaggingSpendBarHeight(item) {
            const maximum = Math.max(
                0,
                ...this.automatedTaggingSpendChartData().map(point => Number(point.estimated_cost_usd || 0)),
            );
            const value = Number(item?.estimated_cost_usd || 0);
            if (maximum <= 0 || value <= 0) return '0%';
            return `${Math.max((value / maximum) * 100, 3)}%`;
        },

        automatedTaggingSpendModels() {
            return Object.entries(this.automatedTaggingAccounting?.models || {})
                .map(([model, values]) => ({
                    model,
                    requests: Number(values.requests || 0),
                    estimated_cost_usd: Number(
                        values.estimated_cost_usd ?? values.cost_usd ?? 0,
                    ),
                }))
                .sort((left, right) => (
                    right.estimated_cost_usd - left.estimated_cost_usd
                    || right.requests - left.requests
                    || left.model.localeCompare(right.model)
                ));
        },

        automatedTaggingSpendTweetTypes() {
            const labels = {
                text_only: 'Text only',
                image: 'Image',
                video: 'Video',
                gif: 'GIF',
                mixed_media: 'Mixed media',
                other_media: 'Other media',
            };
            const order = Object.keys(labels);
            return Object.entries(this.automatedTaggingAccounting?.tweet_types || {})
                .map(([type, values]) => {
                    const cost = Number(values.estimated_cost_usd ?? values.cost_usd ?? 0);
                    const pricedTweets = Number(values.priced_tweets || 0);
                    const pricedRequests = Number(values.priced_requests || 0);
                    return {
                        type,
                        label: labels[type] || type,
                        requests: Number(values.requests || 0),
                        tweets: Number(values.tweets || 0),
                        media_items: Number(values.media_items || 0),
                        image_items: Number(values.image_items || 0),
                        video_items: Number(values.video_items || 0),
                        gif_items: Number(values.gif_items || 0),
                        estimated_cost_usd: cost,
                        average_tweet_usd: pricedTweets ? cost / pricedTweets : 0,
                        average_request_usd: pricedRequests ? cost / pricedRequests : 0,
                    };
                })
                .sort((left, right) => {
                    const leftIndex = order.indexOf(left.type);
                    const rightIndex = order.indexOf(right.type);
                    return (leftIndex < 0 ? order.length : leftIndex)
                        - (rightIndex < 0 ? order.length : rightIndex);
                });
        },

        automatedTaggingTweetTypeMediaLabel(row) {
            const parts = [
                [row?.image_items, 'image'],
                [row?.video_items, 'video'],
                [row?.gif_items, 'GIF'],
            ]
                .filter(([count]) => Number(count || 0) > 0)
                .map(([count, label]) => `${Number(count).toLocaleString()} ${label}${Number(count) === 1 ? '' : 's'}`);
            return parts.join(' · ') || (row?.media_items ? 'Unclassified media' : 'No media');
        },

        formatAutomatedTaggingUsd(value) {
            const amount = Number(value || 0);
            if (!Number.isFinite(amount) || amount === 0) return '$0.00';
            if (amount < 0.01) return `$${amount.toFixed(4)}`;
            return `$${amount.toFixed(2)}`;
        },

        formatAutomatedTaggingSpendDate(value, includeYear = false, monthOnly = false) {
            if (!value) return '';
            return new Date(`${value}T00:00:00Z`).toLocaleDateString('en-US', {
                month: 'short',
                day: monthOnly ? undefined : 'numeric',
                year: includeYear ? 'numeric' : undefined,
                timeZone: 'UTC',
            });
        },

        automatedTaggingSpendBarLabel(item) {
            const monthOnly = item?.interval === 'month';
            const first = this.formatAutomatedTaggingSpendDate(item?.date, monthOnly, monthOnly);
            const last = this.formatAutomatedTaggingSpendDate(item?.endDate, monthOnly, monthOnly);
            const dates = first === last ? first : `${first}–${last}`;
            return `${dates}: ${this.formatAutomatedTaggingUsd(item?.estimated_cost_usd)} across ${item?.requests || 0} requests`;
        },

        async fetchAutomatedTagging() {
            try {
                const response = await fetch('/api/automated-tagging');
                if (!response.ok) return;
                const data = await response.json();
                if (!this.automatedTaggingSaving) waiting = {};
                this.automatedTaggingInstalled = !!data.installed;
                this.automatedTaggingError = '';
                this.adoptAutomatedTagging(data);
            } catch (error) {
                console.error('Error fetching automated tagging settings', error);
            }
        },

        // Only values that differ are written: replacing them all would redraw every field,
        // including one being typed in.
        adoptAutomatedTagging({ values, accounting }) {
            if (values.api_mode === 'free') values.google_search = false;
            this.automatedTaggingOriginal = nookCopy(values);
            if (accounting) this.automatedTaggingAccounting = accounting;
            if (!this.automatedTagging) this.automatedTagging = nookCopy(values);
            for (const [key, value] of Object.entries(values)) {
                if (!(key in waiting) && !nookConfigSame(this.automatedTagging[key], value)) this.automatedTagging[key] = nookCopy(value);
            }
            this.syncAutomatedTaggingSpendState();
        },

        // Saves settings as they change, one request at a time.
        async changeAutomatedTagging(changes) {
            this.automatedTaggingError = '';
            // The models on offer depend on the key and the plan.
            if ('api_key' in changes || 'api_mode' in changes || 'processing_tier' in changes) this.automatedTaggingModels = [];
            Object.assign(this.automatedTagging, changes);
            Object.assign(waiting, changes);
            if (this.automatedTaggingSaving) return;
            this.automatedTaggingSaving = true;
            for (;;) {
                const held = this.automatedTaggingNeedsLimit() ? NOOK_TAGGING_PAID : [];
                const sending = Object.fromEntries(Object.entries(waiting).filter(([key]) => !held.includes(key)));
                if (!Object.keys(sending).length) break;
                waiting = Object.fromEntries(Object.entries(waiting).filter(([key]) => held.includes(key)));
                try {
                    const response = await fetch('/api/automated-tagging', {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ values: sending }),
                    });
                    const data = await response.json().catch(() => ({}));
                    if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not save this setting'));
                    this.adoptAutomatedTagging(data);
                    nookSettingsSaved(this);
                } catch (error) {
                    for (const key of Object.keys(sending)) {
                        if (!(key in waiting)) this.automatedTagging[key] = nookCopy(this.automatedTaggingOriginal[key] ?? null);
                    }
                    this.syncAutomatedTaggingSpendState();
                    this.automatedTaggingError = error.message;
                }
            }
            this.automatedTaggingSaving = false;
        },

        // A number is saved when its field is left. One that can't be used puts the saved one back.
        changeAutomatedTaggingNumber(key, input) {
            const saved = this.automatedTagging[key];
            if (!input.value || !input.checkValidity() || Number(input.value) === saved) {
                input.value = saved;
                return;
            }
            this.changeAutomatedTagging({ [key]: Number(input.value) });
        },

        setAutomatedTaggingApiMode(mode) {
            this.changeAutomatedTagging({ api_mode: mode, google_search: mode === 'paid' });
        },

        // The model in use stays on the list even when Gemini doesn't offer it for this plan.
        automatedTaggingModelOptions() {
            const options = this.automatedTaggingModels.map(model => ({ value: model.id, label: model.name }));
            const current = this.automatedTagging.model;
            if (!options.some(option => option.value === current)) options.unshift({ value: current, label: current });
            return [...options, { value: 'refresh', label: options.length > 1 ? 'Refresh the list…' : 'Load more models…' }];
        },

        chooseAutomatedTaggingModel(value) {
            return value === 'refresh' ? this.loadAutomatedTaggingModels() : this.changeAutomatedTagging({ model: value });
        },

        async loadAutomatedTaggingModels() {
            if (this.automatedTaggingLoadingModels) return;
            this.automatedTaggingLoadingModels = true;
            this.automatedTaggingError = '';
            try {
                const { api_key, api_mode, processing_tier } = this.automatedTagging;
                const response = await fetch('/api/automated-tagging/models', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ api_key, api_mode, processing_tier }),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not load Gemini models'));
                this.automatedTaggingModels = data.models || [];
            } catch (error) {
                this.automatedTaggingError = error.message;
            } finally {
                this.automatedTaggingLoadingModels = false;
            }
        },

        addAutomatedTaggingContext() {
            const saved = this.automatedTagging.tagging_context;
            const subjects = nookDistinctLines([...saved, ...this.automatedTaggingContextInput.split(/[,\n]/)]);
            this.automatedTaggingContextInput = '';
            if (subjects.length > saved.length) this.changeAutomatedTagging({ tagging_context: subjects });
        },

        handleAutomatedTaggingContextKeydown(event) {
            if (event.key !== 'Enter' && event.key !== ',') return;
            event.preventDefault();
            this.addAutomatedTaggingContext();
        },

        removeAutomatedTaggingContext(item) {
            this.changeAutomatedTagging({ tagging_context: this.automatedTagging.tagging_context.filter(value => value !== item) });
        },

        // Saved as one text, an instruction to a line.
        automatedTaggingInstructions() {
            return nookDistinctLines((this.automatedTagging.additional_instructions || '').split('\n'));
        },

        // False when they don't fit, so that what was typed can stay in its field.
        setAutomatedTaggingInstructions(lines) {
            const text = nookDistinctLines(lines).join('\n');
            if (text.length > NOOK_TAGGING_INSTRUCTIONS_MAX) {
                this.automatedTaggingError = 'Instructions can’t be longer than 4,000 characters in all.';
                return false;
            }
            if (text !== (this.automatedTagging.additional_instructions || '')) this.changeAutomatedTagging({ additional_instructions: text || null });
            return true;
        },

        addAutomatedTaggingInstruction() {
            const typed = this.automatedTaggingInstructionInput.split('\n');
            if (this.setAutomatedTaggingInstructions([...this.automatedTaggingInstructions(), ...typed])) this.automatedTaggingInstructionInput = '';
        },

        // Emptying a line removes it.
        editAutomatedTaggingInstruction(index, text) {
            this.setAutomatedTaggingInstructions(this.automatedTaggingInstructions().flatMap((line, at) => at === index ? text.split('\n') : [line]));
        },

        async runAutomatedTaggingTest() {
            if (this.automatedTaggingTesting) return;
            const tweetId = this.automatedTaggingTweetId.trim();
            this.automatedTaggingTestTweet = null;
            this.automatedTaggingTestResult = null;
            this.automatedTaggingTestError = '';
            if (!/^\d+$/.test(tweetId)) {
                this.automatedTaggingTestError = 'Enter the numeric ID of an archived tweet.';
                return;
            }
            this.automatedTaggingTesting = true;
            try {
                const found = await fetch(`/api/automated-tagging/tweets?q=${tweetId}`);
                const choices = await found.json().catch(() => ({}));
                if (!found.ok) throw new Error(apiErrorMessage(choices, 'Could not load that tweet'));
                this.automatedTaggingTestTweet = choices.tweets?.[0] || null;
                if (!this.automatedTaggingTestTweet) throw new Error('No archived tweet has that ID.');
                const response = await fetch('/api/automated-tagging/test', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ tweet_id: tweetId, values: this.automatedTagging }),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(apiErrorMessage(data, 'Test run failed'));
                if (data.accounting) this.automatedTaggingAccounting = data.accounting;
                if (!data.success) throw new Error(data.output || 'Gemini did not return a valid tagging result');
                this.automatedTaggingTestResult = data;
            } catch (error) {
                this.automatedTaggingTestError = error.message;
            } finally {
                this.automatedTaggingTesting = false;
            }
        },
    };
}

// Trimmed, without blanks or repeats in another case.
function nookDistinctLines(lines) {
    const seen = new Set();
    return lines.map(line => line.trim()).filter(line => line && !seen.has(line.toLowerCase()) && seen.add(line.toLowerCase()));
}
