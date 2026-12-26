/**
 * When syncs and checks run: the automatic sync's interval or day, time, time zone and random
 * delay window. Settings → Sync saves each change as it's made; Setup's schedule step keeps
 * its changes until Continue.
 */

// The two schedules on Settings → Sync share their rows (fragments/settings/schedule-rows.html).
// A plan is where those rows read a value and save a change.
const NOOK_CADENCES = [
    { value: 'hours', label: 'Hourly' }, { value: 'daily', label: 'Daily' },
    { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' },
];

function nookSyncPlan(app) {
    return {
        cadences: NOOK_CADENCES,
        get: key => app.scheduleForm?.[key],
        set: values => app.changeSchedule(values),
    };
}

function nookCheckPlan(app) {
    return {
        cadences: NOOK_CADENCES.filter(cadence => cadence.value !== 'hours'),
        get: key => app.configData?.check?.[key],
        set: values => app.changeConfig(Object.fromEntries(
            Object.entries(values).map(([key, value]) => [`check.${key}`, value]),
        )),
    };
}

function scheduleMethods() {
    return {
        async fetchScheduleSettings() {
            this.scheduleError = '';
            try {
                const response = await fetch('/api/activity/schedule');
                if (!response.ok) throw new Error('Could not load schedule');
                const data = await response.json();
                this.scheduleSettings = data;
                this.scheduleForm = this.normalizeScheduleConfig(data.config);
                this.scheduleOriginal = nookCopy(this.scheduleForm);
            } catch (error) {
                this.scheduleError = error.message;
                this.scheduleSettings = null;
            }
        },

        normalizeScheduleConfig(config = {}) {
            return {
                enabled: !!config.enabled,
                cadence: ['hours', 'daily', 'weekly', 'monthly'].includes(config.cadence)
                    ? config.cadence
                    : 'daily',
                every_hours: Number(config.every_hours ?? 6),
                time: config.time || '03:00',
                randomize_time: !!(config.randomize_time ?? true),
                random_offset_min_hours: Number(config.random_offset_min_hours ?? 0),
                random_offset_max_hours: Number(config.random_offset_max_hours ?? 2),
                weekday: Number(config.weekday ?? 0),
                day_of_month: Number(config.day_of_month ?? 1),
                timezone: config.timezone || 'local',
            };
        },

        scheduleTimezoneOptions() {
            const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
            const current = this.scheduleForm?.timezone;
            const values = [
                { value: 'local', label: 'System local time' },
                { value: 'UTC', label: 'UTC' },
            ];
            if (detected && !values.some(option => option.value === detected)) {
                values.push({ value: detected, label: `${detected} (browser)` });
            }
            const supported = typeof Intl.supportedValuesOf === 'function'
                ? Intl.supportedValuesOf('timeZone')
                : [];
            for (const timezone of supported) {
                if (!values.some(option => option.value === timezone)) {
                    values.push({ value: timezone, label: timezone });
                }
            }
            if (current && !values.some(option => option.value === current)) {
                values.push({ value: current, label: current });
            }
            return values;
        },

        scheduleRandomWindowValid() {
            if (
                !this.scheduleForm?.randomize_time
                || this.scheduleForm.cadence === 'hours'
            ) return true;
            const minimum = Number(this.scheduleForm.random_offset_min_hours);
            const maximum = Number(this.scheduleForm.random_offset_max_hours);
            return Number.isFinite(minimum)
                && Number.isFinite(maximum)
                && minimum >= 0
                && maximum >= 0
                && minimum <= 24
                && maximum <= 24
                && minimum <= maximum;
        },

        scheduleHasChanges() {
            return !!this.scheduleForm
                && JSON.stringify(this.scheduleForm) !== JSON.stringify(this.scheduleOriginal);
        },

        // Saves the form, and anything changed in it while that was saving.
        async saveScheduleSettings() {
            if (!this.scheduleForm || this.scheduleSaving) return;
            this.scheduleSaving = true;
            this.scheduleError = '';
            try {
                while (this.scheduleHasChanges() && this.scheduleRandomWindowValid()) {
                    const values = this.normalizeScheduleConfig(this.scheduleForm);
                    const response = await fetch('/api/activity/schedule', {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(values),
                    });
                    const data = await response.json().catch(() => ({}));
                    if (!response.ok) {
                        throw new Error(apiErrorMessage(data, 'Could not save schedule'));
                    }
                    this.scheduleSettings = data;
                    this.activitySchedule = data;
                    this.scheduleOriginal = this.normalizeScheduleConfig(data.config);
                    for (const [key, saved] of Object.entries(this.scheduleOriginal)) {
                        if (this.scheduleForm[key] === values[key]) this.scheduleForm[key] = saved;
                    }
                }
            } catch (error) {
                this.scheduleError = error.message;
            } finally {
                this.scheduleSaving = false;
            }
        },

        // One change on the Sync page. A delay window the wrong way round is kept on the page,
        // with its error, until it's put right.
        async changeSchedule(values) {
            if (!this.scheduleForm) return;
            Object.assign(this.scheduleForm, values);
            this.scheduleError = '';
            if (this.scheduleSaving || !this.scheduleRandomWindowValid()) return;
            await this.saveScheduleSettings();
            if (this.scheduleError) this.scheduleForm = nookCopy(this.scheduleOriginal);
            else nookSettingsSaved(this);
        },

        scheduleSettings: null,
        scheduleForm: null,
        scheduleOriginal: null,
        scheduleSaving: false,
        scheduleError: '',
    };
}
