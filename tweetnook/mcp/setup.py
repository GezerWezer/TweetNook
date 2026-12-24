"""How a client connects to each MCP server: its connection name, endpoint, app password and
the setup guide an agent follows to configure it.

The guides ship with the package and the web server serves them with its own address filled
in, so the endpoints, tool names and proxy version an agent reads are always the installed
release's. They hold no secrets and no archive data. Connecting a client is the same for both
servers, so each guide is the shared ``guides/setup.md`` followed by the server's own rules
and check from ``guides/<kind>.md``.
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
    kind: str
    name: str
    path: str
    read_only: bool
    # The page that shows this server's app password and setup prompt.
    settings_page: str

    @property
    def guide(self) -> str:
        return f"mcp-{self.kind}.md"

    @property
    def guide_path(self) -> str:
        return f"/setup/{self.guide}"

    def public(self) -> dict[str, str | bool]:
        return {
            "name": self.name,
            "path": self.path,
            "guide": self.guide_path,
            "read_only": self.read_only,
        }


ARCHIVE = Connection(
    kind="archive",
    name="tweetnook-archive",
    path="/mcp/archive",
    read_only=True,
    settings_page="Settings > Add-ons > Agent search via MCP",
)
TAGGING = Connection(
    kind="tagging",
    name="tweetnook-tagging",
    path="/mcp/tagging",
    read_only=False,
    settings_page="Settings > Add-ons > Agent tagging",
)
CONNECTIONS = {"archive": ARCHIVE, "tagging": TAGGING}


def _tool_names(connection: Connection) -> list[str]:
    # The servers are built per request around a client; listing their tools needs none.
    tools = ArchiveTools(None) if connection is ARCHIVE else TaggingTools(None)  # type: ignore[arg-type]
    # A tool only an MCP Apps view may call, such as play_video, is hidden from the agent, and
    # one listed only at times or for MCP Apps clients, such as show_sample and show_posts,
    # may be missing from what it sees.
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
    guides = resources.files(__package__).joinpath("guides")
    text = "\n".join(
        guides.joinpath(name).read_text(encoding="utf-8")
        for name in ("setup.md", f"{connection.kind}.md")
    )
    values = {
        "KIND": connection.kind,
        "ENDPOINT": origin + connection.path,
        "NAME": connection.name,
        "PASSWORD": "read-only" if connection.read_only else "read-and-edit",
        "SETTINGS": connection.settings_page,
        "PROXY_VERSION": MCP_PROXY_VERSION,
        "TOOLS": ", ".join(f"`{name}`" for name in _tool_names(connection)),
    }
    for key, value in values.items():
        text = text.replace("{{" + key + "}}", value)
    return text
