"""The ocr commands: read the text in archived images and videos, and manage its models."""

from __future__ import annotations

from typing import TYPE_CHECKING, Annotated

import typer

from tweetnook.cli.common import configure_logging, web_pipeline
from tweetnook.config import initialize_config as load_config
from tweetnook.core.exceptions import ConfigError, TweetNookError
from tweetnook.jobs.catalog import JOBS_BY_KEY

if TYPE_CHECKING:
    from tweetnook.enrichment.ocr_models import OcrModel

ocr_app = typer.Typer(
    no_args_is_help=True,
    help="Read the text in saved and quoted posts' images and videos with local OCR.",
)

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
OCR_DETECTOR_HELP = "The text detector's size: tiny, small or medium. See `tweetnook ocr models`."
OCR_UNUSED_HELP = "Also delete downloaded model sizes that the model in use doesn't need."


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
    from tweetnook.enrichment.ocr_archive import read_archive, run_summary

    console = configure_logging()
    try:
        config, paths = load_config()
        with web_pipeline(console, JOBS_BY_KEY["ocr"].title, paths) as pipeline:
            result = read_archive(
                config=config,
                paths=paths,
                console=console,
                limit=limit,
                frames=frames,
                force=force,
                retry_failed=retry_failed,
                new_languages=new_languages,
                new_model=new_model,
            )
            if not result.pending:
                pipeline.final_note("ocr: nothing to read")
            else:
                pipeline.final_note(f"ocr: {run_summary(result)}, {result.seconds:.0f}s")
    except TweetNookError as exc:
        raise _fail(console, exc) from exc


@ocr_app.command("models")
def ocr_models() -> None:
    """List the OCR model's detector sizes, the script packs, and which are downloaded."""
    from tweetnook.enrichment.ocr_models import (
        BASE_LANGUAGES,
        DETECTORS,
        PACKS,
        OcrModel,
        download_megabytes,
        downloaded,
    )

    console = configure_logging()
    try:
        config, paths = load_config()
        models_dir = paths.ocr_models_dir
        model = OcrModel.from_config(config.ocr)
        mark = {True: "[green]downloaded[/green]", False: "not downloaded"}
        console.print(f"In use: {_model_label(model)}; it reads {BASE_LANGUAGES}.")
        console.print("\nDetector sizes:")
        for detector in DETECTORS:
            key = detector.model.key
            megabytes = download_megabytes(models_dir, key)
            # RapidOCR ships some sizes' files, so using one of those downloads nothing.
            to_get = f"{megabytes:.0f} MB download" if megabytes else "no download needed"
            state = mark[True] if downloaded(models_dir, key) else to_get
            used = " (in use)" if detector.model == model else ""
            console.print(f"  {detector.size:<7} {state}{used}. {detector.note}")
        console.print("\nScript packs:")
        for pack in PACKS:
            state = mark[downloaded(models_dir, pack.key)]
            console.print(f"  {pack.key:<11} {state}  {pack.label}: {pack.languages}")
    except TweetNookError as exc:
        raise _fail(console, exc) from exc


@ocr_app.command("model")
def ocr_model(
    detector: Annotated[str | None, typer.Argument(help=OCR_DETECTOR_HELP)] = None,
) -> None:
    """Choose the size of the OCR model's text detector, downloading it first if needed.

    What other sizes read stays searchable: `tweetnook ocr run --new-model` reads it again.
    """
    from tweetnook.config import update_config_values
    from tweetnook.enrichment.ocr_models import (
        DETECTORS_BY_SIZE,
        ModelDownloadError,
        OcrModel,
        download_models,
    )

    console = configure_logging()
    try:
        config, paths = load_config()
        if detector is None:
            console.print(f"In use: {_model_label(OcrModel.from_config(config.ocr))}")
            return
        if detector not in DETECTORS_BY_SIZE:
            raise ConfigError(
                f"Unknown detector size {detector}; choose from {', '.join(DETECTORS_BY_SIZE)}."
            )
        model = DETECTORS_BY_SIZE[detector].model
        try:
            download_models(paths.ocr_models_dir, model.key)
        except ModelDownloadError as exc:
            raise TweetNookError(str(exc)) from exc
        update_config_values(paths, {"ocr.detector": model.detector})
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
    return f"PP-OCRv6 with the {model.detector} detector"
