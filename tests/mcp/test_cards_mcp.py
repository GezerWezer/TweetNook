"""Posts shown in an MCP client's chat as the web app's feed cards (MCP Apps)."""

from __future__ import annotations

import base64
import io
import re
import shutil

import pytest
from PIL import Image

from tests.agent_tagging.conftest import READER
from tests.mcp.conftest import ARCHIVE, call, rpc, texts
from tweetnook.mcp import cards

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="cards are drawn with Node")

DATA_URI = re.compile(r'src="data:image/jpeg;base64,([^"]+)"')


def _show(client, *ids: str) -> dict:
    return call(client, ARCHIVE, "show_posts", headers=READER, ids=list(ids))


def _pictures(markup: str) -> list[tuple[int, int]]:
    return [
        Image.open(io.BytesIO(base64.b64decode(data))).size for data in DATA_URI.findall(markup)
    ]


def test_cards_arrive_drawn_with_their_pictures_inline(archive, client) -> None:
    archive.post("1", text="cats on keyboards", photos=1)
    Image.new("RGB", (2000, 1000), "white").save(archive.paths.media_dir / "1-p1.png")

    result = _show(client, "1", "404")

    reply = texts(result)
    assert reply.startswith("Shown to the user as cards:\n\nPost 1 ")
    assert reply.endswith("Not in the archive: 404")
    shown = result["_meta"][cards.META_KEY]
    [card] = shown["html"]
    assert 'data-thread-id="1"' in card and "cats on keyboards" in card
    # The frame can't reach the server, so nothing in the card points back at it.
    assert "/api/" not in card
    assert _pictures(card) == [(cards.MEDIA_SIZE, cards.MEDIA_SIZE // 2)]
    assert shown["post_url"] == "http://testserver/post/{id}"


def test_a_video_shows_as_its_poster(archive, client) -> None:
    archive.post("1", video="still")

    [card] = _show(client, "1")["_meta"][cards.META_KEY]["html"]

    assert "<video" not in card
    # The fixture's poster is 900 x 600.
    assert _pictures(card) == [(cards.MEDIA_SIZE, 427)]


def test_a_quoted_post_is_drawn_inside_the_card(archive, client) -> None:
    archive.post("2", text="the original", photos=1, saved=False)
    archive.post("1", text="look at this", quotes="2")

    [card] = _show(client, "1")["_meta"][cards.META_KEY]["html"]

    assert "quote-card" in card and "the original" in card
    assert len(_pictures(card)) == 1


def test_too_many_posts_are_refused(archive, client) -> None:
    ids = [str(n) for n in range(1, cards.MAX_POSTS + 2)]
    assert _show(client, *ids)["isError"] is True


def test_the_tool_names_the_view_the_client_shows(client) -> None:
    initialized = rpc(client, ARCHIVE, "initialize", headers=READER).json()["result"]
    assert "io.modelcontextprotocol/ui" in initialized["capabilities"]["extensions"]

    tools = rpc(client, ARCHIVE, "tools/list", headers=READER).json()["result"]["tools"]
    [show] = [tool for tool in tools if tool["name"] == "show_posts"]
    assert show["_meta"] == {"ui": {"resourceUri": cards.RESOURCE_URI}}

    listed = rpc(client, ARCHIVE, "resources/list", headers=READER).json()["result"]
    assert [r["uri"] for r in listed["resources"]] == [cards.RESOURCE_URI]
    read = rpc(client, ARCHIVE, "resources/read", {"uri": cards.RESOURCE_URI}, headers=READER)
    [page] = read.json()["result"]["contents"]
    assert page["mimeType"] == "text/html;profile=mcp-app"
    assert ".feed-card" in page["text"] and "/*STYLES*/" not in page["text"]


def test_without_node_there_is_no_card_tool(client, monkeypatch) -> None:
    monkeypatch.setattr(cards, "node", lambda: None)

    tools = rpc(client, ARCHIVE, "tools/list", headers=READER).json()["result"]["tools"]
    initialized = rpc(client, ARCHIVE, "initialize", headers=READER).json()["result"]

    assert "show_posts" not in [tool["name"] for tool in tools]
    assert "extensions" not in initialized["capabilities"]
