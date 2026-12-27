"""Which posts a tag batch hands out, in what order, and how parallel workers share weeks."""

from __future__ import annotations

from tests.agent_tagging.conftest import DAY, MONDAY, WEEK


def _ids(batch) -> list[str]:
    return [post["id"] for post in batch["posts"]]


def _result(tweet_id: str) -> dict:
    return {
        "post_id": tweet_id,
        "tags": [{"tag": "Topic", "why": "shown"}],
        "description": f"Post {tweet_id} shows a topic worth finding again.",
    }


def test_newest_week_first_and_oldest_first_inside_a_week(archive, tagging) -> None:
    archive.post("101", ts=MONDAY + DAY)
    archive.post("102", ts=MONDAY + 2 * DAY)
    archive.post("201", ts=MONDAY + WEEK + 3 * DAY)
    archive.post("202", ts=MONDAY + WEEK + DAY)
    archive.post("900", ts=None)

    assert _ids(tagging.tag_batch(5)) == ["202", "201", "101", "102", "900"]


def test_an_untagged_quoted_post_comes_just_before_its_quoter(archive, tagging) -> None:
    archive.post("10", ts=MONDAY - 30 * DAY, saved=False)
    archive.post("20", ts=MONDAY, quotes="10")
    archive.post("30", ts=MONDAY - 40 * DAY, saved=False)
    archive.post("40", ts=MONDAY + DAY, quotes="30")
    archive.store.set_post_tags("30", ["Already"])

    # The pair isn't split, so a batch can run one past its count rather than separate them.
    assert _ids(tagging.tag_batch(1)) == ["10", "20"]
    assert _ids(tagging.tag_batch(5)) == ["40"]


def test_a_quoted_post_whose_content_was_never_captured_is_not_handed_out(archive, tagging) -> None:
    archive.post("10", ts=MONDAY - DAY, saved=False, state="pending", text="")
    archive.post("20", ts=MONDAY, quotes="10")

    assert _ids(tagging.tag_batch(5)) == ["20"]


def test_looked_at_and_unavailable_posts_are_left_out(archive, tagging) -> None:
    archive.post("1", ts=MONDAY + 1)
    archive.post("2", ts=MONDAY + 2)
    archive.post("3", ts=MONDAY + 3, state="terminal_unavailable", text="")
    archive.post("4", ts=MONDAY + 4, state="terminal_unavailable", text="Still saved")
    archive.post("5", ts=MONDAY + 5, state="pending")
    archive.post("6", ts=MONDAY + 6)
    archive.store.save_tagging_result("2", tags=[], description="", tagger="agent")
    archive.store.set_post_tags("6", [], description="Only a description")

    assert _ids(tagging.tag_batch(5)) == ["1", "4", "6"]
    assert tagging.status()["left"] == 3


def test_a_post_whose_only_text_is_xs_notice_is_left_out(archive, tagging) -> None:
    gone = {"state": "terminal_unavailable"}
    suspended = "This Post is from a suspended account. {learnmore}"
    protected = (
        "You\u2019re unable to view this Post because this account owner limits who can view "
        "their Posts"
    )
    archive.post("1", ts=MONDAY + 1, text=suspended, **gone)
    archive.post("2", ts=MONDAY + 2, text=protected, **gone)
    # Its picture was saved before it went.
    archive.post("3", ts=MONDAY + 3, text=suspended, photos=1, **gone)
    archive.post("4", ts=MONDAY + 4, text="This Post is my favourite", **gone)
    archive.post("10", ts=MONDAY - DAY, saved=False, text=suspended, **gone)
    archive.post("20", ts=MONDAY + 5, quotes="10")

    assert tagging.status()["left"] == 3
    assert _ids(tagging.tag_batch(5)) == ["3", "4", "20"]
    assert _ids(tagging.tag_batch(5, "random")) == []


def test_parallel_workers_take_different_weeks_until_a_batch_comes_back(archive, tagging) -> None:
    for offset, tweet_id in enumerate(["21", "22", "23"]):
        archive.post(tweet_id, ts=MONDAY + WEEK + offset)
    archive.post("11", ts=MONDAY + 1)
    archive.post("12", ts=MONDAY + 2)
    archive.post("1", ts=MONDAY - WEEK)

    first = _ids(tagging.tag_batch(2))
    second = _ids(tagging.tag_batch(2))
    assert (first, second) == (["21", "22"], ["11", "12"])

    # A worker that submits part of its batch has moved on: the post it left out stays
    # claimed, but its week is free for the next worker, ahead of the older week still untouched.
    tagging.save_results([_result("21")], "worker")
    assert _ids(tagging.tag_batch(1)) == ["23"]
    assert _ids(tagging.tag_batch(2)) == ["1"]
    # Every post left is claimed now, so nothing is left to hand out.
    assert tagging.tag_batch(2)["posts"] == []


def test_when_every_week_is_busy_a_batch_shares_one(archive, tagging) -> None:
    for offset, tweet_id in enumerate(["1", "2", "3", "4"]):
        archive.post(tweet_id, ts=MONDAY + offset)

    assert _ids(tagging.tag_batch(2)) == ["1", "2"]
    assert _ids(tagging.tag_batch(2)) == ["3", "4"]


def test_an_empty_batch_says_whether_others_hold_the_rest(archive, tagging) -> None:
    archive.post("1")
    tagging.tag_batch(5)

    batch = tagging.tag_batch(5)

    assert batch["posts"] == [] and batch["left"] == 1 and batch["claimed"] == 1
    assert "next_pass" not in batch


def test_expired_claims_are_handed_out_again(archive, tagging) -> None:
    archive.post("1")
    tagging.tag_batch(5)
    still_claimed = tagging.tag_batch(5)
    assert still_claimed["posts"] == [] and still_claimed["claim_minutes"] == 10
    with archive.store.transaction():
        archive.store.conn.execute("UPDATE agent_claims SET claimed_at = claimed_at - 601")

    assert _ids(tagging.tag_batch(5)) == ["1"]


def test_a_random_batch_samples_the_whole_archive(archive, tagging) -> None:
    for week in range(60):
        archive.post(str(100 + week), ts=MONDAY - week * WEEK)
    claimed = _ids(tagging.tag_batch(5))
    assert claimed == ["100", "101", "102", "103", "104"]

    sampled = [tweet_id for _ in range(4) for tweet_id in _ids(tagging.tag_batch(5, "random"))]

    assert len(set(sampled)) == 20 and not set(sampled) & set(claimed)
    # Twenty posts of the 55 left: the odds of drawing exactly the newest are about 1 in 10^15.
    assert set(sampled) != {str(100 + week) for week in range(5, 25)}


def test_a_random_batch_keeps_a_quoted_post_before_its_quoter(archive, tagging) -> None:
    for number in range(1, 6):
        archive.post(str(10 + number), ts=MONDAY - number * WEEK, saved=False)
        archive.post(str(20 + number), ts=MONDAY + number * WEEK, quotes=str(10 + number))

    first = _ids(tagging.tag_batch(4, "random"))
    second = _ids(tagging.tag_batch(5, "random"))

    # Pairs aren't split, so the batch of five ends one short.
    assert len(first) == len(second) == 4
    for batch in (first, second):
        assert [int(quoted) + 10 for quoted in batch[::2]] == [
            int(quoter) for quoter in batch[1::2]
        ]
    assert not set(first) & set(second)


def test_a_random_batch_names_no_nearby_tags(archive, tagging) -> None:
    # Enough tags in wider use that this week's isn't among the common ones.
    for tweet_id in ("90", "91"):
        archive.post(tweet_id, ts=MONDAY - 300 * DAY)
        for first in range(0, 30, 10):
            archive.store.add_post_tags(tweet_id, [f"Topic {first + n}" for n in range(10)])
    archive.post("92", ts=MONDAY)
    archive.store.set_post_tags("92", ["This Week"])
    archive.post("1", ts=MONDAY)
    archive.post("2", ts=MONDAY)

    assert tagging.tag_batch(1)["nearby_tags"] == [{"tag": "This Week", "count": 1}]
    assert tagging.tag_batch(1, "random")["nearby_tags"] == []


def test_only_a_large_untouched_archive_asks_for_a_sample_first(archive, tagging) -> None:
    for number in range(30):
        archive.post(str(100 + number))
    assert tagging.status()["sample_first"] is False

    archive.post("200")
    assert tagging.status()["sample_first"] is True

    archive.post("201")
    tagging.save_results([_result("200")], "agent")
    assert tagging.status()["left"] == 31
    assert tagging.status()["sample_first"] is False
