/**
 * Settings → Access: the login password, the app password programs send instead of it,
 * signing out other browsers, and the web server's address.
 */

// Ready-to-paste setup for an app password. Every client sends it as a bearer header.
function nookAccessSnippets(origin, mcp, password) {
    const header = `Authorization: Bearer ${password}`;
    return [
        { key: 'claude', name: 'Claude Code', label: 'Claude Code', text: `claude mcp add --transport http tweetnook ${mcp} --header "${header}"` },
        { key: 'codex', name: 'Codex', label: 'Codex (~/.codex/config.toml)', text: `[mcp_servers.tweetnook]\nurl = "${mcp}"\nhttp_headers = { Authorization = "Bearer ${password}" }` },
        { key: 'json', name: 'Other MCP', label: 'Other MCP clients', text: JSON.stringify({ mcpServers: { tweetnook: { type: 'http', url: mcp, headers: { Authorization: `Bearer ${password}` } } } }, null, 2) },
        { key: 'curl', name: 'curl', label: 'curl', text: `curl -H "${header}" ${origin}/api/v1/status` },
    ];
}

// "10 December 2026", or '' for no date.
function nookAccessDate(timestamp) {
    const date = new Date(timestamp || '');
    if (!timestamp || Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

function accessMethods() {
    return {
        // Agent tagging refuses the read-only password, and the archive needs no more than it.
        get accessMcpUrl() { return location.origin + (this.accessReadOnly ? '/mcp/archive' : '/mcp/tagging'); },

        accessServerAddress() {
            const { host, port } = this.accessData;
            return host.includes(':') && !host.startsWith('[') ? `[${host}]:${port}` : `${host}:${port}`;
        },

        accessData: null,
        accessError: '',
        accessBusy: '',
        accessNewAppPassword: '',
        accessReadOnly: true,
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
            // The new app password is shown once: leaving the page forgets it.
            this.accessNewAppPassword = '';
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

        // The app password's row: when it was made, and that a server without a web password
        // lets everyone in, so the app password isn't checked yet.
        selectedAppPassword() {
            return this.accessReadOnly ? this.accessData?.read_only_app_password : this.accessData?.app_password;
        },

        accessAppPasswordHelp() {
            if (!this.accessData) return '';
            const made = nookAccessDate(this.selectedAppPassword()?.created_at);
            const unchecked = this.accessData.password_set ? '' : 'Not checked until a web password is set';
            return [made && `Made ${made}`, unchecked].filter(Boolean).join(' · ');
        },

        accessSnippets() {
            return this.accessNewAppPassword ? nookAccessSnippets(location.origin, this.accessMcpUrl, this.accessNewAppPassword) : [];
        },

        async generateAppPassword(revoke = false) {
            this.accessBusy = 'app-password';
            this.accessError = '';
            this.accessCopied = '';
            try {
                const url = '/api/access/app-password?read_only=' + this.accessReadOnly;
                const { new_app_password: password = '', ...data } = await this.accessRequest(url, { method: revoke ? 'DELETE' : 'POST' });
                this.accessNewAppPassword = password;
                this.accessData = data;
            } catch (error) {
                this.accessError = error.message;
            } finally {
                this.accessBusy = '';
            }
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
