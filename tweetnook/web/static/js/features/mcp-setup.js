/**
 * Connecting an AI client to one of TweetNook's two MCP servers, each with its own app password:
 * the archive's, read only, set up in Settings > Add-ons > Agent search via MCP, and agent
 * tagging's, read and edit, in Settings > Add-ons > Agent tagging. Setup's extras have a page for
 * each. Each page includes
 * settings/mcp-connect.html with `mcpPage` naming itself.
 *
 * The connection details (/api/access's `mcp`) come from the server, so the names, paths and
 * proxy version match the installed release. A generated app password is shown once, on the page
 * that made it: each page forgets its own when it is left.
 */

const NOOK_MCP_KIND = { search: 'archive', tagging: 'tagging', setup: 'archive', setupTagging: 'tagging' };
// The add-on that manages each server's app password, for Setup's pages to point to.
const NOOK_MCP_ADDON = { archive: 'Agent search via MCP', tagging: 'Agent tagging' };
const NOOK_MCP_PLACEHOLDER = 'YOUR_APP_PASSWORD';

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
        password
            ? `The app password is ${password}. Store it only where the guide says, and don't repeat it back to me.`
            : "Don't ask me for the app password: store a reference to it as the guide says, and tell me where to put it.",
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
    const secret = password || NOOK_MCP_PLACEHOLDER;
    const proxy = {
        command: '/ABSOLUTE/PATH/TO/uvx',
        args: [`mcp-proxy==${mcp.proxy_version}`, '--transport', 'streamablehttp',
            '--headers', 'X-TweetNook-Client', 'Claude Desktop', url],
        env: { API_ACCESS_TOKEN: secret },
    };
    const http = { type: 'http', url, headers: { Authorization: `Bearer ${secret}` } };
    const snippets = [
        { key: 'claude', name: 'Claude Code', label: 'Claude Code',
            text: `claude mcp add --transport http --scope user ${connection.name} ${url} --header "Authorization: Bearer ${secret}"` },
        { key: 'codex', name: 'Codex', label: 'Codex (~/.codex/config.toml)',
            text: `[mcp_servers.${connection.name}]\nurl = "${url}"\nhttp_headers = { Authorization = "Bearer ${secret}" }\ntool_timeout_sec = 120` },
        { key: 'desktop', name: 'Claude Desktop', label: 'Claude Desktop (find uvx with `which uvx`)',
            text: JSON.stringify({ mcpServers: { [connection.name]: proxy } }, null, 2) },
        { key: 'json', name: 'Other', label: 'Other MCP clients',
            text: JSON.stringify({ mcpServers: { [connection.name]: http } }, null, 2) },
    ];
    // The read-only app password is also the one for scripts that read through the API.
    if (kind === 'archive') {
        snippets.push({ key: 'curl', name: 'curl', label: 'Scripts (curl)',
            text: `curl -H "Authorization: Bearer ${secret}" ${origin}/api/v1/status` });
    }
    return snippets;
}

function mcpSetupMethods() {
    return {
        // Per page (search, tagging, and Setup's setup and setupTagging): the app password it just made, and whether the
        // setup prompt includes it.
        mcpNewPassword: { search: '', tagging: '', setup: '', setupTagging: '' },
        mcpIncludePassword: { search: false, tagging: false, setup: false, setupTagging: false },

        // The connection details and password states. Access loads the same answer with its own
        // address drafts.
        async loadMcpAccess() {
            this.accessError = '';
            try {
                this.accessData = await this.accessRequest('/api/access');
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

        // Setup's pages generate a password from the dialog's footer, and leave changing one to
        // the add-on's page.
        mcpInSetup(page) {
            return page === 'setup' || page === 'setupTagging';
        },

        mcpAddonName(page) {
            return NOOK_MCP_ADDON[NOOK_MCP_KIND[page]];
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
            if (!this.accessData) return null;
            return NOOK_MCP_KIND[page] === 'archive' ? this.accessData.read_only_app_password : this.accessData.app_password;
        },

        mcpPasswordLabel(page) {
            return NOOK_MCP_KIND[page] === 'archive' ? 'Read-only app password' : 'Read-and-edit app password';
        },

        mcpPasswordHelp(page) {
            if (!this.mcpPassword(page)) return 'Not set';
            const made = nookAccessDate(this.mcpPassword(page).created_at);
            return made ? `Made ${made}` : 'Set';
        },

        // One line under the address: where it works, or that plain HTTP is unencrypted.
        mcpAddressNote(page) {
            if (this.mcpLocalAddress()) {
                return this.mcpNetworkEndpoint(page)
                    ? 'Works on this computer only. From another device, use:'
                    : 'Works on this computer only. To allow other devices, change the address under Access → Network.';
            }
            return this.mcpPlainHttp() ? 'Plain HTTP: the app password crosses your network unencrypted.' : '';
        },

        async generateMcpPassword(page, revoke = false) {
            this.accessBusy = `mcp:${page}`;
            this.accessError = '';
            this.accessCopied = '';
            this.mcpForget(page);
            try {
                const readOnly = NOOK_MCP_KIND[page] === 'archive';
                const url = '/api/access/app-password?read_only=' + readOnly;
                const { new_app_password: password = '', ...data } = await this.accessRequest(url, { method: revoke ? 'DELETE' : 'POST' });
                this.mcpNewPassword = { ...this.mcpNewPassword, [page]: password };
                this.accessData = data;
            } catch (error) {
                this.accessError = error.message;
            } finally {
                this.accessBusy = '';
            }
        },

        mcpForget(page) {
            this.mcpNewPassword = { ...this.mcpNewPassword, [page]: '' };
            this.mcpIncludePassword = { ...this.mcpIncludePassword, [page]: false };
        },

        // The password goes into the prompt only while it is on screen and the owner chose it.
        mcpSetupPrompt(page) {
            const connection = this.mcpConnection(page);
            if (!connection) return '';
            const password = this.mcpIncludePassword[page] ? this.mcpNewPassword[page] : '';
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
            if (!this.accessData?.mcp) return [];
            return nookMcpSnippets(location.origin, this.accessData.mcp, NOOK_MCP_KIND[page], this.mcpNewPassword[page]);
        },
    };
}
