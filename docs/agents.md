# AI agents

An AI agent such as Claude Code, Codex or Claude Desktop can use your archive through MCP, the
protocol agents use to call tools. The TweetNook server offers two MCP servers, each with its
own app password:

- **Archive**, at `/mcp/archive`, lets an agent search your archive, read posts and their
  threads, look at their images and count posts by month, author or tag. Ask it things like
  "find the bookmarks about keyboard layouts I saved last spring". It only reads, and it signs
  in with the read-only app password.
- **Tagging**, at `/mcp/tagging`, lets an agent tag your archive, as
  [Automated tagging](automated-tagging.md) does with Gemini, but with web research and the
  agent's own judgment. It signs in with the read-and-edit app password, which also lets
  scripts change posts through the API.

Both always ask for their app password, even when the server has no web password.

## Connecting an agent

Set up the archive server in Settings > Add-ons > Agent search, and the tagging server in
Settings > Add-ons > Agent tagging. You can set up either or both, in the same AI client or different ones.
Until you finish, each opens its setup, which makes the server's app password. After that it opens
the add-on's own page, where **Set up again** connects another client.

The quickest way to connect is **Copy setup prompt**: paste it into the agent you want to
connect, and it configures its own client by following a setup guide your TweetNook server
provides. The prompt includes the app password, so it goes into your AI provider's chat history.
**Manual setup** has ready-to-paste configuration for Claude Code, Codex, Claude Desktop and
other MCP clients, and the server's address for apps that ask for it and the app password in a
form.

Once the agent gets through, the page says it is connected. Then ask it for what you want in a new
session: most agents load a new server's tools only when one starts. An agent stays listed as
connected until you regenerate the app password, because TweetNook isn't told when you remove it
from the agent's own settings.

Claude Desktop connects through [`mcp-proxy`](https://github.com/sparfenyuk/mcp-proxy), a small
program it starts on your computer, which needs [uv](https://docs.astral.sh/uv/) installed.

The agent connects to the server's address, so its computer must be able to reach it: an
address such as `localhost` works only on the server's own computer. Over plain HTTP the app
password crosses your network unencrypted, so use a network you trust. Anyone holding an app
password can use it the same way: keep it private, and regenerate it if it leaks, which
disconnects every client still using the old one.

Updating TweetNook updates both servers' tools for every connected client. A client may need a
reconnect or restart to see changed tools.

### Web clients

Web clients such as Claude.ai connect from their provider's servers, so they can reach only a
server that is public on the internet over HTTPS on port 443, unless the provider offers a
tunnel that a program on your computer opens to it. Agent tagging is for clients on your own
computers only and must not be exposed.

An agent you connect to the archive asks at the end of setup whether you also want to use it
from another app. If you do, it looks up that app's current way to connect, makes only
`/mcp/archive` reachable, and asks before installing anything. To set it up yourself by making
the server public:

1. Set a web password first under Settings > Access > Browser sign-in, so anything a
   misconfigured route lets through still asks for a login.
2. Expose only `/mcp/archive` (keeping the web UI, API and `/mcp/tagging` private), replacing
   `127.0.0.1:8000` with the address and port TweetNook listens on:

   - **Caddy** with a public certificate:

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

   - **Tailscale Funnel**:

     ```sh
     tailscale funnel --bg --set-path /mcp/archive http://127.0.0.1:8000/mcp/archive
     ```

   - **Cloudflare Tunnel** (`config.yml`):

     ```yaml
     ingress:
       - hostname: nook.example.com
         path: ^/mcp/archive$
         service: http://127.0.0.1:8000
       - service: http_status:404
     ```

3. From outside your network, check that a POST to `https://<public host>/mcp/archive` without
   the password returns `401`, and that `/`, `/api/v1/status` and `/mcp/tagging` do not reach
   TweetNook.
4. In Claude.ai, add a custom connector for `https://<public host>/mcp/archive`, choose API key
   authentication, and paste the read-only app password. Other web clients need to support a
   static bearer token (TweetNook does not implement OAuth).

## Tagging with an agent

Ask a connected agent to tag your archive. The tagging server gives it the tagging rules, then hands
out posts five at a time with their text, images, video frames and the posts they quote.
When available, agents receive video captions and the author’s alt text for each media item. With OCR on, videos and images too dense to read at the size sent also come with the text read
from them. The agent researches what it doesn't recognise, and each result is saved as it
comes back. An agent that can start subagents splits the work between up to three of them.
They never get the same post, and a post a stopped agent was working on is handed out again
after ten minutes. An agent that can't start them tags less accurately as its chat grows, so
it suggests tagging about 20 posts at a time, each in a new chat. Progress is kept between
chats.

The first time you tag an archive of more than 30 posts, the agent starts with a sample of about
25, half of them recent and half from anywhere in the archive. It puts them through the passes
below, so the tags you check are finished ones, and shows you each post with its description and
tags. Then it asks what you would change before it tags the rest. Apps that support
MCP Apps show the posts as cards, one at a time or all together as a list; others get a table.
On the cards you can click a tag to cross it out and write a note on each post. **Send all
feedback** then puts everything in the chat as one message from you. The agent corrects those posts
and suggests preferences for the rest.

To say how you like posts tagged, such as topics to prefer, things to skip or the names you use,
add it to Preferences in Settings > Add-ons > Agent tagging, or tell the agent. It shows you the
text and asks before saving it. Every agent gets your preferences after TweetNook's built-in
rules.

When every post is tagged, the server points the agent to the passes that follow:

- **Audit** takes a second look at posts that may have been tagged without enough research.
- **Cleanup** reads every tag in the archive and merges, renames or drops new ones, once enough
  of them have built up.
- **Backfill** adds existing tags to posts whose own words name them.

With more than 1,000 posts to tag, the agent also runs these passes after about every 1,000, so the
cleaned names carry over to the rest.

A cleanup only changes tags added since the last one, on posts agents tagged, and only fixes the
spelling of a tag on more than 15 posts. Once it merges a tag into another, later results that use
the old name are saved under the new one. Settings > Add-ons > Agent tagging lists recent
cleanups. Undo any change there, or a whole cleanup: the posts get their old tags back, and no
later cleanup changes those tags again.

Tags you set yourself are yours: an agent's later passes never change them.

Posts tagged by the older [automated tagging](automated-tagging.md) keep their tags too. To have
your agent tag them again, select **Retag** beside Posts tagged by Gemini in Settings > Add-ons >
Agent tagging, then ask it to tag your archive. Each post keeps its old tags until the new ones
replace them, and **Stop** leaves the rest as they are. Tags you corrected by hand before updating
from TweetNook 1.6.0 or older can't be told apart from Gemini's, so retagging replaces those as
well. The row is there only while posts with Gemini's tags are left.
