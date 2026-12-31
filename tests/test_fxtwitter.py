from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime
from io import StringIO

import httpx
import pytest
from rich.console import Console

import tweetnook.importer.archive_enrich as archive_enrich
import tweetnook.importer.archive_rows as archive_rows
from tests.archive_import.conftest import DetailEnrichment, seed_tweet_objects
from tests.conftest import make_tweet_detail_response, make_tweet_result
from tweetnook.client import fxtwitter
from tweetnook.config import AppConfig, CheckConfig, ScheduleConfig, XDGPaths
from tweetnook.core.extractor import extract_secondary_objects, extract_verified_type
from tweetnook.core.fxtwitter_payloads import fx_status_to_graphql, fx_timeline_tweet
from tweetnook.core.timeline_parsing import TimelineTweet
from tweetnook.jobs.scheduler import CHECK_CONFLICT_RETRY_SECONDS, ScheduleManager
from tweetnook.jobs.supervisor import JobConflictError
from tweetnook.storage import open_archive_store
from tweetnook.storage.common import ARCHIVE_SOURCE, FX_SOURCE, LIVE_SOURCE


def fx_status(
    tweet_id: str,
    text: str = "hello",
    *,
    author_id: str = "100",
    screen_name: str = "alice",
    quote: dict | None = None,
    note: str | None = None,
    media: list[dict] | None = None,
    facets: list[dict] | None = None,
) -> dict:
    status = {
        "type": "status",
        "id": tweet_id,
        "url": f"https://x.com/{screen_name}/status/{tweet_id}",
        "text": text,
        "raw_text": {"text": text, "display_text_range": [0, len(text)], "facets": facets or []},
        "author": {
            "type": "profile",
            "id": author_id,
            "screen_name": screen_name,
            "name": screen_name.title(),
            "avatar_url": f"https://pbs.twimg.com/profile_images/{author_id}/a_200x200.jpg",
            "verification": {"verified": False},
        },
        "replies": 1,
        "reposts": 2,
        "likes": 3,
        "quotes": 0,
        "bookmarks": 4,
        "views": 50,
        "created_at": "Sat Mar 14 00:00:00 +0000 2026",
        "created_timestamp": 1773446400,
        "lang": "en",
        "is_note_tweet": False,
        "possibly_sensitive": False,
        "community_note": {"text": note, "facets": []} if note else None,
        "replying_to": None,
        "provider": "twitter",
    }
    if quote is not None:
        status["quote"] = quote
    if media is not None:
        status["media"] = {"all": media}
    return status


def fx_transport(responses: dict[str, tuple[int, dict]]) -> httpx.MockTransport:
    def handler(request: httpx.Request) -> httpx.Response:
        tweet_id = request.url.path.rsplit("/", 1)[-1]
        status, body = responses.get(tweet_id, (404, {"code": 404, "message": "NOT_FOUND"}))
        return httpx.Response(status, json=body)

    return httpx.MockTransport(handler)


def ok(status: dict) -> tuple[int, dict]:
    return 200, {"code": 200, "message": "OK", "status": status}


async def _no_sleep(_seconds: float) -> None:
    return None


def test_classify_fx_response_outcomes() -> None:
    available = fxtwitter.classify_fx_response("1", 200, {"status": fx_status("1")})
    tombstone = fxtwitter.classify_fx_response(
        "2",
        200,
        {"status": {"type": "tombstone", "reason": "suspended", "id": "2"}},
    )
    missing = fxtwitter.classify_fx_response("3", 404, {"code": 404, "message": "NOT_FOUND"})
    protected = fxtwitter.classify_fx_response("4", 401, {"code": 401})
    broken = fxtwitter.classify_fx_response("5", 418, {"code": 418})

    assert available.kind == "available" and available.status["id"] == "1"
    assert (tombstone.kind, tombstone.reason) == ("tombstone", "suspended")
    assert missing.kind == "not_found"
    assert protected.kind == "protected"
    assert broken.kind == "error"


@pytest.mark.parametrize("http_status", [429, 500, 503, 418])
def test_a_tombstone_in_a_failed_response_is_an_error(http_status: int) -> None:
    payload = {"status": {"type": "tombstone", "reason": "suspended", "id": "2"}}

    lookup = fxtwitter.classify_fx_response("2", http_status, payload)

    assert (lookup.kind, lookup.reason, lookup.payload) == ("error", None, payload)


@pytest.mark.parametrize("http_status", [200, 404, 401])
def test_a_tombstone_for_another_post_is_an_error(http_status: int) -> None:
    payload = {"status": {"type": "tombstone", "reason": "suspended", "id": "9"}}

    lookup = fxtwitter.classify_fx_response("2", http_status, payload)

    assert (lookup.kind, lookup.payload) == ("error", payload)
    assert "post 9" in lookup.detail


@pytest.mark.parametrize("http_status", [200, 401, 403, 404, 410])
def test_a_final_tombstone_with_no_id_applies_to_the_requested_post(http_status: int) -> None:
    payload = {"status": {"type": "tombstone", "reason": "suspended"}}

    lookup = fxtwitter.classify_fx_response("2", http_status, payload)

    assert (lookup.kind, lookup.reason) == ("tombstone", "suspended")


def test_fetch_fx_status_retries_rate_limits_and_server_errors() -> None:
    calls: list[str] = []
    replies = iter(
        [
            httpx.Response(429, headers={"retry-after": "3"}, json={"code": 429}),
            httpx.Response(502, json={"code": 502}),
            httpx.Response(200, json={"code": 200, "status": fx_status("9")}),
        ]
    )
    sleeps: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        return next(replies)

    async def sleep(seconds: float) -> None:
        sleeps.append(seconds)

    async def run() -> fxtwitter.FxLookup:
        async with httpx.AsyncClient(
            base_url="https://fx.test", transport=httpx.MockTransport(handler)
        ) as client:
            return await fxtwitter.fetch_fx_status(client, "9", sleep=sleep)

    lookup = asyncio.run(run())

    assert lookup.kind == "available"
    assert calls == ["/2/status/9"] * 3
    assert sleeps == [3.0, 2.0]


def test_fetch_fx_status_caps_retry_after_and_skips_the_last_wait() -> None:
    sleeps: list[float] = []

    async def sleep(seconds: float) -> None:
        sleeps.append(seconds)

    async def run() -> fxtwitter.FxLookup:
        transport = httpx.MockTransport(
            lambda _request: httpx.Response(429, headers={"retry-after": "3600"}, json={})
        )
        async with httpx.AsyncClient(base_url="https://fx.test", transport=transport) as client:
            return await fxtwitter.fetch_fx_status(client, "9", sleep=sleep)

    lookup = asyncio.run(run())

    assert lookup.kind == "error"
    assert sleeps == [fxtwitter.FX_MAX_RETRY_AFTER_SECONDS] * (fxtwitter.FX_RETRY_ATTEMPTS - 1)


def _fetch(handler) -> fxtwitter.FxLookup:
    async def run() -> fxtwitter.FxLookup:
        async with httpx.AsyncClient(
            base_url="https://fx.test", transport=httpx.MockTransport(handler)
        ) as client:
            return await fxtwitter.fetch_fx_status(client, "9", sleep=_no_sleep)

    return asyncio.run(run())


VAGUE = {"type": "tombstone", "id": "9", "reason": "unavailable"}


@pytest.mark.parametrize(
    ("thread", "expected"),
    [
        (ok(fx_status("9", "still up")), ("available", None)),
        ((401, {"code": 401}), ("protected", None)),
        (ok({**VAGUE, "reason": "suspended"}), ("tombstone", "suspended")),
        ((404, {"code": 404, "status": VAGUE}), ("tombstone", "unavailable")),
        ((404, {"code": 404}), ("tombstone", "unavailable")),
        ((503, {"code": 503}), ("error", None)),
    ],
    ids=["readable", "private", "suspended", "still-vague", "bare-404", "failing"],
)
def test_a_vague_tombstone_is_settled_by_the_thread_lookup(thread, expected) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        status, body = (
            thread if request.url.path == "/2/thread/9" else (404, {"code": 404, "status": VAGUE})
        )
        return httpx.Response(status, json=body)

    lookup = _fetch(handler)

    assert (lookup.kind, lookup.reason) == expected


def test_only_a_vague_tombstone_costs_a_second_lookup() -> None:
    for answer in (
        ok(fx_status("9")),
        (404, {"code": 404}),
        (401, {"code": 401}),
        ok({"type": "tombstone", "id": "9", "reason": "suspended"}),
    ):
        paths: list[str] = []

        def handler(request: httpx.Request, answer=answer, paths=paths) -> httpx.Response:
            paths.append(request.url.path)
            return httpx.Response(answer[0], json=answer[1])

        _fetch(handler)

        assert paths == ["/2/status/9"]


def test_a_thread_answer_is_saved_without_the_rest_of_the_thread() -> None:
    post = fx_status("9", "still up")

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/2/status/9":
            return httpx.Response(404, json={"code": 404, "status": VAGUE})
        return httpx.Response(
            200, json={"code": 200, "status": post, "thread": [fx_status("8"), post]}
        )

    assert _fetch(handler).payload == {"code": 200, "status": post, "thread": None}


def _replies(handler, cursor: str | None = None) -> fxtwitter.FxRepliesPage | None:
    async def run() -> fxtwitter.FxRepliesPage | None:
        async with httpx.AsyncClient(
            base_url="https://fx.test", transport=httpx.MockTransport(handler)
        ) as client:
            return await fxtwitter.fetch_fx_replies(
                client, "9", cursor, attempts=2, sleep=_no_sleep
            )

    return asyncio.run(run())


def test_a_page_of_replies_is_asked_for_by_its_cursor() -> None:
    asked: list[tuple[str, str | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        asked.append((request.url.path, request.url.params.get("cursor")))
        return httpx.Response(
            200,
            json={
                "code": 200,
                "status": {**fx_status("9"), "replies": 41},
                "replies": [fx_status("10"), {"type": "tombstone", "id": "11"}],
                "cursor": {"bottom": "next+/=&page"},
            },
        )

    first = _replies(handler)
    second = _replies(handler, first.next_cursor)

    assert asked == [
        ("/2/conversation/9", None),
        ("/2/conversation/9", "next+/=&page"),
    ]
    assert [reply["id"] for reply in second.replies] == ["10"]
    assert (second.next_cursor, second.reply_count) == ("next+/=&page", 41)


def test_a_page_without_replies_is_the_end_whatever_cursor_it_sends() -> None:
    page = _replies(
        lambda _request: httpx.Response(
            200,
            json={"code": 200, "status": None, "replies": [], "cursor": {"bottom": "still"}},
        )
    )

    assert (page.replies, page.next_cursor, page.reply_count) == ([], None, None)


def test_replies_of_a_post_fxtwitter_cannot_show_differ_from_a_failure() -> None:
    assert _replies(lambda _request: httpx.Response(404, json={"code": 404})) is None
    for failing in (
        httpx.Response(500, json={"code": 500}),
        httpx.Response(200, json={"code": 200, "status": fx_status("9")}),
        httpx.Response(200, text="<html>"),
    ):
        with pytest.raises(httpx.HTTPError):
            _replies(lambda _request, failing=failing: failing)


def test_account_lookups_stop_once_fxtwitter_is_down() -> None:
    requests: list[str] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request.url.path)
        # A real request waits on the network, which is when the failures get counted.
        await asyncio.sleep(0.001)
        return httpx.Response(403, json={})

    async def run() -> dict[str, str]:
        async with httpx.AsyncClient(
            base_url="https://fx.test", transport=httpx.MockTransport(handler)
        ) as client:
            ids = [str(index) for index in range(1, 41)]
            return await fxtwitter.fetch_fx_accounts(client, ids, concurrency=1, sleep=_no_sleep)

    states = asyncio.run(run())

    assert set(states.values()) == {"error"}
    assert len(states) == fxtwitter.FX_OUTAGE_ERRORS
    assert requests[0] == "/2/profile/id:1"
    # A request can start before the eighth failure is seen, but not many.
    assert len(requests) <= fxtwitter.FX_OUTAGE_ERRORS + 2


def test_an_answer_about_another_account_is_an_error() -> None:
    other = {"code": 200, "user": {"id": "8", "protected": False}}

    assert fxtwitter.classify_fx_account("9", 200, other) == "error"
    assert fxtwitter.classify_fx_account("8", 200, other) == "public"
    assert fxtwitter.classify_fx_account("9", None, None) == "error"
    assert fxtwitter.classify_fx_account("9", 404, {"reason": "unavailable"}) == "error"


def test_fx_is_off_for_replay_installs() -> None:
    config = AppConfig()
    assert config.fx_enabled
    config.replay.url = "http://replay.test"
    assert not config.fx_enabled
    config.replay.url = None
    config.fxtwitter.enabled = False
    assert not config.fx_enabled


def test_rebuilt_status_feeds_the_extractor_like_graphql() -> None:
    quoted = fx_status("20", "quoted post", author_id="200", screen_name="bob")
    status = fx_status(
        "10",
        "look https://t.co/abc https://t.co/pic",
        quote=quoted,
        note="Readers say otherwise",
        facets=[
            {
                "type": "url",
                "indices": [5, 22],
                "original": "https://t.co/abc",
                "replacement": "https://example.com/story",
                "display": "example.com/story",
            },
            {
                "type": "media",
                "indices": [23, 39],
                "id": "555",
                "original": "https://t.co/pic",
                "replacement": "https://x.com/alice/status/10/video/1",
                "display": "pic.x.com/pic",
            },
        ],
        media=[
            {
                "type": "video",
                "id": "555",
                "url": "https://video.twimg.com/v.mp4",
                "thumbnail_url": "https://pbs.twimg.com/thumb.jpg",
                "width": 1280,
                "height": 720,
                "duration": 12.5,
                "formats": [
                    {"url": "https://video.twimg.com/v.m3u8", "container": "m3u8"},
                    {
                        "url": "https://video.twimg.com/v.mp4",
                        "bitrate": 2176000,
                        "container": "mp4",
                    },
                ],
            }
        ],
    )

    result = fx_status_to_graphql(status)
    graph = extract_secondary_objects(result)

    tweet = graph.tweet_objects["10"]
    assert (tweet.author_id, tweet.author_username, tweet.author_display_name) == (
        "100",
        "alice",
        "Alice",
    )
    assert tweet.created_at == "Sat Mar 14 00:00:00 +0000 2026"
    assert "20" in graph.tweet_objects
    assert ("10", "quote_of", "20") in graph.relations
    media = graph.media[("10", "13_555")]
    assert (media.media_type, media.width, media.height, media.duration_millis) == (
        "video",
        1280,
        720,
        12500,
    )
    assert {variant["url"] for variant in media.variants} == {
        "https://video.twimg.com/v.m3u8",
        "https://video.twimg.com/v.mp4",
    }
    assert [ref.expanded_url for ref in graph.url_refs.values()] == ["https://example.com/story"]
    assert result["birdwatch_pivot"]["subtitle"]["text"] == "Readers say otherwise"
    assert result["legacy"]["favorite_count"] == 3


def _seed_live_tweet(store, tweet_id: str, text: str) -> None:
    tweet_result = make_tweet_result(tweet_id, text)
    store.persist_page(
        operation="Bookmarks",
        collection_type="bookmark",
        cursor_in=None,
        cursor_out=None,
        http_status=200,
        raw_json={},
        tweets=[
            TimelineTweet(
                tweet_id=tweet_id,
                text=text,
                author_id="100",
                author_username="user100",
                author_display_name="User 100",
                created_at="Sat Mar 14 00:00:00 +0000 2026",
                sort_index="1",
                raw_json=tweet_result,
            )
        ],
        last_head_tweet_id=tweet_id,
        backfill_cursor=None,
        backfill_incomplete=False,
    )


@pytest.mark.parametrize(
    ("verification", "expected"),
    [
        ({"verified": True, "type": "individual"}, "blue"),
        ({"verified": True, "type": "organization"}, "business"),
        ({"verified": True, "type": "government"}, "government"),
        ({"verified": False, "type": None}, None),
        (None, None),
    ],
)
def test_rebuilt_author_keeps_the_verified_type(verification, expected) -> None:
    status = fx_status("10", "hello")
    status["author"]["verification"] = verification

    user = fx_status_to_graphql(status)["core"]["user_results"]["result"]

    assert extract_verified_type(user) == expected


def test_fx_placeholder_never_replaces_live_data_but_replaces_archive_rows(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    _seed_live_tweet(store, "1", "live text")
    archive_rows.import_likes(
        store, [{"like": {"tweetId": "2", "fullText": "archive text"}}], counts={"likes": 0}
    )

    for tweet_id in ("1", "2"):
        store.persist_fx_status(
            tweet=fx_timeline_tweet(fx_status_to_graphql(fx_status(tweet_id, "fx text"))),
            payload={"code": 200, "status": fx_status(tweet_id, "fx text")},
        )

    live = store._get_row("tweet_object:1")
    archived = store._get_row("tweet_object:2")
    membership = store._get_row("tweet:bookmark:none:1") or next(
        row for row in store._query(expr="record_type = 'tweet'") if row["tweet_id"] == "1"
    )
    assert (live["source"], live["text"]) == (LIVE_SOURCE, "live text")
    assert (membership["source"], membership["text"]) == (LIVE_SOURCE, "live text")
    assert (archived["source"], archived["text"], archived["enrichment_state"]) == (
        FX_SOURCE,
        "fx text",
        "done",
    )
    captures = store._query(expr="record_type = 'raw_capture' AND operation = 'FxTwitterStatus'")
    assert {row["cursor_in"] for row in captures} == {"1", "2"}
    store.close()


def test_community_note_versions_are_added_changed_removed_and_restored(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None

    assert store.record_community_note("1", None, seen_at="2026-01-01") is None
    assert store.record_community_note("1", {"text": "v1"}, seen_at="2026-01-01") == "added"
    assert store.record_community_note("1", {"text": "v1"}, seen_at="2026-01-02") is None
    assert store.record_community_note("1", {"text": "v2"}, seen_at="2026-01-03") == "changed"
    assert store.record_community_note("1", None, seen_at="2026-01-04") == "removed"
    assert store.record_community_note("1", {"text": "v1"}, seen_at="2026-01-05") == "added"

    notes = {row["text"]: row for row in store.list_community_notes("1")}
    assert notes["v1"]["first_seen_at"] == "2026-01-01"
    assert notes["v1"]["last_seen_at"] == "2026-01-05"
    assert notes["v1"]["removed_at"] is None
    assert (notes["v2"]["first_seen_at"], notes["v2"]["removed_at"]) == (
        "2026-01-03",
        "2026-01-04",
    )
    store.close()


def _run_enrichment(
    paths,
    monkeypatch: pytest.MonkeyPatch,
    transport: httpx.MockTransport,
    tweet_ids,
    *,
    signed_in: bool = True,
) -> tuple[archive_enrich.ArchiveEnrichResult, list[str]]:
    seed_tweet_objects(paths, tweet_ids, source=ARCHIVE_SOURCE, text="placeholder")
    enrichment = DetailEnrichment(paths, monkeypatch)

    result = enrichment.run(
        lambda tweet_id, _request: make_tweet_detail_response(
            [make_tweet_result(tweet_id, "from login")]
        ),
        signed_in=signed_in,
        fx_transport=transport,
    )
    return result, enrichment.requested


def test_enrichment_uses_fxtwitter_first_and_tweetdetail_for_the_rest(
    paths, monkeypatch: pytest.MonkeyPatch
) -> None:
    transport = fx_transport({"1": ok(fx_status("1", "from fxtwitter")), "2": (401, {})})

    result, detail_requests = _run_enrichment(paths, monkeypatch, transport, ("1", "2"))

    assert result.detail_lookups == 2
    assert detail_requests == ["2"]
    store = open_archive_store(paths, create=False)
    assert store is not None
    fx_row = store._get_row("tweet_object:1")
    login_row = store._get_row("tweet_object:2")
    assert (fx_row["source"], fx_row["text"], fx_row["enrichment_state"]) == (
        FX_SOURCE,
        "from fxtwitter",
        "done",
    )
    assert (login_row["source"], login_row["text"]) == (LIVE_SOURCE, "from login")
    assert "fxtwitter" not in json.loads(fx_row["raw_json"])
    store.close()


def test_enrichment_stops_asking_fxtwitter_once_it_is_down(
    paths, monkeypatch: pytest.MonkeyPatch
) -> None:
    fx_requests: list[str] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        fx_requests.append(request.url.path)
        await asyncio.sleep(0.01)
        return httpx.Response(418, json={})

    ids = [str(index) for index in range(1, 41)]
    result, detail_requests = _run_enrichment(paths, monkeypatch, httpx.MockTransport(handler), ids)

    assert result.detail_lookups == len(ids)
    # The batch stops after a few failures in a row instead of waiting out all 40.
    assert len(fx_requests) < 20
    assert sorted(detail_requests, key=int) == ids


def test_enrichment_progress_moves_with_each_fxtwitter_answer(
    paths, monkeypatch: pytest.MonkeyPatch
) -> None:
    ids = [str(index) for index in range(1, 7)]
    answered: list[str] = []
    seen_during_batch: list[tuple[int, int]] = []
    # Post N is answered only once progress for post N-1 has been reported, so the
    # batch's order is fixed by the test rather than by sleep timings.
    reported = {count: asyncio.Event() for count in range(len(ids) + 1)}
    reported[0].set()

    class Pipeline:
        def __getattr__(self, _name):
            return lambda *args, **kwargs: None

        def update_step(self, _key, *, completed=None, **_kwargs):
            if completed is not None:
                seen_during_batch.append((completed, len(answered)))
                reported[completed].set()

    async def handler(request: httpx.Request) -> httpx.Response:
        tweet_id = request.url.path.rsplit("/", 1)[-1]
        # Bounded, so progress held until the batch ends fails the test instead of hanging it.
        await asyncio.wait_for(reported[int(tweet_id) - 1].wait(), timeout=5)
        answered.append(tweet_id)
        code, body = ok(fx_status(tweet_id, "fx"))
        return httpx.Response(code, json=body)

    monkeypatch.setattr(archive_enrich, "current_pipeline", lambda: Pipeline())
    _run_enrichment(paths, monkeypatch, httpx.MockTransport(handler), ids, signed_in=False)

    # Every post counts as soon as FxTwitter answers it, not after the whole batch:
    # each answer is reported before the next one arrives.
    assert [(count, answers) for count, answers in seen_during_batch if count] == [
        (count, count) for count in range(1, len(ids) + 1)
    ]


def test_enrichment_without_an_account_leaves_the_rest_for_tweetdetail(
    paths, monkeypatch: pytest.MonkeyPatch
) -> None:
    transport = fx_transport({"1": ok(fx_status("1", "from fxtwitter")), "2": (401, {})})

    result, detail_requests = _run_enrichment(
        paths, monkeypatch, transport, ("1", "2"), signed_in=False
    )

    assert (result.detail_lookups, result.detail_transient_failures, result.pending_untouched) == (
        1,
        0,
        1,
    )
    assert detail_requests == []
    store = open_archive_store(paths, create=False)
    assert store is not None
    assert store._get_row("tweet_object:1")["enrichment_state"] == "done"
    # Untouched, so the first authenticated run looks it up with TweetDetail.
    assert store._get_row("tweet_object:2")["enrichment_state"] == "pending"
    store.close()


def test_enrichment_without_an_account_stops_once_fxtwitter_is_down(
    paths, monkeypatch: pytest.MonkeyPatch
) -> None:
    ids = [str(index) for index in range(1, 41)]
    result, detail_requests = _run_enrichment(
        paths,
        monkeypatch,
        httpx.MockTransport(lambda _request: httpx.Response(418, json={})),
        ids,
        signed_in=False,
    )

    assert result.detail_lookups == 0
    assert result.pending_untouched == len(ids)
    assert detail_requests == []


class _Supervisor:
    def __init__(self, config: AppConfig, *, busy: bool = False) -> None:
        self.config = config
        self.busy = busy
        self.started: list[dict] = []
        self.active_run_id = None
        self.active_kind = None

    def start(self, **kwargs):
        if self.busy:
            raise JobConflictError("busy")
        self.started.append(kwargs)
        return {"run_id": f"run-{len(self.started)}"}


def _paths(tmp_path) -> XDGPaths:
    return XDGPaths(config_dir=tmp_path / "config", data_dir=tmp_path, cache_dir=tmp_path / "c")


def test_scheduler_runs_the_check_without_a_sync_schedule(tmp_path) -> None:
    config = AppConfig(
        schedule=ScheduleConfig(enabled=False, timezone="UTC"),
        check=CheckConfig(enabled=True, cadence="daily", time="04:30"),
    )
    supervisor = _Supervisor(config)
    manager = ScheduleManager(_paths(tmp_path), config, supervisor)
    manager._state["check_next_run_at"] = 1_000.0

    manager.tick(now=1_001.0)

    assert [call["cli_args"] for call in supervisor.started] == [["check"]]
    assert supervisor.started[0]["kind"] == "check"
    assert manager._state["check_last_result"] == "started"
    # 1_001 is 1970-01-01T00:16:41Z, so the next check is that day at 04:30 UTC.
    assert manager._state["check_next_run_at"] == 4 * 3600 + 30 * 60


def test_scheduler_defers_the_check_while_another_command_runs(tmp_path) -> None:
    config = AppConfig(schedule=ScheduleConfig(timezone="UTC"), check=CheckConfig(enabled=True))
    manager = ScheduleManager(_paths(tmp_path), config, _Supervisor(config, busy=True))
    manager._state["check_next_run_at"] = 1_000.0

    manager.tick(now=1_001.0)

    assert manager._state["check_last_result"] == "deferred: another command was running"
    assert manager._state["check_next_run_at"] == 1_001.0 + CHECK_CONFLICT_RETRY_SECONDS


@pytest.mark.parametrize(
    ("cadence", "weekday", "day", "expected"),
    [
        ("daily", 0, 1, "2026-02-03T04:00:00+00:00"),
        ("weekly", 0, 1, "2026-02-09T04:00:00+00:00"),
        ("weekly", 4, 1, "2026-02-06T04:00:00+00:00"),
        ("monthly", 0, 31, "2026-02-28T04:00:00+00:00"),
    ],
)
def test_check_reschedules_at_its_configured_frequency(
    tmp_path, cadence, weekday, day, expected
) -> None:
    config = AppConfig(
        schedule=ScheduleConfig(timezone="UTC"),
        check=CheckConfig(enabled=True, cadence=cadence, weekday=weekday, day_of_month=day),
    )
    supervisor = _Supervisor(config)
    manager = ScheduleManager(_paths(tmp_path), config, supervisor)
    due = datetime(2026, 2, 2, 4, tzinfo=UTC).timestamp()
    manager._state["check_next_run_at"] = due
    manager.tick(now=due)
    assert len(supervisor.started) == 1
    assert manager._state["check_next_run_at"] == datetime.fromisoformat(expected).timestamp()


def test_check_is_off_by_default_and_never_scheduled(tmp_path) -> None:
    config = AppConfig()
    assert config.check.enabled is False
    supervisor = _Supervisor(config)
    manager = ScheduleManager(_paths(tmp_path), config, supervisor)

    manager.tick(now=10**10)

    assert manager._state["check_next_run_at"] is None
    assert supervisor.started == []


def test_sync_retries_unavailable_tweets_only_while_the_check_cannot() -> None:
    from tweetnook.jobs.pipeline import PipelineReporter
    from tweetnook.sync.followups import SyncFollowupPlan, plan_sync_pipeline

    def steps(config: AppConfig) -> list[str]:
        reporter = PipelineReporter(Console(file=StringIO()), "sync", interactive=False)
        plan_sync_pipeline(
            reporter,
            config=config,
            collections=[],
            followups=SyncFollowupPlan(threads=False, articles=False, media=False, unfurl=False),
        )
        return [step.key for step in reporter.steps]

    config = AppConfig()
    assert not config.check_runs
    assert "resurrection" in steps(config)
    config.check.enabled = True
    assert config.check_runs
    assert "resurrection" not in steps(config)
    config.fxtwitter.enabled = False
    assert not config.check_runs
    assert "resurrection" in steps(config)


def test_scheduled_sync_waits_for_a_running_check_instead_of_skipping(tmp_path) -> None:
    config = AppConfig(schedule=ScheduleConfig(enabled=True, timezone="UTC"))
    supervisor = _Supervisor(config, busy=True)
    supervisor.active_kind = "check"
    conflicts: list[dict] = []
    manager = ScheduleManager(
        _paths(tmp_path), config, supervisor, on_job_conflict=conflicts.append
    )
    manager._state["next_run_at"] = 1_000.0

    manager.tick(now=1_001.0)

    assert manager._state["last_result"] == "deferred: waiting for the availability check"
    assert manager._state["next_run_at"] == 1_001.0 + CHECK_CONFLICT_RETRY_SECONDS
    assert conflicts == []

    supervisor.active_kind = "sync"
    manager.tick(now=manager._state["next_run_at"])

    assert manager._state["last_result"] == "skipped: another command was running"
    assert len(conflicts) == 1


def test_check_is_not_scheduled_while_fxtwitter_is_off(tmp_path) -> None:
    config = AppConfig(schedule=ScheduleConfig(timezone="UTC"), check=CheckConfig(enabled=True))
    config.fxtwitter.enabled = False
    supervisor = _Supervisor(config)
    manager = ScheduleManager(_paths(tmp_path), config, supervisor)

    manager.tick(now=10**10)

    assert manager._state["check_next_run_at"] is None
    assert supervisor.started == []
