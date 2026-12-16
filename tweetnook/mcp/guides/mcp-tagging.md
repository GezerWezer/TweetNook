# Connect an AI client to TweetNook's agent tagging

This guide is for an AI agent setting up a connection for its user. It configures one MCP
connection, named `{{NAME}}`, to the user's TweetNook server:

- Endpoint: `{{ENDPOINT}}`
- Transport: MCP Streamable HTTP
- Sign-in: the app password, sent as `Authorization: Bearer <app password>`

The tagging server runs TweetNook's agent tagging: TweetNook hands out posts, checks each
result and saves it, and directs the audit, backfill and cleanup passes that follow. Its
tools: {{TOOLS}}.

Setting up the connection writes nothing to the archive. Don't start tagging as part of
setup: the user starts a run with the tagging prompt TweetNook gives them.

## Ground rules

- Configure only the `{{NAME}}` entry. Keep every other MCP server and setting the client
  already has, and edit the existing `{{NAME}}` entry rather than adding a second one.
- Never reinstall TweetNook, change its settings, or expose the server to the internet to get
  a connection working. If something on the TweetNook side needs changing, tell the user what
  and why, and let them do it.
- Don't print the app password back in chat, and don't write it anywhere but the client's
  configuration or the environment variable below.
- If you can't configure the client yourself, give the user the exact steps from this guide,
  filled in, and stop.

## 1. Before you start

- **The app password.** It starts with `tn_`. Tagging takes the read-and-edit app password,
  which the user makes in TweetNook under **Settings > Add-ons > Agent tagging**, which shows
  it once. The read-only app password is refused with `403`.
  - If the user's message included it, use it.
  - If not, don't ask for it in chat. Store a reference the user fills in themselves: the
    environment variable `{{TOKEN_VARIABLE}}` where the client reads one (Claude Code and Codex
    below), otherwise the placeholder `YOUR_APP_PASSWORD`. Tell the user exactly where to put
    the password.
- **Reachability.** The client must be able to reach the endpoint from wherever it runs.
  Check from the client's machine:

  ```sh
  curl -s -o /dev/null -w '%{http_code}\n' -X POST {{ENDPOINT}}
  ```

  `401` means the server is reachable and wants the app password: good. A connection error
  or timeout means it isn't reachable; see Troubleshooting.
- **Plain HTTP.** Over `http://`, the app password crosses the network unencrypted. That is
  fine on a home network the user trusts; mention it if the endpoint is `http://` and not on
  this machine.

## 2. Choose how the client connects

- **Natively over Streamable HTTP**, when the client itself runs on a machine that can reach
  the endpoint: Claude Code, Codex, Cursor and most desktop and command-line clients.
- **Through the STDIO proxy**, when the client can only start local programs, or when its
  HTTP connections come from somewhere else. Claude Desktop's own custom connectors connect
  from Anthropic's cloud and can't reach a private address, so for Claude Desktop use the
  proxy (section 3.4).

## 3. Configure the client

### 3.1 Claude Code

With the password in the user's message:

```sh
claude mcp add --transport http --scope user {{NAME}} {{ENDPOINT}} \
  --header "Authorization: Bearer tn_..."
```

Without it, store a reference to `{{TOKEN_VARIABLE}}`, which Claude Code expands when it
starts the connection. Single quotes keep the shell from expanding it now:

```sh
claude mcp add-json --scope user {{NAME}} \
  '{"type":"http","url":"{{ENDPOINT}}","headers":{"Authorization":"Bearer ${{{TOKEN_VARIABLE}}}"}}'
```

Then tell the user to set `{{TOKEN_VARIABLE}}` in the environment Claude Code starts from
(their shell profile, for example) and to restart Claude Code. If an entry named `{{NAME}}`
already exists, remove it first with `claude mcp remove --scope user {{NAME}}`.

### 3.2 Codex

In `~/.codex/config.toml`, add or replace this table:

```toml
[mcp_servers.{{NAME}}]
url = "{{ENDPOINT}}"
bearer_token_env_var = "{{TOKEN_VARIABLE}}"
tool_timeout_sec = 120
```

Codex reads the password from `{{TOKEN_VARIABLE}}`, so it never goes in the file. If the user
gave you the password and wants it stored, use `http_headers = { Authorization = "Bearer
tn_..." }` in place of `bearer_token_env_var`.

### 3.3 Cursor

In `~/.cursor/mcp.json`, add this entry under `mcpServers`, keeping the others:

```json
"{{NAME}}": {
  "url": "{{ENDPOINT}}",
  "headers": { "Authorization": "Bearer ${env:{{TOKEN_VARIABLE}}}" }
}
```

Replace `${env:{{TOKEN_VARIABLE}}}` with the password itself if the user gave it to you.

### 3.4 Claude Desktop and other STDIO-only clients

Use [`mcp-proxy`](https://github.com/sparfenyuk/mcp-proxy), which Claude Desktop starts as a
local program and which forwards to the endpoint. It needs `uv` on the client's machine
(<https://docs.astral.sh/uv/>). Find `uvx`'s absolute path with `which uvx` (on Windows,
`where uvx`): desktop apps on macOS don't get the shell's `PATH`, so a bare `uvx` fails.

Edit `claude_desktop_config.json`, which is at
`~/Library/Application Support/Claude/claude_desktop_config.json` on macOS and
`%APPDATA%\Claude\claude_desktop_config.json` on Windows. Add this entry under `mcpServers`,
keeping the others:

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

- `API_ACCESS_TOKEN` is how `mcp-proxy` sends the bearer header. Put the password there, or
  leave the placeholder and tell the user to replace it.
- Keep the version pin: it is the release tested with this TweetNook.
- `X-TweetNook-Client` names the client to TweetNook, since the proxy identifies itself with a
  generic name. For another client, put its name there.

Then the user quits and reopens Claude Desktop.

### 3.5 Other clients

Most clients take an entry like this; adapt it to the client's own file and key names:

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

A client that can't send a header with an HTTP server can use the STDIO proxy in 3.4.

## 4. Verify

1. Reload or restart the client if it needs to, so it reads the new entry.
2. List the `{{NAME}}` server's tools. Expect: {{TOOLS}}.
3. Call `status`, which only reads, to confirm a tool call works. Don't call the tools that
   hand out or save posts.
4. Report what you configured (client, file, entry name), whether the tools listed, and
   anything the user still has to do, such as setting `{{TOKEN_VARIABLE}}` or restarting.

If the password is still a placeholder, the tools can't list yet. Say so, and say how to
finish.

## 5. Troubleshooting

- **401 Unauthorized**: no app password, or not the current one. Making a new app password
  in Settings > Add-ons > Agent tagging replaces the old one, so a client still using the old
  one is refused.
- **403 Forbidden**: the read-only app password. Tagging needs the read-and-edit one.
- **409 with `setup_required`**: TweetNook's first-run Setup isn't finished. The user
  finishes it in the web UI.
- **Connection refused or a timeout**:
  - A `localhost`, `127.0.0.1` or `[::1]` endpoint works only on the server's own machine.
    From another machine, use the server's network address, which the web UI shows under
    the server address in Settings > Add-ons > Agent tagging.
  - A server listening on `127.0.0.1` refuses other machines. The user can change the
    address under Settings > Access > Network and restart TweetNook.
  - A firewall on the server's machine may block the port.
- **Claude Desktop shows the server as failed**: check the absolute `uvx` path, that
  `uv` is installed, and Claude Desktop's MCP log for the proxy's error.
- **Tools look out of date after a TweetNook upgrade**: reconnect or restart the client.
  TweetNook doesn't announce tool changes, and clients keep the list they fetched. Each
  pass's first batch carries its rules, so a run still follows the installed release's.

## Web clients

Agent tagging is for clients on the user's own machines. Web clients such as Claude.ai can't
reach it, and it must not be exposed to the internet to let them.
