"""Settings API for OCR: its models, script packs, and how much of the archive is read."""

from __future__ import annotations

import logging
import threading
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response

from tweetnook.enrichment.ocr_models import (
    BASE,
    BASE_LANGUAGES,
    PACKS,
    PACKS_BY_KEY,
    ModelDownloadError,
    download_models,
    downloaded,
    installed_packs,
    ocr_installed,
    remove_pack,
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

    def start(self, models_dir: Path, key: str) -> Download:
        with self._lock:
            if self.current is not None and self.current.running:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Already downloading {self.current.key}.",
                )
            download = self.current = Download(key)
            self.thread = threading.Thread(
                target=self._run,
                args=(models_dir, download),
                name=f"ocr-download-{key}",
                daemon=True,
            )
            self.thread.start()
        return download

    def _run(self, models_dir: Path, download: Download) -> None:
        def progress(done: int, total: int | None) -> None:
            download.done, download.total = done, total

        try:
            download_models(models_dir, download.key, progress=progress)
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


def _require_extra() -> None:
    if not ocr_installed():
        raise HTTPException(status_code=404, detail="OCR is not installed")


def _coverage(store: Any, packs: list[str]) -> dict[str, int]:
    from tweetnook.enrichment.ocr import ocr_coverage
    from tweetnook.storage.ocr import ocr_part_states, ocr_targets

    targets = ocr_targets(store.conn)
    return asdict(ocr_coverage(targets, ocr_part_states(store.db_path), packs))


@router.get("")
def get_ocr_settings(
    _auth: Annotated[bool, Depends(verify_credentials)],
    store=Depends(require_store),  # noqa: B008
):
    """Whether OCR is installed, its models, and how much of the archive it has read."""
    if not ocr_installed():
        return json_response({"installed": False})
    models_dir = _models_dir()
    packs = installed_packs(models_dir)
    current = downloads.current
    return json_response(
        {
            "installed": True,
            "base": {"downloaded": downloaded(models_dir, BASE), "languages": BASE_LANGUAGES},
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
            "coverage": _coverage(store, packs),
        }
    )


@router.post("/models/{key}", status_code=status.HTTP_202_ACCEPTED)
def download_ocr_model(key: str, _auth: Annotated[bool, Depends(verify_credentials)]):
    """Start downloading the base models ("base") or a script pack."""
    _require_extra()
    if key != BASE and key not in PACKS_BY_KEY:
        raise HTTPException(status_code=404, detail="Unknown OCR model.")
    download = downloads.start(_models_dir(), key)
    return json_response({"download": asdict(download)}, status_code=status.HTTP_202_ACCEPTED)


@router.delete("/models/{key}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
def remove_ocr_pack(key: str, _auth: Annotated[bool, Depends(verify_credentials)]) -> Response:
    """Delete a script pack. The base models stay: OCR can't run without them."""
    _require_extra()
    if key not in PACKS_BY_KEY:
        raise HTTPException(status_code=404, detail="Unknown script pack.")
    current = downloads.current
    if current is not None and current.running and current.key == key:
        raise HTTPException(status_code=409, detail="That pack is still downloading.")
    remove_pack(_models_dir(), key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
