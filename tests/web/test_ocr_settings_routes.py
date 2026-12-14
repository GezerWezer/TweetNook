"""The Settings page's OCR API: models, script packs and how much is read."""

from __future__ import annotations

import threading
from pathlib import Path
from types import SimpleNamespace

import pytest

from tweetnook.enrichment import ocr_models
from tweetnook.enrichment.ocr import READER, reader_name
from tweetnook.storage.backend import ArchiveStore
from tweetnook.storage.ocr import OcrIndex, OcrPart, OcrTarget
from tweetnook.web.deps import server_state
from tweetnook.web.routes import ocr_settings

CATALOG = {
    ocr_models.BASE: (
        ocr_models.ModelFile("det", "det.onnx", "https://models.test/det", "0" * 64),
        ocr_models.ModelFile("rec", "rec.onnx", "https://models.test/rec", "0" * 64),
    ),
    **{
        pack.key: (ocr_models.ModelFile("rec", f"{pack.key}.onnx", "https://x.test", "0" * 64),)
        for pack in ocr_models.PACKS
    },
}


@pytest.fixture
def models_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    directory = tmp_path / "ocr-models"
    directory.mkdir()
    monkeypatch.setattr(ocr_models, "model_files", lambda key: CATALOG[key])
    monkeypatch.setattr(ocr_settings, "ocr_installed", lambda: True)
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
        for file in CATALOG[key]:
            (models_dir / file.filename).write_bytes(b"weights")


def test_settings_report_no_ocr_without_the_extra(make_web_client, store, monkeypatch):
    monkeypatch.setattr(ocr_settings, "ocr_installed", lambda: False)
    client = make_web_client(ocr_settings.router, store=store)

    assert client.get("/api/ocr").json() == {"installed": False}
    assert client.post("/api/ocr/models/base").status_code == 404
    assert client.delete("/api/ocr/models/korean").status_code == 404


def test_settings_list_models_packs_and_coverage(make_web_client, store, models_dir):
    _install(models_dir, ocr_models.BASE, "korean")
    with OcrIndex(store.db_path.parent / "ocr_text.db") as index:
        index.save(OcrTarget("1", "3_a", 0, OcrPart.IMAGE, "media/1/a.jpg"), [], reader=READER)
        index.save(
            OcrTarget("2", "3_b", 0, OcrPart.IMAGE, "media/2/b.jpg"),
            [],
            reader=reader_name(["korean"]),
        )
        index.save(
            OcrTarget("3", "7_c", 0, OcrPart.POSTER, "media/3/c.jpg"),
            [],
            reader=READER,
            error="OSError: gone",
        )
    client = make_web_client(ocr_settings.router, store=store)

    body = client.get("/api/ocr").json()

    assert body["installed"] is True
    assert body["base"]["downloaded"] is True
    assert "Japanese" in body["base"]["languages"]
    by_key = {pack["key"]: pack for pack in body["packs"]}
    assert list(by_key) == [pack.key for pack in ocr_models.PACKS]
    assert by_key["korean"]["downloaded"] and not by_key["th"]["downloaded"]
    assert by_key["korean"]["label"] == "Korean"
    assert body["download"] is None
    # Four files: two photos, the video's poster and its frames. The frames are unread; of
    # the three read, the failed poster and the photo read before Korean was added are
    # counted apart.
    assert body["coverage"] == {
        "files": 4,
        "read": 3,
        "failed": 1,
        "pending": 1,
        "new_languages": 2,
    }


def test_downloading_runs_one_model_at_a_time(make_web_client, store, models_dir, monkeypatch):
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

    started = client.post("/api/ocr/models/base")
    busy = client.post("/api/ocr/models/korean")
    release.set()
    ocr_settings.downloads.thread.join(5)
    after = client.get("/api/ocr").json()
    release.clear()
    failing = client.post("/api/ocr/models/th")
    release.set()
    ocr_settings.downloads.thread.join(5)
    failed = client.get("/api/ocr").json()["download"]

    assert started.status_code == 202
    assert started.json()["download"]["key"] == "base"
    assert busy.status_code == 409
    assert after["base"]["downloaded"] is True
    assert after["download"] == {
        "key": "base",
        "done": 5,
        "total": 10,
        "error": None,
        "running": False,
    }
    assert failing.status_code == 202
    assert failed["key"] == "th" and failed["running"] is False
    assert failed["error"] == "th.onnx didn't match its checksum"
    assert calls == ["base", "th"]


def test_unknown_models_are_refused_and_packs_can_be_removed(make_web_client, store, models_dir):
    _install(models_dir, ocr_models.BASE, "korean")
    client = make_web_client(ocr_settings.router, store=store)

    assert client.post("/api/ocr/models/klingon").status_code == 404
    assert client.delete("/api/ocr/models/base").status_code == 404
    removed = client.delete("/api/ocr/models/korean")

    assert removed.status_code == 204
    assert not (models_dir / "korean.onnx").exists()
    assert (models_dir / "det.onnx").exists()
