# AI agents

An AI agent such as Claude Code or Codex can use your archive through MCP, the protocol
agents use to call tools. The TweetNook server offers two MCP servers:

- **Archive**, at `/mcp`, lets an agent search your archive, read posts and their threads,
  look at their images and count posts by month, author or tag. Ask it things like "find the
  bookmarks about keyboard layouts I saved last spring".
- **Tagging**, at `/mcp/tagging`, lets an agent tag your archive, as
  [Automated tagging](automated-tagging.md) does with Gemini, but with web research and the
  agent's own judgment.

An agent signs in with an app password and can do only what that password allows.

## Connecting an agent

In Settings > Access, generate an app password. The archive server needs only the
**Read only** password unless the agent should set tags; the tagging server needs
**Read and edit**. While the new password is shown, Access gives ready-to-paste setup for
Claude Code, Codex and other MCP clients. For the tagging server, replace `/mcp` with
`/mcp/tagging` in it.

The agent connects to the server's address, so it must be able to reach it. Anyone holding
the app password can use it the same way: keep it private, and use a trusted connection.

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

A cleanup changes nothing by itself. The agent saves its plan for you to review in
Settings > Add-ons > Agent tagging, which also shows how much of the archive is tagged. Untick
any change to leave it out, then apply the plan or dismiss it. Once a plan merges a spelling
into a tag, later results that use that spelling are saved under the tag.

Tags you set yourself are yours: an agent's later passes never change them.
