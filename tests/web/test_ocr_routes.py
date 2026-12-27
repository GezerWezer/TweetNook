"""The public API's view of text read from post media."""

from __future__ import annotations

from tests.search.conftest import _real_store, _row
from tweetnook.storage.ocr import OcrLine, OcrPart, OcrReading, OcrTarget
from tweetnook.web.routes import ocr, tweets

BOX = ((4, 8), (90, 8), (90, 30), (4, 30))
WORDS = ((0.0, 0.2), (0.25, 0.4), (0.45, 0.7), (0.75, 1.0))


def _seed(tmp_path):
    store = _real_store(tmp_path, [_row("1", "a meme"), _row("2", "a clip"), _row("3", "plain")])
    store.save_ocr(
        OcrTarget("1", "3_1", 0, OcrPart.IMAGE, "media/1/1.jpg"),
        [
            OcrReading(
                640,
                480,
                (OcrLine("When the build passes", 0.92, BOX, WORDS),),
            )
        ],
        reader="test-reader",
    )
    clip = OcrTarget("2", "7_2", 0, OcrPart.FRAMES, "media/2/2.mp4")
    store.save_ocr(
        clip,
        [
            OcrReading(1280, 720, (OcrLine("Intro title", 0.8, BOX),), time_ms=0),
            OcrReading(
                1280,
                720,
                (
                    OcrLine("the build is green", 0.88, BOX),
                    OcrLine("Deploy log", 0.9, ((4, 40), (90, 40), (90, 62), (4, 62))),
                ),
                time_ms=6000,
            ),
        ],
        reader="test-reader",
    )
    return store


def test_a_posts_media_text_lists_its_parts_and_lines(tmp_path, make_web_client):
    store = _seed(tmp_path)
    try:
        client = make_web_client(ocr.router, store=store)
        meme = client.get("/api/v1/tweets/1/ocr")
        unread = client.get("/api/v1/tweets/3/ocr")
        unknown = client.get("/api/v1/tweets/99/ocr")
    finally:
        store.close()

    assert meme.status_code == 200
    body = meme.json()
    assert body["tweet_id"] == "1"
    assert body["text"] == "When the build passes"
    (part,) = body["parts"]
    assert part["media_key"] == "3_1" and part["part"] == "image"
    assert part["reader"] == "test-reader" and part["error"] is None
    assert part["read_at"].endswith("Z")
    assert body["readings"] == [
        {
            "media_key": "3_1",
            "part": "image",
            "time_ms": None,
            "width": 640,
            "height": 480,
            "lines": [
                {
                    "text": "When the build passes",
                    "score": 0.92,
                    "box": [[4, 8], [90, 8], [90, 30], [4, 30]],
                    "words": [[0.0, 0.2], [0.25, 0.4], [0.45, 0.7], [0.75, 1.0]],
                }
            ],
        }
    ]
    assert unread.json() == {"tweet_id": "3", "text": "", "parts": [], "readings": []}
    assert unknown.status_code == 404


def test_search_pages_say_where_media_text_matched(tmp_path, make_web_client):
    store = _seed(tmp_path)
    try:
        client = make_web_client(tweets.router, store=store)
        search = client.get("/api/v1/tweets", params={"q": "build"}).json()
        browse = client.get("/api/v1/tweets").json()
        text_only = client.get("/api/v1/tweets", params={"q": "build OR is in:text"}).json()
        media_only = client.get("/api/v1/tweets", params={"q": "build in:media"}).json()
    finally:
        store.close()

    assert sorted(post["tweet_id"] for post in search["tweets"]) == ["1", "2"]
    matches = search["ocr_matches"]
    assert set(matches) == {"1", "2"}
    (clip,) = matches["2"]  # only the frame with the word, and only its matching line
    assert (clip["media_key"], clip["part"], clip["time_ms"]) == ("7_2", "frames", 6000)
    assert [line["text"] for line in clip["lines"]] == ["the build is green"]
    assert "words" not in clip["lines"][0]  # this reading placed no words
    (meme,) = matches["1"]
    assert meme["lines"][0]["matched"] == [2]
    assert meme["lines"][0]["words"][2] == [0.45, 0.7]
    assert browse["ocr_matches"] == {}
    # Boxes and highlights say where a match is, so neither shows where nothing was looked for.
    assert text_only["ocr_matches"] == {}
    assert text_only["highlight_terms"] == ["build", "is"]
    assert media_only["ocr_matches"] == matches
    assert media_only["highlight_terms"] == []
