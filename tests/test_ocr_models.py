"""Downloading, finding and removing OCR models, without RapidOCR or the network."""

from __future__ import annotations

import hashlib
import os
import subprocess
import sys
from dataclasses import replace
from pathlib import Path

import httpx
import pytest

from tweetnook.enrichment import ocr_models
from tweetnook.enrichment.ocr_models import (
    DEFAULT_MODEL,
    DETECTORS,
    ModelDownloadError,
    ModelFile,
    OcrModel,
    download_megabytes,
    download_models,
    downloaded,
    installed_packs,
    missing_reason,
    model_from_key,
    remove_pack,
    unused_model_files,
)

DET = b"detector weights" * 1000
REC = b"recogniser weights" * 700
KOREAN = b"korean weights"


def _file(task, name: str, body: bytes) -> ModelFile:
    digest = hashlib.sha256(body).hexdigest()
    return ModelFile(task, name, f"https://models.test/{name}", digest, len(body) / 1e6)


BASE = DEFAULT_MODEL.key  # the tiny detector and small recogniser
SIZE_BODIES = {
    f"{task}_{size}": f"{task} {size}".encode()
    for task in ("det", "rec")
    for size in ("tiny", "small", "medium")
}
SIZE_BODIES |= {"det_tiny": DET, "rec_small": REC}
PACKS = {"korean": KOREAN, "th": b"thai weights"}
BODIES = {f"/{name}.onnx": body for name, body in (SIZE_BODIES | PACKS).items()}


def _catalog(key: str) -> tuple[ModelFile, ...]:
    model = model_from_key(key)
    if model is None:
        return (_file("rec", f"{key}.onnx", PACKS[key]),)
    names = (f"det_{model.detector}", f"rec_{model.recognizer}")
    return tuple(_file(name[:3], f"{name}.onnx", SIZE_BODIES[name]) for name in names)


def _names(key: str) -> tuple[str, ...]:
    return tuple(file.filename for file in _catalog(key))


@pytest.fixture(autouse=True)
def catalog(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ocr_models, "model_files", _catalog)
    monkeypatch.setattr(ocr_models, "model_filenames", _names)
    monkeypatch.setattr(ocr_models, "_bundled", lambda _name: None)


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

    assert (tmp_path / "det_tiny.onnx").read_bytes() == DET
    assert (tmp_path / "rec_small.onnx").read_bytes() == REC
    assert requested == [
        "/det_tiny.onnx",
        "/rec_small.onnx",
    ]  # the second call had nothing to fetch
    # The total counts the recogniser from the start, so the bar isn't full after the detector.
    total = len(DET) + len(REC)
    assert seen == [(len(DET), total), (total, total)]
    assert sorted(path.name for path in tmp_path.iterdir()) == ["det_tiny.onnx", "rec_small.onnx"]


def test_progress_ends_on_the_real_size_when_the_listed_one_is_off(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    listed = [replace(file, megabytes=0.02) for file in _catalog(BASE)]
    monkeypatch.setattr(ocr_models, "model_files", lambda _key: listed)
    seen: list[tuple[int, int | None]] = []

    download_models(
        tmp_path,
        BASE,
        progress=lambda done, total: seen.append((done, total)),
        transport=_server(BODIES, []),
    )

    total = len(DET) + len(REC)
    assert seen == [(len(DET), len(DET) + 20_000), (total, total)]


def test_a_file_that_fails_its_checksum_is_not_kept(tmp_path: Path):
    tampered = {**BODIES, "/rec_small.onnx": b"something else"}

    with pytest.raises(ModelDownloadError, match="checksum"):
        download_models(tmp_path, BASE, transport=_server(tampered, []))

    # The detector finished first and stays; nothing half-written is left beside it.
    assert sorted(path.name for path in tmp_path.iterdir()) == ["det_tiny.onnx"]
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
    (bundled / "rec_small.onnx").write_bytes(REC)
    (bundled / "det_tiny.onnx").write_bytes(b"an older detector")
    monkeypatch.setattr(ocr_models, "_bundled", lambda name: bundled / name)
    requested: list[str] = []
    seen: list[tuple[int, int | None]] = []

    download_models(
        tmp_path / "models",
        BASE,
        progress=lambda done, total: seen.append((done, total)),
        transport=_server(BODIES, requested),
    )

    assert requested == ["/det_tiny.onnx"]  # the bundled detector didn't match, so it was fetched
    assert seen == [(len(DET), len(DET))]  # copying the recogniser isn't downloading
    assert (tmp_path / "models" / "rec_small.onnx").read_bytes() == REC
    assert (tmp_path / "models" / "det_tiny.onnx").read_bytes() == DET


def test_only_files_neither_saved_nor_bundled_count_as_a_download(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    bundled = {"det_tiny.onnx": DET, "rec_small.onnx": REC}
    for name, body in bundled.items():
        (tmp_path / name).write_bytes(body)
    monkeypatch.setattr(
        ocr_models, "_bundled", lambda name: tmp_path / name if name in bundled else None
    )
    models_dir = tmp_path / "models"
    requested: list[str] = []
    seen: list[tuple[int, int | None]] = []

    assert download_megabytes(models_dir, BASE) == 0
    assert download_megabytes(models_dir, "model:medium-small") == 62.1  # without the recogniser
    assert download_megabytes(models_dir, "korean") == 13.5

    download_models(
        models_dir,
        BASE,
        progress=lambda done, total: seen.append((done, total)),
        transport=_server(BODIES, requested),
    )
    assert downloaded(models_dir, BASE)
    assert requested == [] and seen == []

    # Without the package's copies, a saved file still isn't downloaded again.
    monkeypatch.setattr(ocr_models, "_bundled", lambda _name: None)
    assert download_megabytes(models_dir, "model:medium-small") == 62.1
    (models_dir / "rec_small.onnx").unlink()
    assert download_megabytes(models_dir, "model:medium-small") == pytest.approx(83.3)


def test_installed_packs_and_what_is_missing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(
        ocr_models, "PACKS", tuple(ocr_models.ScriptPack(k, k, k, 1.0) for k in ("korean", "th"))
    )
    assert missing_reason(tmp_path, DEFAULT_MODEL) == "Set up OCR first"

    download_models(tmp_path, BASE, transport=_server(BODIES, []))
    download_models(tmp_path, "th", transport=_server(BODIES, []))

    assert missing_reason(tmp_path, DEFAULT_MODEL) is None
    assert missing_reason(tmp_path, OcrModel("small")) is not None
    assert installed_packs(tmp_path) == ["th"]
    remove_pack(tmp_path, "th")
    assert installed_packs(tmp_path) == []
    with pytest.raises(ValueError):
        remove_pack(tmp_path, BASE)


def test_model_keys_and_the_detectors_a_model_leaves_unused(tmp_path: Path):
    assert model_from_key("model:small-small") == OcrModel("small")
    assert model_from_key("model:small-medium") is None  # every model reads with the small one
    assert model_from_key("model:huge-small") is None
    assert model_from_key("korean") is None
    for key in ("model:tiny-small", "model:small-small", "korean"):
        download_models(tmp_path, key, transport=_server(BODIES, []))

    unused = unused_model_files(tmp_path, OcrModel("medium"))

    # Packs are never "unused", and the recogniser every model shares stays.
    assert [path.name for path in unused] == ["det_small.onnx", "det_tiny.onnx"]


def test_every_language_is_read_by_the_model_or_one_pack_and_every_pack_has_one():
    by_pack: dict[str, list[str]] = {}
    for language in ocr_models.LANGUAGES:
        by_pack.setdefault(language.pack or "", []).append(language.name)

    assert set(by_pack) - {""} == set(ocr_models.PACKS_BY_KEY)
    assert "English" in by_pack[""] and "Japanese" in by_pack[""]
    assert by_pack["korean"] == ["Korean"]
    assert "Russian" in by_pack["cyrillic"] and "Hindi" in by_pack["devanagari"]
    codes = [code for language in ocr_models.LANGUAGES for code in language.codes]
    assert len(codes) == len(set(codes))


def test_every_pack_is_in_rapidocrs_catalog(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.undo()  # the real catalog

    packs = {pack.key: ocr_models.model_files(pack.key) for pack in ocr_models.PACKS}

    for detector in DETECTORS:
        model = detector.model
        assert [file.filename for file in ocr_models.model_files(model.key)] == [
            f"PP-OCRv6_det_{model.detector}.onnx",
            f"PP-OCRv6_rec_{model.recognizer}.onnx",
        ]
    for key, (file,) in packs.items():
        assert file.task == "rec"
        assert file.filename == f"{key}_PP-OCRv5_rec_mobile.onnx"
        assert file.url.startswith("https://") and len(file.sha256) == 64
    # The names written out in model_filenames are the ones RapidOCR publishes.
    models = [ocr_models.model_files(detector.model.key) for detector in DETECTORS]
    keys = [*packs, *(detector.model.key for detector in DETECTORS)]
    for key, files in zip(keys, [*packs.values(), *models], strict=True):
        published = tuple(file.url.rsplit("/", 1)[-1] for file in files)
        assert ocr_models.model_filenames(key) == published
        assert tuple(file.filename for file in files) == published


def test_checking_what_is_downloaded_does_not_import_rapidocr(tmp_path: Path):
    # A stand-in package with the files RapidOCR 3.10 ships. The installed one can hold more:
    # RapidOCR saves models it fetches for itself inside its own package.
    packages, models_dir = tmp_path / "packages", tmp_path / "models"
    shipped = packages / "rapidocr" / "models"
    shipped.mkdir(parents=True)
    models_dir.mkdir()
    (packages / "rapidocr" / "__init__.py").touch()
    for name in ("PP-OCRv6_det_small.onnx", "PP-OCRv6_rec_small.onnx"):
        (shipped / name).touch()
    script = """
import sys
from pathlib import Path
packages, models_dir = sys.argv[1], Path(sys.argv[2])
sys.path.insert(0, packages)
from tweetnook.enrichment.ocr_models import (
    DEFAULT_MODEL, download_megabytes, downloaded, installed_packs, unused_model_files
)
assert download_megabytes(models_dir, "model:small-small") == 0
assert download_megabytes(models_dir, "model:tiny-small") == 1.8
assert download_megabytes(models_dir, "model:medium-small") == 62.1
assert not downloaded(models_dir, DEFAULT_MODEL.key)
assert not installed_packs(models_dir) and not unused_model_files(models_dir, DEFAULT_MODEL)
print(sorted({"cv2", "rapidocr"} & set(sys.modules)))
"""
    result = subprocess.run(
        [sys.executable, "-c", script, str(packages), str(models_dir)],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "[]"


def test_onnx_runtime_loads_with_its_telemetry_off(tmp_path: Path):
    # A stand-in for ONNX Runtime that reports the switch as it is when the library loads,
    # which is the only time the real one reads it.
    (tmp_path / "onnxruntime").mkdir()
    (tmp_path / "onnxruntime" / "__init__.py").write_text(
        "import os\nprint(os.environ.get('ORT_DISABLE_TELEMETRY'))\nraise SystemExit\n"
    )
    script = """
import sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
from tweetnook.enrichment.ocr import RapidOcrEngine
RapidOcrEngine(Path("models"))
print("never loaded")
"""
    environment = {k: v for k, v in os.environ.items() if k != "ORT_DISABLE_TELEMETRY"}
    result = subprocess.run(
        [sys.executable, "-c", script, str(tmp_path)],
        capture_output=True,
        text=True,
        env=environment,
    )
    assert result.returncode == 0, result.stderr
    assert result.stdout.split() == ["1"]
