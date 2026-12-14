"""The ocr commands: read the text in archived images and videos, and manage its models."""

from __future__ import annotations

from typing import TYPE_CHECKING, Annotated

import typer

from tweetnook.cli.common import configure_logging, web_pipeline
from tweetnook.config import initialize_config as load_config
from tweetnook.core.exceptions import ConfigError, TweetNookError
from tweetnook.jobs.catalog import JOBS_BY_KEY
from tweetnook.jobs.steps import StepSpec

if TYPE_CHECKING:
    from tweetnook.enrichment.ocr_models import OcrModel

ocr_app = typer.Typer(
    no_args_is_help=True,
    help="Read the text in saved and quoted posts' images and videos with local OCR.",
)

OCR = StepSpec("ocr", "OCR", "files", rate_unit="files/s")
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
OCR_NEW_MODEL_HELP = "Read files again that a different model read before."
OCR_PACKS_HELP = "Script packs, by key: see `tweetnook ocr models`."
OCR_TIER_HELP = "fast, balanced, accurate or best: see `tweetnook ocr models`."
OCR_DETECTOR_HELP = "Size of the model that finds text: tiny, small or medium."
OCR_RECOGNIZER_HELP = "Size of the model that reads text: tiny, small or medium."
OCR_UNUSED_HELP = "Also delete downloaded model sizes that the model in use doesn't need."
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
    new_model: Annotated[bool, typer.Option("--new-model", help=OCR_NEW_MODEL_HELP)] = False,
) -> None:
    """Read the text in saved and quoted posts' images and videos."""
    from tweetnook.core.locking import ProcessLock
    from tweetnook.enrichment.ocr import (
        OcrRunResult,
        RapidOcrEngine,
        model_reader,
        pending_targets,
        run_ocr,
    )
    from tweetnook.enrichment.ocr_models import OcrModel, downloaded, installed_packs, tier_of
    from tweetnook.jobs.context import archive_job
    from tweetnook.storage.ocr import OcrIndex, ocr_targets

    console = configure_logging()
    try:
        config, paths = load_config()
        model = OcrModel.from_config(config.ocr)
        if not downloaded(paths.ocr_models_dir, model.key):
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
                        reader=model_reader(model),
                        new_model=new_model,
                    )
                    if limit is not None:
                        pending = pending[:limit]
                    if not pending:
                        pipeline.skip_step(OCR.key, "nothing to read")
                        pipeline.final_note("ocr: nothing to read")
                        return
                    engine = RapidOcrEngine(paths.ocr_models_dir, packs, model)
                    tier = tier_of(model)
                    name = f"{tier.label} model" if tier else _model_label(model)
                    OCR.declare(
                        pipeline, total=len(pending), detail="with " + ", ".join([name, *packs])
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
    """List the OCR models, script packs, and which are downloaded and in use."""
    from tweetnook.enrichment.ocr_models import (
        BASE_LANGUAGES,
        PACKS,
        TIERS,
        OcrModel,
        downloaded,
        tier_of,
    )

    console = configure_logging()
    try:
        config, paths = load_config()
        models_dir = paths.ocr_models_dir
        model = OcrModel.from_config(config.ocr)
        mark = {True: "[green]downloaded[/green]", False: "not downloaded"}
        console.print(f"In use: {_model_label(model)}; it reads {BASE_LANGUAGES}.")
        if tier_of(model) is None:
            console.print(f"  {mark[downloaded(models_dir, model.key)]}")
        console.print("\nTiers:")
        for tier in TIERS:
            state = mark[downloaded(models_dir, tier.model.key)]
            used = " (in use)" if tier.model == model else ""
            console.print(
                f"  {tier.key:<9} {state}{used}  {_model_label(tier.model)}, "
                f"{tier.model.megabytes:.0f} MB. {tier.description}"
            )
        console.print("\nScript packs:")
        for pack in PACKS:
            state = mark[downloaded(models_dir, pack.key)]
            console.print(f"  {pack.key:<11} {state}  {pack.label}: {pack.languages}")
    except TweetNookError as exc:
        raise _fail(console, exc) from exc


@ocr_app.command("model")
def ocr_model(
    tier: Annotated[str | None, typer.Argument(help=OCR_TIER_HELP)] = None,
    detector: Annotated[str | None, typer.Option("--detector", help=OCR_DETECTOR_HELP)] = None,
    recognizer: Annotated[
        str | None, typer.Option("--recognizer", help=OCR_RECOGNIZER_HELP)
    ] = None,
) -> None:
    """Choose the OCR model by tier or by size, downloading it first if needed.

    What other models read stays searchable: `tweetnook ocr run --new-model` reads it again.
    """
    from tweetnook.config import update_config_values
    from tweetnook.enrichment.ocr_models import (
        SIZES,
        TIERS_BY_KEY,
        ModelDownloadError,
        OcrModel,
        download_models,
    )

    console = configure_logging()
    try:
        config, paths = load_config()
        model = OcrModel.from_config(config.ocr)
        if tier is not None:
            if tier not in TIERS_BY_KEY:
                raise ConfigError(f"Unknown tier {tier}; choose from {', '.join(TIERS_BY_KEY)}.")
            model = TIERS_BY_KEY[tier].model
        for size in (detector, recognizer):
            if size is not None and size not in SIZES:
                raise ConfigError(f"Unknown size {size}; choose from {', '.join(SIZES)}.")
        model = OcrModel(detector or model.detector, recognizer or model.recognizer)  # type: ignore[arg-type]
        if tier is None and detector is None and recognizer is None:
            console.print(f"In use: {_model_label(model)}")
            return
        try:
            download_models(paths.ocr_models_dir, model.key)
        except ModelDownloadError as exc:
            raise TweetNookError(str(exc)) from exc
        update_config_values(
            paths, {"ocr.detector": model.detector, "ocr.recognizer": model.recognizer}
        )
        console.print(f"ocr: now using {_model_label(model)}")
    except TweetNookError as exc:
        raise _fail(console, exc) from exc


@ocr_app.command("download")
def ocr_download(
    packs: Annotated[list[str] | None, typer.Argument(help=OCR_PACKS_HELP)] = None,
) -> None:
    """Download the OCR model in use, and any script packs named, into the data folder."""
    from tweetnook.enrichment.ocr_models import ModelDownloadError, OcrModel, download_models

    console = configure_logging()
    try:
        config, paths = load_config()
        keys = [OcrModel.from_config(config.ocr).key, *_pack_keys(packs or [])]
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
    packs: Annotated[list[str] | None, typer.Argument(help=OCR_PACKS_HELP)] = None,
    unused_models: Annotated[bool, typer.Option("--unused-models", help=OCR_UNUSED_HELP)] = False,
) -> None:
    """Delete downloaded script packs or unused model sizes. What they read stays saved."""
    from tweetnook.enrichment.ocr_models import OcrModel, remove_pack, unused_model_files

    console = configure_logging()
    try:
        config, paths = load_config()
        keys = _pack_keys(packs or [])
        if not keys and not unused_models:
            raise ConfigError("Name a script pack to remove, or pass --unused-models.")
        for key in keys:
            remove_pack(paths.ocr_models_dir, key)
        removed = list(keys)
        if unused_models:
            for path in unused_model_files(paths.ocr_models_dir, OcrModel.from_config(config.ocr)):
                path.unlink(missing_ok=True)
                removed.append(path.name)
        console.print(f"ocr: removed {', '.join(removed) or 'nothing'}")
    except TweetNookError as exc:
        raise _fail(console, exc) from exc


def _pack_keys(keys: list[str]) -> list[str]:
    from tweetnook.enrichment.ocr_models import PACKS_BY_KEY

    unknown = [key for key in keys if key not in PACKS_BY_KEY]
    if unknown:
        raise ConfigError(
            f"Unknown script pack {', '.join(unknown)}; choose from {', '.join(PACKS_BY_KEY)}."
        )
    return list(dict.fromkeys(keys))


def _model_label(model: OcrModel) -> str:
    return f"{model.detector} detector and {model.recognizer} recognizer"
