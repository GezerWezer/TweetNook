from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import pytest

from tweetnook.web.post_model import post_model

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "web_raw_tweets.json"


def _post(raw: dict[str, Any] | None, **fields: Any) -> dict[str, Any]:
    legacy = (raw or {}).get("legacy") or {}
    return {
        "tweet_id": "1",
        "text": legacy.get("full_text", ""),
        "author": {"id": "10", "username": "bob", "display_name": "Bob"},
        "created_at": "Sat Mar 14 12:00:00 +0000 2026",
        "synced_at": "2026-03-15T00:00:00+00:00",
        "raw_json": raw,
        "media": [],
        "availability": {"state": "available", "placeholder": False},
        **fields,
    }


def test_fixture_models_are_what_the_post_model_builds() -> None:
    fixture = json.loads(FIXTURE.read_text())

    models = [post_model(tweet, list_card=True) for tweet in copy.deepcopy(fixture["full"])]

    # The JS asset suite renders these models and requires the markup recorded from the
    # renderer that read the annotated posts directly.
    assert json.loads(json.dumps(models)) == fixture["model"]


def test_reply_text_links_metrics_and_author_come_from_the_payload() -> None:
    raw = {
        "rest_id": "1",
        "views": {"count": "1200"},
        "core": {
            "user_results": {
                "result": {
                    "legacy": {"description": "Bio", "followers_count": 7, "friends_count": 3}
                }
            }
        },
        "legacy": {
            # X moves a reply's leading handles out of the text with display_text_range.
            "full_text": "@alice @carol hello https://t.co/a",
            "display_text_range": [14, 34],
            "in_reply_to_screen_name": "alice",
            "in_reply_to_status_id_str": "9",
            "reply_count": 1,
            "retweet_count": 2,
            "quote_count": 0,
            "favorite_count": "4",
            "entities": {
                "urls": [
                    {
                        "url": "https://t.co/a",
                        "expanded_url": "https://a.example/page",
                        "display_url": "a.example/page",
                    }
                ],
                "user_mentions": [
                    {"screen_name": "Alice", "indices": [0, 6]},
                    {"screen_name": "carol", "indices": [7, 13]},
                ],
            },
        },
    }

    model = post_model(_post(raw))

    assert model["text"] == "hello https://t.co/a"
    assert model["display"]["text_preview"] is None
    assert model["display"]["long_text"] is False
    assert model["display"]["has_attachment"] is False
    assert model["links"] == [
        {
            "url": "https://t.co/a",
            "expanded_url": "https://a.example/page",
            "display_url": "a.example/page",
        }
    ]
    # Mention entities spell the handles; the replied-to author is not repeated.
    assert model["reply_to"] == ["Alice", "carol"]
    assert model["in_reply_to"] == {"tweet_id": "9", "username": "alice"}
    assert model["metrics"] == {
        "replies": 1,
        "reposts": 2,
        "quotes": 0,
        "likes": 4,
        "bookmarks": None,
        "views": 1200,
    }
    assert model["author"] == {
        "id": "10",
        "username": "bob",
        "display_name": "Bob",
        "description": "Bio",
        "followers_count": 7,
        "following_count": 3,
    }
    assert model["created_at"] == "2026-03-14T12:00:00Z"
    assert model["display"]["text_missing"] is False
    assert model["card"] is None and model["note"] is None
    assert "raw_json" not in model


@pytest.mark.parametrize(
    ("user", "expected"),
    [
        ({"is_blue_verified": True}, "blue"),
        # The checkmark X gave out before paid verification.
        ({"is_blue_verified": False, "legacy": {"verified": True}}, "blue"),
        ({"is_blue_verified": True, "verification": {"verified_type": "Business"}}, "business"),
        # X leaves every flag false on some organizations and names only their type.
        (
            {
                "is_blue_verified": False,
                "verification": {"verified": False, "verified_type": "Government"},
            },
            "government",
        ),
        ({"legacy": {"verified_type": "Business"}}, "business"),
        ({"is_blue_verified": True, "verification": {"verified_type": "Later"}}, "blue"),
        ({"is_blue_verified": False, "verification": {"verified": False}}, None),
        ({}, None),
    ],
)
def test_author_carries_the_badge_x_showed(user: dict, expected: str | None) -> None:
    raw = {"rest_id": "1", "core": {"user_results": {"result": user}}, "legacy": {}}

    assert post_model(_post(raw))["author"].get("verified_type") == expected


def test_long_posts_preview_the_text_x_showed_and_link_note_urls() -> None:
    short = "word " * 55
    long_text = "word " * 70 + "https://t.co/b"
    legacy_url = {"url": "https://t.co/a", "expanded_url": "https://a.example", "indices": [0, 1]}
    note_url = {"url": "https://t.co/b", "expanded_url": "https://b.example", "display_url": "b"}
    raw = {
        "rest_id": "1",
        "legacy": {
            "full_text": short,
            "display_text_range": [0, len(short)],
            "entities": {"urls": [legacy_url]},
        },
        "note_tweet": {
            "is_expandable": True,
            "note_tweet_results": {
                "result": {"text": long_text, "entity_set": {"urls": [legacy_url, note_url]}}
            },
        },
    }

    model = post_model(_post(raw, text=long_text))

    assert model["text"] == long_text
    assert model["display"]["text_preview"] == short.rstrip()
    assert model["display"]["expandable"] is True
    assert model["display"]["long_text"] is True
    assert model["links"] == [
        {
            "url": "https://t.co/a",
            "expanded_url": "https://a.example",
            "display_url": "https://a.example",
        },
        {"url": "https://t.co/b", "expanded_url": "https://b.example", "display_url": "b"},
    ]


def test_dates_become_utc_iso_and_unreadable_ones_null() -> None:
    offset = post_model(_post(None, created_at="Sat Mar 14 23:30:00 -0200 2026"))
    impossible = post_model(_post(None, created_at="Mon Feb 30 10:00:00 +0000 2026"))

    assert offset["created_at"] == "2026-03-15T01:30:00Z"
    # The API sends one time format; X's original string stays in /raw.
    assert impossible["created_at"] is None


def test_memberships_list_every_collection_with_utc_times() -> None:
    memberships = [
        {
            "type": "bookmark",
            "folder_id": "f1",
            "added_at": "2026-03-01T10:00:00.123456+00:00",
            "synced_at": "2026-03-02T00:00:00+00:00",
        },
        {
            "type": "like",
            "folder_id": None,
            "added_at": None,
            "synced_at": "2026-03-03T08:30:00+02:00",
        },
    ]
    saved = post_model(_post(None, memberships=memberships, hidden=False))
    nested = post_model(_post(None))

    assert saved["collections"] == [
        {
            "name": "bookmarks",
            "added_at": "2026-03-01T10:00:00Z",
            "synced_at": "2026-03-02T00:00:00Z",
            "folder_id": "f1",
        },
        {"name": "likes", "added_at": None, "synced_at": "2026-03-03T06:30:00Z", "folder_id": None},
    ]
    assert saved["hidden"] is False
    # The shown copy's capture time, to the second.
    assert saved["synced_at"] == "2026-03-15T00:00:00Z"
    # A post read without memberships, as a quoted or reposted one is, says so with null.
    assert nested["collections"] is None and nested["hidden"] is None


def test_availability_keeps_the_state_and_reason_and_the_post_says_it_is_a_placeholder() -> None:
    gone = post_model(
        _post(
            None,
            text="",
            availability={
                "state": "unavailable",
                "reason": "suspended_account",
                "message": "This tweet is from a suspended account.",
                "placeholder": True,
                "confirmed": True,
            },
        )
    )

    assert gone["availability"] == {"state": "unavailable", "reason": "suspended_account"}
    assert gone["placeholder"] is True
    assert set(gone["display"]) == {
        "text_preview",
        "long_text",
        "has_attachment",
        "expandable",
        "text_missing",
        "note_history",
    }


def test_link_names_fall_back_to_the_link_itself() -> None:
    raw = {
        "rest_id": "1",
        "legacy": {
            "full_text": "a b",
            "entities": {
                "urls": [
                    {"url": "https://t.co/a", "expanded_url": "https://a.example/x"},
                    {"url": "https://t.co/b"},
                ]
            },
        },
    }

    assert post_model(_post(raw))["links"] == [
        {
            "url": "https://t.co/a",
            "expanded_url": "https://a.example/x",
            "display_url": "https://a.example/x",
        },
        {
            "url": "https://t.co/b",
            "expanded_url": "https://t.co/b",
            "display_url": "https://t.co/b",
        },
    ]


def test_a_post_with_nothing_captured_is_text_missing() -> None:
    empty = post_model(_post({"rest_id": "1", "legacy": {"full_text": "  "}}, text=""))
    placeholder = post_model(
        _post(None, text="", availability={"state": "unavailable", "placeholder": True})
    )

    assert empty["display"]["text_missing"] is True
    # A placeholder explains itself, so it is not also shown as missing text.
    assert placeholder["display"]["text_missing"] is False


def test_list_cards_keep_only_the_media_card_and_article_fields_they_draw() -> None:
    download = {"state": "done", "local_path": "media/a.mp4", "sha256": "x", "byte_size": 9}
    media = {
        "media_key": "7_5",
        "type": "video",
        "url": "u",
        "variants": [{"url": "v"}],
        "download": download,
    }
    bindings = [
        {"key": "title", "value": {"string_value": "Title"}},
        {"key": "player_url", "value": {"string_value": "https://player"}},
    ]
    article = {"title": "A", "content_text": "word " * 200, "content_state": {"blocks": []}}
    raw = {
        "rest_id": "1",
        "legacy": {"full_text": "card"},
        "card": {
            "rest_id": "card://1",
            "legacy": {"name": "summary", "url": "https://t.co/c", "binding_values": bindings},
        },
    }
    tweet = _post(
        raw,
        media=[media],
        urls=[{"short_url": "https://t.co/x"}],
        article=copy.deepcopy(article),
    )

    listed = post_model(copy.deepcopy(tweet), list_card=True)
    thread = post_model(copy.deepcopy(tweet))

    assert listed["media"] == [
        {
            "media_key": "7_5",
            "type": "video",
            "url": "u",
            "download": {"path": "/api/v1/tweets/1/media/7_5"},
        }
    ]
    assert "urls" not in listed
    assert listed["card"] == {
        "type": "summary",
        "title": "Title",
        "description": None,
        "domain": None,
        "url": "https://t.co/c",
        "image": None,
    }
    assert listed["article"]["content_text"] == ("word " * 200)[:600]
    assert listed["article"]["content_preview"] is True
    assert "content_state" not in listed["article"]
    # The post view keeps the full article body.
    assert thread["article"] == article


def test_a_long_post_drops_its_trailing_card_link_and_previews_x_text() -> None:
    url = "https://t.co/story"
    preview = f"An archived preview \U0001f642 See {url} for the original."
    raw = {
        "rest_id": "1",
        "note_tweet": {"is_expandable": True},
        "card": {"url": url},
        "legacy": {
            "full_text": f"{preview} {url}",
            "display_text_range": [0, len(preview)],
            "entities": {
                "urls": [
                    {
                        "url": url,
                        "expanded_url": "https://example.com/story",
                        "display_url": "example.com/story",
                    }
                ]
            },
        },
    }

    model = post_model(_post(raw, text=f"{preview}\n\nThe saved continuation.\n\n{url}"))

    assert model["text"] == f"{preview}\n\nThe saved continuation."
    assert model["display"]["text_preview"] == preview
    assert model["display"]["expandable"] is True
    assert model["display"]["has_attachment"] is True
    assert model["links"] == [
        {
            "url": url,
            "expanded_url": "https://example.com/story",
            "display_url": "example.com/story",
        }
    ]


def _reply(text, prefix, primary, mentions=None):
    legacy = {
        "full_text": text,
        "in_reply_to_status_id_str": "parent",
        "in_reply_to_screen_name": primary,
    }
    if prefix is not None:
        legacy["display_text_range"] = [prefix, len(text)]
    if mentions is not None:
        legacy["entities"] = {"user_mentions": mentions}
    return {"rest_id": "1", "legacy": legacy}


def _mention(text, name):
    start = text.index(f"@{name}")
    return {"screen_name": name, "indices": [start, start + len(name) + 1]}


TWO = "@first @second body @bodymention"
THREE = "@first @second @third body"
DUPLICATES = "@FIRST @second @first body"
SOURCE = "@first @second @body has an intentional leading mention"


@pytest.mark.parametrize(
    ("raw", "text", "shown", "recipients"),
    [
        # Handles before the display range, spelled as their entities spell them.
        (
            _reply(
                TWO, 15, "first", [_mention(TWO, n) for n in ("bodymention", "second", "first")]
            ),
            TWO,
            "body @bodymention",
            ["first", "second"],
        ),
        # Malformed entity indices fall back to the handles in the prefix.
        (
            _reply(
                TWO,
                15,
                "first",
                [
                    {"screen_name": "first", "indices": {"start": 0, "end": 6}},
                    {"screen_name": "second", "indices": 7},
                ],
            ),
            TWO,
            "body @bodymention",
            ["first", "second"],
        ),
        (
            _reply(THREE, 22, "first", [_mention(THREE, n) for n in ("first", "second", "third")]),
            THREE,
            "body",
            ["first", "second", "third"],
        ),
        # Case-insensitive duplicates, including the replied-to author, appear once.
        (
            _reply(
                DUPLICATES,
                22,
                "SECOND",
                [_mention(DUPLICATES, n) for n in ("FIRST", "second", "first")],
            ),
            DUPLICATES,
            "body",
            ["FIRST", "second"],
        ),
        # A range starting at 0 keeps a leading mention as part of the body.
        (
            _reply("@body is intentional", 0, "primary", []),
            "@body is intentional",
            "@body is intentional",
            ["primary"],
        ),
        # Without a range, the leading handles are the recipients.
        (
            _reply("@old @primary body @notrecipient", None, "primary"),
            "@old @primary body @notrecipient",
            "body @notrecipient",
            ["old", "primary"],
        ),
        # A flat v1.1 payload names only the replied-to author.
        (
            {"full_text": "@old @primary body", "in_reply_to_screen_name": "primary"},
            "@old @primary body",
            "body",
            ["old", "primary"],
        ),
        # Saved text that doesn't start with the payload's prefix is left whole.
        (
            _reply(SOURCE, len("@first @second "), "first"),
            "@body has an intentional leading mention",
            "@body has an intentional leading mention",
            ["first", "second"],
        ),
    ],
)
def test_replies_move_their_leading_handles_into_recipients(raw, text, shown, recipients) -> None:
    model = post_model(_post(raw, text=text))

    assert model["text"] == shown
    assert model["reply_to"] == recipients


@pytest.mark.parametrize(
    "raw",
    [
        {"rest_id": "1", "legacy": {"full_text": "@ordinary mention"}},
        {
            "rest_id": "1",
            "legacy": {
                "full_text": "@ordinary @body",
                "display_text_range": [10, 15],
                "entities": {"user_mentions": [{"screen_name": "ordinary", "indices": [0, 9]}]},
            },
        },
    ],
)
def test_a_post_that_is_not_a_reply_keeps_its_leading_mentions(raw) -> None:
    model = post_model(_post(raw))

    assert model["text"] == raw["legacy"]["full_text"]
    assert model["reply_to"] == []
    assert model["in_reply_to"] is None


def test_a_reply_ending_in_emoji_is_shown_whole_without_a_preview() -> None:
    # X counts each emoji as one in the range: 7 for the handle, then "so good " and two emoji.
    text = "@first so good \U0001f62d\U0001f62d"
    raw = _reply(text, 7, "first")
    raw["legacy"]["display_text_range"] = [7, 17]

    model = post_model(_post(raw, text=text))

    assert model["text"] == "so good \U0001f62d\U0001f62d"
    assert model["display"]["text_preview"] is None
    assert model["reply_to"] == ["first"]


def test_the_payloads_entity_layer_is_decoded_once() -> None:
    raw = {"rest_id": "1", "legacy": {"full_text": "x"}}
    text = "Fish &amp; chips &lt;3 &quot;yes&quot; &apos;ok&apos; &amp;lt; &unknown;"

    model = post_model(_post(raw, text=text))

    assert model["text"] == "Fish & chips <3 \"yes\" 'ok' &lt; &unknown;"


def test_previews_cut_long_text_at_a_word_or_before_a_split_emoji() -> None:
    words = post_model(_post(None, text="word " * 55 + "straddling the limit"))
    emoji = post_model(_post(None, text="x" * 279 + "\U0001f642 and more"))
    short = post_model(_post(None, text="word " * 56))

    # 280 UTF-16 units end inside "straddling", so the preview is the 55 whole words before it.
    assert words["display"]["text_preview"] == ("word " * 55).strip()
    assert words["display"]["long_text"] is True
    # The emoji's two units straddle the limit; the preview stops before it.
    assert emoji["display"]["text_preview"] == "x" * 279
    assert short["display"]["text_preview"] is None


def _card_raw(image_key: str, remote: str) -> dict[str, Any]:
    bindings = [
        {"key": "title", "value": {"string_value": "A saved story"}},
        {"key": image_key, "value": {"image_value": {"url": remote}}},
    ]
    return {
        "rest_id": "1",
        "legacy": {"full_text": "story"},
        "card": {"legacy": {"name": "summary_large_image", "binding_values": bindings}},
    }


def test_card_pictures_link_only_matching_archived_copies() -> None:
    remote = "https://example.com/card.jpg"

    def image(card_media: list[dict[str, Any]], media: list[dict[str, Any]] | None = None) -> Any:
        tweet = _post(_card_raw("thumbnail_image_large", remote), card_media=card_media)
        if media is not None:
            tweet["media"] = media
        return post_model(tweet)["card"]["image"]

    assert image([]) is None
    card = {"media_key": "link-card:ab", "url": remote, "download": {"local_path": "media/1/c.jpg"}}
    assert image([card]) == "/api/v1/tweets/1/media/link-card%3Aab"
    # A video poster matches by its thumbnail URL.
    poster = {
        "media_key": "7_2",
        "thumbnail_url": remote,
        "download": {"thumbnail_local_path": "media/1/7_2_thumb.jpg"},
    }
    assert image([poster]) == "/api/v1/tweets/1/media/7_2/poster"
    # The post's own media can hold the picture when the card's copy wasn't saved separately.
    own = {"media_key": "3_3", "url": remote, "download": {"local_path": "media/1/3_3.jpg"}}
    assert image([], [own]) == "/api/v1/tweets/1/media/3_3"
    other = {**card, "url": "https://example.com/other.jpg"}
    assert image([other]) is None
    # Nothing is offered until the file is saved, or for an item the route can't look up.
    assert image([{**card, "download": {"local_path": None}}]) is None
    assert image([{"url": remote, "download": {"local_path": "media/1/c.jpg"}}]) is None


def test_saved_card_media_counts_as_something_to_show() -> None:
    raw = {"rest_id": "1", "legacy": {"full_text": ""}}
    saved = {"download": {"local_path": "media/card.jpg"}}

    assert post_model(_post(raw, text="", card_media=[saved]))["display"]["text_missing"] is False
    assert post_model(_post(raw, text=""))["display"]["text_missing"] is True


def test_media_files_are_post_scoped_api_paths_in_lists_and_full_posts() -> None:
    saved = {
        "media_key": "a b",
        "download": {"local_path": "media/1/a.mp4", "thumbnail_local_path": "media/1/p.jpg"},
    }
    tweet = _post(None, media=[dict(saved)], article={"title": "A", "media": [dict(saved)]})
    served = {
        "path": "/api/v1/tweets/1/media/a%20b",
        "thumbnail_path": "/api/v1/tweets/1/media/a%20b/poster",
    }

    for model in (post_model(tweet), post_model(tweet, list_card=True)):
        assert model["media"][0]["download"] == served
        assert model["article"]["media"][0]["download"] == served
    # Where the file sits in the data folder never reaches the payload.
    nested = _post(None, media=[{"media_key": "3_1", "download": {"local_path": "x/../y.jpg"}}])
    assert post_model(nested)["media"][0]["download"] == {"path": "/api/v1/tweets/1/media/3_1"}


def test_media_dimensions_are_numbers_though_the_archive_stores_text() -> None:
    saved = {"media_key": "3_1", "width": "1200", "height": "800", "duration_millis": "4000"}
    unreadable = {"media_key": "3_2", "width": "wide", "height": None, "duration_millis": 12}

    model = post_model(_post({"rest_id": "1", "legacy": {}}, media=[saved, unreadable]))

    sizes = [
        tuple(item[key] for key in ("width", "height", "duration_millis"))
        for item in model["media"]
    ]
    assert sizes == [(1200, 800, 4000), (None, None, 12)]


def test_every_post_time_is_iso_utc_or_null() -> None:
    model = post_model(
        _post(
            None,
            created_at="sometime in March",
            synced_at="2026-03-15T00:00:00",
            article={"title": "A", "published_at": "2026-03-01T12:30:00+00:00"},
        )
    )

    assert model["created_at"] is None
    assert model["synced_at"] == "2026-03-15T00:00:00Z"
    assert model["article"]["published_at"] == "2026-03-01T12:30:00Z"


@pytest.mark.parametrize("status", ["preview_only", "body_present"])
def test_conversations_preserve_saved_article_extent_even_inside_quotes(status):
    article = {"status": status, "content_text": "excerpt"}
    if status == "body_present":
        article.update(content_text="body " * 200, content_state={"blocks": []})
    tweet = _post(None, article=article, quoted_tweet=_post(None, article=article))
    whole = post_model(tweet)
    listed = post_model(tweet, list_card=True)
    for item in (whole, whole["quoted_tweet"]):
        assert item["article"] == article
    for item in (listed, listed["quoted_tweet"]):
        assert item["article"]["status"] == status
        assert item["article"]["content_text"] == article["content_text"][:600]
        assert "content_state" not in item["article"]
