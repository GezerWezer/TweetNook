# AI agents

Connect Claude Code, Codex, Claude Desktop, or another MCP-compatible AI client to your TweetNook archive. TweetNook runs two built-in MCP servers:

- **Agent search (`/mcp/archive`):** Read-only access for searching posts, threads, media, and archive stats. Use the read-only app password here (the read-and-edit password also works on this endpoint, so keep it for tagging and write API access).
- **Agent tagging (`/mcp/tagging`):** Read-and-edit access for tagging and describing your posts. Requires the read-and-edit app password.

## Connecting an agent

Open **Settings → Add-ons → Agent search** or **Settings → Add-ons → Agent tagging**. You can connect one client to both servers, use different clients for each, or connect multiple clients. The first time you open an add-on, TweetNook creates its app password and walks you through setup; afterward, the page shows connection status and a **Set up again** button for adding another client.

- **Copy setup prompt (quickest):** Paste the prompt into the AI agent you want to connect. The agent reads a setup guide hosted by your TweetNook server and configures your client automatically. Because the prompt contains the app password, that password enters your AI provider's chat history.
- **Manual setup:** Select **Show** beside **Manual setup** for ready-to-paste configurations for Claude Code, Codex, Claude Desktop, and other MCP clients, plus the **Server URL** for apps that ask for a URL and bearer token in a form.

Claude Desktop and other clients that do not support Streamable HTTP connect over [`mcp-proxy`](https://github.com/sparfenyuk/mcp-proxy), which runs locally and requires [uv](https://docs.astral.sh/uv/).

Once your client connects, start a **new session** before using it, because most AI clients load newly added MCP tools only when a session starts. A client stays listed as connected until you regenerate the app password (TweetNook is not notified when you remove a server from your client). Updating TweetNook updates both MCP servers' tools automatically, though your client may need a restart or reconnect to pick up changes.

### Network access and security

Clients connect directly to your TweetNook server's address. An address like `localhost` or `127.0.0.1` only works on the computer running TweetNook; from another device, use the network address shown in **Settings → Add-ons** (or your host machine's IP and published port in Docker) and make sure TweetNook is listening on your network under **Settings → Access**.

Both MCP servers always require an app password, even if browser sign-in is turned off. Without browser sign-in, however, anyone who can reach TweetNook can open Settings to read or regenerate those passwords, as well as read and write through the web app and HTTP API. Turn on browser sign-in whenever other devices can reach the server.

Over plain HTTP, the app password travels across your network unencrypted, so connect only over a trusted local network or VPN unless you use HTTPS. Anyone holding an app password has the same access as a connected client: keep it private, and regenerate it in Settings if it leaks (which disconnects every client using the old password).

### Connecting web and mobile clients

Cloud clients such as Claude on the web and mobile or ChatGPT connect from their provider's servers, so they can only reach a server exposed over public HTTPS on port 443 unless the provider offers a local tunnel. **Never expose `/mcp/tagging` to the internet.**

When you finish setting up **Agent search** with the setup prompt, the agent asks whether you also want archive access in your provider's web or mobile apps. If you say yes, it checks that app's current connection method, limits exposure strictly to `/mcp/archive`, and asks before installing anything.

To expose `/mcp/archive` yourself:

1. Turn on browser sign-in under **Settings → Access → Browser sign-in** so any misconfigured route still requires a login.
2. Expose **only** `/mcp/archive`, keeping the web UI, `/api/`, and `/mcp/tagging` private (replace `127.0.0.1:8000` with your TweetNook host and port):

   - **Caddy** (with automatic HTTPS):

     ```caddyfile
     nook.example.com {
         handle /mcp/archive {
             reverse_proxy 127.0.0.1:8000
         }
         handle {
             respond 404
         }
     }
     ```

   - **Tailscale Funnel:**

     ```bash
     tailscale funnel --bg --set-path /mcp/archive http://127.0.0.1:8000/mcp/archive
     ```

   - **Cloudflare Tunnel (`config.yml`):**

     ```yaml
     ingress:
       - hostname: nook.example.com
         path: ^/mcp/archive$
         service: http://127.0.0.1:8000
       - service: http_status:404
     ```

3. Test from outside your network: an unauthenticated `POST` to `https://<your-host>/mcp/archive` should return `401`, and `/`, `/api/v1/status`, and `/mcp/tagging` should not reach TweetNook.
4. In your web client (such as Claude.ai custom connectors), enter `https://<your-host>/mcp/archive`, choose static bearer token / API key authentication, and paste your read-only app password. TweetNook uses a static bearer token and does not implement OAuth.

## Searching with an agent

Ask your connected agent about your archive in plain language:

- *"Find the bookmarks about split mechanical keyboards I saved last spring."*
- *"Which post had the photo of the handwritten sourdough formula?"*
- *"How many posts did I bookmark each month in 2025, and who are my top authors?"*

The agent queries your archive with TweetNook's [search syntax](search.md), reads threads and quoted posts, inspects photos and video captions, and counts posts by author, tag, domain, or date.

In clients that support interactive MCP Apps views, matching posts appear right inside the conversation as TweetNook post cards with photos, playable videos, navigation arrows to step through results, and links to open them in TweetNook or on X. Other clients receive links and text summaries instead.

When you also use **Agent tagging** (and optional [local OCR](syncing.md#post-details)), every tagged post carries concrete tags and a plain-sentence description, so an assistant can track down a post in seconds from even a vague memory of what was in it.

## Tagging with an agent

TweetNook does not run your AI agent in the background. Ask your connected agent to tag your archive (for example, `tag my archive`), or trigger it on your own schedule from a tool that supports scheduled prompts. Results are saved after each batch, so you can stop anytime and resume in a fresh chat without losing progress.

The agent adds specific, searchable tags (people, characters, works, topics, formats, and events) along with a plain one-sentence description of what each post is about and why it was posted, avoiding broad labels like `Meme`, `Funny`, or `Screenshot`. TweetNook shares each post's text, images (zooming in on dense screenshots or multi-image grids when needed), video frames (or full video with audio when the client can inspect MP4 files), video captions, author alt text, and quoted posts. Anything the agent cannot confirm is left out of your tags.

### For best results

- **Use a client that supports subagents (strongly recommended):** Large archives tag far better when your agent delegates small batches to fresh subagents rather than keeping everything in one long chat. Without subagents, accuracy drops, runs are slower, and token usage climbs; the agent warns you before starting and suggests tagging in small chunks across fresh sessions instead.
- **Keep web search enabled:** Lets the agent look up recent events, memes, reactions, and unfamiliar references around each post's date rather than guessing.
- **Turn on [local OCR](syncing.md#post-details) (recommended):** Images are resized before being sent to save usage, so OCR helps your agent read small text in screenshots and videos.

### Reviewing the first sample

On larger archives, the first run starts with a small sample drawn from recent and older posts. It finishes auditing and tidying the sample before showing you the results, then pauses so you can steer the style before it tags the rest.

In clients that show inline cards, you can browse the sample one by one or as a list, click tags to cross them out, add notes on individual posts, and send all feedback at once; other clients show a table you can reply to in chat. The agent updates those posts and can save matching rules to your preferences before continuing.

### Preferences and built-in rules

Open **Settings → Add-ons → Agent tagging → Tagging rules** to read the built-in tagging rules and add your own **Preferences** (for example, naming conventions, topics you care about, or categories to skip). You can also tell your agent in chat; it always shows the exact text and asks before saving. Your preferences override the built-in rules wherever they conflict.

### Audit, cleanup, and backfill

When tagging finishes (and periodically during large runs), the server guides the agent through three follow-up passes:

- **Audit:** Takes a second look at tagged posts that may have missed a specific reference or needed web research.
- **Cleanup:** Reviews newly added tags across the archive to merge duplicate spellings, rename unclear labels, or drop one-off filler tags. Once two tags are merged, future runs automatically map the old spelling to the kept one.
- **Backfill:** Adds existing tags to tagged posts whose own text mentions them.

Tags you add or edit yourself are never changed by agent cleanups, and widely used tags only have duplicate spellings merged. Every cleanup is logged under **Settings → Add-ons → Agent tagging → Cleanups**, where you can undo any single change or an entire cleanup. Undone tags are restored to their posts and protected from future cleanups.

### Retagging posts from older Gemini tagging

If your archive still has posts tagged by the retired Gemini automated tagging, they keep their existing tags. To replace them with agent tags, select **Retag** beside **Posts tagged by Gemini** under **Settings → Add-ons → Agent tagging** (this row appears only while Gemini-tagged posts remain), then ask your agent to tag your archive. Each post keeps its old tags until the agent replaces them, and **Stop** leaves the remaining posts as they are. Tags you edited manually before upgrading from v1.6.0 or earlier cannot be distinguished from Gemini's tags, so retagging replaces those as well.
