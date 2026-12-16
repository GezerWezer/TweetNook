/**
 * Settings → Access: the login password, signing out other browsers, and the web server's
 * address. The app passwords are set up with the MCP servers they sign in to, in Add-ons
 * (features/mcp-setup.js).
 */

// "10 December 2026", or '' for no date.
function nookAccessDate(timestamp) {
    const date = new Date(timestamp || '');
    if (!timestamp || Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

function accessMethods() {
    return {
        accessServerAddress() {
            const { host, port } = this.accessData;
            return host.includes(':') && !host.startsWith('[') ? `[${host}]:${port}` : `${host}:${port}`;
        },

        accessData: null,
        accessError: '',
        accessBusy: '',
        accessCopied: '',
        accessPassword: '',
        accessPasswordConfirm: '',
        accessPasswordMessage: '',
        accessPasswordError: '',
        accessHost: '',
        accessPort: null,
        accessServerMessage: '',
        accessServerError: '',
        accessSessionsMessage: '',

        async fetchAccess() {
            this.accessCopied = '';
            this.accessError = '';
            try {
                await this.loadAccessSettings();
            } catch (error) {
                this.accessError = error.message;
            }
        },

        // Only opening Access and saving the address replace the host and port drafts.
        async loadAccessSettings() {
            const data = await this.accessRequest('/api/access');
            this.accessData = data;
            this.accessHost = data.host;
            this.accessPort = data.port;
        },

        async accessRequest(url, options = {}) {
            const response = await fetch(url, {
                ...options,
                headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(apiErrorMessage(data, 'Request failed'));
            return data;
        },

        accessServerChanged() {
            return !!this.accessData
                && (this.accessHost !== this.accessData.host || Number(this.accessPort) !== this.accessData.port);
        },

        async copyAccessText(key, text) {
            try {
                if (globalThis.navigator?.clipboard?.writeText) await navigator.clipboard.writeText(text);
                else this.copyTextWithLegacyFallback(text);
                this.accessCopied = key;
            } catch {
                try {
                    this.copyTextWithLegacyFallback(text);
                    this.accessCopied = key;
                } catch {
                    this.accessError = "Couldn't copy. Select the text and copy it instead.";
                }
            }
        },

        async changeLoginPassword() {
            this.accessPasswordMessage = '';
            this.accessPasswordError = '';
            if (!this.accessPassword || this.accessPassword !== this.accessPasswordConfirm) {
                this.accessPasswordError = "Passwords don't match.";
                return;
            }
            this.accessBusy = 'password';
            try {
                const data = await this.accessRequest('/api/access/password', {
                    method: 'POST',
                    body: JSON.stringify({ password: this.accessPassword, confirm_password: this.accessPasswordConfirm }),
                });
                this.accessData = data;
                this.accessPassword = this.accessPasswordConfirm = '';
                this.accessPasswordMessage = 'Password changed. Other browsers need the new one.';
            } catch (error) {
                this.accessPasswordError = error.message;
            } finally {
                this.accessBusy = '';
            }
        },

        async signOutOtherBrowsers() {
            this.accessSessionsMessage = '';
            this.accessBusy = 'sessions';
            try {
                this.accessData = await this.accessRequest('/api/access/sign-out-others', { method: 'POST' });
                this.accessSessionsMessage = 'Other browsers are signed out.';
            } catch (error) {
                this.accessSessionsMessage = error.message;
            } finally {
                this.accessBusy = '';
            }
        },

        async saveAccessServer() {
            this.accessServerMessage = '';
            this.accessServerError = '';
            this.accessBusy = 'server';
            try {
                await this.accessRequest('/api/config', {
                    method: 'POST',
                    body: JSON.stringify({ changes: { 'web.host': this.accessHost, 'web.port': Number(this.accessPort) } }),
                });
                await this.loadAccessSettings();
                this.accessServerMessage = 'Saved. Restart TweetNook to use the new address.';
            } catch (error) {
                this.accessServerError = error.message;
            } finally {
                this.accessBusy = '';
            }
        },
    };
}
