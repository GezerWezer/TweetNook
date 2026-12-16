# TweetNook tagging MCP setup

- Connection name: `{{NAME}}`
- Endpoint: `{{ENDPOINT}}`
- Transport: MCP Streamable HTTP
- Auth: `Authorization: Bearer <app password>` (read-and-edit app password, starts with `tn_`; read-only returns `403`)

## Rules

- Do not start tagging during setup. Only configure and verify the connection; the user starts tagging separately.
- Only add or update the `{{NAME}}` entry; leave all other MCP servers and settings intact.
- Never change TweetNook's settings, reinstall it, or expose `/mcp/tagging` to the internet. Agent tagging is for clients on the user's own machines only.
- If the user gave you the app password, write it only into the client config below and never repeat it in chat.
- If no password was given, do not ask for it in chat. Configure `{{TOKEN_VARIABLE}}` (Claude Code, Codex, Cursor) or `YOUR_APP_PASSWORD` (other clients), and tell the user where to put their read-and-edit app password (generated in Settings > Add-ons > Agent tagging if they do not have one yet).
- If you cannot edit the client config yourself, give the user the filled-in config and stop.

## 1. Check reachability

Run from the client's machine:

```sh
curl -s -o /dev/null -w '%{http_code}\n' -X POST {{ENDPOINT}}
```

`401` means the server is reachable and ready for auth. If it refuses the connection or times out, see Troubleshooting.

## 2. Configure the client

### Claude Code

With the password provided:

```sh
claude mcp add --transport http --scope user {{NAME}} {{ENDPOINT}} \
  --header "Authorization: Bearer tn_..."
```

Without the password (single quotes prevent immediate shell expansion):

```sh
claude mcp add-json --scope user {{NAME}} \
  '{"type":"http","url":"{{ENDPOINT}}","headers":{"Authorization":"Bearer ${{{TOKEN_VARIABLE}}}"}}'
```

If `{{NAME}}` already exists, remove it first with `claude mcp remove --scope user {{NAME}}`. When using `{{TOKEN_VARIABLE}}`, tell the user to export it in their shell profile and restart Claude Code.

### Codex

Add or replace in `~/.codex/config.toml`:

```toml
[mcp_servers.{{NAME}}]
url = "{{ENDPOINT}}"
bearer_token_env_var = "{{TOKEN_VARIABLE}}"
tool_timeout_sec = 120
```

If storing the password directly, replace `bearer_token_env_var` with `http_headers = { Authorization = "Bearer tn_..." }`.

### Cursor

Add under `mcpServers` in `~/.cursor/mcp.json`:

```json
"{{NAME}}": {
  "url": "{{ENDPOINT}}",
  "headers": { "Authorization": "Bearer ${env:{{TOKEN_VARIABLE}}}" }
}
```

Replace `${env:{{TOKEN_VARIABLE}}}` with the password if provided.

### Claude Desktop (and STDIO-only clients)

Claude Desktop's built-in custom connectors route through Anthropic's cloud and cannot reach local or LAN servers. Connect locally via [`mcp-proxy`](https://github.com/sparfenyuk/mcp-proxy) (requires [`uv`](https://docs.astral.sh/uv/)).

Find `uvx`'s absolute path with `which uvx` (Windows: `where uvx`), because macOS desktop apps do not inherit the shell `PATH`. Add under `mcpServers` in `~/Library/Application Support/Claude/claude_desktop_config.json` (Windows: `%APPDATA%\Claude\claude_desktop_config.json`):

```json
"{{NAME}}": {
  "command": "/ABSOLUTE/PATH/TO/uvx",
  "args": [
    "mcp-proxy=={{PROXY_VERSION}}",
    "--transport", "streamablehttp",
    "--headers", "X-TweetNook-Client", "Claude Desktop",
    "{{ENDPOINT}}"
  ],
  "env": { "API_ACCESS_TOKEN": "YOUR_APP_PASSWORD" }
}
```

Keep the `mcp-proxy=={{PROXY_VERSION}}` pin. Put the password in `API_ACCESS_TOKEN` if provided, otherwise leave `YOUR_APP_PASSWORD` for the user to replace. For another STDIO client, replace `"Claude Desktop"` with its name so TweetNook attributes tagging results to it. Quit and reopen the app afterwards.

### Other HTTP clients

Adapt to the client's config format:

```json
{
  "mcpServers": {
    "{{NAME}}": {
      "type": "http",
      "url": "{{ENDPOINT}}",
      "headers": { "Authorization": "Bearer YOUR_APP_PASSWORD" }
    }
  }
}
```

If the client cannot send custom HTTP headers, use the `mcp-proxy` setup above.

## 3. Verify

1. Reload or restart the client if needed. If the password is still a placeholder or unset env var, skip the live check and tell the user how to finish.
2. List `{{NAME}}`'s tools and expect: {{TOOLS}}.
3. Call `status` only to confirm tool calls work. Do not call any tool that claims, edits, or saves posts.
4. Report the client, config file, entry name, check result, and any steps left for the user.

## Troubleshooting

- `401`: missing, wrong, or replaced app password. Generating a new one in Settings > Add-ons > Agent tagging invalidates the previous one.
- `403`: read-only app password used. Tagging requires the read-and-edit app password.
- `409` (`setup_required`): finish TweetNook's first-run Setup in the web UI first.
- Connection refused or timeout: `localhost`, `127.0.0.1`, and `[::1]` only work on TweetNook's machine. From another machine, use the network address shown in Settings > Add-ons > Agent tagging. If TweetNook listens only on `127.0.0.1`, the user must change Settings > Access > Network and restart TweetNook, or check the firewall.
- Claude Desktop fails to start the server: check that `uv` is installed, the `uvx` path is absolute, and review Claude Desktop's MCP logs.
