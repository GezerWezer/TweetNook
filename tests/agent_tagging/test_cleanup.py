"""Cleanups: which tags an agent may change, what a change does to the tags, how the owner
takes one back, and the aliases that keep retired spellings from coming back."""

from __future__ import annotations

import pytest

from tweetnook.agent_tagging import cleanup
from tweetnook.agent_tagging.vocabulary import Vocabulary, match_key


def _vocabulary(store) -> Vocabulary:
    return Vocabulary.load(store)


def _new(store) -> set[str]:
    return cleanup.new_tags(store, _vocabulary(store))


def _changeable(store) -> set[str]:
    return cleanup.changeable_tags(store, _vocabulary(store))


def _tags(store, tweet_id: str) -> list[str]:
    return (store.saved_tags([tweet_id]).get(tweet_id) or {"tags": []})["tags"]


def _tag(archive, posts: dict[str, list[str]]) -> None:
    for tweet_id, tags in posts.items():
        archive.post(tweet_id)
        archive.store.save_tagging_result(tweet_id, tags=tags, description="", tagger="agent")


def _change(action: str, tag: str, into: str = "", why: str = "because") -> dict[str, str]:
    return {"action": action, "tag": tag, "into": into, "why": why}


def _apply(store, *changes) -> dict:
    return cleanup.apply_new(store, list(changes), "agent")


def _reviewed(store, *tags: str) -> None:
    """Tags an earlier cleanup kept."""
    store.agent_mark_tags_reviewed([match_key(tag) for tag in tags], 0)


@pytest.fixture
def tagged(archive):
    _tag(
        archive,
        {
            "1": ["Persona 5", "Joker (Persona 5)"],
            "2": ["persona5", "Funny"],
            "3": ["P5", "Persona 5"],
            "4": ["Funny"],
        },
    )
    return archive.store


# Applying --------------------------------------------------------------------------------


def test_valid_changes_apply_at_once_and_the_rest_are_reported(tagged) -> None:
    done = _apply(
        tagged,
        _change("merge", "persona5", "persona 5"),
        _change("drop", "Funny"),
        _change("merge", "P5", "Persona Five"),
        _change("rename", "Nope", "Yes"),
        _change("explode", "P5"),
        _change("rename", "P5", " P5 "),
        _change("rename", "P5", "x" * 81),
        "P5",
        _change("rename", "Joker (Persona 5)", "Joker"),
    )

    assert (done["merge"], done["rename"], done["drop"]) == (1, 1, 1)
    assert done["problems"] == [
        "Change 3: 'Persona Five' is not an existing tag; use rename",
        "Change 4: 'Nope' is not an existing tag",
        "Change 5: action must be one of merge, rename, drop",
        "Change 6: rename needs an into that differs from the tag",
        "Change 7: into is longer than 80 characters",
        "Change 8: each change is an object with action, tag, into and why",
    ]
    assert _tags(tagged, "1") == ["Persona 5", "Joker"]
    assert _tags(tagged, "2") == ["Persona 5"]
    assert _tags(tagged, "3") == ["P5", "Persona 5"]
    assert _tags(tagged, "4") == []
    # The tagger's record stays, so a post left without tags isn't tagged again.
    assert tagged.agent_tagging_records(["4"])["4"]["state"] == "done"


def test_a_skipped_change_can_be_sent_again_corrected(tagged) -> None:
    _apply(tagged, _change("drop", "Funny"), _change("merge", "P5", "Persona Five"))

    # Every other tag has been judged; the one the slip named is still open.
    assert _new(tagged) == {"p5"}
    _apply(tagged, _change("merge", "P5", "Persona 5"))

    assert _tags(tagged, "3") == ["Persona 5"]
    assert _new(tagged) == set()


def test_a_cleanup_with_no_valid_change_does_nothing(tagged) -> None:
    before = _new(tagged)

    with pytest.raises(cleanup.PlanError, match="no valid changes"):
        _apply(tagged, _change("drop", "Nope"))

    assert _new(tagged) == before
    assert cleanup.recent_cleanups(tagged) == []


def test_an_empty_cleanup_records_the_tags_as_reviewed(tagged) -> None:
    # "persona5" is a spelling of "Persona 5", so four tags.
    assert len(_new(tagged)) == 4

    done = _apply(tagged)

    assert done["problems"] == [] and _new(tagged) == set()
    assert cleanup.recent_cleanups(tagged) == []
    with pytest.raises(cleanup.PlanError, match="Nothing left to undo"):
        cleanup.undo(tagged, done["id"])


def test_a_failure_partway_leaves_the_tags_as_they_were(tagged, monkeypatch) -> None:
    rewrite, calls = tagged.agent_rewrite_tags, []

    def fail_on_the_second_post(tweet_id, tags):
        calls.append(tweet_id)
        if len(calls) == 2:
            raise OSError("disk full")
        rewrite(tweet_id, tags)

    monkeypatch.setattr(tagged, "agent_rewrite_tags", fail_on_the_second_post)
    with pytest.raises(OSError, match="disk full"):
        _apply(tagged, _change("drop", "Funny"))

    assert calls == ["2", "4"]
    assert _tags(tagged, "2") == ["persona5", "Funny"]
    assert cleanup.recent_cleanups(tagged) == []


# What an agent may change ----------------------------------------------------------------


def test_unestablished_reviewed_tags_can_still_change_later(archive) -> None:
    store = archive.store
    _tag(archive, {"1": ["Sony Interactive Entertainment"], "2": ["Sony"], "3": ["Sony"]})
    _reviewed(store, "Sony Interactive Entertainment")

    # Reviewed once when alone, still unestablished (1 post), so a later cleanup can fold it in.
    assert _new(store) == {"sony"}
    assert _changeable(store) == {"sony", "sonyinteractiveentertainment"}
    done = _apply(store, _change("merge", "Sony Interactive Entertainment", "Sony"))

    assert done["problems"] == []
    assert [_tags(store, tweet_id) for tweet_id in "123"] == [["Sony"], ["Sony"], ["Sony"]]


def test_a_tag_on_one_of_the_owners_posts_never_changes(archive) -> None:
    store = archive.store
    _tag(archive, {"1": ["Cats"], "2": ["Kitties"], "3": ["Felines"]})
    archive.post("4")
    store.set_post_tags("4", ["Cats"])
    # An edit takes a post an agent tagged over, with every tag on it.
    store.set_post_tags("3", ["Felines"])

    assert _new(store) == {"kitties"}
    done = _apply(
        store,
        _change("rename", "Cats", "Cat"),
        _change("drop", "Felines"),
        _change("merge", "Kitties", "Cats"),
    )

    assert done["problems"] == [
        "Change 1: 'Cats' is on a post the owner tagged",
        "Change 2: 'Felines' is on a post the owner tagged",
    ]
    assert [_tags(store, tweet_id) for tweet_id in "1234"] == [
        ["Cats"],
        ["Cats"],
        ["Felines"],
        ["Cats"],
    ]


def test_case_only_and_primary_name_spelling_merges_and_case_renames_work_and_undo(
    archive,
) -> None:
    store = archive.store
    before = {
        "1": ["Foo Bar"],
        "2": ["foo bar"],
        "3": ["Persona 5"],
        "4": ["persona-5"],
        "5": ["iphone"],
    }
    _tag(archive, before)

    # Settling case-only variants by either spelling, settling punctuation by the primary
    # spelling, and renaming a single tag's casing all apply cleanly.
    done = _apply(
        store,
        _change("merge", "Foo Bar", "Foo Bar"),
        _change("merge", "Persona 5", "Persona 5"),
        _change("rename", "iphone", "iPhone"),
    )

    assert done["problems"] == []
    assert (done["merge"], done["rename"], done["drop"]) == (2, 1, 0)
    assert dict(store.agent_tag_spellings()) == {"Foo Bar": 2, "Persona 5": 2, "iPhone": 1}

    cleanup.undo(store, done["id"])
    assert {tweet_id: _tags(store, tweet_id) for tweet_id in before} == before


def test_a_tag_on_many_posts_only_has_its_spelling_settled(archive) -> None:
    store = archive.store
    many = cleanup.AUTO_MAX_POSTS + 1
    _tag(archive, {str(100 + n): ["Persona 5"] for n in range(many)})
    _tag(archive, {str(200 + n): ["persona-5"] for n in range(many)})
    _tag(archive, {str(300 + n): ["Zelda"] for n in range(many)})
    _tag(archive, {str(400 + n): ["Mario"] for n in range(many - 1)})

    table = cleanup.tag_table(store, _vocabulary(store), 1)
    by_tag = {row["tag"]: row for row in table["tags"]}
    assert by_tag["Persona 5"].get("locked") is True
    assert by_tag["Persona 5"].get("spellings_only") is True
    assert by_tag["Zelda"].get("locked") is True and not by_tag["Zelda"].get("spellings_only")

    # Zelda has one spelling and too many posts for anything else.
    assert _new(store) == {"persona5", "mario"}
    done = _apply(
        store,
        _change("merge", "Zelda", "Mario"),
        _change("rename", "Persona 5", "Persona Five"),
        _change("merge", "Persona 5", "Persona 5"),
        _change("rename", "Mario", "Super Mario"),
    )

    assert done["problems"] == [
        "Change 1: 'Zelda' is on 16 posts, above the 15-post limit",
        "Change 2: 'Persona 5' is on 32 posts, above the 15-post limit",
    ]
    assert dict(store.agent_tag_spellings()) == {
        "Persona 5": 2 * many,
        "Super Mario": many - 1,
        "Zelda": many,
    }


def test_a_tag_an_earlier_change_grew_is_held_to_the_limit(archive) -> None:
    store = archive.store
    _tag(archive, {str(100 + n): ["Hyrule"] for n in range(10)})
    _tag(archive, {str(200 + n): ["Zelda"] for n in range(10)})
    _tag(archive, {"1": ["Nintendo"]})

    done = _apply(store, _change("merge", "Hyrule", "Zelda"), _change("merge", "Zelda", "Nintendo"))

    assert done["problems"] == ["Change 2: 'Zelda' is on 20 posts, above the 15-post limit"]
    assert dict(store.agent_tag_spellings()) == {"Zelda": 20, "Nintendo": 1}


# Aliases ---------------------------------------------------------------------------------


def test_a_retired_spelling_saves_as_the_tag_it_became(tagged, archive, tagging) -> None:
    _apply(tagged, _change("merge", "P5", "Persona 5"))
    archive.post("9")

    tagging.save_results(
        [{"post_id": "9", "tags": ["p5"], "description": "Fan art of the game's cast."}], "agent"
    )

    assert _tags(tagged, "9") == ["Persona 5"]


def test_a_later_cleanup_reads_a_retired_name_as_the_tag_it_became(tagged, archive) -> None:
    _apply(tagged, _change("merge", "P5", "Persona 5"))
    _tag(archive, {"9": ["Phantom Thieves Game"]})

    _apply(tagged, _change("rename", "Phantom Thieves Game", "P5"))

    assert _tags(tagged, "9") == ["Persona 5"]
    assert tagged.agent_aliases() == {"p5": "Persona 5", "phantomthievesgame": "Persona 5"}


def test_chained_changes_keep_aliases_on_live_tags(tagged) -> None:
    _apply(
        tagged,
        _change("merge", "P5", "Persona 5"),
        _change("rename", "Persona 5", "Persona Five"),
        _change("rename", "Joker (Persona 5)", "Joker"),
        _change("drop", "Joker"),
    )

    assert tagged.agent_aliases() == {"p5": "Persona Five", "persona5": "Persona Five"}
    assert _vocabulary(tagged).spelling("persona-5") == "Persona Five"
    assert _tags(tagged, "1") == ["Persona Five"]


# Undoing ---------------------------------------------------------------------------------


def test_undoing_a_merge_leaves_the_kept_tag_where_it_already_was(archive) -> None:
    store = archive.store
    _tag(archive, {"1": ["GTA 6"], "2": ["GTA 6", "Trailers", "Grand Theft Auto VI"]})
    done = _apply(store, _change("merge", "GTA 6", "Grand Theft Auto VI"))
    assert _tags(store, "1") == ["Grand Theft Auto VI"]
    assert _tags(store, "2") == ["Trailers", "Grand Theft Auto VI"]

    undone = cleanup.undo(store, done["id"], 1)

    assert (undone["state"], undone["undoable"]) == ("undone", False)
    assert _tags(store, "1") == ["GTA 6"]
    assert _tags(store, "2") == ["GTA 6", "Trailers", "Grand Theft Auto VI"]
    assert store.agent_aliases() == {}
    # The owner has settled it: the same merge can't come back.
    assert "gta6" not in _changeable(store)
    with pytest.raises(cleanup.PlanError, match="'GTA 6' was undone by the owner"):
        _apply(store, _change("merge", "GTA 6", "Grand Theft Auto VI"))
    with pytest.raises(cleanup.PlanError, match="Nothing left to undo"):
        cleanup.undo(store, done["id"], 1)


def test_undoing_a_drop_or_a_spelling_brings_back_each_exact_spelling(archive) -> None:
    store = archive.store
    before = {
        "1": ["Memes", "LOL"],
        "2": ["lol", "Memes"],
        "3": ["L.O.L", "Persona 5"],
        "4": ["persona-5"],
    }
    _tag(archive, before)
    done = _apply(store, _change("drop", "LOL"), _change("merge", "persona-5", "Persona 5"))
    assert [_tags(store, tweet_id) for tweet_id in "1234"] == [
        ["Memes"],
        ["Memes"],
        ["Persona 5"],
        ["Persona 5"],
    ]
    assert store.agent_aliases() == {"persona5": "Persona 5"}

    cleanup.undo(store, done["id"])

    assert {tweet_id: _tags(store, tweet_id) for tweet_id in before} == before
    assert store.agent_aliases() == {}
    # A dropped tag's key would otherwise be new again, and an undone tag is locked.
    assert "lol" not in _new(store)
    assert "lol" not in _changeable(store)


def test_undoing_a_whole_cleanup_reverses_changes_that_build_on_each_other(archive) -> None:
    store = archive.store
    before = {
        "1": ["Alpha", "Other"],
        "2": ["Beta"],
        "3": ["Gamma", "Alpha", "Beta"],
        "4": ["Gamma"],
    }
    _tag(archive, before)
    done = _apply(
        store,
        _change("merge", "Alpha", "Beta"),
        _change("merge", "Beta", "Gamma"),
        _change("rename", "Gamma", "Delta"),
        _change("drop", "Other"),
    )
    assert [_tags(store, tweet_id) for tweet_id in "1234"] == [["Delta"]] * 4

    undone = cleanup.undo(store, done["id"])

    assert undone["state"] == "undone" and all(c["undone"] for c in undone["changes"])
    assert {tweet_id: _tags(store, tweet_id) for tweet_id in before} == before
    assert store.agent_aliases() == {}


def test_undoing_one_change_keeps_what_the_others_did_to_the_same_posts(archive) -> None:
    store = archive.store
    # Two names for one thing on a post, both merged into a third.
    _tag(archive, {"1": ["GTA 6", "GTA VI"], "2": ["Grand Theft Auto VI"]})
    done = _apply(
        store,
        _change("merge", "GTA 6", "Grand Theft Auto VI"),
        _change("merge", "GTA VI", "Grand Theft Auto VI"),
    )

    undone = cleanup.undo(store, done["id"], 1)

    assert (undone["state"], undone["undoable"]) == ("applied", True)
    assert [change["undone"] for change in undone["changes"]] == [True, False]
    assert _tags(store, "1") == ["GTA 6", "Grand Theft Auto VI"]
    assert store.agent_aliases() == {"gtavi": "Grand Theft Auto VI"}

    assert cleanup.undo(store, done["id"])["state"] == "undone"
    assert _tags(store, "1") == ["GTA 6", "GTA VI"]


@pytest.mark.parametrize(
    ("number", "tags", "aliases"),
    [
        # Alpha was never Beta, so Beta becoming Gamma doesn't concern its post.
        (1, {"1": ["Alpha"], "2": ["Gamma"]}, {"beta": "Gamma"}),
        # Alpha is Beta again, and so are the results that still say Alpha.
        (2, {"1": ["Beta"], "2": ["Beta"]}, {"alpha": "Beta"}),
    ],
)
def test_undoing_one_link_of_a_chain(archive, number, tags, aliases) -> None:
    store = archive.store
    _tag(archive, {"1": ["Alpha"], "2": ["Beta"]})
    done = _apply(store, _change("merge", "Alpha", "Beta"), _change("rename", "Beta", "Gamma"))

    cleanup.undo(store, done["id"], number)

    assert {tweet_id: _tags(store, tweet_id) for tweet_id in tags} == tags
    assert store.agent_aliases() == aliases


def test_undoing_changes_one_by_one_restores_the_order_of_the_tags(archive) -> None:
    store = archive.store
    _tag(archive, {"1": ["Beta", "Other", "Gamma"]})
    # The dropped name is free again, and comes back at the end of the post's tags.
    done = _apply(store, _change("drop", "Beta"), _change("rename", "Gamma", "Beta"))
    assert _tags(store, "1") == ["Other", "Beta"]

    cleanup.undo(store, done["id"], 1)
    cleanup.undo(store, done["id"], 2)

    assert _tags(store, "1") == ["Beta", "Other", "Gamma"]


def test_undoing_keeps_later_edits_and_skips_deleted_posts(archive) -> None:
    store = archive.store
    _tag(
        archive,
        {"1": ["GTA 6", "Trailers"], "2": ["GTA 6"], "3": ["GTA 6"], "4": ["Rockstar Games"]},
    )
    done = _apply(store, _change("rename", "GTA 6", "Grand Theft Auto VI"))
    store.add_post_tags("1", ["Rockstar Games"])
    store.set_post_tags("2", ["Grand Theft Auto VI", "Mine"])
    store.conn.execute("DELETE FROM archive WHERE tweet_id = '3'")
    store.conn.execute("DELETE FROM post_tags WHERE tweet_id = '3'")
    store.conn.commit()

    cleanup.undo(store, done["id"])

    assert _tags(store, "1") == ["GTA 6", "Trailers", "Rockstar Games"]
    assert _tags(store, "2") == ["GTA 6", "Mine"]
    assert _tags(store, "3") == []
    # Undoing doesn't hand a post the owner took over back to the agents.
    assert store.agent_tagging_records(["2"]) == {}


def test_undoing_what_is_not_there(tagged) -> None:
    done = _apply(tagged, _change("drop", "Funny"))

    with pytest.raises(LookupError):
        cleanup.undo(tagged, 999)
    with pytest.raises(LookupError, match="no change 2"):
        cleanup.undo(tagged, done["id"], 2)


# What the owner and the agent read -------------------------------------------------------


def test_recent_cleanups_list_what_changed_newest_first(tagged) -> None:
    first = _apply(tagged, _change("merge", "P5", "Persona 5", "one game"), _change("drop", "Nope"))
    _apply(tagged)
    tagged.agent_mark_tags_reviewed(["p5"], 0)
    # A cleanup recorded without its posts' tags can be read but not undone.
    with tagged.transaction():
        tagged.conn.execute(
            "INSERT INTO agent_cleanup_plans (created_at, client, changes, state, outcome) "
            "VALUES (1, 'old', ?, 'applied', ?)",
            (
                '[{"action": "drop", "tag": "A", "into": "", "why": "x"},'
                ' {"action": "drop", "tag": "B", "into": "", "why": "y"}]',
                '["1. skipped by the owner", "2. dropped B"]',
            ),
        )

    old, newest = cleanup.recent_cleanups(tagged)

    assert old["changes"] == [
        {
            "number": 2,
            "action": "drop",
            "tag": "B",
            "into": "",
            "why": "y",
            "posts": None,
            "undone": False,
        }
    ]
    assert old["undoable"] is False
    with pytest.raises(cleanup.PlanError, match="can't be undone"):
        cleanup.undo(tagged, old["id"])
    assert (newest["id"], newest["client"], newest["state"]) == (first["id"], "agent", "applied")
    assert newest["undoable"] is True
    assert newest["changes"] == [
        {
            "number": 1,
            "action": "merge",
            "tag": "P5",
            "into": "Persona 5",
            "why": "one game",
            "posts": 1,
            "undone": False,
        }
    ]
    assert len(cleanup.recent_cleanups(tagged, limit=1)) == 1


def test_the_tag_table_marks_new_tags_and_groups_likely_spellings(tagged) -> None:
    tagged.save_tagging_result(
        "4", tags=["Funny"], description="A cat falls off a shelf", tagger="agent"
    )

    table = cleanup.tag_table(tagged, _vocabulary(tagged), 1)

    # "persona5" shares a loose key with "Persona 5", so they're one entry.
    assert [row["tag"] for row in table["tags"]] == [
        "Funny",
        "Joker (Persona 5)",
        "P5",
        "Persona 5",
    ]
    assert all(row["new"] for row in table["tags"]) and table["eligible_new"] == 4
    assert table["tags"][0]["sample"] == "A cat falls off a shelf"
    assert table["tags"][3]["also"] == ["persona5"]
    assert [[entry["tag"] for entry in group] for group in table["likely_same"]] == [
        ["P5", "Persona 5"]
    ]
    with pytest.raises(cleanup.PlanError, match="1 pages"):
        cleanup.tag_table(tagged, _vocabulary(tagged), 2)


def test_the_tag_table_marks_locked_tags_and_groups_new_variants(archive) -> None:
    store = archive.store
    many = cleanup.AUTO_MAX_POSTS + 1
    _tag(
        archive,
        {
            "1": ["Final Fantasy", "FF"],
            "2": ["Metal Gear", "MG"],
            "3": ["Link (Zelda)", "Mine"],
            **{str(100 + n): ["Established"] for n in range(many)},
        },
    )
    _reviewed(store, "Final Fantasy", "FF", "Metal Gear", "Established")
    archive.post("4")
    store.set_post_tags("4", ["Mine"], description="The owner's own words")

    table = cleanup.tag_table(store, _vocabulary(store), 1)
    by_tag = {row["tag"]: row for row in table["tags"]}

    assert [row["tag"] for row in table["tags"] if row.get("new")] == ["Link (Zelda)", "MG"]
    assert [row["tag"] for row in table["tags"] if row.get("locked")] == ["Established", "Mine"]
    # Reviewed unestablished tags have neither [new] nor [locked]: still editable, no sample.
    assert not by_tag["Metal Gear"].get("new") and not by_tag["Metal Gear"].get("locked")
    assert len(table["tags"]) == 7 and table["eligible_new"] == 2
    assert not any("sample" in row for row in table["tags"] if not row.get("new"))
    # Final Fantasy and FF were judged together before, so aren't repeated when neither is new.
    assert [[entry["tag"] for entry in group] for group in table["likely_same"]] == [
        ["MG", "Metal Gear"]
    ]


def test_likely_same_finds_brackets_acronyms_and_prefix_variants() -> None:
    groups = cleanup.likely_same(
        [
            "Link (Zelda)",
            "Link (Smash)",
            "Final Fantasy",
            "FF",
            "Cats",
            "FFX",
            "Persona 5",
            "Persona 5 Royal",
            "NVIDIA",
            "Nvidia GeForce",
            # A prefix with too many extensions is left out so broad franchises don't spam.
            "Apex",
            *(f"Apex Item {n}" for n in range(cleanup.MAX_PREFIX_EXTENSIONS + 1)),
        ]
    )

    assert groups == [
        ["Link (Zelda)", "Link (Smash)"],
        ["FF", "Final Fantasy"],
        ["Persona 5", "Persona 5 Royal"],
        ["NVIDIA", "Nvidia GeForce"],
    ]


def test_tag_table_surfaces_cooccurring_synonyms_without_character_noise(archive) -> None:
    store = archive.store
    _tag(
        archive,
        {
            "1": ["99% of Gamblers Quit", "Two Miners"],
            "2": ["99% of Gamblers Quit", "Two Miners"],
            "3": ["99% of Gamblers Quit"],
            # Parent + bracketed character and sibling characters from one work must not match.
            "4": ["Persona 5", "Ann (Persona 5)", "Shiho (Persona 5)"],
            "5": ["Persona 5", "Ann (Persona 5)", "Shiho (Persona 5)"],
        },
    )

    table = cleanup.tag_table(store, _vocabulary(store), 1)

    assert [[entry["tag"] for entry in group] for group in table["likely_same"]] == [
        ["99% of Gamblers Quit", "Two Miners"]
    ]
