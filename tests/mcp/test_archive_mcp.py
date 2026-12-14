"""The archive MCP: reading and searching the archive through the public API."""

from __future__ import annotations

import base64
import io

from PIL import Image

from tests.agent_tagging.conftest import READER
from tests.mcp.conftest import call, connect, images, texts
from tweetnook.mcp.archive import ArchiveTools


def _tools(client, headers=None) -> ArchiveTools:
    return ArchiveTools(connect(client, *([headers] if headers else [])))


def test_search_lists_posts_a_page_at_a_time(archive, client) -> None:
    archive.post("1", text="cats on keyboards")
    archive.post("2", text="dogs in parks")
    archive.post("3", text="more cats", photos=1)
    server = _tools(client, READER).server

    first = texts(call(server, "search_posts", query="cats", limit=1, sort="newest"))
    assert "Post 3 · 2023-11-20 00:00 UTC · @ann (Ann) · saved in bookmarks\nmore cats" in first
    assert "Media: photo [media_key p1]" in first
    cursor = first.rsplit("cursor=", 1)[1]

    second = texts(
        call(server, "search_posts", query="cats", limit=1, sort="newest", cursor=cursor)
    )
    assert "Post 1 " in second and "Post 3 " not in second and "cursor=" not in second


def test_reading_posts_shows_tags_and_what_is_missing(archive, client) -> None:
    archive.post("2")
    archive.post("1", text="a reply", quotes="2")
    archive.store.set_post_tags("1", ["Cats"], description="A cat asleep.")
    server = _tools(client, READER).server

    found = texts(call(server, "get_posts", ids=["1", "404"]))

    assert "Tags: Cats\nDescription: A cat asleep." in found
    assert "Quoting: Post 2 " in found
    assert found.endswith("Not in the archive: 404")


def test_media_comes_downscaled(archive, client, store) -> None:
    archive.post("1", photos=1)
    path = archive.paths.data_dir / "media/1-p1.png"
    Image.new("RGB", (3000, 1500), "white").save(path)
    server = _tools(client, READER).server

    result = call(server, "view_media", post_id="1", media_key="p1")

    [part] = result["content"]
    assert images(result) == 1
    assert Image.open(io.BytesIO(base64.b64decode(part["data"]))).size == (1024, 512)
    assert call(server, "view_media", post_id="1", media_key="nope")["isError"] is True


def test_setting_tags_needs_a_read_and_edit_password(archive, client) -> None:
    archive.post("1")

    refused = call(_tools(client, READER).server, "set_tags", post_id="1", tags=["Cats"])
    assert refused["isError"] is True

    saved = call(
        _tools(client).server, "set_tags", post_id="1", tags=["Cats"], description="A cat."
    )
    assert texts(saved) == "Saved tags: Cats"
    assert archive.store.saved_tags(["1"])["1"] == {"tags": ["Cats"], "description": "A cat."}
    tags = texts(call(_tools(client).server, "list_tags", query="cat"))
    assert tags == "Cats (1)"
