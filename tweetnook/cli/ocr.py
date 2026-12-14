"""The ocr command: read the text in archived images and videos."""

from __future__ import annotations

import time
from typing import Annotated

import typer

from tweetnook.cli.common import configure_logging
from tweetnook.config import initialize_config as load_config
from tweetnook.core.exceptions import ConfigError, TweetNookError

OCR_LIMIT_HELP = "Maximum number of files to read in this run: images, posters and videos."
OCR_FRAMES_HELP = (
    "After the images, read frames through each video and GIF, so search finds captions "
    "that appear only while a clip plays."
)
OCR_FORCE_HELP = "Read every file again, including those the current model has already read."
OCR_RETRY_HELP = "Read files again that couldn't be read before."
# How often a run reports progress, in files and seconds, whichever comes first.
OCR_REPORT_EVERY = 25
OCR_REPORT_SECONDS = 60.0


def ocr_archive(
    limit: Annotated[int | None, typer.Option("--limit", min=1, help=OCR_LIMIT_HELP)] = None,
    frames: Annotated[bool, typer.Option("--frames/--no-frames", help=OCR_FRAMES_HELP)] = True,
    force: Annotated[bool, typer.Option("--force", help=OCR_FORCE_HELP)] = False,
    retry_failed: Annotated[bool, typer.Option("--retry-failed", help=OCR_RETRY_HELP)] = False,
) -> None:
    """Read the text in saved and quoted posts' images and videos with a local OCR model."""
    from tweetnook.core.locking import ProcessLock
    from tweetnook.enrichment.ocr import (
        READER,
        OcrRunResult,
        RapidOcrEngine,
        pending_targets,
        run_ocr,
    )
    from tweetnook.jobs.context import archive_job
    from tweetnook.storage.ocr import OcrIndex, ocr_targets

    console = configure_logging()
    try:
        config, paths = load_config()
        # The run writes only the OCR file, so it leaves the archive lock to other jobs.
        lock = ProcessLock(paths.ocr_lock_file, conflict_message="OCR is already running.")
        lock.acquire()
        try:
            with archive_job(config=config, paths=paths, console=console, hold_lock=False) as job:
                targets = ocr_targets(job.store.conn)
            with OcrIndex(paths.ocr_db_file) as index:
                pending = pending_targets(
                    targets, index, frames=frames, force=force, retry_failed=retry_failed
                )
                if limit is not None:
                    pending = pending[:limit]
                if not pending:
                    console.print("ocr: nothing to read")
                    return
                try:
                    engine = RapidOcrEngine()
                except ImportError as exc:
                    raise ConfigError(
                        "OCR needs the ocr extra: install tweetnook[ocr], or run "
                        "`uv sync --extra ocr` in a checkout."
                    ) from exc
                console.print(f"Reading {len(pending)} files with {READER} into {index.path}")
                last_report = [0, time.monotonic()]

                def report(result: OcrRunResult) -> None:
                    now = time.monotonic()
                    if (
                        result.done - last_report[0] < OCR_REPORT_EVERY
                        and now - last_report[1] < OCR_REPORT_SECONDS
                        and result.done < result.pending
                    ):
                        return
                    last_report[:] = [result.done, now]
                    console.print(
                        f"  {result.done}/{result.pending} files, {result.with_text} with text, "
                        f"{result.failed} failed, {result.seconds:.0f}s"
                    )

                result = run_ocr(pending, paths.data_dir, index, engine, progress=report)
        finally:
            lock.release()
        console.print(
            f"ocr: {result.images} images, {result.videos} videos ({result.frames} frames), "
            f"{result.with_text} with text, {result.failed} failed, {result.seconds:.0f}s"
        )
    except ConfigError as exc:
        console.print(f"[red]{exc}[/red]")
        raise typer.Exit(1) from exc
    except TweetNookError as exc:
        console.print(f"[red]{exc}[/red]")
        raise typer.Exit(2) from exc
