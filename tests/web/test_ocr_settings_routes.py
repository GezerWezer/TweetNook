"""The Settings page's OCR API: models, script packs and how much is read."""

from __future__ import annotations

import threading
from pathlib import Path
from types import SimpleNamespace

import pytest

from tweetnook.enrichment import ocr_models
from tweetnook.enrichment.ocr import READER, reader_name
from tweetnook.enrichment.ocr_models import OcrModel, model_from_key
from tweetnook.storage.backend import ArchiveStore
from tweetnook.storage.ocr import OcrIndex, OcrPart, OcrTarget
from tweetnook.web.deps import server_state
from tweetnook.web.routes import ocr_settings

BALANCED = OcrModel("tiny", "small")


def _catalog(key: str) -> tuple[ocr_models.ModelFile, ...]:
    model = model_from_key(key)
    names = (
        [f"{key}.onnx"]
        if model is None
        else [f"det_{model.detector}.onnx", f"rec_{model.recognizer}.onnx"]
    )
    return tuple(
        ocr_models.ModelFile("rec", name, "https://models.test", "0" * 64) for name in names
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
    monkeypatch.setattr(ocr_settings, "model_files", _catalog)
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


def test_settings_list_models_tiers_packs_and_coverage(make_web_client, store, models_dir):
    _install(models_dir, BALANCED.key, "korean")
    (models_dir / "rec_medium.onnx").write_bytes(b"x" * 1048576)
    with OcrIndex(store.db_path.parent / "ocr_text.db") as index:
        index.save(OcrTarget("1", "3_a", 0, OcrPart.IMAGE, "media/1/a.jpg"), [], reader=READER)
        index.save(
            OcrTarget("2", "3_b", 0, OcrPart.IMAGE, "media/2/b.jpg"),
            [],
            reader=reader_name(["korean"], OcrModel("tiny", "tiny")),
        )
        index.save(
            OcrTarget("3", "7_c", 0, OcrPart.POSTER, "media/3/c.jpg"),
            [],
            reader=READER,
            error="OSError: gone",
        )
    client = make_web_client(ocr_settings.router, store=store)

    body = client.get("/api/ocr").json()

    assert body["model"] == {
        "detector": "tiny",
        "recognizer": "small",
        "tier": "balanced",
        "key": "model:tiny-small",
        "downloaded": True,
        "languages": ocr_models.BASE_LANGUAGES,
    }
    tiers = {tier["key"]: tier for tier in body["tiers"]}
    assert list(tiers) == ["fast", "balanced", "accurate", "best"]
    assert tiers["balanced"]["downloaded"] and not tiers["accurate"]["downloaded"]
    assert tiers["best"]["megabytes"] == 132  # 59.2 + 73.1
    sizes = {entry["size"]: entry for entry in body["sizes"]}
    assert sizes["medium"]["recognizer_downloaded"] and not sizes["medium"]["detector_downloaded"]
    assert body["unused_megabytes"] == 1.0  # the medium recogniser
    by_key = {pack["key"]: pack for pack in body["packs"]}
    assert list(by_key) == [pack.key for pack in ocr_models.PACKS]
    assert by_key["korean"]["downloaded"] and not by_key["th"]["downloaded"]
    assert body["download"] is None
    # Four files: two photos, the video's poster and its frames. The frames are unread. Of
    # the three read, the poster failed, the first photo was read before Korean was added,
    # and the second photo was read by the fast model, with Korean.
    assert body["coverage"] == {
        "files": 4,
        "read": 3,
        "failed": 1,
        "pending": 1,
        "new_languages": 2,
        "new_model": 1,
    }


def test_a_model_is_put_in_use_once_downloaded_one_download_at_a_time(
    make_web_client, store, models_dir, chosen, monkeypatch
):
    release = threading.Event()
    calls: list[str] = []

    def fake_download(directory: Path, key: str, *, progress) -> None:
        calls.append(key)
        progress(5, 10)
        release.wait(5)
        if key == "th":
            raise ocr_models.ModelDownloadError("th.onnx didn't match its checksum")
        _install(directory, key)

    monkeypatch.setattr(ocr_settings, "download_models", fake_download)
    client = make_web_client(ocr_settings.router, store=store)

    started = client.post("/api/ocr/model", json={"detector": "small", "recognizer": "medium"})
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
    assert started.json()["download"]["key"] == "model:small-medium"
    assert busy.status_code == 409
    assert in_use_while_downloading == [BALANCED]
    assert chosen[-1] == OcrModel("small", "medium")
    assert after["model"]["tier"] == "accurate" and after["model"]["downloaded"]
    assert after["download"] == {
        "key": "model:small-medium",
        "done": 5,
        "total": 10,
        "error": None,
        "running": False,
    }
    assert failing.status_code == 202
    assert failed["key"] == "th" and failed["running"] is False
    assert failed["error"] == "th.onnx didn't match its checksum"
    assert calls == ["model:small-medium", "th"]


def test_a_downloaded_model_is_put_in_use_at_once(make_web_client, store, models_dir, chosen):
    _install(models_dir, BALANCED.key, "model:medium-tiny")
    client = make_web_client(ocr_settings.router, store=store)

    switched = client.post("/api/ocr/model", json={"detector": "medium", "recognizer": "tiny"})
    refused = client.post("/api/ocr/model", json={"detector": "huge", "recognizer": "tiny"})
    body = client.get("/api/ocr").json()

    assert switched.status_code == 200 and switched.json() == {"download": None}
    assert refused.status_code == 422
    assert chosen == [BALANCED, OcrModel("medium", "tiny")]
    assert body["model"]["tier"] is None  # a custom pair


def test_unused_sizes_and_packs_can_be_removed(make_web_client, store, models_dir):
    _install(models_dir, BALANCED.key, "model:medium-medium", "korean")
    client = make_web_client(ocr_settings.router, store=store)

    assert client.post("/api/ocr/models/klingon").status_code == 404
    assert client.post("/api/ocr/models/model:tiny-small").status_code == 404
    assert client.delete("/api/ocr/models/model:tiny-small").status_code == 404
    removed_pack = client.delete("/api/ocr/models/korean")
    removed_unused = client.delete("/api/ocr/unused")

    assert removed_pack.status_code == 204 and removed_unused.status_code == 204
    assert sorted(path.name for path in models_dir.iterdir()) == ["det_tiny.onnx", "rec_small.onnx"]
