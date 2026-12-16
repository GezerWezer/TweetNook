/**
 * Connecting an AI client to one of TweetNook's two MCP servers, each with its own app password:
 * the archive's, read only, set up in Settings > Add-ons > Agent search via MCP, and agent
 * tagging's, read and edit, in Settings > Add-ons > Agent tagging. Setup's extras have a page for
 * each. Each page includes
 * settings/mcp-connect.html with `mcpPage` naming itself.
 *
 * The connection details (/api/access's `mcp`) come from the server, so the names, paths and
 * proxy version match the installed release. Opening a page makes its server's app password if
 * there is none, so the setup prompt and manual setup always carry it.
 */

const NOOK_MCP_KIND = { search: 'archive', tagging: 'tagging', setup: 'archive', setupTagging: 'tagging' };

// Whether the page was opened by an address only this device can use.
function nookMcpLocalHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    return host === 'localhost' || host.endsWith('.localhost')
        || host === '[::1]' || host === '::1' || /^127(\.\d{1,3}){3}$/.test(host);
}

// What an AI agent is asked to do. The guide this server serves holds the steps, so the prompt
// stays short and never goes out of date. A page opened as localhost gives addresses that work
// only on the server's own computer, while the agent may be setting up a client on another one,
// so the prompt says so and names the server's network address when it has one.
function nookMcpSetupPrompt(origin, connection, password, { local = false, networkOrigin = '' } = {}) {
    let reach = '';
    if (local && networkOrigin) {
        reach = `These addresses work only on the computer TweetNook runs on. To set up a client on another computer, use ${networkOrigin} in place of ${origin}.`;
    } else if (local) {
        reach = 'These addresses work only on the computer TweetNook runs on, and TweetNook accepts connections only from that computer, so the client must run there too.';
    }
    return [
        `Set up the "${connection.name}" MCP connection to my TweetNook archive.`,
        `Endpoint: ${origin}${connection.path}\nSetup guide: ${origin}${connection.guide}`,
        ...(reach ? [reach] : []),
        'Follow the setup guide. It covers each client, the STDIO proxy for clients that need one, and what not to change.',
        `The app password is ${password}. Store it only where the guide says, and don't repeat it back to me.`,
        "When you're done, list the server's tools to check the connection, and tell me what you set up.",
    ].join('\n\n');
}

function nookMcpTaggingPrompt(connection) {
    return `Tag my TweetNook archive with the ${connection.name} MCP server. Call its status tool first, then follow the instructions it gives.`;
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
        // The pages whose setup prompt or client configuration was copied: Setup's list of extras
        // counts those as set up.
        mcpCopied: {},
        // The pages showing manual setup.
        mcpManual: {},

        // The connection details and app passwords, for the add-ons list's states.
        loadMcpAccess() {
            return this.mcpAccess('/api/access');
        },

        // Opening a page loads the same, making its app password if there is none.
        openMcpAccess(page) {
            const readOnly = NOOK_MCP_KIND[page] === 'archive';
            return this.mcpAccess('/api/access/app-password?read_only=' + readOnly, { method: 'POST' });
        },

        async mcpAccess(url, options) {
            this.accessError = '';
            try {
                this.accessData = await this.accessRequest(url, options);
            } catch (error) {
                this.accessError = error.message;
            }
        },

        mcpConnection(page) {
            return this.accessData?.mcp?.[NOOK_MCP_KIND[page]] || null;
        },

        mcpEndpoint(page) {
            return location.origin + (this.mcpConnection(page)?.path || '');
        },

        // Setup's dialog doesn't scroll, so its pages leave the password to the prompt and the
        // configuration, which carry it, and to the add-on's page; and manual setup takes the
        // page, its configuration scrolling on its own.
        mcpInSetup(page) {
            return page === 'setup' || page === 'setupTagging';
        },

        mcpManualOnly(page) {
            return !!this.mcpManual[page] && this.mcpInSetup(page);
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

        // One line under the setup prompt, for it and every configuration alike: where the
        // addresses work, or that plain HTTP is unencrypted.
        mcpAddressNote(page) {
            if (this.mcpLocalAddress()) {
                return this.mcpNetworkEndpoint(page)
                    ? 'Works on this computer only. From another device, use:'
                    : 'Works on this computer only. To allow other devices, change the address in Settings → Access → Network.';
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
            this.copyAccessText(`${page}:${key}`, text);
            this.mcpCopied = { ...this.mcpCopied, [page]: true };
        },

        mcpSetupPrompt(page) {
            const connection = this.mcpConnection(page);
            const password = this.mcpPassword(page);
            if (!connection || !password) return '';
            const local = this.mcpLocalAddress();
            const networkOrigin = local ? this.accessData?.network_url || '' : '';
            return nookMcpSetupPrompt(location.origin, connection, password, { local, networkOrigin });
        },

        mcpTaggingPrompt() {
            const connection = this.mcpConnection('tagging');
            return connection ? nookMcpTaggingPrompt(connection) : '';
        },

        // Manual setup: configuration for each client to paste by hand.
        mcpSnippets(page) {
            const password = this.mcpPassword(page);
            if (!this.accessData?.mcp || !password) return [];
            return nookMcpSnippets(location.origin, this.accessData.mcp, NOOK_MCP_KIND[page], password);
        },
    };
}
