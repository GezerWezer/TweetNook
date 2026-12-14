"""The passes after tagging: the audit's choice of posts, backfill suggestions and their
answers, and which pass a finished run is pointed to next."""

from __future__ import annotations

from tests.agent_tagging.conftest import DAY, MONDAY
from tweetnook.agent_tagging import backfill, cleanup
from tweetnook.agent_tagging.audit import audit_candidates
from tweetnook.agent_tagging.vocabulary import Vocabulary


def _tag(store, tweet_id, tags, description="", **notes):
    store.save_tagging_result(tweet_id, tags=tags, description=description, tagger="agent", **notes)


def _flagged(store) -> dict[str, str]:
    return dict(audit_candidates(store, Vocabulary.load(store), set()))


def test_the_audit_takes_posts_that_look_unresearched(archive) -> None:
    store = archive.store
    archive.post("1")
    _tag(store, "1", ["Cats"], unsure=["Maybe a specific cat"])
    archive.post("2")
    _tag(store, "2", [])
    archive.post("3", photos=1)
    _tag(store, "3", ["Cats"])
    archive.post("4", video="still")
    _tag(store, "4", ["Gaming"])
    archive.post("5", video="still")
    _tag(store, "5", ["Gaming"], sources=["https://example.com/source"])
    archive.post("6", photos=1)
    _tag(store, "6", ["Cats", "Specific Show"])
    # A short reaction quote of a tagged post is left untagged by the rules.
    archive.post("7", text="lol same", quotes="6")
    _tag(store, "7", [])
    # The owner's own tags aren't the audit's to revise.
    archive.post("8")
    store.set_post_tags("8", [])

    assert _flagged(store) == {
        "1": "unresolved guess in unsure",
        "2": "no tags and no web research",
        "4": "a single tag on a post with image text or video, unresearched",
    }
    store.agent_mark_audited("1", changed=False)
    assert "1" not in _flagged(store)


def test_an_audit_keeps_or_replaces_results_and_records_both(archive, tagging) -> None:
    store = archive.store
    for tweet_id in ("1", "2"):
        archive.post(tweet_id)
        _tag(store, tweet_id, [], description="Something")
    archive.post("3")
    store.set_post_tags("3", ["Mine"])

    batch = tagging.audit_batch(5)
    assert [post["id"] for post in batch["posts"]] == ["1", "2"]
    assert batch["posts"][0]["flagged_because"] == "no tags and no web research"
    assert batch["posts"][0]["current"]["description"] == "Something"

    outcome = tagging.save_audits(
        [
            {"post_id": "1", "keep": True},
            {
                "post_id": "2",
                "tags": [{"tag": "Specific Meme", "why": "researched"}],
                "description": "A reaction image using a specific meme format from 2023.",
                "sources": ["https://example.com/meme"],
            },
            {"post_id": "3", "keep": True},
        ],
        "agent",
    )

    assert (outcome["kept"], outcome["saved"]) == (1, 1)
    assert outcome["problems"] == ["Post '3': not tagged by a tagger, so not audited"]
    assert store.saved_tags(["2"])["2"]["tags"] == ["Specific Meme"]
    assert store.agent_audit_count() == 2
    assert tagging.audit_batch(5)["posts"] == []


def test_backfill_suggests_tags_a_posts_words_name(archive) -> None:
    store = archive.store
    archive.post("1", ts=MONDAY)
    _tag(store, "1", ["Potential Shoe Sale", "Doorman (Severance)", "Glimmerstone Festival"])
    archive.post("2", ts=MONDAY + 2 * DAY)
    _tag(store, "2", ["Glimmerstone Festival"])
    archive.post("3", ts=MONDAY + DAY, text="Is the potential shoe sale real?")
    _tag(store, "3", ["Shoes"])
    archive.post("4", ts=MONDAY + DAY, text="that shoe would be on sale soon")
    _tag(store, "4", ["Shoes"])
    archive.post("5", ts=MONDAY + DAY)
    _tag(store, "5", ["Severance"], description="Doorman waves at the camera")
    archive.post("6", ts=MONDAY + 3 * DAY, text="glimmerstone again!")
    _tag(store, "6", ["Music"])
    archive.post("7", ts=MONDAY + 60 * DAY, text="glimmerstone again!")
    _tag(store, "7", ["Music"])
    # The owner's posts and posts already carrying a name get no suggestion.
    archive.post("8", ts=MONDAY, text="Is the potential shoe sale real?")
    store.set_post_tags("8", ["Shoes"])

    posts, cursor = backfill.backfill_page(store, Vocabulary.load(store))

    assert {post["post_id"]: post["names"] for post in posts} == {
        "3": ["Potential Shoe Sale"],
        "4": ["Potential Shoe Sale"],
        "5": ["Doorman (Severance)"],
        "6": ["Glimmerstone Festival"],
    }
    assert cursor is None


def test_answered_suggestions_are_not_offered_again(archive) -> None:
    store = archive.store
    archive.post("1")
    _tag(store, "1", ["Potential Shoe Sale"])
    for tweet_id in ("2", "3"):
        archive.post(tweet_id, text="the potential shoe sale")
        _tag(store, tweet_id, ["Shoes"])

    outcome = backfill.add_tags(
        store,
        Vocabulary.load(store),
        [
            {"post_id": "2", "tags": [{"tag": "potential shoe sale", "why": "named"}]},
            {"post_id": "3", "tags": []},
            {"post_id": "1", "tags": ["Brand New Name"]},
        ],
    )

    assert outcome == {
        "posts": 3,
        "added": 1,
        "problems": ["Post 1: 'Brand New Name' is not an existing tag"],
    }
    assert store.saved_tags(["2"])["2"]["tags"] == ["Shoes", "Potential Shoe Sale"]
    # The tagger's record stays: backfill adds to its result.
    assert store.agent_tagging_records(["2"])["2"]["state"] == "done"
    assert backfill.backfill_page(store, Vocabulary.load(store)) == ([], None)


def test_backfill_pages_continue_from_the_cursor(archive) -> None:
    store = archive.store
    archive.post("1")
    _tag(store, "1", ["Potential Shoe Sale"])
    for tweet_id in ("10", "11", "12"):
        archive.post(tweet_id, text="the potential shoe sale")
        _tag(store, tweet_id, [])

    first, cursor = backfill.backfill_page(store, Vocabulary.load(store), limit=2)
    second, end = backfill.backfill_page(store, Vocabulary.load(store), after=cursor, limit=2)

    assert [post["post_id"] for post in first] == ["10", "11"]
    assert [post["post_id"] for post in second] == ["12"]
    assert end is None


def test_a_finished_run_points_to_the_next_pass(archive, tagging) -> None:
    store = archive.store
    archive.post("1")
    _tag(store, "1", ["Cats"], unsure=["guess"])
    assert tagging.status()["next_pass"] == {"pass": "audit", "posts": 1}

    store.agent_mark_audited("1", changed=False)
    archive.post("2", text="cats")
    _tag(store, "2", [])
    store.agent_mark_audited("2", changed=False)
    archive.post("3")
    _tag(store, "3", ["Big Orange Cats"])
    archive.post("4", text="big orange cats")
    _tag(store, "4", [])
    store.agent_mark_audited("4", changed=False)
    store.agent_mark_audited("3", changed=False)
    assert _next_pass(tagging) == {"pass": "backfill"}

    backfill.add_tags(store, Vocabulary.load(store), [{"post_id": "4", "tags": []}])
    assert _next_pass(tagging) is None

    for number in range(cleanup.SUGGEST_AFTER_NEW_TAGS):
        tweet_id = str(100 + number)
        archive.post(tweet_id)
        store.set_post_tags(tweet_id, [f"Topic {number}"])
    assert _next_pass(tagging) == {
        "pass": "cleanup",
        "new_tags": cleanup.SUGGEST_AFTER_NEW_TAGS + 2,
    }


def _next_pass(tagging):
    tagging._vocabulary = None
    return tagging.status()["next_pass"]
