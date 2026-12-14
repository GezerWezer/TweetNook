"""Cleanup plans: what an agent may propose, what applying one does to the tags, and the
aliases that keep retired spellings from coming back."""

from __future__ import annotations

import pytest

from tweetnook.agent_tagging import cleanup
from tweetnook.agent_tagging.vocabulary import Vocabulary


def _vocabulary(store) -> Vocabulary:
    return Vocabulary.load(store)


def _tags(store, tweet_id: str) -> list[str]:
    return (store.saved_tags([tweet_id]).get(tweet_id) or {"tags": []})["tags"]


@pytest.fixture
def tagged(archive):
    store = archive.store
    for tweet_id, tags in {
        "1": ["Persona 5", "Joker (Persona 5)"],
        "2": ["persona5", "Funny"],
        "3": ["P5", "Persona 5"],
        "4": ["Funny"],
    }.items():
        archive.post(tweet_id)
        store.save_tagging_result(tweet_id, tags=tags, description="", tagger="agent")
    return store


def test_a_proposal_keeps_valid_changes_and_reports_the_rest(tagged) -> None:
    plan = cleanup.propose(
        tagged,
        _vocabulary(tagged),
        [
            {"action": "merge", "tag": "persona5", "into": "Persona 5", "why": "spelling"},
            {"action": "drop", "tag": "Funny", "why": "a mood word"},
            {"action": "merge", "tag": "P5", "into": "Persona Five", "why": "x"},
            {"action": "rename", "tag": "Nope", "into": "Yes", "why": "x"},
            {"action": "explode", "tag": "P5"},
            {"action": "rename", "tag": "P5", "into": " p5 ", "why": "same name"},
        ],
        "agent",
    )

    assert (plan["merge"], plan["rename"], plan["drop"]) == (1, 0, 1)
    assert plan["problems"] == [
        "Change 3: 'Persona Five' is not an existing tag; use rename",
        "Change 4: 'Nope' is not an existing tag",
        "Change 5: action must be one of merge, rename, drop",
        "Change 6: rename needs an into that differs from the tag",
    ]
    # Nothing changes until the owner applies it.
    assert _tags(tagged, "2") == ["persona5", "Funny"]
    [pending] = cleanup.plans(tagged, _vocabulary(tagged))
    assert pending["state"] == "pending"
    assert [change["posts"] for change in pending["changes"]] == [1, 2]


def test_a_proposal_with_no_valid_change_is_refused(tagged) -> None:
    with pytest.raises(cleanup.PlanError, match="no valid changes"):
        cleanup.propose(tagged, _vocabulary(tagged), [{"action": "drop", "tag": "Nope"}], "a")


def test_applying_merges_renames_and_drops_and_leaves_skipped_changes(tagged) -> None:
    plan = cleanup.propose(
        tagged,
        _vocabulary(tagged),
        [
            {"action": "merge", "tag": "persona5", "into": "persona 5", "why": "spelling"},
            {"action": "rename", "tag": "P5", "into": "Persona Five", "why": "the full name"},
            {"action": "drop", "tag": "Funny", "why": "a mood word"},
        ],
        "agent",
    )

    outcome = cleanup.apply(tagged, _vocabulary(tagged), plan["id"], skip={3})

    assert outcome == [
        "1. merged persona5 into Persona 5",
        "2. renamed P5 into Persona Five",
        "3. skipped by the owner",
    ]
    assert _tags(tagged, "2") == ["Funny", "Persona 5"]
    assert _tags(tagged, "3") == ["Persona 5", "Persona Five"]
    assert _tags(tagged, "4") == ["Funny"]
    [applied] = tagged.agent_plans(plan["id"])
    assert applied["state"] == "applied" and applied["outcome"] == outcome
    # A merge keeps the tagger's record: the post isn't tagged again for it.
    assert tagged.agent_tagging_records(["2"])["2"]["state"] == "done"

    with pytest.raises(cleanup.PlanError, match="already applied"):
        cleanup.apply(tagged, _vocabulary(tagged), plan["id"], skip=set())


def test_a_retired_spelling_saves_as_the_tag_it_became(tagged, archive, tagging) -> None:
    plan = cleanup.propose(
        tagged,
        _vocabulary(tagged),
        [{"action": "merge", "tag": "persona5", "into": "Persona 5", "why": "spelling"}],
        "agent",
    )
    cleanup.apply(tagged, _vocabulary(tagged), plan["id"], skip=set())
    archive.post("9")

    tagging.save_results(
        [{"post_id": "9", "tags": ["PERSONA5"], "description": "Fan art of the game's cast."}],
        "agent",
    )

    assert _tags(tagged, "9") == ["Persona 5"]


def test_chained_changes_keep_aliases_on_live_tags(tagged) -> None:
    first = cleanup.propose(
        tagged,
        _vocabulary(tagged),
        [{"action": "merge", "tag": "persona5", "into": "Persona 5", "why": "spelling"}],
        "agent",
    )
    cleanup.apply(tagged, _vocabulary(tagged), first["id"], skip=set())
    second = cleanup.propose(
        tagged,
        _vocabulary(tagged),
        [{"action": "rename", "tag": "Persona 5", "into": "Persona Five", "why": "full name"}],
        "agent",
    )
    cleanup.apply(tagged, _vocabulary(tagged), second["id"], skip=set())

    assert tagged.agent_aliases() == {"persona5": "Persona Five"}
    assert _vocabulary(tagged).spelling("persona-5") == "Persona Five"

    third = cleanup.propose(
        tagged,
        _vocabulary(tagged),
        [{"action": "drop", "tag": "Persona Five", "why": "too broad"}],
        "agent",
    )
    cleanup.apply(tagged, _vocabulary(tagged), third["id"], skip=set())

    assert tagged.agent_aliases() == {}


def test_a_dismissed_plan_changes_nothing_and_marks_its_tags_reviewed(tagged) -> None:
    vocabulary = _vocabulary(tagged)
    plan = cleanup.propose(
        tagged, vocabulary, [{"action": "drop", "tag": "Funny", "why": "mood"}], "agent"
    )
    # "persona5" is a spelling of "Persona 5", so four entries.
    assert cleanup.new_tags_since_cleanup(tagged, vocabulary) == 4

    cleanup.dismiss(tagged, vocabulary, plan["id"])

    assert _tags(tagged, "4") == ["Funny"]
    assert cleanup.new_tags_since_cleanup(tagged, vocabulary) == 0
    with pytest.raises(cleanup.PlanError):
        cleanup.dismiss(tagged, vocabulary, plan["id"])
    with pytest.raises(LookupError):
        cleanup.dismiss(tagged, vocabulary, 999)


def test_an_empty_proposal_records_the_vocabulary_as_reviewed(tagged) -> None:
    plan = cleanup.propose(tagged, _vocabulary(tagged), [], "agent")

    assert tagged.agent_plans(plan["id"])[0]["state"] == "applied"
    assert cleanup.new_tags_since_cleanup(tagged, _vocabulary(tagged)) == 0


def test_the_tag_table_sorts_by_name_and_groups_likely_spellings(tagged) -> None:
    tagged.set_post_tags("4", ["Funny"], description="A cat falls off a shelf")

    table = cleanup.tag_table(tagged, _vocabulary(tagged), 1)

    # "persona5" shares a loose key with "Persona 5", so they're one entry.
    assert [row["tag"] for row in table["tags"]] == [
        "Funny",
        "Joker (Persona 5)",
        "P5",
        "Persona 5",
    ]
    assert table["tags"][0]["sample"] == "A cat falls off a shelf"
    assert table["tags"][3]["also"] == ["persona5"]
    assert [[entry["tag"] for entry in group] for group in table["likely_same"]] == [
        ["P5", "Persona 5"]
    ]
    with pytest.raises(cleanup.PlanError, match="1 pages"):
        cleanup.tag_table(tagged, _vocabulary(tagged), 2)


def test_likely_same_finds_brackets_and_acronyms() -> None:
    groups = cleanup.likely_same(
        ["Link (Zelda)", "Link (Smash)", "Final Fantasy", "FF", "Cats", "FFX"]
    )

    assert groups == [["Link (Zelda)", "Link (Smash)"], ["FF", "Final Fantasy"]]
