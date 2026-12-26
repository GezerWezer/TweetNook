"""Posts that carry Gemini's tags: agents leave them alone until the owner queues them for
retagging, and then tag them as if they had none."""

from __future__ import annotations

import pytest

from tests.agent_tagging.conftest import AGENT, DAY, MONDAY, READER, WEEK
from tweetnook.agent_tagging import cleanup
from tweetnook.agent_tagging.vocabulary import Vocabulary, match_key
from tweetnook.storage.tag_schema import TAGGED_BY_GEMINI
from tweetnook.web.deps import SESSION_COOKIE, create_session_token

URL = "/api/agent-tagging/gemini-posts"


def _gemini(archive, tweet_id: str, *tags: str) -> None:
    archive.store.save_tagging_result(
        tweet_id,
        tags=list(tags),
        description="Written by Gemini",
        tagger="gemini-3.6-flash",
        state=TAGGED_BY_GEMINI,
    )


def _agent_result(tweet_id: str, tag: str) -> dict:
    return {
        "post_id": tweet_id,
        "tags": [{"tag": tag, "why": "shown"}],
        "description": f"Post {tweet_id} shows a topic worth finding again.",
    }


def _ids(batch) -> list[str]:
    return [post["id"] for post in batch["posts"]]


def _tags(store, tweet_id: str) -> list[str]:
    return store.saved_tags([tweet_id])[tweet_id]["tags"]


def _cleanable(store) -> set[str]:
    """The names a cleanup may change, as match keys."""
    return cleanup.new_tags(store, Vocabulary.load(store))


def test_geminis_results_are_not_an_agents(archive, tagging) -> None:
    # Without Gemini's five, 31 are left: just enough for a first run to start with a sample.
    for number in range(1, 37):
        archive.post(str(number))
    for number in range(1, 6):
        _gemini(archive, str(number), "Cats", "Boxes")

    status = tagging.status()

    assert (status["tagged"], status["left"], status["sample_first"]) == (0, 31, True)
    assert tagging.progress() == {
        "tagged": 0,
        "claimed": 0,
        "gemini": {"kept": 5, "queued": 0},
    }
    assert tagging.sample()["open"] is True


def test_queued_posts_are_handed_out_and_keep_their_tags_until_retagged(archive, tagging) -> None:
    store = archive.store
    archive.post("1", ts=MONDAY)
    archive.post("2", ts=MONDAY + WEEK)
    archive.post("3", ts=MONDAY + 2 * WEEK)
    _gemini(archive, "1", "Cats", "Boxes")
    _gemini(archive, "2", "Dogs", "Parks")
    store.set_post_tags("3", ["Mine"])
    assert _ids(tagging.tag_batch(5)) == []

    store.agent_queue_gemini_posts()

    assert store.agent_gemini_posts() == {"kept": 0, "queued": 2}
    assert _tags(store, "1") == ["Cats", "Boxes"]
    assert _ids(tagging.tag_batch(5)) == ["2", "1"]

    assert tagging.save_results([_agent_result("2", "Labrador")], "codex")["saved"] == 1
    assert _tags(store, "2") == ["Labrador"]
    assert _tags(store, "1") == ["Cats", "Boxes"]
    assert store.agent_gemini_posts() == {"kept": 0, "queued": 1}
    assert store.agent_tagged_count() == 1

    # Stopping keeps what is left and what was already retagged.
    store.agent_unqueue_gemini_posts()
    assert store.agent_gemini_posts() == {"kept": 1, "queued": 0}
    assert store.agent_untagged_count() == 0
    assert (_tags(store, "1"), _tags(store, "2")) == (["Cats", "Boxes"], ["Labrador"])
    assert _tags(store, "3") == ["Mine"]


def test_an_owners_edit_takes_a_queued_post_out(archive, tagging) -> None:
    for tweet_id in ("1", "2"):
        archive.post(tweet_id)
        _gemini(archive, tweet_id, "Cats", "Boxes")
    archive.store.agent_queue_gemini_posts()

    archive.store.set_post_tags("1", ["Tabby"])

    assert archive.store.agent_gemini_posts() == {"kept": 0, "queued": 1}
    assert _ids(tagging.tag_batch(5)) == ["2"]


def test_agents_do_not_see_the_tags_of_queued_posts(archive) -> None:
    store = archive.store
    archive.post("1")
    archive.post("2", ts=MONDAY + DAY)
    _gemini(archive, "1", "Feline Content", "Boxes")
    store.save_tagging_result("2", tags=["Boxes", "Kirby"], description="", tagger="codex")
    assert dict(store.agent_tag_spellings()) == {"Boxes": 2, "Feline Content": 1, "Kirby": 1}
    # While the owner keeps Gemini's tags, a cleanup leaves the names on them alone.
    assert _cleanable(store) == {match_key("Kirby")}

    store.agent_queue_gemini_posts()

    assert dict(store.agent_tag_spellings()) == {"Boxes": 1, "Kirby": 1}
    assert _cleanable(store) == {match_key("Boxes"), match_key("Kirby")}
    assert list(store.agent_posts_with_tags(["Boxes", "Feline Content"])) == ["2"]
    assert store.get_tag_counts("fel", skip_queued=True) == []
    # The owner's own tag list still has them.
    assert [tag["tag"] for tag in store.get_tag_counts("fel")] == ["Feline Content"]


def test_a_quoted_post_is_queued_with_the_post_quoting_it(archive, tagging) -> None:
    store = archive.store
    archive.post("10", ts=MONDAY - DAY, saved=False)
    archive.post("20", ts=MONDAY, quotes="10")
    archive.post("30", ts=MONDAY - DAY, saved=False)
    archive.post("40", ts=MONDAY, quotes="30")
    for tweet_id in ("10", "20", "30"):
        _gemini(archive, tweet_id, "Cats", "Boxes")
    store.set_post_tags("40", ["Mine"])

    store.agent_queue_gemini_posts()

    # An agent never gets a quoted post alone, so only saved posts are counted, and 30, whose
    # quoter is the owner's, keeps its tags.
    assert store.agent_gemini_posts() == {"kept": 0, "queued": 1}
    assert _ids(tagging.tag_batch(5)) == ["10", "20"]
    assert set(store.agent_saved_tags(["10", "20", "30", "40"])) == {"30", "40"}


def test_posts_agents_cannot_get_are_neither_counted_nor_queued(archive) -> None:
    archive.post("1")
    archive.post("2", state="terminal_unavailable", text="")
    for tweet_id in ("1", "2"):
        _gemini(archive, tweet_id, "Cats", "Boxes")

    assert archive.store.agent_gemini_posts() == {"kept": 1, "queued": 0}
    archive.store.agent_queue_gemini_posts()
    assert archive.store.agent_gemini_posts() == {"kept": 0, "queued": 1}
    assert set(archive.store.agent_saved_tags(["1", "2"])) == {"2"}


@pytest.mark.parametrize("headers", [AGENT, READER])
def test_only_the_browser_session_queues_posts(archive, client, headers) -> None:
    archive.post("1")
    _gemini(archive, "1", "Cats", "Boxes")
    assert client.put(URL, json={"queued": True}, headers=headers).status_code == 403
    assert archive.store.agent_gemini_posts() == {"kept": 1, "queued": 0}

    client.cookies.set(SESSION_COOKIE, create_session_token("login"))
    queued = client.put(URL, json={"queued": True})
    assert queued.status_code == 200
    assert queued.json() == {"tagged": 0, "claimed": 0, "gemini": {"kept": 0, "queued": 1}}
    stopped = client.put(URL, json={"queued": False})
    assert stopped.json() == {"tagged": 0, "claimed": 0, "gemini": {"kept": 1, "queued": 0}}
    assert client.put(URL, json={}).status_code == 422
