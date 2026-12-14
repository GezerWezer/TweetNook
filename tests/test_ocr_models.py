"""Downloading, finding and removing OCR models, without RapidOCR or the network."""

from __future__ import annotations

import hashlib
from pathlib import Path

import httpx
import pytest

from tweetnook.enrichment import ocr_models
from tweetnook.enrichment.ocr_models import (
    BASE,
    ModelDownloadError,
    ModelFile,
    download_models,
    downloaded,
    installed_packs,
    missing_reason,
    remove_pack,
)

DET = b"detector weights" * 1000
REC = b"recogniser weights" * 700
KOREAN = b"korean weights"


def _file(task, name: str, body: bytes) -> ModelFile:
    return ModelFile(task, name, f"https://models.test/{name}", hashlib.sha256(body).hexdigest())


CATALOG = {
    BASE: (_file("det", "det.onnx", DET), _file("rec", "rec.onnx", REC)),
    "korean": (_file("rec", "korean.onnx", KOREAN),),
    "th": (_file("rec", "th.onnx", b"thai weights"),),
}
BODIES = {"/det.onnx": DET, "/rec.onnx": REC, "/korean.onnx": KOREAN, "/th.onnx": b"thai weights"}


@pytest.fixture(autouse=True)
def catalog(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ocr_models, "model_files", lambda key: CATALOG[key])
    monkeypatch.setattr(ocr_models, "_bundled", lambda _file: None)


def _server(bodies: dict[str, bytes], requested: list[str]) -> httpx.MockTransport:
    def handle(request: httpx.Request) -> httpx.Response:
        requested.append(request.url.path)
        return httpx.Response(200, content=bodies[request.url.path])

    return httpx.MockTransport(handle)


def test_download_saves_each_missing_file_once_with_progress_across_files(tmp_path: Path):
    requested: list[str] = []
    seen: list[tuple[int, int | None]] = []

    download_models(
        tmp_path,
        BASE,
        progress=lambda done, total: seen.append((done, total)),
        transport=_server(BODIES, requested),
    )
    download_models(tmp_path, BASE, transport=_server(BODIES, requested))

    assert (tmp_path / "det.onnx").read_bytes() == DET
    assert (tmp_path / "rec.onnx").read_bytes() == REC
    assert requested == ["/det.onnx", "/rec.onnx"]  # the second call had nothing to fetch
    assert seen[-1] == (len(DET) + len(REC), len(DET) + len(REC))
    assert [done for done, _ in seen] == sorted(done for done, _ in seen)
    assert sorted(path.name for path in tmp_path.iterdir()) == ["det.onnx", "rec.onnx"]


def test_a_file_that_fails_its_checksum_is_not_kept(tmp_path: Path):
    tampered = {**BODIES, "/rec.onnx": b"something else"}

    with pytest.raises(ModelDownloadError, match="checksum"):
        download_models(tmp_path, BASE, transport=_server(tampered, []))

    # The detector finished first and stays; nothing half-written is left beside it.
    assert sorted(path.name for path in tmp_path.iterdir()) == ["det.onnx"]
    assert not downloaded(tmp_path, BASE)


def test_a_server_error_is_a_download_error(tmp_path: Path):
    def handle(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503)

    with pytest.raises(ModelDownloadError, match="korean.onnx"):
        download_models(tmp_path, "korean", transport=httpx.MockTransport(handle))
    assert list(tmp_path.iterdir()) == []


def test_a_bundled_copy_is_used_when_it_matches(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    bundled = tmp_path / "package"
    bundled.mkdir()
    (bundled / "rec.onnx").write_bytes(REC)
    (bundled / "det.onnx").write_bytes(b"an older detector")
    monkeypatch.setattr(ocr_models, "_bundled", lambda file: bundled / file.filename)
    requested: list[str] = []

    download_models(tmp_path / "models", BASE, transport=_server(BODIES, requested))

    assert requested == ["/det.onnx"]  # the bundled detector didn't match, so it was fetched
    assert (tmp_path / "models" / "rec.onnx").read_bytes() == REC
    assert (tmp_path / "models" / "det.onnx").read_bytes() == DET


def test_installed_packs_and_what_is_missing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(ocr_models, "ocr_installed", lambda: True)
    monkeypatch.setattr(
        ocr_models, "PACKS", tuple(ocr_models.ScriptPack(k, k, k) for k in ("korean", "th"))
    )
    assert missing_reason(tmp_path) == "Download the OCR model first"

    download_models(tmp_path, BASE, transport=_server(BODIES, []))
    download_models(tmp_path, "th", transport=_server(BODIES, []))

    assert missing_reason(tmp_path) is None
    assert installed_packs(tmp_path) == ["th"]
    remove_pack(tmp_path, "th")
    assert installed_packs(tmp_path) == []
    with pytest.raises(ValueError):
        remove_pack(tmp_path, BASE)
    monkeypatch.setattr(ocr_models, "ocr_installed", lambda: False)
    assert missing_reason(tmp_path) == "Needs the ocr extra"


def test_every_pack_is_in_rapidocrs_catalog(monkeypatch: pytest.MonkeyPatch):
    pytest.importorskip("rapidocr")
    monkeypatch.undo()  # the real catalog

    base = ocr_models.model_files(BASE)
    packs = {pack.key: ocr_models.model_files(pack.key) for pack in ocr_models.PACKS}

    assert [file.filename for file in base] == ["PP-OCRv6_det_tiny.onnx", "PP-OCRv6_rec_small.onnx"]
    for key, (file,) in packs.items():
        assert file.task == "rec"
        assert file.filename == f"{key}_PP-OCRv5_rec_mobile.onnx"
        assert file.url.startswith("https://") and len(file.sha256) == 64
