import json
import sqlite3

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import make_tweet_result
from tweetnook.core.timeline_parsing import TimelineTweet
from tweetnook.storage.backend import ArchiveStore
from tweetnook.storage.web_cards import write_web_cards
from tweetnook.web import card_cache
from tweetnook.web.deps import get_store
from tweetnook.web.routes.tweets import router as tweets_router

NOTE_LINK = "https://t.co/note1"
DESTINATION = "https://example.org/fact-sheets/2026/a-long-path"
CARD_TABLES = (
    "captions",
    "archive",
    "community_notes",
    "tweet_checks",
    "post_tags",
    "post_descriptions",
)


def _member(store: ArchiveStore, tweet_id: str, text: str, ts: int) -> None:
    raw = {"rest_id": tweet_id, "legacy": {"full_text": text}}
    store._merge_records(
        [
            store._record(
                row_key=f"tweet:like::{tweet_id}",
                record_type="tweet",
                tweet_id=tweet_id,
                collection_type="like",
                text=text,
                created_at_ts=ts,
                raw_json=json.dumps(raw),
            )
        ]
    )


def _like(store: ArchiveStore, tweet_id: str, raw: dict) -> None:
    tweet = TimelineTweet(
        tweet_id=tweet_id,
        text=raw["legacy"]["full_text"],
        author_id="100",
        author_username="user100",
        author_display_name="User 100",
        created_at="Sat Mar 14 00:00:00 +0000 2026",
        sort_index=tweet_id,
        raw_json=raw,
    )
    store.persist_page(
        operation="Likes",
        collection_type="like",
        cursor_in=None,
        cursor_out=None,
        http_status=200,
        raw_json={},
        tweets=[tweet],
        last_head_tweet_id=tweet_id,
        backfill_cursor=None,
        backfill_incomplete=False,
    )


def _write(store: ArchiveStore, sql: str, params: tuple = ()) -> None:
    with store.transaction():
        store.conn.execute(sql, params)


@pytest.fixture
def store(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    yield store
    store.close()


@pytest.fixture
def client(store):
    app = FastAPI()
    app.include_router(tweets_router)
    app.dependency_overrides[get_store] = lambda: store
    with TestClient(app) as client:
        yield client


@pytest.fixture
def builds(store, monkeypatch) -> list[list[str]]:
    """The posts each page had to build a card for."""
    calls: list[list[str]] = []
    real_fetch = store.fetch_tweets_by_ids

    def tracking_fetch(ids, **kwargs):
        calls.append(list(ids))
        return real_fetch(ids, **kwargs)

    monkeypatch.setattr(store, "fetch_tweets_by_ids", tracking_fetch)
    return calls


def _page(client: TestClient, query: str = "collection=all&sort=newest") -> dict:
    response = client.get(f"/api/v1/tweets?{query}")
    card_cache._WRITER.submit(lambda: None).result()  # Let the stored cards land.
    return response.json()


def test_a_write_retires_only_the_cards_of_the_posts_it_changes(store, client, builds) -> None:
    _member(store, "1", "first", 1)
    _member(store, "2", "second", 2)
    built = _page(client)
    builds.clear()

    assert _page(client) == built
    assert builds == []
    liked = _page(client, "collection=likes&sort=newest")
    assert builds == []  # Every list serves the one card each post has.
    assert liked["tweets"] == built["tweets"]
    assert [entry["name"] for entry in liked["tweets"][0]["collections"]] == ["likes"]

    _member(store, "1", "first, edited", 1)
    builds.clear()
    changed = _page(client)
    assert builds == [["1"]]
    assert [tweet["text"] for tweet in changed["tweets"]] == ["second", "first, edited"]
    assert changed["tweets"][0] == built["tweets"][0]


def test_note_and_check_writes_retire_cards_from_a_plain_connection(store, client, builds) -> None:
    _member(store, "1", "first", 1)
    _member(store, "2", "second", 2)
    _page(client)
    builds.clear()
    # The triggers call no Python function, so a plain connection, like the sqlite3
    # shell, records what it changes too.
    conn = sqlite3.connect(store.db_path)
    try:
        with conn:
            conn.execute(
                "INSERT INTO tweet_checks (tweet_id, checked_at, outcome) VALUES ('9', 't', 'ok')"
            )
        _page(client)
        assert builds == []  # A post on no card.

        with conn:
            conn.execute(
                "INSERT INTO community_notes (tweet_id, text_hash, text, raw_json, "
                "first_seen_at, last_seen_at) VALUES ('1', 'h', 'note', '{}', 't', 't')"
            )
        _page(client)
        assert builds == [["1"]]

        builds.clear()
        with conn:
            conn.execute(
                "INSERT INTO tweet_checks (tweet_id, checked_at, outcome) VALUES ('2', 't', 'ok')"
            )
        _page(client)
        assert builds == [["2"]]
    finally:
        conn.close()


def test_a_change_to_a_quoted_post_retires_the_quoting_card(store, client, builds) -> None:
    _like(store, "1", make_tweet_result("1", "quoting", quoted_tweet=make_tweet_result("2", "x")))
    assert _page(client)["tweets"][0]["quoted_tweet"]["text"] == "x"
    builds.clear()

    _write(
        store,
        "UPDATE archive SET text = 'quoted, edited', raw_json = ?, enrichment_state = 'done' "
        "WHERE row_key = 'tweet_object:2'",
        (json.dumps(make_tweet_result("2", "quoted, edited")),),
    )
    card = _page(client)["tweets"][0]
    assert builds == [["1"]]
    assert card["quoted_tweet"]["text"] == "quoted, edited"


def test_resolving_a_note_link_retires_the_card_that_shows_it(store, client, builds) -> None:
    raw = make_tweet_result("1", "noted")
    raw["birdwatch_pivot"] = {
        "subtitle": {
            "text": "See example.org/fact-she…",
            "entities": [
                {
                    "fromIndex": 4,
                    "toIndex": 25,
                    "ref": {"type": "TimelineUrl", "url": NOTE_LINK, "urlType": "ExternalUrl"},
                }
            ],
        }
    }
    _like(store, "1", raw)
    assert _page(client)["tweets"][0]["note"]["links"][0]["expanded_url"] is None
    builds.clear()

    # What the unfurl job writes once it has followed the link. The URL row is shared
    # by every post that links it, so it names no post.
    _write(store, "UPDATE archive SET final_url = ? WHERE record_type = 'url'", (DESTINATION,))
    card = _page(client)["tweets"][0]
    assert builds == [["1"]]
    assert card["note"]["links"][0]["expanded_url"] == DESTINATION


def test_a_card_built_before_a_write_is_never_stored_or_served(store) -> None:
    _member(store, "1", "post 1", 1)
    _like(store, "2", make_tweet_result("2", "post 2", quoted_tweet=make_tweet_result("7", "x")))
    _member(store, "3", "post 3", 3)
    scope = card_cache.CARD_FORMAT
    generation, stored = store.web_cards(["1", "2", "3"], scope)
    assert stored == {}
    cards, sources = card_cache.build_feed_cards(store, ["1", "2", "3"])

    # Writes that land while the cards are built: one to a post, one to the post that
    # the second card quotes.
    _member(store, "1", "post 1, edited", 1)
    _write(store, "UPDATE archive SET text = 'edited' WHERE row_key = 'tweet_object:7'")
    write_web_cards(store.db_path, scope, generation, cards, sources)

    _, stored = store.web_cards(["1", "2", "3"], scope)
    assert stored == {"3": cards["3"]}
    rows = store.conn.execute("SELECT tweet_id FROM tweetnook_web_cards").fetchall()
    assert [row[0] for row in rows] == ["3"]


def test_opening_an_archive_with_older_card_triggers_replaces_them(tmp_path) -> None:
    db_path = tmp_path / "archive.db"
    ArchiveStore(db_path, create=True).close()
    # A current archive given v1.6.0's card tables and triggers: they only advance the
    # generation, cover the three tables cards were built from then, and stored cards have
    # no record of what they show. test_release_upgrades.py upgrades a real one.
    conn = sqlite3.connect(db_path)
    with conn:
        for (name,) in conn.execute(
            "SELECT name FROM sqlite_master WHERE type = 'trigger' "
            "AND name LIKE 'tweetnook_web_card%'"
        ).fetchall():
            conn.execute(f'DROP TRIGGER "{name}"')
        conn.execute("DROP TABLE tweetnook_web_card_changes")
        conn.execute("DROP TABLE tweetnook_web_card_sources")
        for table in ("archive", "community_notes", "tweet_checks"):
            for event in ("INSERT", "UPDATE", "DELETE"):
                conn.execute(
                    f"CREATE TRIGGER tweetnook_web_cards_{table}_{event.lower()} "
                    f"AFTER {event} ON {table} BEGIN UPDATE tweetnook_web_cards_state "
                    "SET generation = generation + 1 WHERE id = 1; END"
                )
        conn.execute("INSERT INTO tweetnook_web_cards VALUES ('1', 'post-2:all', 0, x'7b7d')")
    conn.close()

    store = ArchiveStore(db_path, create=False)
    triggers = {
        name
        for (name,) in store.conn.execute(
            "SELECT name FROM sqlite_master WHERE type = 'trigger' "
            "AND name LIKE 'tweetnook_web_card%'"
        )
    }
    assert triggers == {
        f"tweetnook_web_card_changes_{table}_{event}"
        for table in CARD_TABLES
        for event in ("insert", "update", "delete")
    }
    assert store.conn.execute("SELECT COUNT(*) FROM tweetnook_web_cards").fetchone()[0] == 0
    generation, _ = store.web_cards([], "post-2:all")
    cards = {tweet_id: b"{}" for tweet_id in ("1", "2", "3")}
    write_web_cards(db_path, "post-2:all", generation, cards, {"1": set(), "2": set(), "3": set()})
    store.close()

    # Once the triggers are current, opening the archive keeps what it stored.
    store = ArchiveStore(db_path, create=False)
    try:
        assert store.web_cards(["1", "2", "3"], "post-2:all")[1] == cards
        # The tables v1.6.0 didn't have retire cards too.
        store.set_post_tags("1", ["Nature"])
        assert store.web_cards(["1", "2", "3"], "post-2:all")[1].keys() == {"2", "3"}
        store.set_post_tags("2", [], description="A field")
        assert store.web_cards(["1", "2", "3"], "post-2:all")[1].keys() == {"3"}
    finally:
        store.close()


def test_the_first_cards_a_process_stores_delete_other_formats(store, client, monkeypatch) -> None:
    monkeypatch.setattr(card_cache, "_formats_swept", False)
    _member(store, "1", "first", 1)
    current = card_cache.CARD_FORMAT
    generation, _ = store.web_cards([], current)
    # Older formats, among them the per-list scopes cards were once stored under, and
    # names that start with the current one.
    older = {"post-1:all", "post-2:like", f"{current}:all", f"{current}0"}
    for scope in {*older, current}:
        # Posts the page doesn't list, and for the older formats the one it does.
        cards = {"8": b"{}"} if scope == current else {"1": b"{}", "8": b"{}"}
        write_web_cards(
            store.db_path, scope, generation, cards, {tweet_id: {"7"} for tweet_id in cards}
        )

    def stored(table: str) -> set[tuple[str, str]]:
        rows = store.conn.execute(f"SELECT scope, tweet_id FROM {table}").fetchall()
        return {(row["scope"], row["tweet_id"]) for row in rows}

    both = {(scope, tweet_id) for scope in older for tweet_id in ("1", "8")} | {(current, "8")}
    assert stored("tweetnook_web_cards") == stored("tweetnook_web_card_sources") == both

    _page(client)
    assert stored("tweetnook_web_cards") == {(current, "1"), (current, "8")}
    assert stored("tweetnook_web_card_sources") == {(current, "8")}


def test_search_and_browse_pages_serve_the_same_stored_cards(store, client, builds) -> None:
    _member(store, "1", "apple pie", 1)
    _member(store, "2", "apple apple tart", 2)
    built = _page(client, "collection=all&sort=relevance&q=apple")
    builds.clear()
    reused = _page(client, "collection=all&sort=relevance&q=apple")
    browsed = _page(client)
    assert reused == built
    assert builds == []
    by_id = {tweet["tweet_id"]: tweet for tweet in built["tweets"]}
    assert by_id.keys() == {"1", "2"}
    assert {tweet["tweet_id"]: tweet for tweet in browsed["tweets"]} == by_id
    assert built["highlight_terms"] == ["apple"]


def test_one_post_is_its_feed_card_and_reuses_the_stored_one(store, client, builds) -> None:
    _like(store, "1", make_tweet_result("1", "quoting", quoted_tweet=make_tweet_result("2", "x")))

    response = client.get("/api/v1/tweets/1")
    card_cache._WRITER.submit(lambda: None).result()

    assert response.status_code == 200
    post = response.json()
    assert (post["tweet_id"], post["text"]) == ("1", "quoting")
    assert [entry["name"] for entry in post["collections"]] == ["likes"]
    assert post["quoted_tweet"]["text"] == "x"
    builds.clear()
    assert client.get("/api/v1/tweets/1").json() == post
    assert builds == []
    # A filter-free feed page serves the same stored card.
    assert _page(client)["tweets"] == [post]
    assert builds == []


def test_one_post_outside_every_collection_comes_from_its_object(store, client) -> None:
    _like(store, "1", make_tweet_result("1", "quoting", quoted_tweet=make_tweet_result("2", "x")))

    post = client.get("/api/v1/tweets/2").json()

    assert (post["tweet_id"], post["text"]) == ("2", "x")
    assert post["collections"] == []
    assert client.get("/api/v1/tweets/3").status_code == 404


def test_lookup_returns_posts_in_the_order_asked_and_names_the_missing(store, client) -> None:
    _like(store, "1", make_tweet_result("1", "quoting", quoted_tweet=make_tweet_result("2", "x")))
    one = client.get("/api/v1/tweets/1").json()
    two = client.get("/api/v1/tweets/2").json()

    response = client.get("/api/v1/tweets/lookup?ids=2, 3,1,2")

    assert response.status_code == 200
    assert response.json() == {"tweets": [two, one], "missing": ["3"]}
    assert client.get("/api/v1/tweets/lookup?ids=3").json() == {"tweets": [], "missing": ["3"]}


@pytest.mark.parametrize(
    "ids",
    ["", ",", "1,abc", "12345678901234567890123", ",".join(str(n) for n in range(1, 102))],
)
def test_lookup_rejects_lists_that_are_not_up_to_100_post_ids(client, ids) -> None:
    response = client.get("/api/v1/tweets/lookup", params={"ids": ids})

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "invalid_request"
    assert response.json()["detail"]["errors"][0]["loc"] == ["query", "ids"]
