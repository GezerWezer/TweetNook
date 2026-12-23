## The tagging server

- Don't start tagging during setup; the user starts it separately. End your report with how, as its own last line, filled in for this client: "Open a new Claude Code session and say: tag my archive."
- For the check call, call `status` and nothing else: no tool that claims, edits or saves posts.
- It takes only the read-and-edit app password; the read-only one gets `403`.
- Never expose `/mcp/tagging` to the internet: agent tagging is for the user's own computers only.
- Tagging results are saved under the client's name, which `mcp-proxy` sends in `X-TweetNook-Client`: for a STDIO client other than Claude Desktop, put its name in place of `"Claude Desktop"`.
