from __future__ import annotations

import json
import sys
from collections import Counter
from typing import Any

import pytest

fastapi = pytest.importorskip("fastapi")

from tests.tweets_api.conftest import _decoded  # noqa: E402
from tweetnook.core import fastjson  # noqa: E402
from tweetnook.storage.backend import ArchiveStore  # noqa: E402
from tweetnook.storage.conversations import ConversationsMixin  # noqa: E402
from tweetnook.storage.presentation import PresentationMixin  # noqa: E402
from tweetnook.web.conversation import is_other_reply  # noqa: E402
from tweetnook.web.routes.tweets import api_tweet_thread  # noqa: E402


def _thread_object(
    tweet_id: str,
    *,
    author_id: str = "u1",
    likes: int = 0,
    quote_id: str | None = None,
) -> dict[str, Any]:
    raw: dict[str, Any] = {
        "rest_id": tweet_id,
        "legacy": {
            "favorite_count": likes,
            "extended_entities": {
                "media": [
                    {
                        "type": "video",
                        "original_info": {"width": 1600, "height": 900},
                        "video_info": {"aspect_ratio": [3, 4]},
                    }
                ]
            },
        },
    }
    if quote_id:
        raw["quoted_status_result"] = {
            "result": {
                "__typename": "TweetWithVisibilityResults",
                "tweet": {
                    "rest_id": quote_id,
                    "legacy": {
                        "extended_entities": {
                            "media": [
                                {
                                    "type": "video",
                                    "original_info": {"width": 1600, "height": 900},
                                    "video_info": {"aspect_ratio": [3, 4]},
                                }
                            ]
                        }
                    },
                },
            }
        }
    return {
        "tweet_id": tweet_id,
        "text": f"post {tweet_id}",
        "author_id": author_id,
        "author_username": f"user-{author_id}",
        "author_display_name": f"User {author_id}",
        "created_at": f"2026-01-0{min(len(tweet_id), 9)}T00:00:00Z",
        "synced_at": "2026-01-10T00:00:00Z",
        "raw_json": json.dumps(raw),
    }


class ThreadStore(ConversationsMixin, PresentationMixin):
    def attach_caption_metadata(self, media):
        for row in media:
            if row.get("media_type") == "video":
                row["captions"] = [{"language": "en", "auto": True}]

    def note_observations(self, tweet_ids):
        return {}

    def saved_tags(self, tweet_ids):
        self.tag_lookups.append(set(tweet_ids))
        saved = {
            "main": {"tags": ["Night"], "description": None},
            "quoted": {"tags": ["Quoted Topic"], "description": None},
        }
        return {tweet_id: saved[tweet_id] for tweet_id in tweet_ids if tweet_id in saved}

    def __init__(self) -> None:
        self.relation_call = 0
        self.expressions: list[str] = []
        self.query_columns: list[tuple[str, list[str] | None]] = []
        self.query_indexes: list[tuple[str, str | None]] = []
        self.quote_count_call: tuple[str, tuple[object, ...]] | None = None
        self.reply_frontier_calls: list[tuple[str, tuple[object, ...]]] = []
        self.result_rows: list[tuple[object, ...]] = []
        self.tag_lookups: list[set[str]] = []
        self.conn = self

    def _query(
        self,
        expr: str,
        params: tuple[object, ...] = (),
        *,
        cols: list[str] | None = None,
        limit: int | None = None,
        indexed_by: str | None = None,
        **_: Any,
    ) -> list[dict[str, Any]]:
        self.expressions.append(expr)
        self.query_columns.append((expr, cols))
        self.query_indexes.append((expr, indexed_by))
        if "record_type = 'tweet_relation'" in expr and "quote_of" not in expr:
            self.relation_call += 1
            if " AND tweet_id = ?" in expr and params[0] == "main" and "reply_to" in params:
                return [
                    {
                        "tweet_id": "main",
                        "target_tweet_id": "parent",
                        "relation_type": "reply_to",
                    }
                ]
            return []
        if "record_type = 'tweet_object'" in expr:
            return [
                _thread_object("main", quote_id="quoted"),
                _thread_object("parent"),
                _thread_object("child", author_id="u2", likes=1),
                _thread_object("popular", author_id="u2", likes=20),
                _thread_object("grandchild", likes=0),
                _thread_object("non-op-grandchild", author_id="u3", likes=0),
                _thread_object("great-grandchild", author_id="u4", likes=0),
            ]
        if "record_type = 'media'" in expr:
            return [
                {
                    "tweet_id": tweet_id,
                    "media_key": f"7_{tweet_id}",
                    "position": 0,
                    "media_type": "video",
                    "width": None,
                    "height": None,
                    "local_path": f"media/{tweet_id}.mp4",
                }
                for tweet_id in (
                    "main",
                    "parent",
                    "child",
                    "popular",
                    "grandchild",
                    "non-op-grandchild",
                    "great-grandchild",
                )
            ]
        if "record_type = 'tweet' AND" in expr:
            return [
                {
                    "tweet_id": "main",
                    "collection_type": "bookmark",
                    "row_key": "tweet:bookmark:main",
                },
                {"tweet_id": "main", "collection_type": "like", "row_key": "tweet:like:main"},
            ]
        if expr.startswith("row_key"):
            return [{"row_key": key, "raw_json": None} for key in params]
        return []

    def ancestor_chain(self, tweet_id: str, *, limit: int = 50) -> list[str]:
        return ["parent"] if tweet_id == "main" else []

    def execute(self, sql: str, params: tuple[object, ...]):
        if "/* tweetnook_reply_frontier */" in sql:
            self.reply_frontier_calls.append((sql, params))
            frontier_size = (len(params) - 1) // 2
            frontier = {str(value) for value in params[:frontier_size]}
            assert tuple(params[:frontier_size]) == tuple(params[frontier_size : frontier_size * 2])
            edges = [
                ("child", "main"),
                ("popular", "main"),
                ("grandchild", "child"),
                ("non-op-grandchild", "child"),
                ("great-grandchild", "grandchild"),
            ]
            parent_by_child: dict[str, str] = {}
            for child_id, parent_id in edges:
                if parent_id not in frontier:
                    continue
                parent_by_child[child_id] = min(parent_id, parent_by_child.get(child_id, parent_id))
            limit = int(params[-1])  # SQLite reads a negative one as no limit.
            self.result_rows = sorted(parent_by_child.items())[: limit if limit >= 0 else None]
            return self
        self.quote_count_call = (sql, params)
        self.result_rows = []
        return self

    def fetchone(self) -> tuple[int]:
        return (2,)

    def fetchall(self) -> list[tuple[object, ...]]:
        return self.result_rows

    def _rows_for_values(
        self,
        record_type: str,
        field: str,
        values: list[str],
        *,
        columns: list[str] | None = None,
        where: dict[str, tuple[str, ...]] | None = None,
    ) -> list[dict[str, Any]]:
        assert field == "tweet_id"
        if record_type in {"tweet_object", "tweet_relation", "tweet_hidden", "article"}:
            return []
        if "quoted" not in values:
            return []
        assert record_type == "media"
        if columns == [
            "tweet_id",
            "media_key",
            "source",
            "media_url",
            "thumbnail_url",
            "local_path",
        ]:
            return []
        assert columns == [
            "tweet_id",
            "media_key",
            "source",
            "position",
            "media_type",
            "media_url",
            "thumbnail_url",
            "width",
            "height",
            "duration_millis",
            "alt_text",
            "local_path",
            "thumbnail_local_path",
        ]
        return [
            {
                "tweet_id": "quoted",
                "media_key": "7_9",
                "position": 0,
                "media_type": "video",
                "width": 1600,
                "height": 900,
                "duration_millis": 12,
                "local_path": "media/quote.mp4",
            }
        ]


def test_api_tweet_thread_builds_parents_replies_descendants_quotes_media_and_tags():
    store = ThreadStore()

    result = _decoded(api_tweet_thread("main", store=store, _auth=True))

    assert [entry["name"] for entry in result["main"]["collections"]] == ["bookmarks", "likes"]
    assert result["saved_quote_count"] == 2
    assert result["main"]["tags"] == {"tags": ["Night"], "description": None}
    quoted = result["main"]["quoted_tweet"]
    assert quoted["tags"] == {"tags": ["Quoted Topic"], "description": None}
    assert quoted["media"][0]["download"]["path"] == "/api/v1/tweets/quoted/media/7_9"
    assert quoted["media"][0]["aspect_ratio"] == [3, 4]
    assert quoted["media"][0]["captions"] == [{"language": "en", "auto": True}]
    assert result["main"]["media"][0]["captions"] == [{"language": "en", "auto": True}]
    assert result["main"]["media"][0]["aspect_ratio"] == [3, 4]
    assert [tweet["tweet_id"] for tweet in result["parents"]] == ["parent"]
    assert result["parents"][0]["media"][0]["aspect_ratio"] == [3, 4]
    assert [reply["tweet"]["tweet_id"] for reply in result["replies"]] == ["child", "popular"]
    assert result["replies"][0]["tweet"]["media"][0]["aspect_ratio"] == [3, 4]
    descendants = result["replies"][0]["descendants"]
    assert [
        (nested["tweet"]["tweet_id"], nested["depth"], nested["parent_tweet_id"])
        for nested in descendants
    ] == [
        ("grandchild", 2, "child"),
        ("great-grandchild", 3, "grandchild"),
        ("non-op-grandchild", 2, "child"),
    ]
    assert descendants[2]["tweet"]["author"]["id"] == "u3"
    assert descendants[0]["tweet"]["media"][0]["aspect_ratio"] == [3, 4]
    assert result["replies"][1]["descendants"] == []
    assert all(not reply["collapsed"] for reply in result["replies"])
    assert result["parents_truncated"] is False
    assert result["reply_tree_truncated"] is False
    assert store.reply_frontier_calls
    first_frontier_sql, first_frontier_params = store.reply_frontier_calls[0]
    assert first_frontier_sql.count("INDEXED BY idx_archive_target_tweet_id") == 1
    assert first_frontier_sql.count("INDEXED BY idx_archive_tweet_record") == 1
    assert first_frontier_params == ("main", "main", -1)
    assert store.quote_count_call is not None
    assert store.quote_count_call[1] == ("main",)
    assert "INDEXED BY idx_archive_target_tweet_id" in store.quote_count_call[0]
    expected_columns = {
        "tweet_object": {
            "tweet_id",
            "text",
            "author_id",
            "author_username",
            "author_display_name",
            "created_at",
            "synced_at",
            "raw_json",
        },
        "media": {
            "source",
            "tweet_id",
            "media_key",
            "position",
            "media_type",
            "media_url",
            "thumbnail_url",
            "width",
            "height",
            "duration_millis",
            "alt_text",
            "local_path",
            "thumbnail_local_path",
        },
    }
    for record_type, columns in expected_columns.items():
        actual = next(
            selected
            for expr, selected in store.query_columns
            if f"record_type = '{record_type}'" in expr
        )
        assert set(actual or []) == columns
    for expr, index in store.query_indexes:
        if any(f"record_type = '{record_type}'" in expr for record_type in expected_columns):
            assert index == "idx_archive_tweet_record"


def test_api_tweet_thread_recursively_loads_and_deduplicates_saved_reply_chain(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    records = []
    for tweet_id, author_id in (("100", "u1"), ("200", "u2"), ("300", "u3"), ("400", "u4")):
        tweet = _thread_object(tweet_id, author_id=author_id)
        records.append(
            store._record(
                row_key=f"tweet_object:{tweet_id}",
                record_type="tweet_object",
                tweet_id=tweet_id,
                text=tweet["text"],
                author_id=tweet["author_id"],
                author_username=tweet["author_username"],
                author_display_name=tweet["author_display_name"],
                created_at=tweet["created_at"],
                raw_json=tweet["raw_json"],
                enrichment_state="done",
            )
        )
    for child_id, parent_id in (("200", "100"), ("300", "200"), ("400", "300")):
        records.extend(
            [
                store._record(
                    row_key=f"tweet_relation:{child_id}:reply_to:{parent_id}",
                    record_type="tweet_relation",
                    tweet_id=child_id,
                    relation_type="reply_to",
                    target_tweet_id=parent_id,
                ),
                store._record(
                    row_key=f"tweet_relation:{child_id}:thread_parent:{parent_id}",
                    record_type="tweet_relation",
                    tweet_id=child_id,
                    relation_type="thread_parent",
                    target_tweet_id=parent_id,
                ),
                store._record(
                    row_key=f"tweet_relation:{parent_id}:thread_child:{child_id}",
                    record_type="tweet_relation",
                    tweet_id=parent_id,
                    relation_type="thread_child",
                    target_tweet_id=child_id,
                ),
            ]
        )
    store._merge_records(records)

    limited_rows, limited = store.reply_subtree("100", limit=2)
    assert [row["tweet_id"] for row in limited_rows] == ["200", "300"]
    assert limited is True

    traced_sql: list[str] = []
    store.conn.set_trace_callback(traced_sql.append)
    result = _decoded(api_tweet_thread("100", store=store, _auth=True))
    store.conn.set_trace_callback(None)

    assert [reply["tweet"]["tweet_id"] for reply in result["replies"]] == ["200"]
    assert [
        (nested["tweet"]["tweet_id"], nested["depth"])
        for nested in result["replies"][0]["descendants"]
    ] == [("300", 2), ("400", 3)]
    assert result["reply_tree_truncated"] is False
    frontier_queries = [sql for sql in traced_sql if "/* tweetnook_reply_frontier */" in sql]
    assert len(frontier_queries) == 4
    assert all("INDEXED BY idx_archive_target_tweet_id" in sql for sql in frontier_queries)
    assert all("INDEXED BY idx_archive_tweet_record" in sql for sql in frontier_queries)
    assert all("WITH RECURSIVE" not in sql for sql in frontier_queries)
    store.close()


def test_api_tweet_thread_returns_every_reply_unless_limited(tmp_path):
    # Wider than one query's placeholders, and one branch deeper than Python can recurse.
    direct = [f"2{index:04d}" for index in range(600)]
    chain = [f"3{index:04d}" for index in range(sys.getrecursionlimit() + 100)]
    parent_of = {reply_id: "100" for reply_id in direct}
    parent_of |= dict(zip(chain, [direct[0], *chain], strict=False))
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store._merge_records(
        [
            store._record(
                row_key=f"tweet_relation:{reply_id}:reply_to:{parent_id}",
                record_type="tweet_relation",
                tweet_id=reply_id,
                relation_type="reply_to",
                target_tweet_id=parent_id,
            )
            for reply_id, parent_id in parent_of.items()
        ]
    )

    result = _decoded(api_tweet_thread("100", store=store, _auth=True))

    assert result["reply_tree_truncated"] is False
    branches = {reply["tweet"]["tweet_id"]: reply["descendants"] for reply in result["replies"]}
    assert sorted(branches) == direct
    assert [
        (nested["tweet"]["tweet_id"], nested["depth"], nested["parent_tweet_id"])
        for nested in branches[direct[0]]
    ] == [(reply_id, depth, parent_of[reply_id]) for depth, reply_id in enumerate(chain, start=2)]
    assert not any(branches[reply_id] for reply_id in direct[1:])

    # A limit keeps the nearest replies: all the direct ones, then two of the chain.
    limited = _decoded(api_tweet_thread("100", reply_limit=602, store=store, _auth=True))
    assert limited["reply_tree_truncated"] is True
    assert len(limited["replies"]) == 600
    [nested] = [reply["descendants"] for reply in limited["replies"] if reply["descendants"]]
    assert [reply["tweet"]["tweet_id"] for reply in nested] == chain[:2]
    every = _decoded(api_tweet_thread("100", reply_limit=len(parent_of), store=store, _auth=True))
    assert every == result
    store.close()


def test_reply_tree_deduplicates_dense_alternate_paths_per_frontier(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    records = []
    previous_level = ["root"]
    levels = []
    for depth in range(1, 7):
        current_level = [f"{depth}-{index}" for index in range(8)]
        levels.append(current_level)
        for parent_id in previous_level:
            for child_id in current_level:
                records.extend(
                    [
                        store._record(
                            row_key=f"tweet_relation:{child_id}:reply_to:{parent_id}",
                            record_type="tweet_relation",
                            tweet_id=child_id,
                            relation_type="reply_to",
                            target_tweet_id=parent_id,
                        ),
                        store._record(
                            row_key=f"tweet_relation:{child_id}:thread_parent:{parent_id}",
                            record_type="tweet_relation",
                            tweet_id=child_id,
                            relation_type="thread_parent",
                            target_tweet_id=parent_id,
                        ),
                        store._record(
                            row_key=f"tweet_relation:{parent_id}:thread_child:{child_id}",
                            record_type="tweet_relation",
                            tweet_id=parent_id,
                            relation_type="thread_child",
                            target_tweet_id=child_id,
                        ),
                    ]
                )
        previous_level = current_level
    store._merge_records(records)

    traced_sql: list[str] = []
    store.conn.set_trace_callback(traced_sql.append)
    rows, truncated = store.reply_subtree("root")
    store.conn.set_trace_callback(None)

    assert truncated is False
    assert len(rows) == 48
    assert len({row["tweet_id"] for row in rows}) == 48
    for depth, level in enumerate(levels, start=1):
        assert {row["tweet_id"] for row in rows if row["depth"] == depth} == set(level)
    frontier_queries = [sql for sql in traced_sql if "/* tweetnook_reply_frontier */" in sql]
    assert len(frontier_queries) == 7
    assert all("WITH RECURSIVE" not in sql for sql in frontier_queries)
    store.close()


def test_api_tweet_thread_parses_each_tweet_json_once_and_tolerates_malformed(monkeypatch):
    class MalformedThreadStore(ThreadStore):
        def _query(self, expr: str, params=(), **kwargs: Any) -> list[dict[str, Any]]:
            rows = super()._query(expr, params, **kwargs)
            if "record_type = 'tweet_object'" in expr:
                rows[0]["raw_json"] = "not-json"
            return rows

    original_loads = fastjson.loads
    parsed_values: list[object] = []

    def track_loads(value: object) -> Any:
        parsed_values.append(value)
        return original_loads(value)

    monkeypatch.setattr(fastjson, "loads", track_loads)
    response = api_tweet_thread("main", store=MalformedThreadStore(), _auth=True)

    # Each saved object is parsed once; the malformed main has no quote.
    saved = MalformedThreadStore()._query("record_type = 'tweet_object'")
    assert len(saved) == 7
    assert Counter(parsed_values) == Counter(row["raw_json"] for row in saved)
    main = original_loads(response.body)["main"]
    assert main["quoted_tweet"] is None
    assert set(main["metrics"].values()) == {None}


def _relation(store: ArchiveStore, tweet_id: str, relation_type: str, target_id: str):
    return store._record(
        row_key=f"tweet_relation:{tweet_id}:{relation_type}:{target_id}",
        record_type="tweet_relation",
        tweet_id=tweet_id,
        relation_type=relation_type,
        target_tweet_id=target_id,
    )


def test_ancestor_chain_follows_parent_and_thread_child_relations_and_stops_cycles(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store._merge_records(
        [
            _relation(store, "main", "reply_to", "parent"),
            # The grandparent is known only from its thread_child relation.
            _relation(store, "grandparent", "thread_child", "parent"),
            # A child's own parent relation wins over a thread_child pointing at it.
            _relation(store, "decoy", "thread_child", "main"),
            _relation(store, "grandparent", "thread_parent", "main"),
        ]
    )
    statements: list[str] = []
    store.conn.set_trace_callback(statements.append)
    assert store.ancestor_chain("main") == ["parent", "grandparent"]
    store.conn.set_trace_callback(None)
    # One statement walks the chain, with each lookup pinned to its relation index.
    assert len(statements) == 1
    assert "INDEXED BY idx_archive_tweet_record" in statements[0]
    assert "INDEXED BY idx_archive_target_tweet_id" in statements[0]
    assert store.ancestor_chain("orphan") == []
    store.close()


def test_ancestor_chain_caps_depth_at_fifty_parents(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store._merge_records([_relation(store, str(i), "reply_to", str(i + 1)) for i in range(60)])
    assert store.ancestor_chain("0") == [str(i) for i in range(1, 51)]
    for focal, truncated in (("0", True), ("10", False)):
        body = _decoded(api_tweet_thread(focal, store=store, _auth=True))
        assert body["parents_truncated"] is truncated
        assert len(body["parents"]) == 50
    store.close()


def test_api_tweet_thread_preserves_relation_only_placeholders(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store._merge_records(
        [
            store._record(
                row_key="tweet_object:main",
                record_type="tweet_object",
                tweet_id="main",
                text="main post",
                author_id="u1",
                author_username="alice",
                author_display_name="Alice",
                created_at="2026-08-10T00:00:00+00:00",
                raw_json=json.dumps({"rest_id": "main", "legacy": {}}),
                enrichment_state="done",
            ),
            store._record(
                row_key="tweet_relation:main:reply_to:missing-parent",
                record_type="tweet_relation",
                tweet_id="main",
                relation_type="reply_to",
                target_tweet_id="missing-parent",
            ),
        ]
    )

    result = _decoded(api_tweet_thread("main", store=store, _auth=True))
    missing_main = _decoded(api_tweet_thread("missing-parent", store=store, _auth=True))

    assert [parent["tweet_id"] for parent in result["parents"]] == ["missing-parent"]
    assert result["parents"][0]["availability"] == {
        "state": "not_archived",
        "reason": "not_archived",
    }
    assert result["parents"][0]["placeholder"] is True
    assert missing_main["main"]["availability"]["state"] == "not_archived"
    assert [reply["tweet"]["tweet_id"] for reply in missing_main["replies"]] == ["main"]
    with pytest.raises(fastapi.HTTPException) as exc:
        api_tweet_thread("unknown", store=store, _auth=True)
    assert exc.value.status_code == 404
    store.close()


def _reply_tweet(text: str, *, author: str = "carol", likes: int = 0, **legacy: Any) -> dict:
    prefix = "@alice "
    return {
        "author": {"username": author},
        "memberships": [],
        "media": [],
        "raw_json": {
            "legacy": {
                "full_text": prefix + text,
                "display_text_range": [len(prefix), len(prefix + text)],
                "favorite_count": likes,
                "entities": legacy.pop("entities", {}),
                **legacy,
            }
        },
    }


@pytest.mark.parametrize(
    ("tweet", "expected"),
    [
        (_reply_tweet("@grok"), True),
        (_reply_tweet("@Grok @DownloaderBot !"), True),
        (_reply_tweet("@grok\n\n@bot"), True),
        (_reply_tweet("@alice"), False),
        (_reply_tweet("@carol"), False),
        (_reply_tweet(""), False),
        (_reply_tweet("@grok is this true?"), False),
        (_reply_tweet("@grok", likes=4), True),
        (_reply_tweet("@grok", likes=5), False),
        (_reply_tweet("@grok", entities={"urls": [{"url": "https://t.co/x"}]}), False),
        (_reply_tweet("@grok", entities={"hashtags": [{"text": "tag"}]}), False),
        (_reply_tweet("@grok", is_quote_status=True), False),
        ({**_reply_tweet("@grok"), "media": [{"type": "photo"}]}, False),
        ({**_reply_tweet("@grok"), "memberships": [{"type": "bookmark"}]}, False),
        # A saved post anywhere below the reply keeps the branch in view.
        (
            {
                **_reply_tweet("@grok"),
                "descendants": [({"memberships": [{"type": "like"}]}, 2, "reply")],
            },
            False,
        ),
        ({"author": {"username": "carol"}, "raw_json": None}, False),
    ],
)
def test_is_other_reply_matches_only_low_like_mentions_of_other_accounts(tweet, expected):
    assert is_other_reply(tweet, tweet.get("descendants", []), "alice") is expected


def test_api_tweet_thread_includes_collapsed_replies_in_the_same_list(tmp_path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    tweets = {
        "100": ("alice", "a real post", 0),
        "200": ("carol", "@alice @grok", 0),
        "300": ("dave", "@alice @grok", 9),
        "400": ("erin", "@alice nice one", 0),
    }
    records = []
    for tweet_id, (author, text, likes) in tweets.items():
        start = len("@alice ") if tweet_id != "100" else 0
        raw = {
            "rest_id": tweet_id,
            "legacy": {
                "full_text": text,
                "display_text_range": [start, len(text)],
                "favorite_count": likes,
                "conversation_id_str": "100",
                "in_reply_to_status_id_str": None if tweet_id == "100" else "100",
            },
        }
        records.append(
            store._record(
                row_key=f"tweet_object:{tweet_id}",
                record_type="tweet_object",
                tweet_id=tweet_id,
                text=text,
                author_id=f"id-{author}",
                author_username=author,
                author_display_name=author.title(),
                created_at=f"2026-01-0{tweet_id[0]}T00:00:00Z",
                raw_json=json.dumps(raw),
                enrichment_state="done",
            )
        )
        if tweet_id != "100":
            records.append(
                store._record(
                    row_key=f"tweet_relation:{tweet_id}:reply_to:100",
                    record_type="tweet_relation",
                    tweet_id=tweet_id,
                    relation_type="reply_to",
                    target_tweet_id="100",
                )
            )
    store._merge_records(records)

    result = _decoded(api_tweet_thread("100", store=store, _auth=True))

    replies = result["replies"]
    assert [r["tweet"]["tweet_id"] for r in replies if not r["collapsed"]] == ["300", "400"]
    folded = [r for r in replies if r["collapsed"]]
    assert [r["tweet"]["tweet_id"] for r in folded] == ["200"]
    assert folded[0]["descendants"] == []
    assert "other_replies" not in result
    store.close()


def test_api_tweet_thread_binds_untrusted_path_id_instead_of_writing_it_into_sql():
    payload = "main' OR 1=1 --"

    class MissingStore(ConversationsMixin):
        def saved_tags(self, tweet_ids):
            return {}

        def __init__(self) -> None:
            self.queries: list[tuple[str, tuple[object, ...]]] = []
            self.conn = self

        def _query(self, expr: str, params=(), **_: Any) -> list[dict[str, Any]]:
            self.queries.append((expr, tuple(params)))
            return []

        def execute(self, _sql: str, _params: tuple[object, ...]):
            return self

        def fetchall(self) -> list[tuple[object, ...]]:
            return []

    store = MissingStore()
    with pytest.raises(fastapi.HTTPException) as exc:
        api_tweet_thread(payload, store=store, _auth=True)
    assert exc.value.status_code == 404
    assert store.queries
    assert all(payload in params for _expr, params in store.queries)
    assert all("OR 1=1" not in expr for expr, _params in store.queries)
