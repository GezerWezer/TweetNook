"""The passes after tagging: the audit's choice of posts, backfill suggestions and their
answers, and which pass a finished run is pointed to next."""

from __future__ import annotations

from tests.agent_tagging.conftest import DAY, MONDAY
from tweetnook.agent_tagging import backfill, cleanup
from tweetnook.agent_tagging.audit import audit_candidates
from tweetnook.agent_tagging.passes import SAMPLE_MOST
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
    assert store.saved_tags(["1", "2"]) == {
        "1": {"tags": [], "description": "Something"},
        "2": {
            "tags": ["Specific Meme"],
            "description": "A reaction image using a specific meme format from 2023.",
        },
    }
    assert store.agent_tagging_records(["2"])["2"]["sources"] == ["https://example.com/meme"]
    audits = store.conn.execute("SELECT tweet_id, changed FROM agent_audits ORDER BY tweet_id")
    assert [tuple(row) for row in audits] == [("1", 0), ("2", 1)]
    assert tagging.audit_batch(5)["posts"] == []


def test_audit_refuses_keep_combined_with_replacement_fields(archive, tagging) -> None:
    store = archive.store
    archive.post("1")
    _tag(store, "1", ["Cats"], description="Original description.")

    outcome = tagging.save_audits(
        [{"post_id": "1", "keep": True, "tags": [{"tag": "Cats", "why": "shown"}]}],
        "agent",
    )

    assert (outcome["kept"], outcome["saved"]) == (0, 0)
    assert outcome["problems"] == [
        "Post '1': pass either keep: true alone or a replacement result, not both"
    ]
    assert store.saved_tags(["1"])["1"] == {
        "tags": ["Cats"],
        "description": "Original description.",
    }
    assert store.agent_audit_count() == 0


def test_audit_warnings_point_back_to_submit_audit(archive, tagging) -> None:
    store = archive.store
    archive.post("1")
    store.set_post_tags("1", ["Potential Shoe Sale"])
    archive.post("2")
    _tag(store, "2", [], description="Empty.")

    outcome = tagging.save_audits(
        [
            {
                "post_id": "2",
                "tags": [{"tag": "Shoes", "why": "shown"}],
                "description": "A reaction to the potential shoe sale from yesterday.",
            }
        ],
        "agent",
    )

    assert outcome["warnings"] == [
        {
            "post_id": "2",
            "warnings": [
                "the description names existing tags you didn't tag: Potential Shoe Sale. "
                "If they fit, resubmit it with submit_audit with them."
            ],
        }
    ]


def test_the_audit_flags_researched_meme_posts_with_only_work_and_character_tags(archive) -> None:
    store = archive.store
    archive.post("1", photos=1)
    _tag(
        store,
        "1",
        ["Arena", "Wraith (Arena)", "Venator (Arena)"],
        description="Meme redrawing a lifting guy format with Wraith and Venator from Arena.",
        sources=["https://example.com/arena-heroes"],
    )
    # Already carries an independent format tag beside the work and character: no audit needed.
    archive.post("2", photos=1)
    _tag(
        store,
        "2",
        ["Arena", "Wraith (Arena)", "Lifting Guy"],
        description="Meme redrawing the Lifting Guy format with Wraith from Arena.",
        sources=["https://example.com/lifting-guy"],
    )
    # Researched post without a meme/parody/format cue stays skipped.
    archive.post("3", photos=1)
    _tag(
        store,
        "3",
        ["Arena", "Wraith (Arena)"],
        description="Fan art of Wraith from Arena standing on a rooftop.",
        sources=["https://example.com/arena-heroes"],
    )

    assert _flagged(store) == {
        "1": "description names a meme or format, but only works and characters are tagged",
    }


def test_the_audit_flags_bracket_mismatches_and_missing_parent_works(archive) -> None:
    store = archive.store
    # Seed parent tags in the vocabulary.
    archive.post("0")
    store.set_post_tags("0", ["Fortress", "Chronicle"])
    # 1: character bracket (Inklings) mismatches work tag (Inklings 3), even with sources.
    archive.post("1", photos=1)
    _tag(
        store,
        "1",
        ["Inklings 3", "Buddy (Inklings)"],
        description="Fan art of Buddy from Inklings 3.",
        sources=["wiki.example"],
    )
    # 2: colon sub-game missing existing parent tag ("Fortress").
    archive.post("2", photos=1)
    _tag(
        store,
        "2",
        ["Fortress: Side Mode", "Special Bow"],
        description="Gameplay clip of the Special Bow in Fortress: Side Mode.",
        sources=["wiki.example"],
    )
    # 3: numbered entry with a bracketed character tag missing its base series ("Runners").
    archive.post("3", photos=1)
    _tag(
        store,
        "3",
        ["Left 4 Runners 2", "Alex (Left 4 Runners 2)"],
        description="Mod showcase of Alex in Left 4 Runners 2.",
        sources=["wiki.example"],
    )
    # 4 & 5: two colon entries sharing a prefix ("Duty") even before "Duty" exists as a tag.
    archive.post("4", photos=1)
    _tag(store, "4", ["Duty: Modern Ops", "Campaign"], sources=["wiki.example"])
    archive.post("5", photos=1)
    _tag(store, "5", ["Duty: Zombies", "Perk"], sources=["wiki.example"])
    # 6: standalone titles with numbers/colons and lowercase disambiguators stay skipped.
    archive.post("6", photos=1)
    _tag(
        store,
        "6",
        ["Neonpunk 2077", "Formula 1", "For sale: baby shoes, never worn", "Spray (bug spray)"],
        description="Collage of unrelated references.",
        sources=["wiki.example"],
    )
    # 7: already has both parent series and aligned character bracket -> no parent/bracket flag,
    #    but meme cue still catches missing format tag!
    archive.post("7", photos=1)
    _tag(
        store,
        "7",
        ["Chronicle", "Chronicle 5", "Hero (Chronicle 5)"],
        description="Meme redraw featuring Hero from Chronicle 5.",
        sources=["wiki.example"],
    )

    flagged = _flagged(store)
    assert flagged == {
        "1": (
            "character bracket (Inklings) doesn't match specific work tag Inklings 3 — if the "
            "post shows Inklings 3's version, use (Inklings 3) (and add Inklings only if it's "
            "the parent series, not a publisher)"
        ),
        "2": "entry tag 'Fortress: Side Mode' is missing its parent series/work tag 'Fortress'",
        "3": (
            "entry tag 'Left 4 Runners 2' is missing its parent series/work tag 'Left 4 Runners'"
        ),
        "4": "entry tag 'Duty: Modern Ops' is missing its parent series/work tag 'Duty'",
        "5": "entry tag 'Duty: Zombies' is missing its parent series/work tag 'Duty'",
        "7": "description names a meme or format, but only works and characters are tagged",
    }


def test_backfill_suggests_existing_parent_works(archive) -> None:
    store = archive.store
    archive.post("1")
    _tag(store, "1", ["Fortress", "Chronicle"])
    archive.post("2", text="loving this mode")
    _tag(store, "2", ["Fortress: Side Mode"])
    archive.post("3", text="best sequel")
    _tag(store, "3", ["Chronicle 5"])
    archive.post("4", text="already has both")
    _tag(store, "4", ["Chronicle", "Chronicle 5"])

    posts, _cursor = backfill.backfill_page(store, Vocabulary.load(store))

    assert {post["post_id"]: post["names"] for post in posts} == {
        "2": ["Fortress"],
        "3": ["Chronicle"],
    }


def test_backfill_suggests_tags_a_posts_words_name(archive) -> None:
    store = archive.store
    archive.post("1", ts=MONDAY)
    _tag(
        store,
        "1",
        [
            "Potential Shoe Sale",
            "Doorman (Severance)",
            "Glimmerstone Festival",
            "Gamblers Quit Before They Hit Jackpot",
        ],
    )
    archive.post("2", ts=MONDAY + 2 * DAY)
    _tag(store, "2", ["Glimmerstone Festival"])
    archive.post("3", ts=MONDAY + DAY, text="Is the potential shoe sale real?")
    _tag(store, "3", ["Shoes"])
    archive.post("4", ts=MONDAY + DAY, text="that shoe would be on sale soon")
    _tag(store, "4", ["Shoes"])
    archive.post("5", ts=MONDAY + DAY)
    _tag(store, "5", ["Severance"], description="Doorman waves at the camera")
    # One word of a two-word tag isn't enough, even on posts saved days apart.
    archive.post("6", ts=MONDAY + 3 * DAY, text="glimmerstone again!")
    _tag(store, "6", ["Music"])
    # Stray common words ("before", "they", "hit", "quit") don't match a long tag.
    archive.post("7", ts=MONDAY + DAY, text="They hit the button before we quit.")
    _tag(store, "7", ["Gaming"])
    # Matching only one distinctive word of a long tag isn't enough either.
    archive.post("8", ts=MONDAY + DAY, text="Gamblers wait in line at the lobby.")
    _tag(store, "8", ["Gaming"])
    # The owner's posts and posts already carrying a name get no suggestion.
    archive.post("9", ts=MONDAY, text="Is the potential shoe sale real?")
    store.set_post_tags("9", ["Shoes"])

    posts, cursor = backfill.backfill_page(store, Vocabulary.load(store))

    assert {post["post_id"]: post["names"] for post in posts} == {
        "3": ["Potential Shoe Sale"],
        "4": ["Potential Shoe Sale"],
        "5": ["Doorman (Severance)"],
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
            {"post_id": "2", "tags": ["potential shoe sale"]},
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


def test_backfill_takes_a_multi_word_tag_from_one_caption_not_across_a_transcript(archive) -> None:
    from tweetnook.core.captions import Track

    archive.post("1", text="my weekend", video="still")
    archive.store.set_post_tags("1", ["Vlog"])
    archive.store.set_post_tags("99", ["Red Kite", "Street Food", "Shoe Sale", "Winter Market"])
    lines = [
        "we ate a red apple on the train",
        "my kite broke last year",
        "that street in the old town",
        "had some cold food",
        "a sale on that shoe",
        "then the winter",
        "market opened",
    ]
    cues = [
        {"start_ms": at * 60_000, "end_ms": at * 60_000 + 3000, "text": line}
        for at, line in enumerate(lines)
    ]
    archive.store.save_captions("1", "v", "saved", [Track("en", True, cues)])

    vocabulary = Vocabulary.load(archive.store)

    # Said within one caption, or word for word across two; never from words minutes apart.
    assert backfill.suggestions_for(archive.store, vocabulary, ["1"]) == {
        "1": ["Winter Market", "Shoe Sale"]
    }


def test_backfill_pages_continue_from_the_string_cursor(archive) -> None:
    store = archive.store
    archive.post("1")
    _tag(store, "1", ["Potential Shoe Sale"])
    # 19-digit Snowflake IDs stay exact strings so JSON numbers can't round them.
    ids = ("2117197856243106041", "2117197856243106047", "2117197856243106049")
    for tweet_id in ids:
        archive.post(tweet_id, text="the potential shoe sale")
        _tag(store, tweet_id, [])

    first, cursor = backfill.backfill_page(store, Vocabulary.load(store), limit=2)
    second, end = backfill.backfill_page(store, Vocabulary.load(store), after=cursor, limit=2)

    assert cursor == "2117197856243106047"
    assert [post["post_id"] for post in first] == list(ids[:2])
    assert [post["post_id"] for post in second] == [ids[2]]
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

    # The owner's tags are new to a cleanup too, but not its to change.
    for number in range(cleanup.SUGGEST_AFTER_NEW_TAGS):
        tweet_id = str(100 + number)
        archive.post(tweet_id)
        store.set_post_tags(tweet_id, [f"Mine {number}"])
    assert _next_pass(tagging) is None

    _enough_new_tags(archive)
    assert _next_pass(tagging) == {
        "pass": "cleanup",
        "new_tags": cleanup.SUGGEST_AFTER_NEW_TAGS + 2,
    }


def _enough_new_tags(archive) -> None:
    """Tags for a cleanup to look at, on posts already audited."""
    for number in range(cleanup.SUGGEST_AFTER_NEW_TAGS):
        tweet_id = str(5000 + number)
        archive.post(tweet_id)
        _tag(archive.store, tweet_id, [f"Topic {number}"])
        archive.store.agent_mark_audited(tweet_id, changed=False)


def test_a_warning_holds_back_the_next_pass_until_it_is_dealt_with(archive, tagging) -> None:
    archive.post("1")
    archive.post("2")
    _tag(archive.store, "2", [])
    result = {"post_id": "1", "tags": ["Cats"], "description": "A cat."}

    outcome = tagging.save_results([result], "agent")
    assert outcome["warnings"] and outcome["left"] == 0
    assert "next_pass" not in outcome

    described = {**result, "description": "A cat asleep on a warm laptop keyboard."}
    outcome = tagging.save_results([described], "agent")
    assert outcome["warnings"] == []
    assert outcome["next_pass"] == {"pass": "audit", "posts": 1}


def test_the_last_audit_answer_carries_the_next_pass(archive, tagging) -> None:
    store = archive.store
    for tweet_id in ("1", "2"):
        archive.post(tweet_id, text="big orange cats")
        _tag(store, tweet_id, [])
    archive.post("3")
    _tag(store, "3", ["Big Orange Cats"])

    outcome = tagging.save_audits([{"post_id": "1", "keep": True}], "agent")
    assert outcome["left"] == 1 and "next_pass" not in outcome

    rewrite = {"post_id": "2", "tags": ["Dogs"], "description": "Dogs."}
    outcome = tagging.save_audits([rewrite], "agent")
    assert outcome["warnings"] and outcome["left"] == 0
    assert "next_pass" not in outcome

    rewrite["description"] = "Two dogs wait by the door for their walk."
    outcome = tagging.save_audits([rewrite], "agent")
    assert outcome["left"] == 0 and outcome["next_pass"] == {"pass": "backfill"}


def test_a_cleanup_runs_before_backfill_which_then_offers_the_kept_name(archive, tagging) -> None:
    store = archive.store
    _enough_new_tags(archive)
    archive.post("1")
    _tag(store, "1", ["Big Orange Kitties"])
    archive.post("2", text="big orange cats")
    _tag(store, "2", [])

    audited = tagging.save_audits([{"post_id": "2", "keep": True}], "agent")
    assert audited["next_pass"] == {
        "pass": "cleanup",
        "new_tags": cleanup.SUGGEST_AFTER_NEW_TAGS + 1,
    }

    rename = {"action": "rename", "tag": "Big Orange Kitties", "into": "Big Orange Cats"}
    cleaned = tagging.apply_cleanup([rename], "agent")
    assert cleaned["next_pass"] == {"pass": "backfill"}
    [post], _cursor = backfill.backfill_page(store, tagging.vocabulary)
    assert (post["post_id"], post["names"]) == ("2", ["Big Orange Cats"])

    assert tagging.add_tags([{"post_id": "2", "tags": ["Big Orange Cats"]}])["next_pass"] is None


def test_an_unfinished_backfill_names_no_other_pass(archive, tagging) -> None:
    store = archive.store
    archive.post("1")
    _tag(store, "1", ["Big Orange Cats"])
    for tweet_id in ("2", "3"):
        archive.post(tweet_id, text="big orange cats")
        _tag(store, tweet_id, [])

    # Post 3's suggestion is still open, so backfill isn't over.
    assert "next_pass" not in tagging.add_tags([{"post_id": "2", "tags": []}])

    refused = tagging.add_tags([{"post_id": "3", "tags": ["Not A Tag"]}])
    assert refused["problems"] and "next_pass" not in refused

    done = tagging.add_tags([{"post_id": "3", "tags": ["Big Orange Cats"]}])
    assert done["next_pass"] is None


def test_a_samples_passes_end_in_the_owners_review(archive, tagging) -> None:
    store = archive.store
    for number in range(40):
        archive.post(str(100 + number))
    archive.post("1", text="big orange cats")
    _tag(store, "1", [])
    archive.post("2")
    _tag(store, "2", ["Big Orange Cats"])
    assert tagging.sample()["next_pass"] == {"pass": "audit", "posts": 1, "sample": True}

    audited = tagging.save_audits([{"post_id": "1", "keep": True}], "agent")
    assert audited["next_pass"] == {"pass": "cleanup", "new_tags": 1, "sample": True}
    assert tagging.apply_cleanup([], "agent")["next_pass"] == {"pass": "backfill"}
    answered = tagging.add_tags([{"post_id": "1", "tags": ["Big Orange Cats"]}])
    assert answered["next_pass"] == {"pass": "review"}
    assert tagging.sample()["next_pass"] is None

    # Once the rest is under way, a cleanup waits for enough new tags again.
    for number in range(SAMPLE_MOST):
        _tag(store, str(100 + number), ["Dogs"])
        store.agent_mark_audited(str(100 + number), changed=False)
    archive.post("200")
    assert Vocabulary.load(store).tags[0] == ("Dogs", SAMPLE_MOST)
    assert tagging.apply_cleanup([], "agent")["next_pass"] is None


def test_an_archive_barely_larger_than_a_sample_can_be_finished(archive, tagging) -> None:
    """All of it is tagged before the run is past the size of a sample."""
    for number in range(35):
        archive.post(str(100 + number))
        _tag(archive.store, str(100 + number), ["Dogs"])
        archive.store.agent_mark_audited(str(100 + number), changed=False)

    status = tagging.status()

    assert (status["left"], status["next_pass"]) == (0, None)


def _next_pass(tagging):
    tagging._vocabulary = None
    return tagging.status()["next_pass"]
