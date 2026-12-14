# AI agents

An AI agent such as Claude Code can use your archive through MCP, the protocol agents use to
call tools. TweetNook has two MCP servers:

- **Archive** (`tweetnook mcp archive`) lets an agent search your archive, read posts and
  their threads, look at their images and count posts by month, author or tag. Ask it things
  like "find the bookmarks about keyboard layouts I saved last spring".
- **Tagging** (`tweetnook mcp tagging`) lets an agent tag your archive, as
  [Automated tagging](automated-tagging.md) does with Gemini, but with web research and the
  agent's own judgment.

Both run on the computer where the agent runs, as programs the agent starts, and reach your
archive through the TweetNook web server. They can do only what their app password allows.

## Connecting an agent

1. Install TweetNook on the computer the agent runs on, if it isn't the server.
2. In Settings > Access, generate an app password. The archive server needs only the
   **Read only** password unless the agent should set tags. The tagging server needs
   **Read and edit**.
3. Add the server to your agent's MCP settings. Most agents take a JSON entry like this one:

   ```json
   {
     "mcpServers": {
       "tweetnook": {
         "command": "tweetnook",
         "args": ["mcp", "archive"],
         "env": { "TWEETNOOK_APP_PASSWORD": "your app password" }
       }
     }
   }
   ```

   Use `"args": ["mcp", "tagging"]` for the tagging server. In Claude Code you can add it
   from a terminal instead:

   ```bash
   claude mcp add tweetnook -e TWEETNOOK_APP_PASSWORD=your-app-password -- tweetnook mcp archive
   ```

The servers look for TweetNook on this computer at the port in your settings. If the web
server runs elsewhere, add `"--url", "http://address:port"` to the arguments, or set
`TWEETNOOK_URL`. Without a web password, the server lets any request in, and the app password
can be left out.

## Tagging with an agent

Ask the agent to tag your archive. The tagging server gives it the tagging rules, then hands
out posts five at a time with their text, images, video frames, the text read from their
images and the posts they quote. The agent researches what it doesn't recognise, and each
result is saved as it comes back. An agent that can start subagents splits the work between
up to three of them. They never get the same post, and a post a stopped agent was working on
is handed out again after half an hour.

When every post is tagged, the server points the agent to the passes that follow:

- **Audit** takes a second look at posts that may have been tagged without enough research.
- **Backfill** adds existing tags to posts whose own words name them.
- **Cleanup** reads every tag in the archive and proposes merges, renames and drops, once
  enough new tags have built up.

A cleanup changes nothing by itself. The agent saves its plan for you to review, and you
apply or dismiss it in TweetNook. Once a plan merges a spelling into a tag, later results
that use that spelling are saved under the tag.

Tags you set yourself are yours: an agent's later passes never change them.
