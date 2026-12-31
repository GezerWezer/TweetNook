"""The models OCR reads with, and downloading them into the data folder.

Every run needs a model: PP-OCRv6's text detector and recogniser, which reads Chinese,
English, Japanese and Latin-script languages. The detector comes in three sizes, and config's
[ocr] section holds the one in use; the recogniser is always the small one. Other scripts have
their own PP-OCRv5 recognisers, offered as script packs; an installed pack rereads the lines
the model is unsure of.

Models are kept in the data folder rather than RapidOCR's package folder, so a run never
downloads anything, an upgrade that replaces the package keeps them, and they can be
downloaded where the server's user can write. Their addresses and checksums come from
RapidOCR's own catalog, so they match the version installed.
"""

from __future__ import annotations

import hashlib
import importlib.util
import os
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

# ONNX Runtime, which RapidOCR runs on, reports its use to Microsoft unless this is set when it
# loads. Every module that loads RapidOCR imports this one first.
os.environ["ORT_DISABLE_TELEMETRY"] = "1"

Task = Literal["det", "rec"]


@dataclass(frozen=True, slots=True)
class ScriptPack:
    key: str  # RapidOCR's language name for the recogniser
    label: str
    languages: str
    megabytes: float  # to show before downloading; the catalog doesn't record it


BASE_LANGUAGES = (
    "Chinese (simplified and traditional), English, Japanese, and Latin-script languages "
    "such as French, German, Spanish, Portuguese, Italian, Dutch, Polish, Turkish, Vietnamese "
    "and Indonesian"
)
# RapidOCR's PP-OCRv5 recognisers for scripts PP-OCRv6 doesn't read. Its Latin and English
# ones are left out: the base recogniser reads those. Its Arabic one needs python-bidi to put
# right-to-left text in order, a dependency for one script, and its East Slavic one reads
# languages the Cyrillic one already does, so a language would have two readers.
PACKS = (
    ScriptPack("korean", "Korean", "Korean", 13.5),
    ScriptPack(
        "cyrillic",
        "Cyrillic",
        "Russian, Ukrainian, Belarusian, Bulgarian, Serbian, Macedonian, Kazakh, Kyrgyz, "
        "Mongolian and other Cyrillic-script languages",
        8.1,
    ),
    ScriptPack("devanagari", "Devanagari", "Hindi, Marathi, Nepali, Sanskrit and Bhojpuri", 7.9),
    ScriptPack("th", "Thai", "Thai", 7.9),
    ScriptPack("el", "Greek", "Greek", 7.8),
    ScriptPack("ta", "Tamil", "Tamil", 7.9),
    ScriptPack("te", "Telugu", "Telugu", 7.9),
)
PACKS_BY_KEY = {pack.key: pack for pack in PACKS}


@dataclass(frozen=True, slots=True)
class Language:
    """A language people choose in Settings; the pack that reads it, or None for the model."""

    name: str
    codes: tuple[str, ...]  # X's language codes for posts in it
    pack: str | None = None


def _pack_languages(pack: str, *languages: tuple[str, str]) -> tuple[Language, ...]:
    return tuple(Language(name, (code,), pack) for name, code in languages)


# Every language the model or a pack reads, so Settings can offer languages rather than packs.
# Languages in one script share its pack: adding one adds the others.
LANGUAGES = (
    Language("English", ("en",)),
    Language("Chinese", ("zh", "zh-cn", "zh-tw")),
    Language("Japanese", ("ja",)),
    Language("French", ("fr",)),
    Language("German", ("de",)),
    Language("Spanish", ("es",)),
    Language("Portuguese", ("pt",)),
    Language("Italian", ("it",)),
    Language("Dutch", ("nl",)),
    Language("Polish", ("pl",)),
    Language("Turkish", ("tr",)),
    Language("Vietnamese", ("vi",)),
    Language("Indonesian", ("in", "id")),  # X has long tagged Indonesian "in"
    Language("Korean", ("ko",), "korean"),
    *_pack_languages(
        "cyrillic",
        ("Russian", "ru"),
        ("Ukrainian", "uk"),
        ("Belarusian", "be"),
        ("Bulgarian", "bg"),
        ("Serbian", "sr"),
        ("Macedonian", "mk"),
        ("Kazakh", "kk"),
        ("Kyrgyz", "ky"),
        ("Mongolian", "mn"),
    ),
    *_pack_languages("devanagari", ("Hindi", "hi"), ("Marathi", "mr"), ("Nepali", "ne")),
    Language("Thai", ("th",), "th"),
    Language("Greek", ("el",), "el"),
    Language("Tamil", ("ta",), "ta"),
    Language("Telugu", ("te",), "te"),
)

SIZES: tuple[OcrSize, ...] = ("tiny", "small", "medium")
# On images where the sizes read differently, mostly dense small text and Chinese, Japanese or
# Korean, a bigger detector found and read more, while the medium recogniser read no better
# than the small one at several times the cost, and the tiny one read clearly worse.
RECOGNIZER: OcrSize = "small"
# File sizes in millions of bytes, like the packs', to show before downloading and to total a
# download's files before the server names their sizes; the catalog doesn't record them.
DETECTOR_MB: dict[OcrSize, float] = {"tiny": 1.8, "small": 9.9, "medium": 62.1}
RECOGNIZER_MB = 21.2
_MODEL_PREFIX = "model:"


@dataclass(frozen=True, slots=True)
class OcrModel:
    detector: OcrSize = "tiny"

    @property
    def recognizer(self) -> OcrSize:
        return RECOGNIZER

    @property
    def key(self) -> str:
        """The model's download key, beside the script packs' keys."""
        return f"{_MODEL_PREFIX}{self.detector}-{self.recognizer}"

    @classmethod
    def from_config(cls, config: OcrConfig) -> OcrModel:
        return cls(config.detector)


def model_from_key(key: str) -> OcrModel | None:
    """The model a download key names, or None for a pack's key or an unknown one."""
    if not key.startswith(_MODEL_PREFIX):
        return None
    detector, _, recognizer = key.removeprefix(_MODEL_PREFIX).partition("-")
    if detector not in SIZES or recognizer != RECOGNIZER:
        return None
    return OcrModel(detector)  # type: ignore[arg-type]


@dataclass(frozen=True, slots=True)
class Detector:
    size: OcrSize
    label: str
    note: str  # what it trades, in a line

    @property
    def model(self) -> OcrModel:
        return OcrModel(self.size)


# Over a random sample of archive images the sizes read the same; a bigger detector reads more
# only on Chinese, Japanese or Korean and dense text, at a cost in time on every image. So the
# tiny one is the default and the others are offered by what they trade, not as grades.
DETECTORS = (
    Detector("tiny", "Tiny", "Fastest, and reads most images as well as the bigger ones."),
    Detector(
        "small",
        "Small",
        "Reads more Chinese, Japanese, Korean and dense text, in about 1.5 times the time.",
    ),
    Detector("medium", "Medium", "Finds the most text, and more noise, in about 5 times the time."),
)
DETECTORS_BY_SIZE = {detector.size: detector for detector in DETECTORS}
DEFAULT_MODEL = OcrModel()


@dataclass(frozen=True, slots=True)
class ModelFile:
    task: Task
    filename: str
    url: str
    sha256: str
    megabytes: float  # as listed; the server names the exact size


def model_filenames(key: str) -> tuple[str, ...]:
    """The names a model's or script pack's files are saved under, in model_files' order.

    They are RapidOCR's own, written out here because reading its catalog imports OpenCV:
    Settings asks what is downloaded, and would wait for that after every server start.
    Raises KeyError for an unknown key.
    """
    model = model_from_key(key)
    if model is not None:
        return (f"PP-OCRv6_det_{model.detector}.onnx", f"PP-OCRv6_rec_{model.recognizer}.onnx")
    return (f"{PACKS_BY_KEY[key].key}_PP-OCRv5_rec_mobile.onnx",)


def _listed_megabytes(key: str) -> tuple[float, ...]:
    """The listed sizes of a model's or script pack's files, in model_files' order."""
    model = model_from_key(key)
    if model is not None:
        return (DETECTOR_MB[model.detector], RECOGNIZER_MB)
    return (PACKS_BY_KEY[key].megabytes,)


def _catalog_file(
    task: Task, filename: str, version: str, model_type: str, lang: str, megabytes: float
) -> ModelFile:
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
    return ModelFile(task, filename, str(info["model_dir"]), str(info["SHA256"]), megabytes)


def model_files(key: str) -> tuple[ModelFile, ...]:
    """The files a model's key (OcrModel.key) or a script pack's key needs.

    A model's are its detector, then its recogniser. Raises KeyError for an unknown key.
    """
    names = model_filenames(key)
    sizes = _listed_megabytes(key)
    model = model_from_key(key)
    if model is not None:
        return (
            _catalog_file("det", names[0], "PP-OCRv6", model.detector, "ch", sizes[0]),
            _catalog_file("rec", names[1], "PP-OCRv6", model.recognizer, "ch", sizes[1]),
        )
    return (_catalog_file("rec", names[0], "PP-OCRv5", "mobile", key, sizes[0]),)


def model_path(models_dir: Path, file: ModelFile) -> Path:
    return models_dir / file.filename


def downloaded(models_dir: Path, key: str) -> bool:
    return all((models_dir / name).is_file() for name in model_filenames(key))


def download_megabytes(models_dir: Path, key: str) -> float:
    """How much getting a key's files would download, by their listed sizes.

    Files already saved, and those RapidOCR ships and download_models only copies, count for
    nothing: 0 means the key can be put in use without the network.
    """
    return sum(
        megabytes
        for name, megabytes in zip(model_filenames(key), _listed_megabytes(key), strict=True)
        if not (models_dir / name).is_file() and _bundled(name) is None
    )


def installed_packs(models_dir: Path) -> list[str]:
    """The keys of the downloaded script packs, in PACKS order."""
    return [pack.key for pack in PACKS if downloaded(models_dir, pack.key)]


def missing_reason(models_dir: Path, model: OcrModel) -> str | None:
    """Why OCR can't run yet, or None when it can."""
    if not downloaded(models_dir, model.key):
        return "Set up OCR first"
    return None


def unused_model_files(models_dir: Path, model: OcrModel) -> list[Path]:
    """Downloaded detectors the model in use doesn't need."""
    every = {OcrModel(size).key for size in SIZES}
    names = {name for key in every for name in model_filenames(key)}
    unused = names - set(model_filenames(model.key))
    return sorted(models_dir / name for name in unused if (models_dir / name).is_file())


class ModelDownloadError(RuntimeError):
    pass


# Called with bytes done so far and the total, when the server sends one.
Progress = Callable[[int, int | None], None]


def _bundled(filename: str) -> Path | None:
    """RapidOCR's own copy of a file, which its package ships for some models.

    The package is found without importing it, since Settings asks.
    """
    package = importlib.util.find_spec("rapidocr")
    if package is None or not package.submodule_search_locations:
        return None
    path = Path(package.submodule_search_locations[0]) / "models" / filename
    return path if path.is_file() else None


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _copy_bundled(file: ModelFile, destination: Path) -> bool:
    """Save RapidOCR's own copy of a file, if it ships one that matches the catalog."""
    bundled = _bundled(file.filename)
    if bundled is None or _sha256(bundled) != file.sha256:
        return False
    with owned_temp(destination, follow_umask=True) as temporary:
        shutil.copyfile(bundled, temporary)
        publish_file(temporary, destination)
    return True


def _fetch(
    file: ModelFile,
    destination: Path,
    progress: Progress | None,
    transport: httpx.BaseTransport | None,
) -> None:
    with owned_temp(destination, follow_umask=True) as temporary:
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
    """Save a model's or a pack's files that aren't saved yet, downloading what RapidOCR lacks.

    Each file is checked against the catalog's checksum and published only once complete, so
    an interrupted download leaves nothing that looks installed. progress sees the bytes
    downloaded for all the files together, with those still to come counted at their listed
    sizes; it is never called when RapidOCR ships every file.
    """
    missing = [file for file in model_files(key) if not model_path(models_dir, file).is_file()]
    files = [file for file in missing if not _copy_bundled(file, model_path(models_dir, file))]
    finished = 0
    for index, file in enumerate(files):
        later = round(sum(waiting.megabytes for waiting in files[index + 1 :]) * 1e6)

        def file_progress(
            done: int, total: int | None, before: int = finished, after: int = later
        ) -> None:
            if progress is not None:
                progress(before + done, None if total is None else before + total + after)

        try:
            _fetch(file, model_path(models_dir, file), file_progress, transport)
        except httpx.HTTPError as exc:
            raise ModelDownloadError(f"Couldn't download {file.filename}: {exc}") from exc
        finished += model_path(models_dir, file).stat().st_size


def remove_pack(models_dir: Path, key: str) -> None:
    """Delete a script pack's files. A model's can't be removed this way."""
    if key not in PACKS_BY_KEY:
        raise ValueError(f"{key} isn't a script pack")
    for name in model_filenames(key):
        (models_dir / name).unlink(missing_ok=True)
