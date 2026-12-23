"""show_sample: a first run's sample shown to the user as cards, and listed only while the run
is at it."""

from __future__ import annotations

import base64
import io

import pytest
from PIL import Image

from tests.agent_tagging.conftest import MONDAY
from tests.mcp.conftest import AGENT, TAGGING, call, rpc, texts
from tweetnook.agent_tagging.passes import SAMPLE_MOST
from tweetnook.mcp import cards
from tweetnook.mcp.rules import FIRST_RUN_CARDS, FIRST_RUN_TABLE

VIEWS = {"extensions": {"io.modelcontextprotocol/ui": {"mimeTypes": ["text/html;profile=mcp-app"]}}}


def _session(client, capabilities: dict | None = None) -> str:
    params = {"clientInfo": {"name": "claude"}, "capabilities": capabilities or {}}
    return rpc(client, TAGGING, "initialize", params).headers["mcp-session-id"]


def _tools(client, **sent) -> list[str]:
    listed = rpc(client, TAGGING, "tools/list", **sent).json()["result"]["tools"]
    return [tool["name"] for tool in listed]


def _tag(archive, tweet_id: str, tags: list[str], unsure: list[str] | None = None) -> None:
    archive.store.save_tagging_result(
        tweet_id,
        tags=tags,
        description=f"About {tweet_id}.",
        tagger="claude",
        unsure=unsure or [],
        sources=[],
    )


@pytest.fixture
def large(archive):
    """An archive large enough to start with a sample."""
    for number in range(50):
        archive.post(str(100 + number), ts=MONDAY + number)
    return archive


def test_it_is_listed_only_until_the_run_is_past_its_sample(large, client) -> None:
    session = _session(client, VIEWS)
    assert "show_sample" in _tools(client, session=session)

    for number in range(SAMPLE_MOST):
        _tag(large, str(100 + number), ["Cats"])
    assert "show_sample" in _tools(client, session=session)

    _tag(large, str(100 + SAMPLE_MOST), ["Cats"])
    assert "show_sample" not in _tools(client, session=session)
    refused = call(client, TAGGING, "show_sample", session=session)
    assert refused["isError"] is True and "past its sample" in texts(refused)


def test_a_small_archive_never_lists_it(archive, client) -> None:
    for number in range(30):
        archive.post(str(100 + number))
    session = _session(client, VIEWS)
    assert "show_sample" not in _tools(client, session=session)

    # Tagging some of them doesn't make it a large one.
    _tag(archive, "100", ["Cats"])
    assert "show_sample" not in _tools(client, session=session)

    archive.post("130")
    assert "show_sample" in _tools(client, session=session)


def test_only_an_app_that_may_show_cards_gets_it(large, client) -> None:
    plain = _session(client)
    assert "show_sample" not in _tools(client, session=plain)
    assert FIRST_RUN_TABLE in texts(call(client, TAGGING, "status", session=plain))

    drawing = _session(client, VIEWS)
    assert FIRST_RUN_CARDS in texts(call(client, TAGGING, "status", session=drawing))

    # A proxy initializes for itself, so the app behind it may show cards without saying so.
    proxied = {**AGENT, "X-TweetNook-Client": "Claude Desktop"}
    assert "show_sample" in _tools(client, headers=proxied, session=plain)


def test_the_session_still_names_the_client_that_shows_cards(large, client) -> None:
    session = _session(client, VIEWS)
    result = {
        "post_id": "100",
        "description": "A cat sits on a keyboard while its owner tries to work.",
        "tags": [{"tag": "Cats", "why": "shown"}],
    }
    call(client, TAGGING, "submit", session=session, posts=[result], next=0)

    assert large.store.agent_tagging_records(["100"])["100"]["tagger"] == "claude"


def test_the_user_gets_cards_and_the_agent_the_same_posts_as_text(large, client) -> None:
    large.post("200", text="look", photos=6, photo_size=(2000, 1000))
    _tag(large, "100", [])
    _tag(large, "200", ["Cats", "Keyboards"], unsure=["Maru?"])

    result = call(client, TAGGING, "show_sample", session=_session(client, VIEWS))

    assert texts(result) == (
        "Shown to the user as 2 cards:\n"
        "- https://x.com/i/status/200: About 200. Tags: Cats, Keyboards. Unsure: Maru?.\n"
        "- https://x.com/i/status/100: About 100. Tags: (none)."
    )
    shown = result["_meta"][cards.META_KEY]
    assert shown["sample"] is True
    assert shown["post_url"] == "http://testserver/post/{id}"
    assert [post["tweet_id"] for post in shown["posts"]] == ["200", "100"]
    assert shown["posts"][0]["tags"]["tags"] == ["Cats", "Keyboards"]
    # The thumbnail shows four pictures, small.
    assert list(shown["images"]) == [f"/api/v1/tweets/200/media/p{n}" for n in range(1, 5)]
    for uri in shown["images"].values():
        jpeg = base64.b64decode(uri.removeprefix("data:image/jpeg;base64,"))
        assert Image.open(io.BytesIO(jpeg)).size == (320, 160)


def test_there_is_nothing_to_show_before_the_first_post_is_tagged(large, client) -> None:
    refused = call(client, TAGGING, "show_sample", session=_session(client, VIEWS))

    assert refused["isError"] is True and "tag the sample first" in texts(refused)


def test_the_tool_names_the_same_view_as_the_archives_cards(large, client) -> None:
    session = _session(client, VIEWS)
    listed = rpc(client, TAGGING, "tools/list", session=session).json()["result"]["tools"]
    [show] = [tool for tool in listed if tool["name"] == "show_sample"]
    assert show["_meta"] == {"ui": {"resourceUri": cards.RESOURCE_URI}}

    read = rpc(client, TAGGING, "resources/read", {"uri": cards.RESOURCE_URI}).json()["result"]
    assert "renderSampleCards" in read["contents"][0]["text"]
