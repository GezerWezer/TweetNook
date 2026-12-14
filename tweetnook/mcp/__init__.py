"""MCP servers an agent runs to reach a TweetNook archive: one for tagging, one for reading
and searching the archive.

Each is a separate program speaking MCP over stdio, and a client of the TweetNook web server,
signing in with the app password. They never open the archive themselves, so the server
stays its only writer, and an agent gets no more access than the app password grants.
"""
