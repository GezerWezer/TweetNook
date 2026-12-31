"""Loading more of a post's replies from FxTwitter for a reader."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from typing import Any

import httpx
import pytest

from tests.conftest import make_tweet_result
from tests.storage.test_field_ownership import mark_not_found, persist_like_page, timeline_tweet
from tests.test_fxtwitter import fx_status
from tweetnook.config import AppConfig
from tweetnook.storage import open_archive_store
from tweetnook.storage.details import FxRepliesProgress
from tweetnook.web.conversation import conversation_payload
from tweetnook.web.more_replies import load_more_replies, offers_more_replies


@pytest.fixture
def store(paths):
    opened = open_archive_store(paths, create=True)
    yield opened
    opened.close()


def _save_post(store: Any, *, replies: int = 500, tweet_id: str = "100") -> None:
    raw = make_tweet_result(tweet_id, "the post", conversation_id="90")
    raw["legacy"]["reply_count"] = replies
    persist_like_page(store, raw)


def _fx_reply(tweet_id: int, text: str = "a reply", *, to: str = "100", likes: int = 0) -> dict:
    status = fx_status(str(tweet_id), text, author_id=str(tweet_id), screen_name=f"u{tweet_id}")
    return {**status, "likes": likes, "replying_to": {"screen_name": "alice", "status": to}}


def _page(
    ids: range | list[int], following: str | None, *, count: int = 500, **kwargs: Any
) -> dict:
    return {
        "code": 200,
        "status": {**fx_status("100"), "replies": count},
        "replies": [_fx_reply(tweet_id, **kwargs) for tweet_id in ids],
        "cursor": {"bottom": following} if following else None,
    }


class Fx:
    """FxTwitter's pages of one conversation, by the cursor that asks for each."""

    def __init__(self, pages: dict[str | None, Any]) -> None:
        self.pages = pages
        self.asked: list[str | None] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/2/conversation/100"
        cursor = request.url.params.get("cursor")
        self.asked.append(cursor)
        page = self.pages[cursor]
        return page if isinstance(page, httpx.Response) else httpx.Response(200, json=page)


async def _no_sleep(_seconds: float) -> None:
    return None


def _load(store: Any, fx: Callable[[httpx.Request], httpx.Response]) -> dict[str, Any]:
    return asyncio.run(
        load_more_replies(
            store, AppConfig(), "100", transport=httpx.MockTransport(fx), sleep=_no_sleep
        )
    )


def _ids(result: dict[str, Any]) -> list[int]:
    return [int(entry["tweet"]["tweet_id"]) for entry in result["replies"]]


def _offers(store: Any, config: AppConfig | None = None) -> bool:
    return offers_more_replies(store, config or AppConfig(), conversation_payload(store, "100"))


def test_one_click_loads_a_page_and_the_next_goes_on_from_it(store) -> None:
    _save_post(store)
    fx = Fx({None: _page(range(200, 230), "two"), "two": _page(range(230, 255), "three")})

    first = _load(store, fx)
    second = _load(store, fx)

    assert (sorted(_ids(first)), first["more"]) == (list(range(200, 230)), True)
    assert (sorted(_ids(second)), second["more"]) == (list(range(230, 255)), True)
    assert fx.asked == [None, "two"]
    # The same entries, in the same shape, as the conversation shows when it is opened again.
    opened = {
        entry["tweet"]["tweet_id"]: entry for entry in conversation_payload(store, "100")["replies"]
    }
    for entry in first["replies"] + second["replies"]:
        assert opened.pop(entry["tweet"]["tweet_id"]) == entry
    assert opened == {}


def test_new_replies_join_the_conversation_the_post_is_in(store) -> None:
    _save_post(store)

    _load(store, Fx({None: _page(range(200, 230), "two")}))

    assert store.current_objects(["200"])["200"]["conversation_id"] == "90"


def test_pages_of_saved_replies_are_passed_over(store) -> None:
    _save_post(store)
    saved = [
        make_tweet_result(str(tweet_id), "saved", user_id="7", in_reply_to_status_id="100")
        for tweet_id in range(200, 260)
    ]
    store.persist_thread_detail(
        focal_tweet_id="100", tweets=[timeline_tweet(raw) for raw in saved], raw_json={}
    )
    fx = Fx(
        {
            None: _page(range(200, 230), "two"),
            "two": _page(range(230, 262), "three"),
            "three": _page(range(262, 290), "four"),
        }
    )

    result = _load(store, fx)

    assert fx.asked == [None, "two", "three"]
    assert sorted(_ids(result)) == list(range(260, 290))


def test_replies_folded_as_other_do_not_count_toward_enough(store) -> None:
    _save_post(store)
    fx = Fx(
        {
            None: _page(range(200, 230), "two", text="@bob @carol"),
            "two": _page(range(230, 255), "three"),
        }
    )

    result = _load(store, fx)

    assert fx.asked == [None, "two"]
    assert sum(entry["collapsed"] for entry in result["replies"]) == 30
    assert len(result["replies"]) == 55


def test_the_end_is_remembered_until_x_counts_more_replies(store) -> None:
    _save_post(store, replies=500)
    assert _offers(store) is True
    fx = Fx({None: _page(range(200, 210), "two", count=480), "two": _page([], "still")})

    result = _load(store, fx)

    assert (len(result["replies"]), result["more"]) == (10, False)
    assert _offers(store) is False
    _save_post(store, replies=501)
    assert _offers(store) is True


def test_it_stops_asking_when_nothing_new_turns_up(store) -> None:
    _save_post(store)
    store.persist_fx_replies("100", [], FxRepliesProgress("again", False, 500))
    asked: list[str] = []

    def fx(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.params["cursor"])
        return httpx.Response(200, json=_page([200], "again"))

    _load(store, fx)
    first = len(asked)
    result = _load(store, fx)

    # Five requests bring the one new reply; ten find none.
    assert (first, len(asked)) == (5, 15)
    assert (result["replies"], result["more"]) == ([], True)


def _backdate_place(store: Any, saved_at: str) -> None:
    with store.conn:
        store.conn.execute(
            "UPDATE archive SET captured_at = ? WHERE operation = 'FxTwitterConversation'",
            (saved_at,),
        )


def test_an_old_place_that_leads_nowhere_starts_again_from_the_top(store) -> None:
    _save_post(store)
    store.persist_fx_replies("100", [], FxRepliesProgress("old", False, 500))
    _backdate_place(store, "2026-01-01T00:00:00+00:00")
    fx = Fx({"old": _page([], None), None: _page(range(200, 230), "two")})

    result = _load(store, fx)

    assert fx.asked == ["old", None]
    assert (len(result["replies"]), result["more"]) == (30, True)


def test_an_old_place_with_the_last_replies_keeps_them(store) -> None:
    _save_post(store)
    store.persist_fx_replies("100", [], FxRepliesProgress("old", False, 500))
    _backdate_place(store, "2026-01-01T00:00:00+00:00")
    fx = Fx({"old": _page([200], None)})

    result = _load(store, fx)

    assert fx.asked == ["old"]
    assert (_ids(result), result["more"]) == ([200], False)
    assert store.fx_replies_progress("100").ended


def test_a_recent_place_that_leads_nowhere_is_the_end(store) -> None:
    _save_post(store)
    store.persist_fx_replies("100", [], FxRepliesProgress("recent", False, 500))
    fx = Fx({"recent": _page([], None)})

    assert _load(store, fx) == {"replies": [], "more": False}
    assert fx.asked == ["recent"]


def test_a_failure_after_some_replies_keeps_them_and_the_place(store) -> None:
    _save_post(store)
    fx = Fx({None: _page(range(200, 210), "two"), "two": httpx.Response(503, json={"code": 503})})

    result = _load(store, fx)

    assert (len(result["replies"]), result["more"]) == (10, True)
    assert store.fx_replies_progress("100").cursor == "two"
    with pytest.raises(httpx.HTTPError):
        _load(store, fx)
    assert _offers(store) is True


def test_a_post_fxtwitter_cannot_show_has_no_more_replies(store) -> None:
    _save_post(store)
    gone = Fx({None: httpx.Response(404, json={"code": 404})})

    assert _load(store, gone) == {"replies": [], "more": False}
    # Nothing is remembered: the author may only have locked their account for now.
    assert store.fx_replies_progress("100") is None


@pytest.mark.parametrize(
    ("replies", "saved_after_days", "offered"),
    [
        # X counted more replies than the archive has.
        (3, 300, True),
        (0, 300, False),
        # The count was read while replies were still coming in.
        (0, 2, True),
    ],
)
def test_the_button_shows_when_x_may_have_more(store, replies, saved_after_days, offered) -> None:
    _save_post(store, replies=replies)
    with store.conn:
        store.conn.execute(
            "UPDATE archive SET created_at = 'Thu Jan 01 00:00:00 +0000 2026', "
            "synced_at = datetime('2026-01-01', ?) || '+00:00' WHERE tweet_id = '100'",
            (f"+{saved_after_days} days",),
        )

    assert _offers(store) is offered


def test_the_button_is_hidden_when_fxtwitter_cannot_help(store) -> None:
    _save_post(store)
    off = AppConfig()
    off.fxtwitter.enabled = False
    assert _offers(store, off) is False
    replay = AppConfig()
    replay.replay.url = "http://source.test"
    assert _offers(store, replay) is False
    with store.conn:
        store.conn.execute(
            "UPDATE archive SET enrichment_state = 'terminal_unavailable', "
            "enrichment_reason = 'deleted_by_author' "
            "WHERE record_type = 'tweet_object' AND tweet_id = '100'"
        )
    assert _offers(store) is False


def test_the_button_stays_for_a_post_only_reported_missing(store) -> None:
    _save_post(store)
    mark_not_found(store, "100")
    assert _offers(store) is True
