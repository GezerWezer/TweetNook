"""`tweetnook mcp`: serve the archive to an AI agent over MCP on stdio.

An agent's MCP client starts one of these commands and talks to it over stdin and stdout.
The command is a client of the running TweetNook web server, signed in with an app password
from the environment rather than a flag, so the password stays out of process listings and
shell history.
"""

from __future__ import annotations

import os
import sys
from typing import Annotated

import typer

from tweetnook.config import load_config
from tweetnook.mcp.archive import ArchiveTools
from tweetnook.mcp.client import APP_PASSWORD_ENV, URL_ENV, ArchiveClient, local_server_url
from tweetnook.mcp.protocol import Server
from tweetnook.mcp.tagging import TaggingTools

mcp_app = typer.Typer(
    no_args_is_help=True,
    help=(
        "Serve the archive to an AI agent over MCP (stdio). Set "
        f"{APP_PASSWORD_ENV} to an app password from Settings > Access."
    ),
)

UrlOption = Annotated[
    str | None,
    typer.Option(
        "--url",
        help=(
            f"Address of the TweetNook web server. Defaults to ${URL_ENV}, then to this "
            "machine's server on the configured port."
        ),
    ),
]


@mcp_app.command(
    "tagging",
    help=(
        "Serve the tagging tools: batches of posts to tag, follow-up passes, and cleanup "
        "plans for the owner to review. Needs a read-and-edit app password."
    ),
)
def tagging_command(
    url: UrlOption = None,
    image_size: Annotated[
        int,
        typer.Option(
            "--image-size",
            min=128,
            max=1536,
            help="Longest side, in pixels, of the images sent to the agent.",
        ),
    ] = 768,
) -> None:
    archive = _client(url)
    _serve(TaggingTools(archive, image_size=image_size).server, archive)


@mcp_app.command(
    "archive",
    help=(
        "Serve tools to search and read the archive. A read-only app password is enough "
        "unless the agent should set tags."
    ),
)
def archive_command(url: UrlOption = None) -> None:
    archive = _client(url)
    _serve(ArchiveTools(archive).server, archive)


def _client(url: str | None) -> ArchiveClient:
    # Optional: a server without a web password lets any request in. One that needs it
    # refuses the first call, and the agent is told to set it.
    password = os.environ.get(APP_PASSWORD_ENV, "").strip() or None
    return ArchiveClient(url or os.environ.get(URL_ENV) or _local_url(), password)


def _local_url() -> str:
    config, _paths = load_config()
    return local_server_url(config.web.host, config.web.port)


def _serve(server: Server, archive: ArchiveClient) -> None:
    try:
        server.serve(sys.stdin, sys.stdout)
    except KeyboardInterrupt:
        pass
    finally:
        archive.close()
