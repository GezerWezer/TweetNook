"""The models OCR reads with, and downloading them into the data folder.

Every run needs a model: PP-OCRv6's text detector and recogniser, which reads Chinese,
English, Japanese and Latin-script languages. Each comes in three sizes, and bigger ones take
longer; a bigger detector finds more small and dense text. The tiers pair them, and config's
[ocr] section holds the pair in use. Other scripts have their own PP-OCRv5 recognisers,
offered as script packs; an installed pack rereads the lines the model is unsure of.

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
from tweetnook.config import OcrConfig, OcrSize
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

SIZES: tuple[OcrSize, ...] = ("tiny", "small", "medium")
# Download sizes in MB, to show before downloading; the catalog doesn't record them.
DETECTOR_MB: dict[OcrSize, float] = {"tiny": 1.7, "small": 9.5, "medium": 59.2}
RECOGNIZER_MB: dict[OcrSize, float] = {"tiny": 4.3, "small": 20.3, "medium": 73.1}
_MODEL_PREFIX = "model:"


@dataclass(frozen=True, slots=True)
class OcrModel:
    detector: OcrSize = "tiny"
    recognizer: OcrSize = "small"

    @property
    def key(self) -> str:
        """The model's download key, beside the script packs' keys."""
        return f"{_MODEL_PREFIX}{self.detector}-{self.recognizer}"

    @property
    def megabytes(self) -> float:
        return DETECTOR_MB[self.detector] + RECOGNIZER_MB[self.recognizer]

    @classmethod
    def from_config(cls, config: OcrConfig) -> OcrModel:
        return cls(config.detector, config.recognizer)


def model_from_key(key: str) -> OcrModel | None:
    """The model a download key names, or None for a pack's key or an unknown one."""
    if not key.startswith(_MODEL_PREFIX):
        return None
    detector, _, recognizer = key.removeprefix(_MODEL_PREFIX).partition("-")
    if detector not in SIZES or recognizer not in SIZES:
        return None
    return OcrModel(detector, recognizer)  # type: ignore[arg-type]


@dataclass(frozen=True, slots=True)
class Tier:
    key: str
    label: str
    description: str
    model: OcrModel


# The tiers differ in the detector alone. On images where the sizes disagree, mostly dense
# small text and Chinese, Japanese or Korean, a bigger detector found and read more; the medium
# recogniser read no better than the small one, and the tiny one read clearly worse.
TIERS = (
    Tier(
        "balanced", "Balanced", "Reads most memes and screenshots well.", OcrModel("tiny", "small")
    ),
    Tier(
        "accurate",
        "Accurate",
        "Finds more small text, dense pages and Chinese, Japanese or Korean. "
        "Takes about half again as long.",
        OcrModel("small", "small"),
    ),
    Tier(
        "best",
        "Best",
        "The largest detector finds the most text in dense pages and photos, along with more "
        "misreads. About six times slower.",
        OcrModel("medium", "small"),
    ),
)
TIERS_BY_KEY = {tier.key: tier for tier in TIERS}
DEFAULT_MODEL = OcrModel()


def tier_of(model: OcrModel) -> Tier | None:
    return next((tier for tier in TIERS if tier.model == model), None)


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
    """The files a model's key (OcrModel.key) or a script pack's key needs.

    A model's are its detector, then its recogniser. Raises KeyError for an unknown key.
    """
    model = model_from_key(key)
    if model is not None:
        return (
            _catalog_file("det", "PP-OCRv6", model.detector, "ch"),
            _catalog_file("rec", "PP-OCRv6", model.recognizer, "ch"),
        )
    PACKS_BY_KEY[key]
    return (_catalog_file("rec", "PP-OCRv5", "mobile", key),)


def model_path(models_dir: Path, file: ModelFile) -> Path:
    return models_dir / file.filename


def downloaded(models_dir: Path, key: str) -> bool:
    return all(model_path(models_dir, file).is_file() for file in model_files(key))


def installed_packs(models_dir: Path) -> list[str]:
    """The keys of the downloaded script packs, in PACKS order."""
    return [pack.key for pack in PACKS if downloaded(models_dir, pack.key)]


def missing_reason(models_dir: Path, model: OcrModel) -> str | None:
    """Why OCR can't run yet, or None when it can."""
    if not downloaded(models_dir, model.key):
        return "Download the OCR model first"
    return None


def unused_model_files(models_dir: Path, model: OcrModel) -> list[Path]:
    """Downloaded detector and recogniser files the model in use doesn't need."""
    every = {OcrModel(size, size).key for size in SIZES}
    used = {model_path(models_dir, file) for file in model_files(model.key)}
    paths = {model_path(models_dir, file) for key in every for file in model_files(key)}
    return sorted(path for path in paths - used if path.is_file())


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
    """Download a model's or a pack's files that aren't saved yet.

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
    """Delete a script pack's files. A model's can't be removed this way."""
    if key not in PACKS_BY_KEY:
        raise ValueError(f"{key} isn't a script pack")
    for file in model_files(key):
        model_path(models_dir, file).unlink(missing_ok=True)
