"""The models OCR reads with, and downloading them into the data folder.

Every run needs the base pair: PP-OCRv6's tiny text detector and its small recogniser, which
reads Chinese, English, Japanese and Latin-script languages. Other scripts have their own
PP-OCRv5 recognisers, offered as script packs; an installed pack rereads the lines the base
recogniser is unsure of.

Models are kept in the data folder rather than RapidOCR's package folder, so a run never
downloads anything, an upgrade that replaces the package keeps them, and they can be
downloaded where the server's user can write. Their addresses and checksums come from
RapidOCR's own catalog, so they match the version installed.
"""

from __future__ import annotations

import hashlib
import shutil
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import httpx

from tweetnook.client.base import DEFAULT_USER_AGENT
from tweetnook.core.dev_replay import client_transport
from tweetnook.core.fileio import owned_temp, publish_file

Task = Literal["det", "rec"]


@dataclass(frozen=True, slots=True)
class ScriptPack:
    key: str  # RapidOCR's language name for the recogniser
    label: str
    languages: str


BASE_LANGUAGES = (
    "Chinese (simplified and traditional), English, Japanese, and Latin-script languages "
    "such as French, German, Spanish, Portuguese, Italian, Dutch, Polish, Turkish, Vietnamese "
    "and Indonesian"
)
# RapidOCR's PP-OCRv5 recognisers for scripts PP-OCRv6 doesn't read. Its Latin and English
# ones are left out: the base recogniser reads those.
PACKS = (
    ScriptPack("korean", "Korean", "Korean"),
    ScriptPack(
        "cyrillic",
        "Cyrillic",
        "Russian, Ukrainian, Belarusian, Bulgarian, Serbian, Macedonian, Kazakh, Kyrgyz, "
        "Mongolian and other Cyrillic-script languages",
    ),
    ScriptPack(
        "eslav",
        "East Slavic",
        "Russian, Ukrainian and Belarusian, with a model trained on those alone",
    ),
    ScriptPack("arabic", "Arabic script", "Arabic, Persian, Urdu, Pashto, Kurdish and Uyghur"),
    ScriptPack("devanagari", "Devanagari", "Hindi, Marathi, Nepali, Sanskrit and Bhojpuri"),
    ScriptPack("th", "Thai", "Thai"),
    ScriptPack("el", "Greek", "Greek"),
    ScriptPack("ta", "Tamil", "Tamil"),
    ScriptPack("te", "Telugu", "Telugu"),
)
PACKS_BY_KEY = {pack.key: pack for pack in PACKS}
BASE = "base"


@dataclass(frozen=True, slots=True)
class ModelFile:
    task: Task
    filename: str
    url: str
    sha256: str


def _catalog_file(task: Task, version: str, model_type: str, lang: str) -> ModelFile:
    from rapidocr.inference_engine.base import FileInfo, InferSession
    from rapidocr.utils.typings import EngineType, ModelType, OCRVersion, TaskType

    info = InferSession.get_model_url(
        FileInfo(
            engine_type=EngineType.ONNXRUNTIME,
            ocr_version=OCRVersion(version),
            task_type=TaskType(task),
            lang_type=lang,
            model_type=ModelType(model_type),
        )
    )
    url = str(info["model_dir"])
    return ModelFile(task, url.rsplit("/", 1)[-1], url, str(info["SHA256"]))


def model_files(key: str) -> tuple[ModelFile, ...]:
    """The files the base models (BASE) or a script pack's key need.

    Raises ImportError without the ocr extra, and KeyError for an unknown pack.
    """
    if key == BASE:
        return (
            _catalog_file("det", "PP-OCRv6", "tiny", "ch"),
            _catalog_file("rec", "PP-OCRv6", "small", "ch"),
        )
    PACKS_BY_KEY[key]
    return (_catalog_file("rec", "PP-OCRv5", "mobile", key),)


def ocr_installed() -> bool:
    """Whether the ocr extra is installed, so models can be downloaded and read with."""
    import importlib.util

    return all(importlib.util.find_spec(name) for name in ("rapidocr", "onnxruntime", "PIL"))


def model_path(models_dir: Path, file: ModelFile) -> Path:
    return models_dir / file.filename


def downloaded(models_dir: Path, key: str) -> bool:
    return all(model_path(models_dir, file).is_file() for file in model_files(key))


def installed_packs(models_dir: Path) -> list[str]:
    """The keys of the downloaded script packs, in PACKS order."""
    return [pack.key for pack in PACKS if downloaded(models_dir, pack.key)]


def missing_reason(models_dir: Path) -> str | None:
    """Why OCR can't run yet, or None when it can."""
    if not ocr_installed():
        return "Needs the ocr extra"
    if not downloaded(models_dir, BASE):
        return "Download the OCR model first"
    return None


class ModelDownloadError(RuntimeError):
    pass


# Called with bytes done so far and the total, when the server sends one.
Progress = Callable[[int, int | None], None]


def _bundled(file: ModelFile) -> Path | None:
    """RapidOCR's own copy of a file, which its package ships for some models."""
    import rapidocr

    path = Path(rapidocr.__file__).parent / "models" / file.filename
    return path if path.is_file() else None


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _fetch(
    file: ModelFile,
    destination: Path,
    progress: Progress | None,
    transport: httpx.BaseTransport | None,
) -> None:
    with owned_temp(destination, follow_umask=True) as temporary:
        bundled = _bundled(file)
        if bundled is not None and _sha256(bundled) == file.sha256:
            shutil.copyfile(bundled, temporary)
            if progress is not None:
                size = temporary.stat().st_size
                progress(size, size)
        else:
            digest = hashlib.sha256()
            done = 0
            with (
                httpx.Client(
                    follow_redirects=True,
                    timeout=60.0,
                    transport=client_transport(transport),
                    headers={"User-Agent": DEFAULT_USER_AGENT},
                ) as client,
                client.stream("GET", file.url) as response,
            ):
                response.raise_for_status()
                length = response.headers.get("content-length")
                total = int(length) if length and length.isdigit() else None
                with temporary.open("wb") as handle:
                    for chunk in response.iter_bytes(1024 * 1024):
                        handle.write(chunk)
                        digest.update(chunk)
                        done += len(chunk)
                        if progress is not None:
                            progress(done, total)
            if digest.hexdigest() != file.sha256:
                raise ModelDownloadError(f"{file.filename} didn't match its checksum")
        publish_file(temporary, destination)


def download_models(
    models_dir: Path,
    key: str,
    *,
    progress: Progress | None = None,
    transport: httpx.BaseTransport | None = None,
) -> None:
    """Download the base models or a pack's files that aren't saved yet.

    Each file is checked against the catalog's checksum and published only once complete, so
    an interrupted download leaves nothing that looks installed. progress sees the bytes of
    all the files together.
    """
    files = [file for file in model_files(key) if not model_path(models_dir, file).is_file()]
    finished = 0
    for file in files:

        def file_progress(done: int, total: int | None, before: int = finished) -> None:
            if progress is not None:
                progress(before + done, None if total is None else before + total)

        try:
            _fetch(file, model_path(models_dir, file), file_progress, transport)
        except httpx.HTTPError as exc:
            raise ModelDownloadError(f"Couldn't download {file.filename}: {exc}") from exc
        finished += model_path(models_dir, file).stat().st_size


def remove_pack(models_dir: Path, key: str) -> None:
    """Delete a script pack's files. The base models can't be removed this way."""
    if key == BASE:
        raise ValueError("The base models can't be removed")
    for file in model_files(key):
        model_path(models_dir, file).unlink(missing_ok=True)
