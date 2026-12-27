"""Saving an agent's results: spellings matched to existing tags, checks that report what a
result misses, and what a post looks like to the agent."""

from __future__ import annotations

import pytest

from tests.agent_tagging.conftest import MONDAY
from tweetnook.agent_tagging.posts import PostReader
from tweetnook.agent_tagging.vocabulary import Vocabulary


def _post(post_id: str, tags: list, description: str, **extra) -> dict:
    return {"post_id": post_id, "tags": tags, "description": description, **extra}


def _saved(store, tweet_id: str):
    return store.saved_tags([tweet_id]).get(tweet_id)


def test_tags_take_existing_spellings_and_lose_redundant_brackets(archive, tagging) -> None:
    for tweet_id in ("1", "2", "3"):
        archive.post(tweet_id)
    archive.store.set_post_tags("1", ["Persona 5", "Doorman (Severance)"])

    outcome = tagging.save_results(
        [
            _post(
                "2",
                [
                    {"tag": "persona-5", "why": "the game's logo"},
                    "The Doorman (Severance)",
                    "Distracted Boyfriend (Meme)",
                    "Kirby (Kirby)",
                ],
                "A fan comic of a game's characters at a party.",
            )
        ],
        "claude-code 2.1",
    )

    assert outcome["saved"] == 1 and outcome["problems"] == []
    assert _saved(archive.store, "2")["tags"] == [
        "Persona 5",
        "Doorman (Severance)",
        "Distracted Boyfriend",
        "Kirby",
    ]
    record = archive.store.agent_tagging_records(["2"])["2"]
    assert (record["tagger"], record["state"]) == ("claude-code 2.1", "done")


def test_one_bad_result_is_reported_and_the_rest_are_saved(archive, tagging) -> None:
    archive.post("1")

    outcome = tagging.save_results(
        [
            _post("1", ["Cats"], "A cat sits in a box far too small for it."),
            _post("999", ["Dogs"], "A post that isn't in the archive at all."),
            {"tags": ["No id"]},
            _post("1", "not a list", "x"),
            _post("1", ['{tag: "Cats", why: "shown"}'], "A cat sits in a box."),
        ],
        "agent",
    )

    assert outcome["saved"] == 1
    assert outcome["problems"] == [
        "a post has no post_id",
        "tags must be a list of {tag, why}",
        "tags must be {tag, why} objects, not serialized strings",
        "unknown post_id '999'",
    ]
    # Only the valid result of post 1 was written, and all of it.
    assert _saved(archive.store, "1") == {
        "tags": ["Cats"],
        "description": "A cat sits in a box far too small for it.",
    }
    assert _saved(archive.store, "999") is None
    assert list(archive.store.agent_tagging_records(["1", "999"])) == ["1"]


def test_warnings_name_what_a_result_misses(archive, tagging) -> None:
    for tweet_id in ("1", "2", "3", "4"):
        archive.post(tweet_id)
    archive.store.set_post_tags("1", ["Potential Shoe Sale", "Quoted Topic Here"])
    archive.post("5", quotes="1")

    outcome = tagging.save_results(
        [
            _post("2", ["Shoes"], "Short."),
            _post(
                "3",
                ["Shoes"],
                "A reaction to the potential shoe sale using the 'Big Feelings' meme.",
            ),
            _post(
                "4",
                ["Shoes"],
                "A reaction to the potential shoe sale using the 'Big Feelings' meme.",
                unsure=["Maybe a store"],
            ),
            _post(
                "5",
                ["Reaction"],
                "Quotes a post about the quoted topic here with a laughing reply.",
            ),
        ],
        "agent",
    )

    found = {note["post_id"]: note["warnings"] for note in outcome["warnings"]}
    assert found["2"] == [
        "the description is too short: say in one sentence what the post is about and why "
        "it was posted."
    ]
    assert found["3"] == [
        "the description names existing tags you didn't tag: Potential Shoe Sale. If they "
        "fit, submit it again with them.",
        "the description names a meme, format or emote you didn't tag (Big Feelings). If "
        "it's an established name people would search for (skip a post's own caption or "
        "reaction text), submit it again with it.",
    ]
    assert found["4"][0] == (
        "the description is the same as post 3's; describe each post on its own."
    )
    assert found["4"][-1].startswith("unsure lists guesses but no sources")
    # The quoted post's tags belong to it, so naming them in a quote's description is fine.
    assert "5" not in found
    # Warnings don't hold a result back: each is saved, and submitting again replaces it.
    assert outcome["saved"] == 4


def test_cue_warnings_ignore_covered_work_phrases_and_quoted_captions() -> None:
    from tweetnook.agent_tagging.results import untagged_cue_names

    # Genuine untagged formats and shortcodes still trigger.
    assert untagged_cue_names(
        "Fan art in the Distracted Boyfriend format with :party_parrot:.", ["Arena"]
    ) == ["Distracted Boyfriend", "party_parrot"]
    assert untagged_cue_names('Parody of the "paws at you" meme.', ["Arena"]) == ["paws at you"]

    # Phrases built from an already-tagged work name + sentence starters or filler are ignored.
    for description, covered in [
        ("Two Arena meme images joking about teammates.", ["Arena"]),
        ("Requests a Arena meme redrawing a hero.", ["Arena"]),
        ("An edited Arena HUD meme showing chat messages.", ["Arena"]),
        ("Animated VideoApp format comparing two characters.", ["VideoApp"]),
        # Single lowercase words, multi-sentence quotes, and shouted 3+ word captions are skipped.
        ('Recreates the quoted "twin" meme from the film.', ["Arena"]),
        ('Shares the "OUT OF MY WAY" meme over a game clip.', ["Arena"]),
        ('A reaction using the "It\'s old. But it still bark!!" meme.', ["Arena"]),
    ]:
        assert untagged_cue_names(description, covered) == [], description


def test_a_tagger_never_replaces_the_owners_description(archive, tagging) -> None:
    archive.post("1")
    archive.store.set_post_tags("1", [], description="My own note")

    tagging.save_results([_post("1", ["Cats"], "A cat on a windowsill in the sun.")], "agent")

    assert _saved(archive.store, "1") == {"tags": ["Cats"], "description": "My own note"}


def test_an_owner_edit_takes_the_post_over_from_the_tagger(archive, tagging) -> None:
    archive.post("1")
    tagging.save_results([_post("1", ["Cats"], "A cat on a windowsill in the sun.")], "agent")

    archive.store.set_post_tags("1", ["Cats", "Windows"])

    assert archive.store.agent_tagging_records(["1"]) == {}
    assert tagging.status()["tagged"] == 0


def test_a_post_reads_as_text_numbered_media_its_quote_and_hints(archive, tagging) -> None:
    archive.post("10", ts=MONDAY - 3, text="The original announcement", photos=1, saved=False)
    archive.post(
        "11",
        ts=MONDAY,
        text="Big news about Potential Shoe Sale https://t.co/abc12",
        photos=2,
        video="still",
        quotes="10",
    )
    archive.store.set_post_tags("99", ["Potential Shoe Sale"])

    [quoted, post] = tagging.tag_batch(5)["posts"]

    assert quoted["id"] == "10" and quoted["quoted"] is None
    assert post["kind"] == "quote"
    assert post["text"] == "Big news about Potential Shoe Sale"
    assert post["author"] == "Ann (@ann)"
    assert post["date"] == "2023-11-20"
    assert [(item["number"], item["type"], item["file"]) for item in post["media"]] == [
        (1, "photo", True),
        (2, "photo", True),
        (3, "video", False),
    ]
    assert post["media"][2]["still"] is True and post["media"][2]["seconds"] == 4
    # Shown earlier in the batch, so only summed up.
    assert post["quoted"]["shown_above"] is True and post["quoted"]["media"] == []
    assert post["hints"]["named"] == ["Potential Shoe Sale"]


def test_a_tagged_quote_is_summed_up_by_its_result(archive, tagging) -> None:
    archive.post("10", ts=MONDAY - 3, photos=1, saved=False)
    archive.store.set_post_tags("10", ["Original"], description="The original post")
    archive.post("11", ts=MONDAY, quotes="10")

    [post] = tagging.tag_batch(5)["posts"]

    assert post["quoted"]["tagged"] == {"tags": ["Original"], "description": "The original post"}
    assert post["quoted"]["media"] == []


@pytest.mark.parametrize(
    ("media", "read", "sent"),
    [
        # One to four photos an agent reads for itself at 768 pixels.
        ({"photos": 1, "photo_size": (1600, 1200)}, "p1", False),
        ({"photos": 4}, "p4", False),
        # A chat log this narrow still fits, being short.
        ({"photos": 1, "photo_size": (300, 1000)}, "p1", False),
        ({"photos": 1, "photo_size": (1200, 1601)}, "p1", True),
        ({"photos": 1, "photo_size": (440, 1100)}, "p1", True),
        ({"photos": 1, "photo_size": (441, 1100)}, "p1", False),
        # Five photos share a contact sheet, each half the size.
        ({"photos": 5}, "p1", True),
        ({"video": "file"}, "v", True),
        ({"photos": 1, "video": "still"}, "p1", True),
        # A link card's image isn't sent at all, though it would show its text.
        ({"link_card": True}, "card", True),
    ],
)
def test_ocr_text_comes_only_where_the_images_may_not_show_it(
    archive, tagging, media, read, sent
) -> None:
    archive.post("1", **media)
    archive.ocr("1", read, "Potential  Shoe Sale")
    archive.store.set_post_tags("99", ["Potential Shoe Sale"])

    [post] = tagging.tag_batch(5)["posts"]

    assert "card" not in [item["media_key"] for item in post["media"]]
    assert post["image_text"] == ("Potential Shoe Sale" if sent else "")
    # The server reads it either way, to name the tags it mentions.
    assert post["hints"]["named"] == ["Potential Shoe Sale"]


def test_speech_and_alt_text_reach_the_agent_with_a_readable_photo(archive, tagging):
    from tweetnook.core.captions import Track

    archive.post("1", photos=1, video="still")
    with archive.store.transaction():
        archive.store.conn.execute("UPDATE archive SET alt_text='Red kite' WHERE media_key='p1'")
    archive.store.save_captions(
        "1",
        "v",
        "saved",
        [Track("en", True, [{"start_ms": 0, "end_ms": 1000, "text": "Blue sky " * 200}])],
    )
    archive.store.set_post_tags("99", ["Red kite", "Blue sky"])
    [post] = tagging.tag_batch(5)["posts"]
    assert post["media"][0]["alt_text"] == "Red kite"
    assert len(post["captions"]) == 1200
    assert post["captions"].startswith("Blue sky")
    assert set(post["hints"]["named"]) == {"Red kite", "Blue sky"}


@pytest.mark.parametrize("tagged", [False, True])
def test_a_quotes_media_text_hints_only_while_it_needs_tagging(archive, tagged) -> None:
    from tweetnook.core.captions import Track

    archive.post("10", ts=MONDAY - 3, video="still", saved=False)
    cue = {"start_ms": 0, "end_ms": 1000, "text": "Blue sky"}
    archive.store.save_captions("10", "v", "saved", [Track("en", True, [cue])])
    with archive.store.transaction():
        archive.store.conn.execute("UPDATE archive SET alt_text='Red kite' WHERE media_key='v'")
    archive.store.set_post_tags("99", ["Red kite", "Blue sky"])
    if tagged:
        archive.store.set_post_tags("10", ["Original"])
    archive.post("11", ts=MONDAY, quotes="10")

    # The quoting post alone, so the quote isn't shown above it.
    [post] = PostReader(archive.store, archive.paths, Vocabulary.load(archive.store)).views(["11"])

    assert post["quoted"]["shown_above"] is False
    assert set(post["hints"]["named"]) == (set() if tagged else {"Red kite", "Blue sky"})
    assert post["quoted"]["captions"] == ("" if tagged else "Blue sky")
    assert len(post["quoted"]["media"]) == (0 if tagged else 1)


def test_a_photo_whose_file_is_gone_comes_with_its_ocr_text(archive, tagging) -> None:
    archive.post("1", photos=2)
    archive.ocr("1", "p1", "Closing down sale")
    (archive.paths.media_dir / "1-p2.png").unlink()

    [post] = tagging.tag_batch(5)["posts"]

    assert post["image_text"] == "Closing down sale"


def test_a_batch_carries_the_archives_common_and_nearby_tags(archive, tagging) -> None:
    archive.post("1", ts=MONDAY - 30 * 86400)
    archive.post("2", ts=MONDAY - 86400)
    archive.post("3", ts=MONDAY)
    archive.store.set_post_tags("1", ["Old Story"])
    archive.store.set_post_tags("2", ["Fresh Story"])

    batch = tagging.tag_batch(5)

    assert {tag["tag"] for tag in batch["common_tags"]} == {"Old Story", "Fresh Story"}
    # Common tags aren't repeated as nearby ones.
    assert batch["nearby_tags"] == []


def test_warnings_flag_bracket_mismatches_and_missing_parent_works(archive, tagging) -> None:
    archive.post("1")
    archive.store.set_post_tags("1", ["Fortress"])
    archive.post("2")
    archive.post("3")

    outcome = tagging.save_results(
        [
            _post(
                "2",
                ["Inklings 3", "Buddy (Inklings)"],
                "Fan art of Buddy standing beside a locker in Inklings 3.",
            ),
            _post(
                "3",
                ["Fortress: Side Mode"],
                "Gameplay clip of a bow build in Fortress: Side Mode.",
            ),
        ],
        "agent",
    )

    found = {note["post_id"]: note["warnings"] for note in outcome["warnings"]}
    assert any("character bracket (Inklings)" in msg for msg in found["2"])
    assert any("missing its parent series/work tag 'Inklings'" in msg for msg in found["2"])
    assert any("missing its parent series/work tag 'Fortress'" in msg for msg in found["3"])
