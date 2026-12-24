# TweetNook {{KIND}} MCP setup

Read this whole guide before changing anything: its last section adds this server's own rules.

- Connection name: `{{NAME}}`
- Endpoint: `{{ENDPOINT}}`
- Transport: MCP Streamable HTTP
- Auth: `Authorization: Bearer <app password>` (the {{PASSWORD}} app password from the setup prompt, starting `tn_`)

## Rules

- Only add or replace the `{{NAME}}` entry; leave the rest of the client's configuration alone.
- Write the app password only into the client's configuration, and never repeat it in chat.
- If you have no app password, don't ask for it in chat: tell the user to copy the setup prompt from {{SETTINGS}}, and stop.
- Never change TweetNook's settings or reinstall it; if it needs a change, tell the user what to change. Make it reachable from the internet only as the last section allows.
- If you can't edit the client's configuration, give the user the filled-in configuration and stop.

## 1. Check that the server is reachable

On the client's computer:

```sh
curl -s -o /dev/null -w '%{http_code}\n' -X POST {{ENDPOINT}}
```

`401` means it is reachable and wants the app password. If the connection is refused or times out, see Troubleshooting.

## 2. Configure the client

Configure the client you run in, or the one the user named, replacing `tn_...` with the app password.

### Claude Code

Remove any existing entry first with `claude mcp remove --scope user {{NAME}}`, then:

```sh
claude mcp add --transport http --scope user {{NAME}} {{ENDPOINT}} \
  --header "Authorization: Bearer tn_..."
```

### Codex

Add or replace in `~/.codex/config.toml`:

```toml
[mcp_servers.{{NAME}}]
url = "{{ENDPOINT}}"
http_headers = { Authorization = "Bearer tn_..." }
tool_timeout_sec = 120
```

### Cursor

Add or replace under `mcpServers` in `~/.cursor/mcp.json`:

```json
"{{NAME}}": {
  "url": "{{ENDPOINT}}",
  "headers": { "Authorization": "Bearer tn_..." }
}
```

### Antigravity

Add or replace under `mcpServers` in `~/.gemini/config/mcp_config.json`, which its app, IDE and CLI share (not the older `~/.gemini/antigravity/mcp_config.json`):

```json
"{{NAME}}": {
  "serverUrl": "{{ENDPOINT}}",
  "headers": { "Authorization": "Bearer tn_..." }
}
```

Then quit and reopen the app.

### Claude Desktop and other STDIO-only clients

Claude Desktop's custom connectors connect from Anthropic's servers and can't reach the user's network, so connect through [`mcp-proxy`](https://github.com/sparfenyuk/mcp-proxy), which needs [`uv`](https://docs.astral.sh/uv/). macOS apps don't inherit the shell's `PATH`, so use the absolute path `which uvx` gives (Windows: `where uvx`). Add or replace under `mcpServers` in `~/Library/Application Support/Claude/claude_desktop_config.json` (Windows: `%APPDATA%\Claude\claude_desktop_config.json`):

```json
"{{NAME}}": {
  "command": "/ABSOLUTE/PATH/TO/uvx",
  "args": [
    "mcp-proxy=={{PROXY_VERSION}}",
    "--transport", "streamablehttp",
    "--headers", "X-TweetNook-Client", "Claude Desktop",
    "{{ENDPOINT}}"
  ],
  "env": { "API_ACCESS_TOKEN": "tn_..." }
}
```

Keep the `mcp-proxy=={{PROXY_VERSION}}` pin, then quit and reopen the app.

### Other clients

Adapt this to the client's format, or use the `mcp-proxy` setup if it can't send HTTP headers:

```json
{
  "mcpServers": {
    "{{NAME}}": {
      "type": "http",
      "url": "{{ENDPOINT}}",
      "headers": { "Authorization": "Bearer tn_..." }
    }
  }
}
```

## 3. Check the connection

1. Reload or restart the client if it needs that to see a new server.
2. List `{{NAME}}`'s tools and expect at least: {{TOOLS}}.
3. Make the check call the last section names.
4. Report the client, configuration file, entry name, the check's result, how the user gets the tools into a session (a new session, a restart or a reconnect), and anything else left for them.

If you can't see the new tools without restarting yourself, as in a Claude Code session that is already running, make the calls over HTTP instead. `"method":"tools/list"` lists the tools; this calls one, with its name and arguments in `params`:

```sh
curl -s -X POST {{ENDPOINT}} -H "Authorization: Bearer tn_..." \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"TOOL","arguments":{}}}'
```

## Troubleshooting

- `401`: the app password is missing, wrong or replaced. Regenerating it in {{SETTINGS}} replaces the old one.
- `409` (`setup_required`): the user must finish TweetNook's first-run Setup in its web UI.
- Connection refused or timeout: `localhost`, `127.0.0.1` and `[::1]` work only on TweetNook's computer; from another, use the network address shown in {{SETTINGS}} (under Set up again if already connected). If TweetNook listens only on `127.0.0.1`, the user must change Settings > Access > Network and restart it; otherwise check the firewall.
- Claude Desktop can't start the server: check that `uv` is installed and the `uvx` path is absolute, then read Claude Desktop's MCP logs.
