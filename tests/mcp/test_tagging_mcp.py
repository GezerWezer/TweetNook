"""The tagging MCP: what an agent reads for a batch, and what its calls change."""

from __future__ import annotations

import base64

from tests.agent_tagging.conftest import READER
from tests.mcp.conftest import call, connect, images, texts
from tweetnook.mcp.client import ArchiveClient
from tweetnook.mcp.rules import AUDIT_RULES, CLEANUP_RULES
from tweetnook.mcp.tagging import TaggingTools


def _tools(client, headers=None) -> TaggingTools:
    tools = TaggingTools(connect(client, *([headers] if headers else [])))
    tools.server.handle("initialize", {"clientInfo": {"name": "claude-code", "version": "2.1"}})
    return tools


def _result(post_id: str, *tags: str) -> dict:
    return {
        "post_id": post_id,
        "description": "A cat sits on a keyboard while its owner tries to work.",
        "tags": [{"tag": tag, "why": "shown"} for tag in tags],
        "sources": ["https://example.com/cat"],
    }


def test_a_batch_shows_each_post_with_its_images(archive, client) -> None:
    archive.post("1", text="look at this", photos=1)
    archive.post("2", photos=6)
    archive.post("3", video="file")
    archive.post("4", video="still", quotes="1")

    result = call(_tools(client).server, "next_posts", count=5)

    words = texts(result)
    assert "Post 1 · 2023-11-20 · post by Ann (@ann)\nlook at this" in words
    assert "image 1:" in words
    # Six photos: one sheet of six, not six images.
    assert "images 1, 2, 3, 4, 5, 6 of 6 (contact sheet, call image to zoom in):" in words
    assert "video 1, 4s: 6 frames at " in words
    assert "video 1, 4s still:" in words
    assert "Quotes post 1 by Ann (@ann), 2023-11-20, shown above in this batch." in words
    assert images(result) == 4


def test_submitting_saves_as_the_client_and_hands_out_the_next_batch(archive, client) -> None:
    for tweet_id in ("1", "2"):
        archive.post(tweet_id)
    tools = _tools(client)
    call(tools.server, "next_posts", count=1)

    result = call(tools.server, "submit", posts=[_result("1", "Cats")], next=1)

    assert texts(result).startswith("Saved 1 post.")
    assert "Post 2 · " in texts(result)
    assert archive.store.agent_tagging_records(["1"])["1"]["tagger"] == "claude-code 2.1"

    done = call(tools.server, "submit", posts=[_result("2", "Cats")], next=0)
    assert texts(done) == "Saved 1 post."
    assert texts(call(tools.server, "status")).startswith("Tagged by agents: 2. Left: 0.")


def test_a_batch_with_nothing_saved_hands_out_nothing(archive, client) -> None:
    archive.post("1")
    archive.post("2")
    tools = _tools(client)

    result = call(tools.server, "submit", posts=[_result("404", "Cats")], next=5)

    assert texts(result) == "Saved 0 posts.\nunknown post_id '404'"
    assert "Post 2" not in texts(result)


def test_a_read_only_app_password_cannot_tag(archive, client) -> None:
    archive.post("1")

    result = call(_tools(client, READER).server, "next_posts")

    assert result["isError"] is True
    assert texts(result).startswith("TweetNook doesn't allow this:")


def test_an_unreachable_server_is_named_in_the_error() -> None:
    tools = TaggingTools(ArchiveClient("http://127.0.0.1:9", "tn_x", timeout=2))

    result = call(tools.server, "status")

    assert "can't reach TweetNook at http://127.0.0.1:9" in texts(result)


def test_vocab_and_closer_looks(archive, client) -> None:
    archive.post("1", photos=2, video="file")
    archive.store.set_post_tags("1", ["Persona 5", "Persona 4", "Cats"])
    archive.post("2")
    archive.store.set_post_tags("2", ["Persona 5"])
    tools = _tools(client)

    assert texts(call(tools.server, "vocab", terms=["persona", "dog"])) == (
        "persona: Persona 5 (2), Persona 4 (1)\ndog: none"
    )
    closer = call(tools.server, "image", post_id="1", numbers=[2, 1, 2])
    assert texts(closer) == "image 2:\nimage 1:" and images(closer) == 2
    frames = call(tools.server, "video", post_id="1", number=3)
    assert (
        texts(frames)
        == (
            # Twenty frames at 10 a second, spread from 5% to 95% of the clip.
            "video 3: 6 frames at 0.1s, 0.4s, 0.8s, 1.1s, 1.5s, 1.9s, left to right, top to bottom:"
        )
        and images(frames) == 1
    )
    [_, resource] = call(tools.server, "video", post_id="1", number=3, **{"as": "file"})["content"]
    assert (
        base64.b64decode(resource["resource"]["blob"])
        == (archive.paths.data_dir / "media/1.mp4").read_bytes()
    )
    assert call(tools.server, "image", post_id="1", numbers=[9])["isError"] is True


def test_the_follow_up_passes_through_the_mcp(archive, client) -> None:
    store = archive.store
    archive.post("1")
    store.save_tagging_result("1", tags=["Potential Shoe Sale"], description="", tagger="agent")
    archive.post("2", text="is the potential shoe sale real")
    store.save_tagging_result("2", tags=[], description="A question.", tagger="agent")
    tools = _tools(client)

    audit = texts(call(tools.server, "audit_posts", count=5))
    assert audit.startswith(AUDIT_RULES + "Audit progress: 0 done, 1 left.")
    assert "Flagged because: no tags and no web research" in audit
    assert "Post 1 " not in audit
    kept = call(tools.server, "submit_audit", posts=[{"post_id": "2", "keep": True}], next=0)
    assert texts(kept) == "Kept 1, saved 0."

    page = texts(call(tools.server, "backfill"))
    assert "Post 2: is the potential shoe sale real" in page
    assert "Names: Potential Shoe Sale" in page and page.endswith("This is the last page.")
    answered = call(
        tools.server,
        "add_tags",
        posts=[{"post_id": "2", "tags": [{"tag": "potential shoe sale", "why": "named"}]}],
    )
    assert texts(answered) == "Answered 1 posts; added 1 tags."
    assert store.saved_tags(["2"])["2"]["tags"] == ["Potential Shoe Sale"]

    table = texts(call(tools.server, "tag_table"))
    assert table.startswith(CLEANUP_RULES)
    assert table.endswith("Page 1 of 1:\nPotential Shoe Sale (2): A question.")
    plan = call(
        tools.server,
        "propose_cleanup",
        changes=[
            {
                "action": "rename",
                "tag": "Potential Shoe Sale",
                "into": "Shoe Sale Rumor",
                "why": "clearer",
            }
        ],
    )
    assert texts(plan).startswith("Saved plan 1: 0 merges, 1 renames, 0 drops.")
    assert store.saved_tags(["2"])["2"]["tags"] == ["Potential Shoe Sale"]
