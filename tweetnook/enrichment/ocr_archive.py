"""Read the archive's pending images and videos: the run `tweetnook ocr run` and a sync start.

A sync reads whatever its own downloads added, once OCR is set up, so Setup only downloads
the model and the next sync does the reading.
"""

from __future__ import annotations

from rich.console import Console

from tweetnook.config import AppConfig, XDGPaths
from tweetnook.core.exceptions import ConfigError
from tweetnook.core.locking import ProcessLock
from tweetnook.enrichment import ocr, ocr_models
from tweetnook.enrichment.ocr import OcrRunResult, model_reader, pending_targets, run_ocr
from tweetnook.enrichment.ocr_models import OcrModel
from tweetnook.jobs.context import archive_job
from tweetnook.jobs.pipeline import current_pipeline
from tweetnook.jobs.steps import OCR

NEEDS_MODEL = "The OCR model isn't downloaded: run `tweetnook ocr download`."


def ocr_ready(config: AppConfig, paths: XDGPaths) -> bool:
    """Whether OCR is set up: the model in use is downloaded."""
    return ocr_models.downloaded(paths.ocr_models_dir, OcrModel.from_config(config.ocr).key)


def run_summary(result: OcrRunResult) -> str:
    return (
        f"{result.images} images, {result.videos} videos ({result.frames} frames), "
        f"{result.with_text} with text, {result.failed} failed"
    )


def pipeline_outcomes(result: OcrRunResult) -> str:
    """The OCR step's outcomes for the job panel, which reads " · "-separated stats.

    Each file read lands in exactly one, so together they fill the step's progress bar.
    """
    no_text = result.images + result.videos - result.with_text
    return f"{result.with_text} with text · {no_text} no text · {result.failed} failed"


def read_archive(
    *,
    config: AppConfig,
    paths: XDGPaths,
    console: Console,
    limit: int | None = None,
    frames: bool = True,
    force: bool = False,
    retry_failed: bool = False,
    new_languages: bool = False,
    new_model: bool = False,
) -> OcrRunResult:
    """Read the files the model in use hasn't, reporting to the current pipeline's OCR step.

    Raises ConfigError when the model isn't downloaded, and ProcessLockError when another
    OCR run holds its lock.
    """
    model = OcrModel.from_config(config.ocr)
    # Through their modules, so a test can stand in for the model files and the engine.
    if not ocr_models.downloaded(paths.ocr_models_dir, model.key):
        raise ConfigError(NEEDS_MODEL)
    packs = ocr_models.installed_packs(paths.ocr_models_dir)
    pipeline = current_pipeline()
    OCR.declare(pipeline)
    # A run can last most of a day and only saves what it read, in short transactions, so it
    # leaves the archive lock to other jobs.
    lock = ProcessLock(paths.ocr_lock_file, conflict_message="OCR is already running.")
    lock.acquire()
    try:
        # Listing scans the archive, so its connection, and the pages it cached, go before a
        # run that needs the memory for its models.
        with archive_job(config=config, paths=paths, console=console, hold_lock=False) as job:
            targets = job.store.ocr_targets()
            read = job.store.ocr_part_states()
        pending = pending_targets(
            targets,
            read,
            frames=frames,
            force=force,
            retry_failed=retry_failed,
            languages=packs if new_languages else (),
            reader=model_reader(model),
            new_model=new_model,
        )
        if limit is not None:
            pending = pending[:limit]
        if not pending:
            pipeline.skip_step(OCR.key, "nothing to read")
            return OcrRunResult()
        engine = ocr.RapidOcrEngine(paths.ocr_models_dir, packs, model)
        detail = ", ".join([f"{model.detector} detector", *packs])
        OCR.declare(pipeline, total=len(pending), detail="with " + detail)
        pipeline.start_step(OCR.key, activity="Reading images and videos")
        remaining = ocr.RemainingTime(pending)

        def report(result: OcrRunResult) -> None:
            pipeline.update_step(
                OCR.key,
                completed=result.done,
                counters=pipeline_outcomes(result),
                estimate=remaining(result),
            )

        with archive_job(config=config, paths=paths, console=console, hold_lock=False) as job:
            result = run_ocr(
                pending,
                paths.data_dir,
                job.store,
                engine,
                reader=engine.reader,
                progress=report,
            )
        pipeline.complete_step(
            OCR.key,
            pipeline_outcomes(result),
            metrics={
                "images": result.images,
                "videos": result.videos,
                "frames": result.frames,
                "with_text": result.with_text,
                "failed": result.failed,
            },
        )
        return result
    finally:
        lock.release()
