"""Agent tagging: an agent connected through the tagging MCP tags the archive in passes.

The tag pass hands out posts in batches and saves the tags the agent returns. Follow-up
passes revisit the results: an audit re-examines posts that look under-researched, a
backfill offers existing tags that a post's own words name, and a cleanup proposes merges,
renames and drops across the vocabulary, which apply at once and which the owner can undo.
The web server's internal agent-tagging routes call this package; the MCP is their client.
"""
