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


def test_a_video_whose_file_isnt_saved_shows_as_its_poster(archive, client) -> None:
    archive.post("1", video="still")

    [card] = _show(client, "1")["_meta"][cards.META_KEY]["html"]

    assert "<video" not in card
    # The fixture's poster is 900 x 600.
    assert _pictures(card) == [(cards.MEDIA_SIZE, 427)]


def test_a_saved_video_plays_from_its_card(archive, client) -> None:
    archive.post("1", video="file")

    [card] = _show(client, "1")["_meta"][cards.META_KEY]["html"]
    played = call(client, ARCHIVE, "play_video", headers=READER, post_id="1", media_key="v")

    # The card holds the video's archive path for the frame to ask for, not the video.
    assert 'src="/api/v1/tweets/1/media/v"' in card
    assert "data-video-controls" in card and len(_pictures(card)) == 1
    source = played["_meta"][cards.VIDEO_META_KEY]
    assert source.startswith("data:video/mp4;base64,")
    saved = (archive.paths.media_dir / "1.mp4").read_bytes()
    assert base64.b64decode(source.split(",", 1)[1]) == saved
    assert "base64" not in texts(played)


def test_a_video_too_large_for_the_chat_is_refused(archive, client, monkeypatch) -> None:
    archive.post("1", video="file")
    monkeypatch.setattr(cards, "MAX_VIDEO_BYTES", 100)

    played = call(client, ARCHIVE, "play_video", headers=READER, post_id="1", media_key="v")

    assert played["isError"] is True
    assert "too large" in texts(played)


def test_only_a_video_plays(archive, client) -> None:
    archive.post("1", photos=1)

    played = call(client, ARCHIVE, "play_video", headers=READER, post_id="1", media_key="p1")

    assert played["isError"] is True


def test_a_quoted_post_is_drawn_inside_the_card(archive, client) -> None:
    archive.post("2", text="the original", photos=1, saved=False)
    archive.post("1", text="look at this", quotes="2")

    shown = _show(client, "1")["_meta"][cards.META_KEY]
    [card] = shown["html"]

    assert "quote-card" in card and "the original" in card
    assert len(_pictures(card)) == 1
    # The quoted post's own card, which the view opens in place of the quoting one.
    assert list(shown["quotes"]) == ["2"]
    quoted = shown["quotes"]["2"]
    assert 'data-thread-id="2"' in quoted and "quote-card" not in quoted
    # Its photo, drawn full width; the fixture keeps no avatars.
    assert _pictures(quoted) == [(cards.MEDIA_SIZE, 427)]


def test_too_many_posts_are_refused(archive, client) -> None:
    ids = [str(n) for n in range(1, cards.MAX_POSTS + 2)]
    assert _show(client, *ids)["isError"] is True


def test_the_tool_names_the_view_the_client_shows(client) -> None:
    initialized = rpc(client, ARCHIVE, "initialize", headers=READER).json()["result"]
    assert "io.modelcontextprotocol/ui" in initialized["capabilities"]["extensions"]

    tools = rpc(client, ARCHIVE, "tools/list", headers=READER).json()["result"]["tools"]
    [show] = [tool for tool in tools if tool["name"] == "show_posts"]
    assert show["_meta"] == {"ui": {"resourceUri": cards.RESOURCE_URI}}
    # Only the cards play videos; a host keeps the tool from the model.
    [play] = [tool for tool in tools if tool["name"] == "play_video"]
    assert play["_meta"] == {"ui": {"visibility": ["app"]}}

    listed = rpc(client, ARCHIVE, "resources/list", headers=READER).json()["result"]
    assert [r["uri"] for r in listed["resources"]] == [cards.RESOURCE_URI]
    read = rpc(client, ARCHIVE, "resources/read", {"uri": cards.RESOURCE_URI}, headers=READER)
    [page] = read.json()["result"]["contents"]
    assert page["mimeType"] == "text/html;profile=mcp-app"
    assert ".feed-card" in page["text"] and "/*STYLES*/" not in page["text"]
    # Videos play in the feed's own player.
    assert "function tweetNookInitVideoPlayer" in page["text"] and "/*PLAYER*/" not in page["text"]


def test_without_node_there_is_no_card_tool(client, monkeypatch) -> None:
    monkeypatch.setattr(cards, "node", lambda: None)

    tools = rpc(client, ARCHIVE, "tools/list", headers=READER).json()["result"]["tools"]
    initialized = rpc(client, ARCHIVE, "initialize", headers=READER).json()["result"]

    assert not {"show_posts", "play_video"} & {tool["name"] for tool in tools}
    assert "extensions" not in initialized["capabilities"]
