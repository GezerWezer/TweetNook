## The archive server

- This server only reads. For the check call, call `archive_status`.
- In your report, give the user an example of what they can now ask you, such as finding a bookmark they half remember, and say whether they need a new session to see the tools.
- Then ask once whether they also want to use the archive from another app, such as ChatGPT or Claude.ai, or from their phone. Set nothing up unless they say yes.

### If they want remote access

Find out which app they want to use, and research that app's current way to reach an MCP server on a private network. Whatever you find must meet these rules:

- Only `/mcp/archive` may be reachable from outside. Never expose the whole port: `/`, `/api` and `/mcp/tagging` must stay private.
- Prefer a route that connects out from this computer to the provider, such as the provider's own tunnel or relay, over one that makes the server public.
- TweetNook signs in with a fixed bearer token, the read-only app password, and has no OAuth. If the app can't send one, say so and stop.
- If the route is public, the user must first set a web password in Settings > Access > Browser sign-in.
- Ask before installing anything or leaving a program running.
- Check from outside: a POST to `/mcp/archive` without the password returns `401`, while `/`, `/api/v1/status` and `/mcp/tagging` don't reach TweetNook.
