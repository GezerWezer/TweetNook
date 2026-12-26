/**
 * config.toml's values in Settings: loading them with their schema, and saving each one as it
 * changes. The Advanced page's fields are described by nookConfigSections (settings.js).
 */

function configMethods() {
    // Changes waiting for the request in flight. Saves go one at a time, so an older answer can't
    // replace a newer value.
    let waiting = {};
    return {
        configSchema: null,
        configData: null,
        configOriginal: null,
        configDefaults: null,
        configExplicit: [],
        configSaving: false,
        configError: '',

        async fetchConfig() {
            this.configError = '';
            try {
                const [schema, config, defaults] = await Promise.all(
                    ['/api/config/schema', '/api/config', '/api/config/defaults'].map(async url => {
                        const response = await fetch(url);
                        if (!response.ok) throw new Error(`HTTP ${response.status}`);
                        return response.json();
                    }),
                );
                this.configSchema = schema;
                this.configDefaults = defaults;
                this.adoptConfig(config);
            } catch (error) {
                console.error('Error fetching config', error);
                if (!this.configData) this.configError = 'Could not load these settings.';
            }
        },

        // Only values that differ are written: replacing them all would redraw every field,
        // including one being typed in.
        adoptConfig(config) {
            this.configOriginal = nookCopy(config.values);
            this.configExplicit = config.explicit;
            this.nookSyncCollections = nookCopy(config.values.sync.collections);
            if (!this.configData) {
                this.configData = nookCopy(config.values);
                return;
            }
            for (const [section, fields] of Object.entries(config.values)) {
                for (const [key, value] of Object.entries(fields)) {
                    if (`${section}.${key}` in waiting) continue;
                    if (!nookConfigSame(this.configData[section]?.[key], value)) {
                        (this.configData[section] ||= {})[key] = nookCopy(value);
                    }
                }
            }
        },

        // `changes` maps a dotted path to its value, or to null to go back to the default.
        async changeConfig(changes) {
            this.configError = '';
            for (const [path, value] of Object.entries(changes)) {
                nookConfigPut(this.configData, path, value ?? nookConfigAt(this.configDefaults, path));
            }
            Object.assign(waiting, changes);
            if (this.configSaving) return;
            this.configSaving = true;
            while (Object.keys(waiting).length) {
                const sending = waiting;
                waiting = {};
                try {
                    const response = await fetch('/api/config', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ changes: sending }),
                    });
                    const data = await response.json().catch(() => ({}));
                    if (!response.ok) throw new Error(apiErrorMessage(data, 'Could not save this setting'));
                    if ('web.fetch_avatars' in sending) {
                        avatarRevision = Date.now().toString(36);
                        try { localStorage.setItem(AVATAR_REVISION_KEY, avatarRevision); } catch (_) { /* Storage can be disabled. */ }
                    }
                    this.adoptConfig(data);
                    nookSettingsSaved(this);
                } catch (error) {
                    for (const path of Object.keys(sending)) {
                        if (!(path in waiting)) nookConfigPut(this.configData, path, nookConfigAt(this.configOriginal, path));
                    }
                    this.configError = error.message;
                }
            }
            this.configSaving = false;
        },
    };
}
