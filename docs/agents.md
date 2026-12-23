# AI agents

An AI agent such as Claude Code or Codex can use your archive through MCP, the protocol
agents use to call tools. The TweetNook server offers two MCP servers:

- **Archive**, at `/mcp/archive`, lets an agent search your archive, read posts and their threads,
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
Claude Code, Codex and other MCP clients: for the archive server with a read-only password,
and for the tagging server with a read-and-edit one.

The agent connects to the server's address, so it must be able to reach it. Anyone holding
the app password can use it the same way: keep it private, and use a trusted connection.

## Tagging with an agent

Ask the agent to tag your archive. The tagging server gives it the tagging rules, then hands
out posts five at a time with their text, images, video frames and the posts they quote. With
OCR on, videos and images too dense to read at the size sent also come with the text read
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
write it under Tagging preferences in Settings > Add-ons > Agent tagging, or tell the agent. It
shows you the text and asks before saving it. Every agent gets your preferences after the
built-in rules, which you can read there too.

When every post is tagged, the server points the agent to the passes that follow:

- **Audit** takes a second look at posts that may have been tagged without enough research.
- **Backfill** adds existing tags to posts whose own words name them.
- **Cleanup** reads every tag in the archive and proposes merges, renames and drops, once
  enough new tags have built up.

With more than 1,000 posts to tag, the agent also runs these passes after about the first 500 and
waits for you to review the cleanup, so its names carry over to the rest. Ask it to tag the whole
archive unattended to skip that stop.

A cleanup changes nothing by itself. The agent saves its plan for you to review, and you
apply or dismiss it in TweetNook. Once a plan merges a spelling into a tag, later results
that use that spelling are saved under the tag.

Tags you set yourself are yours: an agent's later passes never change them.
