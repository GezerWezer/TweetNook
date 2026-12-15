"""Settings API for OCR: its models, script packs, and how much of the archive is read."""

from __future__ import annotations

import logging
import threading
from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from pydantic import BaseModel

from tweetnook.config import AppConfig
from tweetnook.enrichment.ocr_models import (
    LANGUAGES,
    PACKS,
    PACKS_BY_KEY,
    TIERS,
    TIERS_BY_KEY,
    ModelDownloadError,
    OcrModel,
    download_models,
    downloaded,
    installed_packs,
    remove_pack,
    tier_of,
    unused_model_files,
)
from tweetnook.jobs.catalog import JOBS_BY_KEY, job_cli_args
from tweetnook.jobs.supervisor import JobConflictError
from tweetnook.web.deps import require_store, server_state, verify_credentials
from tweetnook.web.responses import json_response

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/ocr", include_in_schema=False)


@dataclass(slots=True)
class Download:
    key: str  # the model's or pack's files downloading now
    done: int = 0
    total: int | None = None
    error: str | None = None
    running: bool = True
    keys: list[str] = field(default_factory=list)  # every key this download fetches, in order
    setup: bool = False  # Setup's download: the model and the chosen languages together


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

    def start(
        self,
        models_dir: Path,
        keys: Sequence[str],
        then: Callable[[], None] | None = None,
        *,
        setup: bool = False,
    ) -> Download:
        """Start downloading the keys' files in turn; then runs once they are all saved."""
        with self._lock:
            if self.current is not None and self.current.running:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Already downloading {self.current.key}.",
                )
            download = self.current = Download(keys[0], keys=list(keys), setup=setup)
            self.thread = threading.Thread(
                target=self._run,
                args=(models_dir, download, then),
                name=f"ocr-download-{keys[0]}",
                daemon=True,
            )
            self.thread.start()
        return download

    def busy_with(self, key: str) -> bool:
        current = self.current
        return current is not None and current.running and key in current.keys

    def _run(self, models_dir: Path, download: Download, then: Callable[[], None] | None) -> None:
        def progress(done: int, total: int | None) -> None:
            download.done, download.total = done, total

        try:
            for key in download.keys:
                download.key, download.done, download.total = key, 0, None
                download_models(models_dir, key, progress=progress)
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
    save_server_config(paths, {"ocr.detector": model.detector})


def _coverage(store: Any, packs: list[str], model: OcrModel) -> dict[str, int]:
    from tweetnook.enrichment.ocr import model_reader, ocr_coverage
    from tweetnook.storage.ocr import ocr_part_states, ocr_targets

    targets = ocr_targets(store.conn)
    read = ocr_part_states(store.db_path)
    return asdict(ocr_coverage(targets, read, packs, model_reader(model)))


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
    unused = unused_model_files(models_dir, model)
    return json_response(
        {
            "model": {
                "tier": tier_of(model).key,
                "key": model.key,
                "downloaded": downloaded(models_dir, model.key),
            },
            "tiers": [
                {
                    "key": tier.key,
                    "label": tier.label,
                    "description": tier.description,
                    "model_key": tier.model.key,
                    "megabytes": round(tier.model.megabytes),
                    "downloaded": downloaded(models_dir, tier.model.key),
                }
                for tier in TIERS
            ],
            "unused_megabytes": round(sum(path.stat().st_size for path in unused) / 1048576, 1),
            "packs": [
                {
                    "key": pack.key,
                    "label": pack.label,
                    "megabytes": pack.megabytes,
                    "downloaded": pack.key in packs,
                }
                for pack in PACKS
            ],
            "download": asdict(current) if current is not None else None,
            "coverage": _coverage(store, packs, model),
        }
    )


class ModelChoice(BaseModel):
    tier: str


@router.post("/model")
def choose_ocr_model(choice: ModelChoice, _auth: Annotated[bool, Depends(verify_credentials)]):
    """Use a model, downloading it first when its files aren't all saved.

    The choice is saved only once the model is complete, so OCR always has one it can run.
    """
    if choice.tier not in TIERS_BY_KEY:
        raise HTTPException(status_code=422, detail="Unknown OCR tier.")
    model = TIERS_BY_KEY[choice.tier].model
    models_dir = _models_dir()
    if downloaded(models_dir, model.key):
        save_model(model)
        return json_response({"download": None})
    download = downloads.start(models_dir, [model.key], then=lambda: save_model(model))
    return json_response({"download": asdict(download)}, status_code=status.HTTP_202_ACCEPTED)


class SetupChoice(BaseModel):
    tier: str
    packs: list[str] = []


@router.post("/setup")
def set_up_ocr(choice: SetupChoice, _auth: Annotated[bool, Depends(verify_credentials)]):
    """Download the tier's model and the chosen languages' packs in one go, then read with them.

    Files already saved aren't fetched again, so a setup that failed partway resumes.
    """
    unknown = [key for key in choice.packs if key not in PACKS_BY_KEY]
    if choice.tier not in TIERS_BY_KEY or unknown:
        raise HTTPException(status_code=422, detail="Unknown OCR tier or language.")
    model = TIERS_BY_KEY[choice.tier].model
    models_dir = _models_dir()
    keys = [model.key, *dict.fromkeys(choice.packs)]
    missing = [key for key in keys if not downloaded(models_dir, key)]
    if not missing:
        _use_and_read(model)
        return json_response({"download": None})
    download = downloads.start(models_dir, missing, then=lambda: _use_and_read(model), setup=True)
    return json_response({"download": asdict(download)}, status_code=status.HTTP_202_ACCEPTED)


def _use_and_read(model: OcrModel) -> None:
    """Put Setup's model in use, then start reading the archive.

    The server starts the read rather than the page, so it starts even if nobody is
    watching when the download ends: Setup moves on while it runs.
    """
    save_model(model)
    supervisor = server_state.get("job_supervisor")
    if supervisor is None:
        return
    job = JOBS_BY_KEY["ocr"]
    config = server_state.get("config") or AppConfig()
    try:
        supervisor.enqueue(
            kind=job.key, cli_args=job_cli_args(job, {}, config), origin="web", title=job.title
        )
    except (JobConflictError, OSError) as exc:
        logger.warning("OCR is set up, but its first read could not start: %s", exc)


# Setup ticks a language when at least this many posts with media are in it, and at least
# this share of them: a handful of posts in a language isn't worth reading every image again.
SUGGEST_MIN_POSTS = 10
SUGGEST_SHARE = 0.01


@router.get("/languages")
def get_ocr_languages(
    _auth: Annotated[bool, Depends(verify_credentials)],
    store=Depends(require_store),  # noqa: B008
):
    """The languages OCR can read, with how many saved posts with media are in each."""
    from tweetnook.storage.ocr import ocr_post_languages

    counts = ocr_post_languages(store.conn)
    total = sum(counts.values())
    rows = []
    for language in LANGUAGES:
        posts = sum(counts.get(code, 0) for code in language.codes)
        suggested = (
            language.pack is not None
            and posts >= SUGGEST_MIN_POSTS
            and posts >= SUGGEST_SHARE * total
        )
        rows.append(
            {"name": language.name, "pack": language.pack, "posts": posts, "suggested": suggested}
        )
    rows.sort(key=lambda row: (-row["posts"], row["name"]))
    return json_response({"languages": rows, "posts": total})


@router.post("/models/{key}", status_code=status.HTTP_202_ACCEPTED)
def download_ocr_pack(key: str, _auth: Annotated[bool, Depends(verify_credentials)]):
    """Start downloading a script pack."""
    if key not in PACKS_BY_KEY:
        raise HTTPException(status_code=404, detail="Unknown script pack.")
    download = downloads.start(_models_dir(), [key])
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
    if downloads.busy_with(key):
        raise HTTPException(status_code=409, detail="That pack is still downloading.")
    remove_pack(_models_dir(), key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
