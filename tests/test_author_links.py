from __future__ import annotations

from collections.abc import Callable
from io import StringIO

import httpx
import pytest
from rich.console import Console

from tests.conftest import make_tweet_result, make_url_entity
from tweetnook.core.timeline_parsing import TimelineTweet
from tweetnook.enrichment.author_links import author_from_link
from tweetnook.enrichment.unfurl import UrlUnfurlResult, unfurl_urls
from tweetnook.importer.archive_rows import import_likes
from tweetnook.jobs.pipeline import PipelineReporter
from tweetnook.storage import open_archive_store
from tweetnook.storage.search_query import search_posts

MEDIA_LINK = "https://t.co/Media00001"
QUOTE_LINK = "https://t.co/Quote00001"
MEDIA_PATH = "/Media00001"
QUOTE_PATH = "/Quote00001"


def _seed(paths, likes: dict[str, str], *, missing: bool = True) -> None:
    """Likes as an official export has them: an ID and text, with no author."""
    store = open_archive_store(paths, create=True)
    assert store is not None
    import_likes(
        store,
        [{"like": {"tweetId": tweet_id, "fullText": text}} for tweet_id, text in likes.items()],
        counts={"likes": 0},
    )
    if missing:
        for tweet_id in likes:
            store.persist_unavailable_tweet(
                tweet_id=tweet_id,
                operation="TweetDetail",
                raw_json={},
                http_status=200,
                reason="unavailable_unknown",
                detail=None,
                retry_eligible=True,
                next_retry_at=None,
            )
    store.close()


def _redirects(destinations: dict[str, str | int], requests: list[httpx.Request]) -> Callable:
    """t.co: a redirect per path, or a bare status. It sends browsers a page instead."""

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        assert request.url.host == "t.co", "only the short link is ever requested"
        if "Mozilla" in request.headers["user-agent"]:
            return httpx.Response(200, html="<title>t.co</title>")
        answer = destinations.get(request.url.path, 404)
        if isinstance(answer, int):
            return httpx.Response(answer)
        return httpx.Response(301, headers={"location": answer})

    return handler


async def _run(config, paths, handler, *, limit: int | None = None) -> UrlUnfurlResult:
    return await unfurl_urls(
        config=config,
        paths=paths,
        limit=limit,
        console=Console(file=StringIO()),
        transport=httpx.MockTransport(handler),
    )


def _names(paths, tweet_id: str) -> dict[str, tuple[str | None, str | None]]:
    store = open_archive_store(paths, create=False)
    assert store is not None
    try:
        return {
            row["record_type"]: (row["author_id"], row["author_username"])
            for row in store.conn.execute(
                "SELECT record_type, author_id, author_username FROM archive "
                "WHERE tweet_id = ? AND record_type IN ('tweet', 'tweet_object')",
                (tweet_id,),
            )
        }
    finally:
        store.close()


UNNAMED = {"tweet": (None, None), "tweet_object": (None, None)}


@pytest.mark.parametrize(
    ("destination", "expected"),
    [
        ("https://twitter.com/alice/status/9/photo/1", "alice"),
        ("https://x.com/Alice_1/status/9/video/1", "Alice_1"),
        ("https://x.com/alice/status/9", "alice"),
        # A quoted post, X's address without an author, and other sites.
        ("https://x.com/bob/status/8", None),
        ("https://x.com/i/status/9", None),
        ("https://x.com/i/web/status/9", None),
        ("https://example.com/alice/status/9", None),
        ("https://x.com//status/9", None),
        ("https://x.com/way_too_long_for_a_name/status/9", None),
        (None, None),
    ],
)
def test_only_a_link_to_the_post_itself_names_its_author(destination, expected) -> None:
    assert author_from_link(destination, "9") == expected


async def test_a_missing_likes_media_link_names_its_author(paths, config) -> None:
    _seed(paths, {"9": f"so funny {MEDIA_LINK}"})
    requests: list[httpx.Request] = []
    handler = _redirects({MEDIA_PATH: "https://twitter.com/alice/status/9/photo/1"}, requests)

    result = await _run(config, paths, handler)

    assert (result.named, result.processed) == (1, 0)
    # Only the name: whoever has it today may be someone else, so there is no account ID.
    assert _names(paths, "9") == {"tweet": (None, "alice"), "tweet_object": (None, "alice")}
    store = open_archive_store(paths, create=False)
    assert store is not None
    try:
        found = search_posts(store, "from:alice", limit=10)
        assert [row["tweet_id"] for row in found.rows] == ["9"]
        row = store.get_tweet_object_rows(["9"])["9"]
        assert (row["enrichment_state"], row["enrichment_reason"]) == (
            "terminal_unavailable",
            "unavailable_unknown",
        )
    finally:
        store.close()

    # Nothing is left to ask on the next run.
    await _run(config, paths, handler)
    assert [request.url.path for request in requests] == [MEDIA_PATH]


async def test_a_quoted_posts_link_is_passed_over_for_the_media_link(paths, config) -> None:
    _seed(paths, {"9": f"{MEDIA_LINK} look {QUOTE_LINK}"})
    requests: list[httpx.Request] = []
    handler = _redirects(
        {
            QUOTE_PATH: "https://twitter.com/bob/status/8",
            MEDIA_PATH: "https://twitter.com/alice/status/9/photo/1",
        },
        requests,
    )

    await _run(config, paths, handler)

    assert _names(paths, "9")["tweet"] == (None, "alice")
    assert [request.url.path for request in requests] == [QUOTE_PATH, MEDIA_PATH]


@pytest.mark.parametrize(
    "answer",
    ["https://twitter.com/bob/status/8", "https://example.com/story", 404],
    ids=["quoted-post", "website", "dead-link"],
)
async def test_a_link_that_names_nobody_is_asked_about_once(paths, config, answer) -> None:
    _seed(paths, {"9": f"look {QUOTE_LINK}"})
    requests: list[httpx.Request] = []
    handler = _redirects({QUOTE_PATH: answer}, requests)

    assert (await _run(config, paths, handler)).named == 0
    assert (await _run(config, paths, handler)).processed == 0

    assert _names(paths, "9") == UNNAMED
    assert len(requests) == 1


async def test_only_missing_posts_with_a_whole_link_are_asked_about(paths, config) -> None:
    _seed(
        paths, {"1": "cut short https://t.co/Med\u2026", "2": "cut https://t.co/Me...", "3": "no"}
    )
    _seed(paths, {"4": f"still up {MEDIA_LINK}"}, missing=False)
    requests: list[httpx.Request] = []

    result = await _run(config, paths, _redirects({}, requests))

    assert (result.named, requests) == (0, [])


async def test_a_failing_short_link_service_ends_the_pass_and_is_tried_again(paths, config) -> None:
    likes = {str(index): f"post https://t.co/link{index}" for index in range(1, 9)}
    _seed(paths, likes)
    requests: list[httpx.Request] = []
    answers = {f"/link{index}": 429 for index in range(1, 9)}
    reporter = PipelineReporter(Console(file=StringIO()), "unfurl", interactive=False)

    with reporter:
        failed = await _run(config, paths, _redirects(answers, requests))

    assert (failed.named, len(requests)) == (0, 5)
    assert any("HTTP 429" in issue.message for issue in reporter.issues)

    working = {
        f"/link{index}": f"https://twitter.com/user{index}/status/{index}/photo/1"
        for index in range(1, 9)
    }
    again = await _run(config, paths, _redirects(working, requests))

    assert again.named == 8
    assert _names(paths, "8")["tweet"] == (None, "user8")


async def test_a_limit_is_not_used_up_by_posts_already_asked_about(paths, config) -> None:
    _seed(paths, {"1": "a https://t.co/first", "2": "b https://t.co/second"})
    requests: list[httpx.Request] = []
    handler = _redirects(
        {
            "/first": "https://example.com/story",
            "/second": "https://twitter.com/alice/status/2/photo/1",
        },
        requests,
    )

    first = await _run(config, paths, handler, limit=1)
    second = await _run(config, paths, handler, limit=1)

    assert (first.named, second.named) == (0, 1)
    assert [request.url.path for request in requests] == ["/first", "/second"]


async def test_a_limit_covers_saved_urls_too(paths, config) -> None:
    _seed(paths, {"1": "a https://t.co/first"})
    store = open_archive_store(paths, create=False)
    assert store is not None
    store.persist_page(
        operation="Likes",
        collection_type="like",
        cursor_in=None,
        cursor_out=None,
        http_status=200,
        raw_json={},
        tweets=[
            TimelineTweet(
                tweet_id="2",
                text="story",
                author_id="42",
                author_username="user42",
                author_display_name="User 42",
                created_at="Sat Mar 14 00:00:00 +0000 2026",
                sort_index="2",
                raw_json=make_tweet_result(
                    "2",
                    "story",
                    user_id="42",
                    urls=[make_url_entity("https://t.co/story", "https://example.com/story")],
                ),
            )
        ],
        last_head_tweet_id="2",
        backfill_cursor=None,
        backfill_incomplete=False,
    )
    store.close()

    result = await _run(
        config,
        paths,
        _redirects({"/first": "https://twitter.com/alice/status/1/photo/1"}, []),
        limit=1,
    )

    assert (result.named, result.processed) == (1, 0)


async def test_a_name_from_a_link_never_replaces_a_captured_one(paths, config) -> None:
    _seed(paths, {"9": f"so funny {MEDIA_LINK}"})
    store = open_archive_store(paths, create=False)
    assert store is not None
    with store.transaction():
        store.conn.execute(
            "UPDATE archive SET author_id = '42', author_username = 'user42' "
            "WHERE tweet_id = '9' AND record_type = 'tweet'"
        )
    store.close()

    await _run(
        config, paths, _redirects({MEDIA_PATH: "https://twitter.com/alice/status/9/photo/1"}, [])
    )

    assert _names(paths, "9") == {"tweet": ("42", "user42"), "tweet_object": (None, "alice")}


async def test_a_destination_saved_before_a_crash_needs_no_second_request(paths, config) -> None:
    _seed(paths, {"9": f"so funny {MEDIA_LINK}"})
    store = open_archive_store(paths, create=False)
    assert store is not None
    store.save_link_destination(
        MEDIA_LINK, "https://twitter.com/alice/status/9/photo/1", http_status=301
    )
    store.close()
    requests: list[httpx.Request] = []

    result = await _run(config, paths, _redirects({}, requests))

    assert (result.named, requests) == (1, [])


async def test_a_captured_author_replaces_the_name_from_a_link(paths, config) -> None:
    _seed(paths, {"9": f"so funny {MEDIA_LINK}"})
    await _run(
        config,
        paths,
        _redirects({MEDIA_PATH: "https://twitter.com/old_name/status/9/photo/1"}, []),
    )
    store = open_archive_store(paths, create=False)
    assert store is not None
    result = make_tweet_result("9", "so funny", user_id="42")
    store.persist_page(
        operation="Likes",
        collection_type="like",
        cursor_in=None,
        cursor_out=None,
        http_status=200,
        raw_json={},
        tweets=[
            TimelineTweet(
                tweet_id="9",
                text="so funny",
                author_id="42",
                author_username="user42",
                author_display_name="User 42",
                created_at="Sat Mar 14 00:00:00 +0000 2026",
                sort_index="9",
                raw_json=result,
            )
        ],
        last_head_tweet_id="9",
        backfill_cursor=None,
        backfill_incomplete=False,
    )
    store.close()

    assert _names(paths, "9") == {
        "tweet": ("42", "user42"),
        "tweet_object": ("42", "user42"),
    }
