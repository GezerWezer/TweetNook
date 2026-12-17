"""The archive MCP: reading and searching the archive through the public API."""

from __future__ import annotations

import base64
import io
import re
from functools import partial

from PIL import Image

from tests.agent_tagging.conftest import AGENT, READER
from tests.mcp.conftest import ARCHIVE, call, images, rpc, texts
from tweetnook.storage import search_query


def _agent(client, headers=READER):
    return partial(call, client, ARCHIVE, headers=headers)


def test_search_lists_posts_a_page_at_a_time(archive, client) -> None:
    archive.post("1", text="cats on keyboards")
    archive.post("2", text="dogs in parks")
    archive.post("3", text="more cats", photos=1)
    tool = _agent(client)

    first = texts(tool("search_posts", query="cats", limit=1, sort="newest"))
    assert "Post 3 · 2023-11-20 00:00 UTC · @ann (Ann) · saved in bookmarks\nmore cats" in first
    assert "Media: photo [media_key p1]" in first
    cursor = first.rsplit("cursor=", 1)[1]

    second = texts(tool("search_posts", query="cats", limit=1, sort="newest", cursor=cursor))
    assert "Post 1 " in second and "Post 3 " not in second and "cursor=" not in second


def _query_help(client) -> str:
    tools = rpc(client, ARCHIVE, "tools/list", headers=READER).json()["result"]["tools"]
    [search] = [tool for tool in tools if tool["name"] == "search_posts"]
    return search["inputSchema"]["properties"]["query"]["description"]


def test_the_query_describes_every_search_operator(client) -> None:
    # The model learns the syntax only from this text, so it must name everything the parser
    # takes, other than the legacy filter: forms that has: and is: cover.
    described = _query_help(client)
    for key in search_query._FILTER_KEYS - {"filter"}:
        assert re.search(rf"(?<![\w]){key}:", described), key
    values = search_query._FILTER_VALUES
    has = re.search(r"has:([\w|]+)", described)[1]
    assert set(has.split("|")) == values["has"]
    listed = re.sub(r" \([^)]*\)", "", re.search(r"is:([^;.]+)", described)[1])
    assert set(listed.split("|")) == values["is"]


def test_or_joins_only_the_clauses_beside_it(archive, client) -> None:
    # The query's description gives this as its example of how OR groups.
    archive.post("1", text="cats sleep")
    archive.post("2", text="dogs sleep")
    archive.post("3", text="dogs run")
    archive.post("4", text="cats sleep in boxes")
    assert "a OR b c = (a or b) and c" in _query_help(client)
    tool = _agent(client)

    found = texts(tool("search_posts", query="cats OR dogs sleep -boxes"))

    assert sorted(re.findall(r"^Post (\d+) ", found, re.M)) == ["1", "2"]


def test_reading_posts_shows_tags_and_what_is_missing(archive, client) -> None:
    archive.post("2")
    archive.post("1", text="a reply", quotes="2")
    archive.store.set_post_tags("1", ["Cats"], description="A cat asleep.")
    tool = _agent(client)

    found = texts(tool("get_posts", ids=["1", "404"]))

    assert "Tags: Cats\nDescription: A cat asleep." in found
    assert "Quoting: Post 2 " in found
    assert found.endswith("Not in the archive: 404")


def test_a_video_lists_its_length(archive, client) -> None:
    archive.post("1", video="still")

    found = texts(_agent(client)("get_posts", ids=["1"]))

    assert "Media: video 4s not saved [media_key v]" in found


def test_media_comes_downscaled(archive, client, store) -> None:
    archive.post("1", photos=1)
    path = archive.paths.data_dir / "media/1-p1.png"
    Image.new("RGB", (3000, 1500), "white").save(path)
    tool = _agent(client)

    result = tool("view_media", post_id="1", media_key="p1")

    [part] = result["content"]
    assert images(result) == 1
    assert Image.open(io.BytesIO(base64.b64decode(part["data"]))).size == (1024, 512)
    assert tool("view_media", post_id="1", media_key="nope")["isError"] is True


def test_the_archive_server_only_reads(archive, client) -> None:
    archive.post("1")
    archive.store.set_post_tags("1", ["Cats"])

    # Agents tag through the tagging server, so even the read-and-edit password, which the
    # archive server also accepts, gets no tool that writes.
    listed = rpc(client, ARCHIVE, "tools/list", headers=AGENT).json()["result"]["tools"]
    assert {tool["name"] for tool in listed} == {
        "search_posts",
        "get_posts",
        "get_thread",
        "get_quotes",
        "facets",
        "find_authors",
        "list_tags",
        "view_media",
        "media_text",
        "archive_status",
    }
    assert texts(_agent(client, AGENT)("list_tags", query="cat")) == "Cats (1)"
