"""The ocr commands: read the text in archived images and videos, and manage its models."""

from __future__ import annotations

from typing import Annotated

import typer

from tweetnook.cli.common import configure_logging, web_pipeline
from tweetnook.config import initialize_config as load_config
from tweetnook.core.exceptions import ConfigError, TweetNookError
from tweetnook.jobs.catalog import JOBS_BY_KEY
from tweetnook.jobs.steps import StepSpec

ocr_app = typer.Typer(
    no_args_is_help=True,
    help="Read the text in saved and quoted posts' images and videos with local OCR.",
)

OCR = StepSpec("ocr", "Text in media", "files", rate_unit="files/s")
OCR_LIMIT_HELP = "Maximum number of files to read in this run: images, posters and videos."
OCR_FRAMES_HELP = (
    "After the images, read frames through each video and GIF, so search finds captions "
    "that appear only while a clip plays."
)
OCR_FORCE_HELP = "Read every file again, including those the current model has already read."
OCR_RETRY_HELP = "Read files again that couldn't be read before."
OCR_NEW_LANGUAGES_HELP = (
    "Read files again that were read before a script pack now installed was added."
)
OCR_PACKS_HELP = "Script packs, by key: see `tweetnook ocr models`."
NEEDS_EXTRA = (
    "OCR needs the ocr extra: install tweetnook[ocr], or run `uv sync --extra ocr` in a checkout."
)
NEEDS_MODEL = "The OCR model isn't downloaded: run `tweetnook ocr download`."


def _fail(console, exc: TweetNookError) -> typer.Exit:
    console.print(f"[red]{exc}[/red]")
    return typer.Exit(1 if isinstance(exc, ConfigError) else 2)


@ocr_app.command("run")
def ocr_run(
    limit: Annotated[int | None, typer.Option("--limit", min=1, help=OCR_LIMIT_HELP)] = None,
    frames: Annotated[bool, typer.Option("--frames/--no-frames", help=OCR_FRAMES_HELP)] = True,
    force: Annotated[bool, typer.Option("--force", help=OCR_FORCE_HELP)] = False,
    retry_failed: Annotated[bool, typer.Option("--retry-failed", help=OCR_RETRY_HELP)] = False,
    new_languages: Annotated[
        bool, typer.Option("--new-languages", help=OCR_NEW_LANGUAGES_HELP)
    ] = False,
) -> None:
    """Read the text in saved and quoted posts' images and videos."""
    from tweetnook.core.locking import ProcessLock
    from tweetnook.enrichment.ocr import OcrRunResult, RapidOcrEngine, pending_targets, run_ocr
    from tweetnook.enrichment.ocr_models import BASE, downloaded, installed_packs, ocr_installed
    from tweetnook.jobs.context import archive_job
    from tweetnook.storage.ocr import OcrIndex, ocr_targets

    console = configure_logging()
    try:
        config, paths = load_config()
        if not ocr_installed():
            raise ConfigError(NEEDS_EXTRA)
        if not downloaded(paths.ocr_models_dir, BASE):
            raise ConfigError(NEEDS_MODEL)
        packs = installed_packs(paths.ocr_models_dir)
        # The run writes only the OCR file, so it leaves the archive lock to other jobs.
        lock = ProcessLock(paths.ocr_lock_file, conflict_message="OCR is already running.")
        lock.acquire()
        try:
            with web_pipeline(console, JOBS_BY_KEY["ocr"].title, paths) as pipeline:
                OCR.declare(pipeline)
                with archive_job(
                    config=config, paths=paths, console=console, hold_lock=False
                ) as job:
                    targets = ocr_targets(job.store.conn)
                with OcrIndex(paths.ocr_db_file) as index:
                    pending = pending_targets(
                        targets,
                        index.read_parts(),
                        frames=frames,
                        force=force,
                        retry_failed=retry_failed,
                        languages=packs if new_languages else (),
                    )
                    if limit is not None:
                        pending = pending[:limit]
                    if not pending:
                        pipeline.skip_step(OCR.key, "nothing to read")
                        pipeline.final_note("ocr: nothing to read")
                        return
                    engine = RapidOcrEngine(paths.ocr_models_dir, packs)
                    OCR.declare(
                        pipeline,
                        total=len(pending),
                        detail="with " + ", ".join(["base model", *packs]),
                    )
                    pipeline.start_step(OCR.key, activity="Reading images and videos")

                    def counters(result: OcrRunResult) -> str:
                        return f"{result.with_text} with text, {result.failed} failed"

                    def report(result: OcrRunResult) -> None:
                        pipeline.update_step(
                            OCR.key, completed=result.done, counters=counters(result)
                        )

                    result = run_ocr(
                        pending,
                        paths.data_dir,
                        index,
                        engine,
                        reader=engine.reader,
                        progress=report,
                    )
                    summary = (
                        f"{result.images} images, {result.videos} videos "
                        f"({result.frames} frames), {counters(result)}"
                    )
                    pipeline.complete_step(
                        OCR.key,
                        summary,
                        metrics={
                            "images": result.images,
                            "videos": result.videos,
                            "frames": result.frames,
                            "with_text": result.with_text,
                            "failed": result.failed,
                        },
                    )
                    pipeline.final_note(f"ocr: {summary}, {result.seconds:.0f}s")
        finally:
            lock.release()
    except TweetNookError as exc:
        raise _fail(console, exc) from exc


@ocr_app.command("models")
def ocr_models() -> None:
    """List the OCR model and script packs, and which are downloaded."""
    from tweetnook.enrichment.ocr_models import BASE, BASE_LANGUAGES, PACKS, downloaded

    console = configure_logging()
    try:
        _config, paths = load_config()
        _require_extra()
        models_dir = paths.ocr_models_dir
        mark = {True: "[green]downloaded[/green]", False: "not downloaded"}
        console.print(f"{BASE:<11} {mark[downloaded(models_dir, BASE)]}  {BASE_LANGUAGES}")
        for pack in PACKS:
            state = mark[downloaded(models_dir, pack.key)]
            console.print(f"{pack.key:<11} {state}  {pack.label}: {pack.languages}")
    except TweetNookError as exc:
        raise _fail(console, exc) from exc


@ocr_app.command("download")
def ocr_download(
    packs: Annotated[list[str] | None, typer.Argument(help=OCR_PACKS_HELP)] = None,
) -> None:
    """Download the OCR model, and any script packs named, into the data folder."""
    from tweetnook.enrichment.ocr_models import BASE, ModelDownloadError, download_models

    console = configure_logging()
    try:
        _config, paths = load_config()
        _require_extra()
        keys = [BASE, *_pack_keys(packs or [])]
        for key in keys:
            console.print(f"Downloading {key}…")
            try:
                download_models(paths.ocr_models_dir, key)
            except ModelDownloadError as exc:
                raise TweetNookError(str(exc)) from exc
        console.print(f"ocr: downloaded {', '.join(keys)} into {paths.ocr_models_dir}")
    except TweetNookError as exc:
        raise _fail(console, exc) from exc


@ocr_app.command("remove")
def ocr_remove(
    packs: Annotated[list[str], typer.Argument(help=OCR_PACKS_HELP)],
) -> None:
    """Delete downloaded script packs. What they read stays saved."""
    from tweetnook.enrichment.ocr_models import remove_pack

    console = configure_logging()
    try:
        _config, paths = load_config()
        _require_extra()
        keys = _pack_keys(packs)
        for key in keys:
            remove_pack(paths.ocr_models_dir, key)
        console.print(f"ocr: removed {', '.join(keys)}")
    except TweetNookError as exc:
        raise _fail(console, exc) from exc


def _require_extra() -> None:
    from tweetnook.enrichment.ocr_models import ocr_installed

    if not ocr_installed():
        raise ConfigError(NEEDS_EXTRA)


def _pack_keys(keys: list[str]) -> list[str]:
    from tweetnook.enrichment.ocr_models import PACKS_BY_KEY

    unknown = [key for key in keys if key not in PACKS_BY_KEY]
    if unknown:
        raise ConfigError(
            f"Unknown script pack {', '.join(unknown)}; choose from {', '.join(PACKS_BY_KEY)}."
        )
    return list(dict.fromkeys(keys))
