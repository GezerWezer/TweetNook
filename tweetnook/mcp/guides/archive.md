## The archive server

- This server only reads. For the check call, call `archive_status`.
- Then call `facets` with `by` set to `tag` (`limit` 5; skip it if `by` doesn't offer `tag`, since nothing is tagged yet), `author` (`limit` 5), and `year` — to see what the archive holds.
- In your report, suggest a few things to ask: two that suit any archive, such as finding a bookmark they half remember by what it showed or counting their likes by month, and two built from what `facets` returned, such as a tag, author or year that stands out. Name no topic, post or author the archive didn't show you.
- Then ask once whether they also want the archive in other apps from the same provider, named for the client you set up: for Claude Code or Claude Desktop, Claude on the web and in the Claude mobile apps; for Codex, ChatGPT on the web and on their phone. Skip the question if the provider has no such app. Set nothing up unless they say yes.

### If they want remote access

Research that app's current way to reach an MCP server on a private network. Whatever you find must meet these rules:

- Only `/mcp/archive` may be reachable from outside. Never expose the whole port: `/`, `/api` and `/mcp/tagging` must stay private.
- Prefer a route that connects out from this computer to the provider, such as the provider's own tunnel or relay, over one that makes the server public.
- TweetNook signs in with a fixed bearer token, the read-only app password, and has no OAuth. If the app can't send one, say so and stop.
- If the route is public, the user must first set a web password in Settings > Access > Browser sign-in.
- Ask before installing anything or leaving a program running.
- Check from outside: a POST to `/mcp/archive` without the password returns `401`, while `/`, `/api/v1/status` and `/mcp/tagging` don't reach TweetNook.
