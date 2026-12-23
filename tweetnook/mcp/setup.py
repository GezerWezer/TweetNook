"""How a client connects to each MCP server: its connection name, endpoint, app password and
the setup guide an agent follows to configure it.

The guides ship with the package and the web server serves them with its own address filled
in, so the endpoints, tool names and proxy version an agent reads are always the installed
release's. They hold no secrets and no archive data.
"""

from __future__ import annotations

from dataclasses import dataclass
from importlib import resources

from .archive import ArchiveTools
from .tagging import TaggingTools

# The release of github.com/sparfenyuk/mcp-proxy the guides pin for clients that can only
# start a local STDIO server, such as Claude Desktop.
MCP_PROXY_VERSION = "0.15.2"


@dataclass(frozen=True)
class Connection:
    name: str
    path: str
    guide: str
    # Where a client that reads environment variables finds the app password.
    token_variable: str
    read_only: bool

    @property
    def guide_path(self) -> str:
        return f"/setup/{self.guide}"

    def public(self) -> dict[str, str | bool]:
        return {
            "name": self.name,
            "path": self.path,
            "guide": self.guide_path,
            "token_variable": self.token_variable,
            "read_only": self.read_only,
        }


ARCHIVE = Connection(
    name="tweetnook-archive",
    path="/mcp/archive",
    guide="mcp-archive.md",
    token_variable="TWEETNOOK_ARCHIVE_TOKEN",
    read_only=True,
)
TAGGING = Connection(
    name="tweetnook-tagging",
    path="/mcp/tagging",
    guide="mcp-tagging.md",
    token_variable="TWEETNOOK_TAGGING_TOKEN",
    read_only=False,
)
CONNECTIONS = {"archive": ARCHIVE, "tagging": TAGGING}


def _tool_names(connection: Connection) -> list[str]:
    # The servers are built per request around a client; listing their tools needs none.
    tools = ArchiveTools(None) if connection is ARCHIVE else TaggingTools(None)  # type: ignore[arg-type]
    # A tool only an MCP Apps view may call, such as play_video, is hidden from the agent, and
    # one listed only at times, such as show_sample, may be missing from what it sees.
    return [
        tool.name
        for tool in tools.server.tools
        if tool.listed is None
        and "model" in ((tool.meta or {}).get("ui") or {}).get("visibility", ["model"])
    ]


def setup_guide(guide: str, origin: str) -> str | None:
    """The guide named ``guide`` for a server reached at ``origin``, or None for no such guide."""
    connection = next((item for item in CONNECTIONS.values() if item.guide == guide), None)
    if connection is None:
        return None
    text = resources.files(__package__).joinpath("guides", guide).read_text(encoding="utf-8")
    values = {
        "ORIGIN": origin,
        "ENDPOINT": origin + connection.path,
        "NAME": connection.name,
        "TOKEN_VARIABLE": connection.token_variable,
        "PROXY_VERSION": MCP_PROXY_VERSION,
        "TOOLS": ", ".join(f"`{name}`" for name in _tool_names(connection)),
    }
    for key, value in values.items():
        text = text.replace("{{" + key + "}}", value)
    return text
