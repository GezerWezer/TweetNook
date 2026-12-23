/**
 * Connecting an AI client to one of TweetNook's two MCP servers, each with its own app password:
 * the archive's, read only, for Agent search via MCP, and agent tagging's, read and edit. Setup
 * has a page to connect each (settings/mcp-connect.html), which Settings > Add-ons opens too, and
 * the add-on's own page has its app password (settings/mcp-password.html). Both name the server
 * in `mcpPage`: search or tagging.
 *
 * The connection details (/api/access's `mcp`) come from the server, so the names, paths and
 * proxy version match the installed release. Opening a page makes its server's app password if
 * there is none, so the setup prompt and manual setup always carry it.
 */

const NOOK_MCP_KIND = { search: 'archive', tagging: 'tagging' };
// How often a page open without an agent asks whether one has connected.
const NOOK_MCP_POLL_MS = 3000;
// An agent last used this soon after it connected has only checked its setup.
const NOOK_MCP_SETUP_SECONDS = 600;

// An app's name from what its MCP client calls itself: "Claude Code" for "claude-code 2.1.0".
// Empty for one that gave no name, or for a proxy's stand-in, "mcp".
function nookMcpClientName(client) {
    const name = String(client || '').replace(/\s+v?\d\S*$/, '').replace(/-mcp-client$/, '').trim();
    if (name.toLowerCase() === 'mcp') return '';
    if (!/^[a-z0-9-]+$/.test(name)) return name;
    return name.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

// Whether the page was opened by an address only this device can use.
function nookMcpLocalHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    return host === 'localhost' || host.endsWith('.localhost')
        || host === '[::1]' || host === '::1' || /^127(\.\d{1,3}){3}$/.test(host);
}

// What an AI agent is asked to do. The guide this server serves holds the steps, so the prompt
// stays short and never goes out of date. A page opened as localhost gives addresses that work
// only on the server's own computer, while the agent may be setting up a client on another one,
// so the prompt says so and names the server's network address when it has one. Not repeating
// the password is the one rule stated here as well, since the agent holds it before reading the
// guide.
function nookMcpSetupPrompt(origin, connection, password, { local = false, networkOrigin = '' } = {}) {
    let reach = '';
    if (local && networkOrigin) {
        reach = `These addresses work only on the computer TweetNook runs on. To set up a client on another computer, use ${networkOrigin} in place of ${origin}.`;
    } else if (local) {
        reach = 'These addresses work only on the computer TweetNook runs on, and TweetNook accepts connections only from that computer, so the client must run there too.';
    }
    return [
        `Set up the "${connection.name}" MCP connection to my TweetNook archive by following its setup guide.`,
        `Endpoint: ${origin}${connection.path}\nSetup guide: ${origin}${connection.guide}`,
        ...(reach ? [reach] : []),
        `The app password is ${password}. Don't repeat it back to me.`,
    ].join('\n\n');
}

// Configuration to paste for each kind of client; the guide explains the choices.
function nookMcpSnippets(origin, mcp, kind, password) {
    const connection = mcp[kind];
    const url = origin + connection.path;
    const proxy = {
        command: '/ABSOLUTE/PATH/TO/uvx',
        args: [`mcp-proxy==${mcp.proxy_version}`, '--transport', 'streamablehttp',
            '--headers', 'X-TweetNook-Client', 'Claude Desktop', url],
        env: { API_ACCESS_TOKEN: password },
    };
    const http = { type: 'http', url, headers: { Authorization: `Bearer ${password}` } };
    const snippets = [
        { key: 'claude', name: 'Claude Code', label: 'Claude Code',
            text: `claude mcp add --transport http --scope user ${connection.name} ${url} --header "Authorization: Bearer ${password}"` },
        { key: 'codex', name: 'Codex', label: 'Codex (~/.codex/config.toml)',
            text: `[mcp_servers.${connection.name}]\nurl = "${url}"\nhttp_headers = { Authorization = "Bearer ${password}" }\ntool_timeout_sec = 120` },
        { key: 'desktop', name: 'Claude Desktop', label: 'Claude Desktop (find uvx with `which uvx`)',
            text: JSON.stringify({ mcpServers: { [connection.name]: proxy } }, null, 2) },
        { key: 'json', name: 'Other', label: 'Other MCP clients',
            text: JSON.stringify({ mcpServers: { [connection.name]: http } }, null, 2) },
    ];
    // The read-only app password is also the one for scripts that read through the API.
    if (kind === 'archive') {
        snippets.push({ key: 'curl', name: 'curl', label: 'Scripts (curl)',
            text: `curl -H "Authorization: Bearer ${password}" ${origin}/api/v1/status` });
    }
    return snippets;
}

function mcpSetupMethods() {
    return {
        // The pages showing manual setup, which takes the place of the prompt.
        mcpManual: {},

        // The connection details as they stand, for whether an agent is connected.
        async loadMcpAccess() {
            const before = this.accessData;
            try {
                const data = await this.accessRequest('/api/access');
                // An answer from before a page made or replaced its app password would undo that.
                if (this.accessData === before) this.accessData = data;
            } catch (error) {
                this.accessError = error.message;
            }
        },

        // Loads the connection details and app passwords, making the page's if there is none.
        async openMcpAccess(page) {
            const readOnly = NOOK_MCP_KIND[page] === 'archive';
            this.accessError = '';
            try {
                this.accessData = await this.accessRequest('/api/access/app-password?read_only=' + readOnly, { method: 'POST' });
            } catch (error) {
                this.accessError = error.message;
            }
        },

        mcpConnection(page) {
            return this.accessData?.mcp?.[NOOK_MCP_KIND[page]] || null;
        },

        // The agent that last got through to the page's server with its current password, or null.
        mcpConnected(page) {
            return this.mcpConnection(page)?.connected || null;
        },

        mcpConnectedTitle(page) {
            const name = nookMcpClientName(this.mcpConnected(page)?.client);
            return name ? `${name} connected` : 'Connected';
        },

        // What to do with a new connection, since setting it up starts nothing and most apps
        // load a new server's tools only in a new session; later, when it was last used.
        mcpConnectedDetail(page) {
            const connected = this.mcpConnected(page);
            if (!connected) return '';
            if (NOOK_MCP_KIND[page] === 'tagging') {
                if (!this.agent?.tagged) return 'Open a new session and say “tag my archive”.';
            } else if (connected.last_used_at - connected.connected_at < NOOK_MCP_SETUP_SECONDS) {
                return 'Open a new session and ask about your archive.';
            }
            return `Last used ${nookJobWhen(connected.last_used_at * 1000).replace('Yesterday', 'yesterday')}`;
        },

        // Shows an agent connecting while its page is open, for as long as `element` is there.
        async watchMcpConnection(page, element) {
            if (!element.isConnected) return;
            // Nobody sees a hidden page, and one with an agent has nothing to wait for.
            if (!document.hidden && element.offsetParent && !this.mcpConnected(page)) await this.checkMcpConnection(page);
            setTimeout(() => this.watchMcpConnection(page, element), NOOK_MCP_POLL_MS);
        },

        async checkMcpConnection(page) {
            const password = this.mcpPassword(page);
            let data;
            try {
                data = await this.accessRequest('/api/access');
            } catch {
                return;  // The next check may get through.
            }
            // An answer from before the password was replaced would bring the old one back.
            if (this.accessBusy || this.mcpPassword(page) !== password) return;
            if (data.mcp[NOOK_MCP_KIND[page]].connected) this.accessData = data;
        },

        mcpEndpoint(page) {
            return location.origin + (this.mcpConnection(page)?.path || '');
        },

        mcpLocalAddress() {
            return nookMcpLocalHost(location.hostname);
        },

        // Where another device reaches the server, when the page was opened as localhost.
        mcpNetworkEndpoint(page) {
            const network = this.accessData?.network_url;
            return network && this.mcpConnection(page) ? network + this.mcpConnection(page).path : '';
        },

        mcpPlainHttp() {
            return location.protocol === 'http:' && !this.mcpLocalAddress();
        },

        mcpPassword(page) {
            if (!this.accessData) return '';
            return (NOOK_MCP_KIND[page] === 'archive' ? this.accessData.read_only_app_password : this.accessData.app_password) || '';
        },

        mcpPasswordLabel(page) {
            return NOOK_MCP_KIND[page] === 'archive' ? 'Read-only app password' : 'Read-and-edit app password';
        },

        // One line at the end of the block, for the prompt and every configuration alike: where
        // the addresses work, or that plain HTTP is unencrypted.
        mcpAddressNote(page) {
            if (this.mcpLocalAddress()) {
                return this.mcpNetworkEndpoint(page)
                    ? 'Works on this computer only. From another device, use:'
                    : 'Works on this computer only. Change it in Settings → Access.';
            }
            return this.mcpPlainHttp() ? 'Plain HTTP: the app password crosses your network unencrypted.' : '';
        },

        async regenerateMcpPassword(page) {
            this.accessBusy = `mcp:${page}`;
            this.accessError = '';
            this.accessCopied = '';
            try {
                const readOnly = NOOK_MCP_KIND[page] === 'archive';
                this.accessData = await this.accessRequest(`/api/access/app-password?read_only=${readOnly}&replace=true`, { method: 'POST' });
            } catch (error) {
                this.accessError = error.message;
            } finally {
                this.accessBusy = '';
            }
        },

        copyMcpText(page, key, text) {
            return this.copyAccessText(`${page}:${key}`, text);
        },

        mcpSetupPrompt(page) {
            const connection = this.mcpConnection(page);
            const password = this.mcpPassword(page);
            if (!connection || !password) return '';
            const local = this.mcpLocalAddress();
            const networkOrigin = local ? this.accessData?.network_url || '' : '';
            return nookMcpSetupPrompt(location.origin, connection, password, { local, networkOrigin });
        },

        // Manual setup: configuration for each client to paste by hand.
        mcpSnippets(page) {
            const password = this.mcpPassword(page);
            if (!this.accessData?.mcp || !password) return [];
            return nookMcpSnippets(location.origin, this.accessData.mcp, NOOK_MCP_KIND[page], password);
        },
    };
}
