"""The MCP servers the web server offers agents: the archive's, to search and read it, and
tagging's, to tag it.

Each tool works through the web server's routes with the credentials the agent connected
with, so an agent gets no more access than its app password grants. `web/routes/mcp.py`
serves them.
"""
