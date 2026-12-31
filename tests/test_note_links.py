"""Community note links: X gives only t.co redirects, which the unfurl job resolves."""

from __future__ import annotations

import json

import httpx
import pytest

from tests.conftest import make_tweet_result
from tweetnook.core.timeline_parsing import TimelineTweet
from tweetnook.enrichment.unfurl import unfurl_urls
from tweetnook.storage import open_archive_store
from tweetnook.web.availability import annotate_web_tweets
from tweetnook.web.history import tweet_note_history

NOTE_LINK = "https://t.co/note1"
DESTINATION = "https://example.org/fact-sheets/2026/a-long-path"
# What reading t.co's page for browsers as the destination saved.
READ_AS_A_BROWSER = {"unfurl_state": "done", "final_url": NOTE_LINK, "title": DESTINATION}


def _note_pivot(url: str = NOTE_LINK) -> dict:
    return {
        "subtitle": {
            "text": "See example.org/fact-she…",
            "entities": [
                {
                    "fromIndex": 4,
                    "toIndex": 25,
                    "ref": {"type": "TimelineUrl", "url": url, "urlType": "ExternalUrl"},
                }
            ],
        }
    }


def _timeline_tweet(tweet_id: str, raw: dict) -> TimelineTweet:
    return TimelineTweet(
        tweet_id=tweet_id,
        text="noted",
        author_id="100",
        author_username="user100",
        author_display_name="User 100",
        created_at="Sat Mar 14 00:00:00 +0000 2026",
        sort_index=tweet_id,
        raw_json=raw,
    )


def _save(store, *tweets: TimelineTweet) -> None:
    store.persist_page(
        operation="Bookmarks",
        collection_type="bookmark",
        cursor_in=None,
        cursor_out=None,
        http_status=200,
        raw_json={},
        tweets=list(tweets),
        last_head_tweet_id=tweets[0].tweet_id,
        backfill_cursor=None,
        backfill_incomplete=False,
    )


def _drop_url_rows(store) -> None:
    with store.transaction():
        store.conn.execute("DELETE FROM archive WHERE record_type = 'url'")


def _noted_tweet(tweet_id: str = "1") -> TimelineTweet:
    raw = make_tweet_result(tweet_id, "noted")
    raw["birdwatch_pivot"] = _note_pivot()
    return _timeline_tweet(tweet_id, raw)


def _x(short_links: dict[str, str | int], *, page: int = 200, requests: list | None = None):
    """t.co as it answers: a redirect, except to a browser, which gets a page to forward it."""

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if requests is not None:
            requests.append(url)
        if request.url.host != "t.co":
            assert "Mozilla" in request.headers["user-agent"], "websites expect a browser"
            return httpx.Response(page, html="<title>Fact sheet</title>")
        answer = short_links[url]
        if isinstance(answer, int):
            return httpx.Response(answer)
        if "Mozilla" in request.headers["user-agent"]:
            return httpx.Response(200, html=f"<title>{answer}</title>")
        return httpx.Response(301, headers={"location": answer})

    return handler


async def _unfurl(config, paths, handler):
    return await unfurl_urls(config=config, paths=paths, transport=httpx.MockTransport(handler))


def _seed_note(paths, *, row: dict[str, str] | None = None) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    _save(store, _noted_tweet())
    if row:
        with store.transaction():
            store.conn.execute(
                f"UPDATE archive SET {', '.join(f'{name} = ?' for name in row)} "
                "WHERE record_type = 'url'",
                tuple(row.values()),
            )
    store.close()


def _note_link(paths) -> tuple[str, str | None, str | None]:
    """The note link's state and title, and the destination the Web gives it."""
    store = open_archive_store(paths, create=False)
    assert store is not None
    try:
        (row,) = store.list_url_rows()
        return row["unfurl_state"], row["title"], store.resolved_urls([NOTE_LINK]).get(NOTE_LINK)
    finally:
        store.close()


@pytest.mark.parametrize("row", [None, READ_AS_A_BROWSER], ids=["new", "read-as-a-browser"])
async def test_a_page_that_refuses_to_be_read_still_gives_the_links_destination(
    paths, config, row
) -> None:
    _seed_note(paths, row=row)

    result = await _unfurl(config, paths, _x({NOTE_LINK: DESTINATION}, page=403))

    assert (result.updated, result.failed) == (0, 1)
    assert _note_link(paths) == ("failed", None, DESTINATION)


async def test_a_link_saved_as_leading_to_tco_is_followed_again_once(paths, config) -> None:
    _seed_note(paths, row=READ_AS_A_BROWSER)
    requests: list[str] = []
    handler = _x({NOTE_LINK: DESTINATION}, requests=requests)

    await _unfurl(config, paths, handler)
    assert _note_link(paths) == ("done", "Fact sheet", DESTINATION)

    await _unfurl(config, paths, handler)
    assert requests == [NOTE_LINK, DESTINATION]


async def test_a_short_link_to_another_short_link_is_followed_to_the_end(paths, config) -> None:
    _seed_note(paths)
    inner = "https://t.co/inner"

    await _unfurl(config, paths, _x({NOTE_LINK: inner, inner: DESTINATION}))

    assert _note_link(paths) == ("done", "Fact sheet", DESTINATION)


@pytest.mark.parametrize(
    "answer",
    [404, 200, NOTE_LINK, "https://example.org:port/"],
    ids=["dead", "no-redirect", "loop", "malformed"],
)
async def test_a_short_link_that_leads_nowhere_fails_alone(paths, config, answer) -> None:
    _seed_note(paths)
    requests: list[str] = []

    result = await _unfurl(config, paths, _x({NOTE_LINK: answer}, requests=requests))

    assert (result.processed, result.failed) == (1, 1)
    assert _note_link(paths) == ("failed", None, None)
    assert set(requests) == {NOTE_LINK}
    assert len(requests) <= 5
    # A failed link waits for a retry of failed links, as any other does.
    assert (await _unfurl(config, paths, _x({}))).processed == 0


def test_saving_a_note_queues_its_links_without_making_them_the_tweets_links(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    try:
        _save(store, _noted_tweet())
        rows = store.list_url_rows(states={"pending"})
        assert [(row["url"], row["unfurl_state"]) for row in rows] == [(NOTE_LINK, "pending")]
        (tweet,) = store.fetch_tweets_by_ids(["1"])
        assert tweet["urls"] == []
    finally:
        store.close()


def test_notes_saved_earlier_are_queued_once(paths) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    try:
        _save(store, _noted_tweet())
        # As if saved before note links became URL rows.
        _drop_url_rows(store)
        assert store.list_url_rows() == []
        assert store.backfill_note_link_urls() == 1
        assert [row["url"] for row in store.list_url_rows()] == [NOTE_LINK]
        _drop_url_rows(store)
        assert store.backfill_note_link_urls() == 0
        assert store.list_url_rows() == []
    finally:
        store.close()


@pytest.mark.asyncio
async def test_unfurl_resolves_note_links_and_the_web_shows_the_destination(paths, config) -> None:
    store = open_archive_store(paths, create=True)
    assert store is not None
    quoted = make_tweet_result("2", "quoted")
    quoted["birdwatch_pivot"] = _note_pivot()
    raw = make_tweet_result("1", "quoting", quoted_tweet=quoted)
    _save(store, _timeline_tweet("1", raw))
    store.close()

    result = await _unfurl(config, paths, _x({NOTE_LINK: DESTINATION}))
    assert (result.processed, result.failed) == (1, 0)

    store = open_archive_store(paths, create=False)
    assert store is not None
    try:
        tweets = store.fetch_tweets_by_ids(["1"], include_objects=True)
        annotate_web_tweets(store, tweets)
        (tweet,) = tweets
        nested = tweet["raw_json"]["quoted_status_result"]["result"]["birdwatch_pivot"]
        attached = tweet["quoted_tweet"]["raw_json"]["birdwatch_pivot"]
        for pivot in (nested, attached):
            (entity,) = pivot["subtitle"]["entities"]
            assert entity["ref"] == {
                "type": "TimelineUrl",
                "url": NOTE_LINK,
                "urlType": "ExternalUrl",
                "expanded_url": DESTINATION,
            }
        # The saved payload keeps X's copy; only the Web copy gains the destination.
        assert "expanded_url" not in json.dumps(json.loads(store.stored_tweet_json("2")))
    finally:
        store.close()


@pytest.mark.asyncio
async def test_a_notes_history_gives_the_destination_of_the_link_saved_with_the_tweet(
    paths, config
) -> None:
    _seed_note(paths)
    await _unfurl(config, paths, _x({NOTE_LINK: DESTINATION}))

    store = open_archive_store(paths, create=False)
    assert store is not None
    try:
        # A check gives full addresses, so a later version needs no lookup.
        facet = {"type": "url", "indices": [4, 13], "replacement": "https://b.example/x"}
        store.record_community_note(
            "1", {"text": "See b.example", "facets": [facet]}, seen_at="2026-12-02T00:00:00Z"
        )
        versions = tweet_note_history(store, "1")["versions"]
        links = {
            version["text"]: version["entities"][0]["ref"].get("expanded_url")
            for version in versions
        }
        assert links == {"See b.example": None, "See example.org/fact-she…": DESTINATION}
    finally:
        store.close()
