"""Settings API for OCR: its models, script packs, and how much of the archive is read."""

from __future__ import annotations

import logging
import threading
from collections.abc import Callable
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from pydantic import BaseModel

from tweetnook.config import OcrSize
from tweetnook.enrichment.ocr_models import (
    BASE_LANGUAGES,
    DETECTOR_MB,
    PACKS,
    PACKS_BY_KEY,
    RECOGNIZER_MB,
    SIZES,
    TIERS,
    ModelDownloadError,
    OcrModel,
    download_models,
    downloaded,
    installed_packs,
    model_files,
    model_path,
    remove_pack,
    tier_of,
    unused_model_files,
)
from tweetnook.web.deps import require_store, server_state, verify_credentials
from tweetnook.web.responses import json_response

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/ocr", include_in_schema=False)


@dataclass(slots=True)
class Download:
    key: str
    done: int = 0
    total: int | None = None
    error: str | None = None
    running: bool = True


class ModelDownloads:
    """One model download at a time, run on a thread so the page can show its progress.

    Downloads change only the models folder, so they take no archive or OCR lock. A run
    that starts meanwhile uses the packs already complete: a file is published only once
    whole.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.current: Download | None = None
        self.thread: threading.Thread | None = None

    def start(self, models_dir: Path, key: str, then: Callable[[], None] | None = None) -> Download:
        """Start downloading a key's files; then runs once they are all saved."""
        with self._lock:
            if self.current is not None and self.current.running:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Already downloading {self.current.key}.",
                )
            download = self.current = Download(key)
            self.thread = threading.Thread(
                target=self._run,
                args=(models_dir, download, then),
                name=f"ocr-download-{key}",
                daemon=True,
            )
            self.thread.start()
        return download

    def _run(self, models_dir: Path, download: Download, then: Callable[[], None] | None) -> None:
        def progress(done: int, total: int | None) -> None:
            download.done, download.total = done, total

        try:
            download_models(models_dir, download.key, progress=progress)
            if then is not None:
                then()
        except Exception as exc:
            # The thread is the only place to catch it; the page shows the error.
            if not isinstance(exc, ModelDownloadError | OSError):
                logger.exception("OCR model download failed")
            download.error = str(exc) or type(exc).__name__
        finally:
            download.running = False


downloads = ModelDownloads()


def _models_dir() -> Path:
    paths = server_state.get("paths")
    if paths is None:
        raise HTTPException(status_code=503, detail="The server is not initialized.")
    return paths.ocr_models_dir


def current_model() -> OcrModel:
    from tweetnook.config import load_config

    return OcrModel.from_config(load_config()[0].ocr)


def save_model(model: OcrModel) -> None:
    from tweetnook.web.runtime_config import save_server_config

    paths = server_state.get("paths")
    if paths is None:
        raise RuntimeError("The server is not initialized.")
    save_server_config(paths, {"ocr.detector": model.detector, "ocr.recognizer": model.recognizer})


def _coverage(store: Any, packs: list[str], model: OcrModel) -> dict[str, int]:
    from tweetnook.enrichment.ocr import model_reader, ocr_coverage
    from tweetnook.storage.ocr import ocr_part_states, ocr_targets

    targets = ocr_targets(store.conn)
    read = ocr_part_states(store.db_path)
    return asdict(ocr_coverage(targets, read, packs, model_reader(model)))


def _file_downloaded(models_dir: Path, task: int, size: OcrSize) -> bool:
    file = model_files(OcrModel(size, size).key)[task]
    return model_path(models_dir, file).is_file()


@router.get("")
def get_ocr_settings(
    _auth: Annotated[bool, Depends(verify_credentials)],
    store=Depends(require_store),  # noqa: B008
):
    """OCR's models, and how much of the archive it has read."""
    models_dir = _models_dir()
    model = current_model()
    packs = installed_packs(models_dir)
    current = downloads.current
    tier = tier_of(model)
    unused = unused_model_files(models_dir, model)
    return json_response(
        {
            "model": {
                "detector": model.detector,
                "recognizer": model.recognizer,
                "tier": tier.key if tier else None,
                "key": model.key,
                "downloaded": downloaded(models_dir, model.key),
                "languages": BASE_LANGUAGES,
            },
            "tiers": [
                {
                    "key": tier.key,
                    "label": tier.label,
                    "description": tier.description,
                    "detector": tier.model.detector,
                    "recognizer": tier.model.recognizer,
                    "megabytes": round(tier.model.megabytes),
                    "downloaded": downloaded(models_dir, tier.model.key),
                }
                for tier in TIERS
            ],
            "sizes": [
                {
                    "size": size,
                    "detector_megabytes": DETECTOR_MB[size],
                    "recognizer_megabytes": RECOGNIZER_MB[size],
                    "detector_downloaded": _file_downloaded(models_dir, 0, size),
                    "recognizer_downloaded": _file_downloaded(models_dir, 1, size),
                }
                for size in SIZES
            ],
            "unused_megabytes": round(sum(path.stat().st_size for path in unused) / 1048576, 1),
            "packs": [
                {
                    "key": pack.key,
                    "label": pack.label,
                    "languages": pack.languages,
                    "downloaded": pack.key in packs,
                }
                for pack in PACKS
            ],
            "download": asdict(current) if current is not None else None,
            "coverage": _coverage(store, packs, model),
        }
    )


class ModelChoice(BaseModel):
    detector: OcrSize
    recognizer: OcrSize


@router.post("/model")
def choose_ocr_model(choice: ModelChoice, _auth: Annotated[bool, Depends(verify_credentials)]):
    """Use a model, downloading it first when its files aren't all saved.

    The choice is saved only once the model is complete, so OCR always has one it can run.
    """
    model = OcrModel(choice.detector, choice.recognizer)
    models_dir = _models_dir()
    if downloaded(models_dir, model.key):
        save_model(model)
        return json_response({"download": None})
    download = downloads.start(models_dir, model.key, then=lambda: save_model(model))
    return json_response({"download": asdict(download)}, status_code=status.HTTP_202_ACCEPTED)


@router.post("/models/{key}", status_code=status.HTTP_202_ACCEPTED)
def download_ocr_pack(key: str, _auth: Annotated[bool, Depends(verify_credentials)]):
    """Start downloading a script pack."""
    if key not in PACKS_BY_KEY:
        raise HTTPException(status_code=404, detail="Unknown script pack.")
    download = downloads.start(_models_dir(), key)
    return json_response({"download": asdict(download)}, status_code=status.HTTP_202_ACCEPTED)


@router.delete("/unused", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
def remove_unused_models(_auth: Annotated[bool, Depends(verify_credentials)]) -> Response:
    """Delete downloaded model sizes the model in use doesn't need."""
    current = downloads.current
    if current is not None and current.running:
        raise HTTPException(status_code=409, detail="Wait for the download to finish.")
    for path in unused_model_files(_models_dir(), current_model()):
        path.unlink(missing_ok=True)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/models/{key}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
def remove_ocr_pack(key: str, _auth: Annotated[bool, Depends(verify_credentials)]) -> Response:
    """Delete a script pack."""
    if key not in PACKS_BY_KEY:
        raise HTTPException(status_code=404, detail="Unknown script pack.")
    current = downloads.current
    if current is not None and current.running and current.key == key:
        raise HTTPException(status_code=409, detail="That pack is still downloading.")
    remove_pack(_models_dir(), key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
