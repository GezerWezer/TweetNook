"""The Settings page's OCR API: setup, models, languages and how much is read."""

from __future__ import annotations

import threading
from pathlib import Path
from types import SimpleNamespace

import pytest

from tweetnook.enrichment import ocr_models
from tweetnook.enrichment.ocr_models import OcrModel, model_from_key
from tweetnook.storage.backend import ArchiveStore
from tweetnook.web.deps import server_state
from tweetnook.web.routes import ocr_settings

BALANCED = OcrModel("tiny")


def _catalog(key: str) -> tuple[ocr_models.ModelFile, ...]:
    model = model_from_key(key)
    names = (
        [f"{key}.onnx"]
        if model is None
        else [f"det_{model.detector}.onnx", f"rec_{model.recognizer}.onnx"]
    )
    return tuple(
        ocr_models.ModelFile("rec", name, "https://models.test", "0" * 64, 1.0) for name in names
    )


@pytest.fixture
def chosen(monkeypatch: pytest.MonkeyPatch) -> list[OcrModel]:
    """The model in use, as config holds it; the last entry is current."""
    chosen = [BALANCED]
    monkeypatch.setattr(ocr_settings, "current_model", lambda: chosen[-1])
    monkeypatch.setattr(ocr_settings, "save_model", chosen.append)
    return chosen


@pytest.fixture
def models_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, chosen) -> Path:
    directory = tmp_path / "ocr-models"
    directory.mkdir()
    monkeypatch.setattr(ocr_models, "model_files", _catalog)
    monkeypatch.setattr(
        ocr_models, "model_filenames", lambda key: tuple(file.filename for file in _catalog(key))
    )
    # As RapidOCR's package does: every file but the medium detector and the packs.
    shipped = {"det_tiny.onnx", "det_small.onnx", "rec_small.onnx"}
    monkeypatch.setattr(
        ocr_models, "_bundled", lambda name: tmp_path / name if name in shipped else None
    )
    monkeypatch.setitem(server_state, "paths", SimpleNamespace(ocr_models_dir=directory))
    monkeypatch.setattr(ocr_settings, "downloads", ocr_settings.ModelDownloads())
    return directory


@pytest.fixture
def store(tmp_path: Path):
    store = ArchiveStore(tmp_path / "archive.db", create=True)

    def media(tweet_id: str, key: str, kind: str, path: str, poster: str | None = None):
        return store._record(
            row_key=f"media:{tweet_id}:{key}",
            record_type="media",
            tweet_id=tweet_id,
            media_key=key,
            position=0,
            media_type=kind,
            local_path=path,
            thumbnail_local_path=poster,
        )

    store._merge_records(
        [
            *(
                store._record(
                    row_key=f"tweet:bookmark::{tweet_id}",
                    record_type="tweet",
                    tweet_id=tweet_id,
                    collection_type="bookmark",
                    text="post",
                    created_at_ts=int(tweet_id),
                    sort_index=tweet_id,
                )
                for tweet_id in ("1", "2", "3")
            ),
            media("1", "3_a", "photo", "media/1/a.jpg"),
            media("2", "3_b", "photo", "media/2/b.jpg"),
            media("3", "7_c", "video", "media/3/c.mp4", "media/3/c.jpg"),
        ]
    )
    yield store
    store.close()


def _install(models_dir: Path, *keys: str) -> None:
    for key in keys:
        for file in _catalog(key):
            (models_dir / file.filename).write_bytes(b"weights")


def test_settings_list_the_detector_sizes_and_packs(make_web_client, store, models_dir):
    _install(models_dir, BALANCED.key, "korean")
    (models_dir / "det_medium.onnx").write_bytes(b"x" * 1_000_000)
    client = make_web_client(ocr_settings.router, store=store)

    body = client.get("/api/ocr").json()

    assert body["model"] == {
        "name": "PP-OCRv6",
        "detector": "tiny",
        "key": "model:tiny-small",
        "downloaded": True,
    }
    sizes = {detector["size"]: detector for detector in body["detectors"]}
    assert list(sizes) == ["tiny", "small", "medium"]
    assert sizes["tiny"]["downloaded"] and not sizes["small"]["downloaded"]
    assert sizes["medium"]["model_key"] == "model:medium-small"
    assert body["unused_megabytes"] == 1.0  # the medium detector
    by_key = {pack["key"]: pack for pack in body["packs"]}
    assert list(by_key) == [pack.key for pack in ocr_models.PACKS]
    assert by_key["korean"]["downloaded"] and not by_key["th"]["downloaded"]
    # What a pack reads, which its name says for Korean but not for Devanagari.
    assert by_key["korean"]["languages"] == "Korean"
    assert "Hindi" in by_key["devanagari"]["languages"]
    assert body["download"] is None
    assert "coverage" not in body


def test_sizes_count_only_what_is_still_to_download(make_web_client, store, models_dir):
    client = make_web_client(ocr_settings.router, store=store)

    def listed() -> dict[str, float]:
        body = client.get("/api/ocr").json()
        sizes = {detector["size"]: detector["megabytes"] for detector in body["detectors"]}
        return sizes | {pack["key"]: pack["megabytes"] for pack in body["packs"]}

    fresh = listed()
    _install(models_dir, "model:medium-small", "korean")
    saved = listed()

    # Medium's detector is 62.1 MB; the recogniser it shares ships with RapidOCR.
    assert (fresh["tiny"], fresh["small"], fresh["medium"]) == (0, 0, 62)
    assert (fresh["korean"], fresh["th"]) == (13.5, 7.9)
    assert (saved["medium"], saved["korean"], saved["th"]) == (0, 0, 7.9)


def test_a_model_is_put_in_use_once_downloaded_one_download_at_a_time(
    make_web_client, store, models_dir, chosen, monkeypatch
):
    entered, release = threading.Event(), threading.Event()
    calls: list[str] = []

    def fake_download(directory: Path, key: str, *, progress) -> None:
        calls.append(key)
        progress(5, 10)
        entered.set()
        release.wait(5)
        if key == "th":
            raise ocr_models.ModelDownloadError("th.onnx didn't match its checksum")
        _install(directory, key)

    monkeypatch.setattr(ocr_settings, "download_models", fake_download)
    client = make_web_client(ocr_settings.router, store=store)

    started = client.post("/api/ocr/model", json={"detector": "small"})
    assert entered.wait(5)
    busy = client.post("/api/ocr/models/korean")
    in_use_while_downloading = list(chosen)
    release.set()
    ocr_settings.downloads.thread.join(5)
    after = client.get("/api/ocr").json()
    release.clear()
    failing = client.post("/api/ocr/models/th")
    release.set()
    ocr_settings.downloads.thread.join(5)
    failed = client.get("/api/ocr").json()["download"]

    assert started.status_code == 202
    assert started.json()["download"]["key"] == "model:small-small"
    assert busy.status_code == 409
    assert in_use_while_downloading == [BALANCED]
    # Put in use once, and not touched by the pack that failed afterwards.
    assert chosen == [BALANCED, OcrModel("small")]
    assert after["model"]["detector"] == "small" and after["model"]["downloaded"]
    assert after["download"] == {
        "key": "model:small-small",
        "done": 5,
        "total": 10,
        "error": None,
        "running": False,
        "keys": ["model:small-small"],
        "finished": 5,
        "setup": False,
    }
    assert failing.status_code == 202
    assert failed["key"] == "th" and failed["running"] is False
    assert failed["error"] == "th.onnx didn't match its checksum"
    assert calls == ["model:small-small", "th"]


def test_a_downloaded_model_is_put_in_use_at_once(make_web_client, store, models_dir, chosen):
    _install(models_dir, BALANCED.key, "model:medium-small")
    client = make_web_client(ocr_settings.router, store=store)

    switched = client.post("/api/ocr/model", json={"detector": "medium"})
    refused = client.post("/api/ocr/model", json={"detector": "huge"})
    body = client.get("/api/ocr").json()

    assert switched.status_code == 200 and switched.json() == {"download": None}
    assert refused.status_code == 422
    assert chosen == [BALANCED, OcrModel("medium")]
    assert body["model"]["detector"] == "medium"


def test_unused_sizes_and_packs_can_be_removed(make_web_client, store, models_dir):
    _install(models_dir, BALANCED.key, "model:medium-small", "korean")
    client = make_web_client(ocr_settings.router, store=store)

    assert client.post("/api/ocr/models/klingon").status_code == 404
    assert client.post("/api/ocr/models/model:tiny-small").status_code == 404
    assert client.delete("/api/ocr/models/model:tiny-small").status_code == 404
    removed_pack = client.delete("/api/ocr/models/korean")
    removed_unused = client.delete("/api/ocr/unused")

    assert removed_pack.status_code == 204 and removed_unused.status_code == 204
    assert sorted(path.name for path in models_dir.iterdir()) == ["det_tiny.onnx", "rec_small.onnx"]


def _record_reads(monkeypatch: pytest.MonkeyPatch, chosen: list[OcrModel]) -> list[tuple]:
    """Each job queued, as its kind, its command and the model in use when it was queued."""
    reads: list[tuple] = []

    def enqueue(*, kind, cli_args, origin, title):
        reads.append((kind, cli_args, chosen[-1]))
        return {"started": True, "run_id": "run"}

    monkeypatch.setitem(server_state, "job_supervisor", SimpleNamespace(enqueue=enqueue))
    return reads


def test_setup_downloads_the_model_and_languages_and_leaves_reading_to_syncs(
    make_web_client, store, models_dir, chosen, monkeypatch
):
    calls: list[str] = []
    seen_in_use: list[OcrModel] = []

    def fake_download(directory: Path, key: str, *, progress) -> None:
        calls.append(key)
        seen_in_use.append(chosen[-1])
        progress(3, 6)
        _install(directory, key)

    monkeypatch.setattr(ocr_settings, "download_models", fake_download)
    reads = _record_reads(monkeypatch, chosen)
    _install(models_dir, "korean")
    client = make_web_client(ocr_settings.router, store=store)

    started = client.post(
        "/api/ocr/setup", json={"detector": "small", "packs": ["korean", "th", "th"]}
    )
    ocr_settings.downloads.thread.join(5)
    after = client.get("/api/ocr").json()
    in_use_after_setup = list(chosen)
    # Without a size, Setup keeps the one in use.
    again = client.post("/api/ocr/setup", json={"packs": ["th"]})
    unknown_pack = client.post("/api/ocr/setup", json={"packs": ["arabic"]})
    unknown_size = client.post("/api/ocr/setup", json={"detector": "huge"})

    # Korean was already saved, so only the model and Thai are fetched.
    assert started.status_code == 202
    assert started.json()["download"]["keys"] == ["model:small-small", "th"]
    assert started.json()["download"]["setup"] is True
    assert calls == ["model:small-small", "th"]
    # The model goes in use only once every file is in.
    assert seen_in_use == [BALANCED, BALANCED]
    assert in_use_after_setup == [BALANCED, OcrModel("small")]
    assert after["model"]["detector"] == "small" and after["model"]["downloaded"]
    assert after["download"]["key"] == "th" and after["download"]["running"] is False
    assert after["download"]["error"] is None
    # Both files' bytes, for the page's overall progress.
    assert after["download"]["finished"] == 6
    assert again.status_code == 200 and again.json() == {"download": None}
    assert chosen[-1] == OcrModel("small")
    # The next sync reads; Setup queues nothing.
    assert reads == []
    assert unknown_pack.status_code == 422 and unknown_size.status_code == 422


def test_a_setup_that_fails_partway_leaves_the_model_unchanged_and_resumes(
    make_web_client, store, models_dir, chosen, monkeypatch
):
    calls: list[str] = []

    def fake_download(directory: Path, key: str, *, progress) -> None:
        calls.append(key)
        if calls == ["model:medium-small", "th"]:
            raise ocr_models.ModelDownloadError("th.onnx didn't match its checksum")
        _install(directory, key)

    monkeypatch.setattr(ocr_settings, "download_models", fake_download)
    reads = _record_reads(monkeypatch, chosen)
    client = make_web_client(ocr_settings.router, store=store)

    client.post("/api/ocr/setup", json={"detector": "medium", "packs": ["th"]})
    ocr_settings.downloads.thread.join(5)
    download = client.get("/api/ocr").json()["download"]
    saved = sorted(path.name for path in models_dir.iterdir())

    assert chosen == [BALANCED] and reads == []
    assert download["setup"] is True and download["key"] == "th"
    assert download["error"] == "th.onnx didn't match its checksum"
    assert saved == ["det_medium.onnx", "rec_small.onnx"]

    retried = client.post("/api/ocr/setup", json={"detector": "medium", "packs": ["th"]})
    ocr_settings.downloads.thread.join(5)
    assert retried.json()["download"]["keys"] == ["th"]
    assert calls == ["model:medium-small", "th", "th"]
    assert chosen == [BALANCED, OcrModel("medium")]


def test_languages_count_the_saved_posts_and_suggest_those_worth_reading(
    make_web_client, tmp_path: Path, models_dir
):
    # 60 English posts with photos, 12 Korean, 5 Russian and 2 Indonesian tagged "in".
    langs = ["en"] * 60 + ["ko"] * 12 + ["ru"] * 5 + ["in"] * 2
    store = ArchiveStore(tmp_path / "languages.db", create=True)
    records = []
    for number, lang in enumerate(langs, start=1):
        tweet_id = str(number)
        records += [
            store._record(
                row_key=f"tweet:bookmark::{tweet_id}",
                record_type="tweet",
                tweet_id=tweet_id,
                collection_type="bookmark",
                text="post",
                created_at_ts=number,
                sort_index=tweet_id,
            ),
            store._record(
                row_key=f"tweet_object:{tweet_id}",
                record_type="tweet_object",
                tweet_id=tweet_id,
                lang=lang,
            ),
            store._record(
                row_key=f"media:{tweet_id}:m",
                record_type="media",
                tweet_id=tweet_id,
                media_key=f"3_{tweet_id}",
                position=0,
                media_type="photo",
                local_path=f"media/{tweet_id}.jpg",
            ),
        ]
    store._merge_records(records)
    client = make_web_client(ocr_settings.router, store=store)

    body = client.get("/api/ocr/languages").json()
    store.close()

    rows = {row["name"]: row for row in body["languages"]}
    assert body["posts"] == 79
    # The model's own 13 languages first, English leading and the rest by posts then name,
    # then the languages that need a pack the same way.
    names = [row["name"] for row in body["languages"]]
    assert names[:4] == ["English", "Indonesian", "Chinese", "Dutch"]
    assert all(row["pack"] is None for row in body["languages"][:13])
    assert names[13:16] == ["Korean", "Russian", "Belarusian"]
    # Ten posts and 1% of them: Korean is ticked, Russian's five aren't enough, and the
    # model's own languages need no pack.
    assert rows["Korean"] == {"name": "Korean", "pack": "korean", "posts": 12, "suggested": True}
    assert rows["Russian"]["pack"] == "cyrillic" and not rows["Russian"]["suggested"]
    assert rows["English"]["pack"] is None and not rows["English"]["suggested"]
    assert rows["Indonesian"]["posts"] == 2
    assert rows["Thai"] == {"name": "Thai", "pack": "th", "posts": 0, "suggested": False}


@pytest.mark.parametrize(
    ("counts", "suggested"),
    [
        ({"en": 990, "ko": 10}, True),
        ({"en": 991, "ko": 10}, False),  # ten posts, but under 1% of them
        ({"en": 10, "ko": 10}, True),
        ({"en": 10, "ko": 9}, False),  # nearly half, but under ten posts
    ],
)
def test_a_language_is_suggested_from_ten_posts_that_are_one_in_a_hundred(
    make_web_client, models_dir, counts, suggested
):
    store = SimpleNamespace(ocr_post_languages=lambda: counts)
    client = make_web_client(ocr_settings.router, store=store)

    rows = client.get("/api/ocr/languages").json()["languages"]

    assert {row["name"]: row["suggested"] for row in rows}["Korean"] is suggested


def test_languages_lead_with_english_even_without_saved_posts(
    make_web_client, tmp_path: Path, models_dir
):
    store = ArchiveStore(tmp_path / "empty.db", create=True)
    client = make_web_client(ocr_settings.router, store=store)

    names = [row["name"] for row in client.get("/api/ocr/languages").json()["languages"]]
    store.close()

    # With no posts to count, the rest of each group falls back to alphabetical order.
    assert names[:4] == ["English", "Chinese", "Dutch", "French"]
    assert names[13:15] == ["Belarusian", "Bulgarian"]
