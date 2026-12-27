"""Posts shown in an MCP client's chat as the web app's feed cards (MCP Apps)."""

from __future__ import annotations

import base64
import io
from importlib.resources import files

from PIL import Image

from tests.agent_tagging.conftest import READER
from tests.mcp.conftest import ARCHIVE, call, rpc, texts
from tweetnook.mcp import cards

JPEG = "data:image/jpeg;base64,"


def _show(client, *ids: str) -> dict:
    return call(client, ARCHIVE, "show_posts", headers=READER, ids=list(ids))


def _sizes(images: dict[str, str]) -> dict[str, tuple[int, int]]:
    assert all(uri.startswith(JPEG) for uri in images.values())
    return {
        path: Image.open(io.BytesIO(base64.b64decode(uri.removeprefix(JPEG)))).size
        for path, uri in images.items()
    }


def test_posts_arrive_with_their_pictures_inline(archive, client) -> None:
    archive.post("1", text="cats on keyboards", photos=1)
    Image.new("RGB", (2000, 1000), "white").save(archive.paths.media_dir / "1-p1.png")

    result = _show(client, "1")

    assert texts(result).startswith("Sent 1 post to the chat as a card.")
    assert "http://testserver/post/1\n\nPost 1 " in texts(result)
    # The page reads its posts from this very key (cards.html).
    assert list(result["_meta"]) == ["tweetnook/cards"]
    shown = result["_meta"]["tweetnook/cards"]
    assert [post["tweet_id"] for post in shown["posts"]] == ["1"]
    # The view can't reach the server, so the pictures come along, downscaled; the fixture
    # keeps no avatars.
    assert _sizes(shown["pictures"]["1"]) == {
        "/api/v1/tweets/1/media/p1": (cards.MEDIA_SIZE, cards.MEDIA_SIZE // 2)
    }
    assert shown["post_url"] == "http://testserver/post/{id}"


def test_a_video_brings_its_poster_not_its_file(archive, client) -> None:
    archive.post("1", video="file")

    shown = _show(client, "1")["_meta"][cards.META_KEY]

    # The fixture's poster is 900 x 600; the view asks for the video itself when it plays.
    assert _sizes(shown["pictures"]["1"]) == {
        "/api/v1/tweets/1/media/v/poster": (cards.MEDIA_SIZE, 427)
    }


def test_a_quoted_post_brings_its_pictures(archive, client) -> None:
    archive.post("2", text="the original", photos=1, saved=False)
    archive.post("1", text="look at this", quotes="2")

    shown = _show(client, "1")["_meta"][cards.META_KEY]

    assert shown["posts"][0]["quoted_tweet"]["tweet_id"] == "2"
    assert list(shown["pictures"]["1"]) == ["/api/v1/tweets/2/media/p1"]


def test_an_articles_cover_comes_along_but_not_its_body_pictures() -> None:
    # The archive fixture writes no X Articles, so this reads a post as the API returns one.
    def photo(source: str, key: str) -> dict:
        path = f"/api/v1/tweets/1/media/{key}"
        return {"type": "photo", "source": source, "download": {"path": path}}

    post = {
        "tweet_id": "1",
        "article": {"media": [photo("article_cover", "a1"), photo("article_media", "a2")]},
    }
    wanted: dict[str, int] = {}

    cards._collect({"tweet_id": "3", "quoted_tweet": post}, wanted)

    # The card shows the article's preview; the article itself is read in TweetNook.
    assert wanted == {"/api/v1/tweets/1/media/a1": cards.MEDIA_SIZE}


def test_a_post_not_in_the_archive_is_refused(archive, client) -> None:
    archive.post("1")

    result = _show(client, "404")

    assert result["isError"] is True
    assert "not in the archive: 404" in texts(result)


def test_several_posts_share_a_card_in_the_order_asked(archive, client) -> None:
    for post_id in ("1", "2", "3"):
        archive.post(post_id, text=f"cat {post_id}", photos=1)

    result = call(
        client,
        ARCHIVE,
        "show_posts",
        headers=READER,
        ids=["3", "404", "1", "2"],
        title="Cats & dogs",
    )

    shown = result["_meta"][cards.META_KEY]
    assert [post["tweet_id"] for post in shown["posts"]] == ["3", "1", "2"]
    # Clients limit a result's size, so only the card shown first brings its pictures.
    assert list(shown["pictures"]) == ["3"]
    said = texts(result)
    assert said.startswith("Sent 3 posts to the chat as a card.")
    # Where the app draws no card, one link lists the same posts, by a search TweetNook answers.
    link = next(word for word in said.split() if "/search?" in word)
    assert link == "http://testserver/search?q=3+OR+1+OR+2&title=Cats+%26+dogs"
    listed = client.get(link.replace("/search?", "/api/v1/tweets?"), headers=READER).json()
    assert {post["tweet_id"] for post in listed["tweets"]} == {"1", "2", "3"}
    assert said.index("cat 3") < said.index("cat 1") < said.index("cat 2")
    assert said.endswith("Not in the archive: 404")

    # The view asks for the rest, a post at a time.
    rest = call(client, ARCHIVE, "post_pictures", headers=READER, post_id="1")
    assert list(rest["_meta"][cards.META_KEY]["images"]) == ["/api/v1/tweets/1/media/p1"]


def test_more_posts_than_a_card_holds_are_refused(archive, client) -> None:
    archive.post("1")

    result = _show(client, *(str(n) for n in range(1, 22)))

    assert result["isError"] is True
    assert "at most 20 posts" in texts(result)


def test_a_card_saved_by_another_version_opens_the_current_page(client) -> None:
    def read(uri: str) -> dict:
        return rpc(client, ARCHIVE, "resources/read", {"uri": uri}, headers=READER).json()

    [current] = read(cards.RESOURCE_URI)["result"]["contents"]
    for uri in ("ui://tweetnook/cards", "ui://tweetnook/cards/000000000000"):
        assert read(uri)["result"]["contents"] == [{**current, "uri": uri}]
    assert "error" in read("ui://tweetnook/other")


def test_a_saved_video_plays_whole(archive, client) -> None:
    archive.post("1", video="file")

    played = call(client, ARCHIVE, "play_video", headers=READER, post_id="1", media_key="v")

    assert list(played["_meta"]) == ["tweetnook/video"]
    source = played["_meta"]["tweetnook/video"]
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
    archive.post("1", photos=1, video="still")

    photo = call(client, ARCHIVE, "play_video", headers=READER, post_id="1", media_key="p1")
    unsaved = call(client, ARCHIVE, "play_video", headers=READER, post_id="1", media_key="v")

    assert photo["isError"] is True and "has no video 'p1'" in texts(photo)
    assert unsaved["isError"] is True and "isn't saved in the archive" in texts(unsaved)


VIEWS = {"extensions": {"io.modelcontextprotocol/ui": {"mimeTypes": ["text/html;profile=mcp-app"]}}}


def test_the_tool_names_the_view_the_client_shows(client) -> None:
    # A plain client gets neither show_posts nor card instructions.
    plain_init = rpc(client, ARCHIVE, "initialize", headers=READER)
    assert "io.modelcontextprotocol/ui" in plain_init.json()["result"]["capabilities"]["extensions"]
    assert "show_posts" not in plain_init.json()["result"]["instructions"]
    plain_tools = rpc(
        client, ARCHIVE, "tools/list", headers=READER, session=plain_init.headers["mcp-session-id"]
    ).json()["result"]["tools"]
    plain = {tool["name"] for tool in plain_tools}
    assert plain.isdisjoint({"show_posts", "post_pictures", "play_video"})

    # An MCP Apps client gets card instructions on initialize and both card tools in tools/list.
    views_init = rpc(
        client,
        ARCHIVE,
        "initialize",
        {"clientInfo": {"name": "claude"}, "capabilities": VIEWS},
        headers=READER,
    )
    assert "show_posts" in views_init.json()["result"]["instructions"]
    session = views_init.headers["mcp-session-id"]

    tools = rpc(client, ARCHIVE, "tools/list", headers=READER, session=session).json()["result"][
        "tools"
    ]
    [show] = [tool for tool in tools if tool["name"] == "show_posts"]
    assert show["_meta"] == {"ui": {"resourceUri": cards.RESOURCE_URI}}
    # Only the cards load pictures and play videos; a host keeps the tools from the model.
    for name in ("post_pictures", "play_video"):
        [own] = [tool for tool in tools if tool["name"] == name]
        assert own["_meta"] == {"ui": {"visibility": ["app"]}}

    # Proxied desktop clients (mcp-proxy) also get card instructions and tools.
    proxied = {**READER, "X-TweetNook-Client": "Claude Desktop"}
    proxy_init = rpc(client, ARCHIVE, "initialize", headers=proxied)
    assert "show_posts" in proxy_init.json()["result"]["instructions"]
    proxy_tools = rpc(client, ARCHIVE, "tools/list", headers=proxied).json()["result"]["tools"]
    assert {"show_posts", "play_video"} <= {tool["name"] for tool in proxy_tools}

    listed = rpc(client, ARCHIVE, "resources/list", headers=READER).json()["result"]
    assert [r["uri"] for r in listed["resources"]] == [cards.RESOURCE_URI]
    read = rpc(client, ARCHIVE, "resources/read", {"uri": cards.RESOURCE_URI}, headers=READER)
    [page] = read.json()["result"]["contents"]
    assert page["mimeType"] == "text/html;profile=mcp-app"
    assert page["_meta"] == {
        # Antigravity's own setting for a card as tall as its content.
        "com.google.antigravity/ui": {"scrollable": False},
        # Without it, Codex's frame refuses the inline video play_video sends.
        "openai/widgetCSP": {"resource_domains": ["data:"], "connect_domains": []},
    }
    text = page["text"]
    assert ".feed-card" in text and "/*STYLES*/" not in text
    # The view draws the cards with the app's renderers and plays videos in its player.
    for name in ("renderFeedCard(", "tweetNookInitVideoPlayer(", "function renderChatCards"):
        assert name in text
    assert "<!--SCRIPTS-->" not in text
    # Every script is inlined as written, so it runs as it does in the app.
    package = files("tweetnook")
    for name in (
        "web/static/js/core/html.js",
        "web/static/js/media/player.js",
        "web/static/js/feed/render/cards.js",
        "web/static/js/feed/render/text.js",
        "web/static/js/feed/render/media.js",
        "web/static/js/feed/render/meta.js",
        "web/static/js/articles.js",
        "web/static/js/themes.js",
        "mcp/cards.js",
        "mcp/pager.js",
        "mcp/sample.js",
    ):
        script = (package / name).read_text(encoding="utf-8")
        assert f"<script>\n{script}\n</script>" in text, name
