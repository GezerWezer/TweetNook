"""Every job the CLI can run, declared once for the CLI, the Web, the scheduler and Setup.

Each option maps to one CLI flag, so a run started from the Web takes exactly the
arguments the same command takes in a terminal. A run is titled with its command, so
run history finds a job's runs by that title.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass, field
from typing import Any, Literal

from tweetnook.config import AppConfig
from tweetnook.jobs.steps import ARTICLES, MEDIA, OCR, TAGGING, THREADS, URLS


def command_title(cli: Sequence[str]) -> str:
    """A run's title: its command, which is how run history names it."""
    return " ".join(("tweetnook", *cli))


OptionKind = Literal["flag", "negflag", "level", "int", "text", "archive", "choice"]


@dataclass(frozen=True, slots=True)
class JobChoice:
    """One answer to a ``choice`` option; ``flag`` is what picking it adds, if anything."""

    value: str
    label: str
    help: str
    flag: str | None = None
    danger: bool = False


@dataclass(frozen=True, slots=True)
class JobOption:
    """One CLI flag.

    ``flag`` adds the flag when on; ``negflag`` adds it when off (``--no-enrich``);
    ``level`` passes 0 or 1; ``int`` and ``text`` pass their value; ``archive`` is the
    staged upload, passed as the positional argument; ``choice`` picks one of ``choices``,
    the first being the default, for flags that exclude each other. ``disabled_when`` lists
    ``(other key, value)`` pairs that make the option inapplicable.
    """

    key: str
    kind: OptionKind
    flag: str | None
    label: str
    help: str
    unit: str = ""
    minimum: int | None = None
    maximum: int | None = None
    placeholder: str = ""
    danger: bool = False
    disabled_when: tuple[tuple[str, Any], ...] = ()
    choices: tuple[JobChoice, ...] = ()
    # The CLI's own default when it comes from config rather than the flag's off state.
    config_default: Callable[[AppConfig], Any] | None = None
    # Why config leaves the flag nothing to change, if it does; the option is then ignored.
    unavailable: Callable[[AppConfig], str | None] | None = None

    def unavailable_reason(self, config: AppConfig) -> str | None:
        return self.unavailable(config) if self.unavailable is not None else None

    def as_dict(self, config: AppConfig) -> dict[str, Any]:
        """The option as the Web jobs list describes it."""
        payload = asdict(self)
        payload.pop("config_default")
        payload["unavailable"] = self.unavailable_reason(config)
        return payload


@dataclass(frozen=True, slots=True)
class JobSpec:
    key: str
    name: str
    description: str
    cli: tuple[str, ...]
    scheduled: bool = False
    # The sync step that runs this job as part of every sync.
    sync_step: str | None = None
    options: tuple[JobOption, ...] = field(default_factory=tuple)

    @property
    def title(self) -> str:
        return command_title(self.cli)


def _limit(unit: str, help_text: str = "Leave empty for all.") -> JobOption:
    return JobOption("limit", "int", "--limit", "Limit", help_text, unit=unit, minimum=1)


JOBS: tuple[JobSpec, ...] = (
    JobSpec(
        "sync",
        "Sync",
        "Bookmarks, likes and your posts",
        ("sync",),
        scheduled=True,
        options=(
            JobOption(
                "mode",
                "choice",
                None,
                "Mode",
                "Where this sync starts and how far back it goes.",
                choices=(
                    JobChoice("normal", "Normal", "Fetch new posts, then continue any backfill."),
                    JobChoice(
                        "head_only",
                        "Newest posts only",
                        "Clear any unfinished backfill and fetch only new posts.",
                        "--head-only",
                    ),
                    JobChoice(
                        "backfill",
                        "Fetch older history",
                        "Keep going past saved posts, resuming an unfinished backfill.",
                        "--backfill",
                    ),
                    JobChoice(
                        "catch_up",
                        "Catch up after an import",
                        "Likes stop where the last finished sync began, or at your imported likes.",
                        "--catch-up",
                    ),
                    JobChoice(
                        "full",
                        "Start over",
                        "Drop saved sync progress and refetch everything. Posts stay saved.",
                        "--full",
                        danger=True,
                    ),
                ),
            ),
            JobOption(
                "limit",
                "int",
                "--limit",
                "Page limit",
                "Most pages to fetch this run. Leave empty for no limit.",
                unit="pages",
                minimum=1,
            ),
            JobOption(
                "threads",
                "negflag",
                "--skip-threads",
                "Expand conversations",
                "Replies and quotes for saved posts.",
            ),
            JobOption(
                "reply_linked_depth",
                "level",
                "--reply-linked-depth",
                "Include links in replies",
                "Also follow quotes and links in other people's replies, one hop.",
                disabled_when=(("threads", False),),
                config_default=lambda config: bool(config.sync.reply_linked_depth),
            ),
            JobOption(
                "max_linked_depth",
                "int",
                "--max-linked-depth",
                "Follow depth",
                "How far to follow quoted and linked posts. 0 turns this off.",
                unit="hops",
                minimum=0,
                disabled_when=(("threads", False),),
                config_default=lambda config: config.sync.max_linked_depth,
            ),
            JobOption(
                "resurrection",
                "negflag",
                "--skip-resurrection",
                "Recheck unavailable posts",
                "Only runs while the availability check is off or FxTwitter is disabled.",
            ),
            JobOption(
                "articles",
                "negflag",
                "--skip-articles",
                "Refresh articles",
                "Article text and covers.",
            ),
            JobOption(
                "media", "negflag", "--skip-media", "Download media", "Photos, GIFs and videos."
            ),
            JobOption(
                "unfurl",
                "negflag",
                "--skip-unfurl",
                "Link previews",
                "Titles and cards for saved links.",
            ),
            JobOption(
                "ocr",
                "negflag",
                "--skip-ocr",
                "Read text in images",
                "New images and videos, once OCR is set up.",
            ),
        ),
    ),
    JobSpec(
        "check",
        "Availability check",
        "Are saved posts still on X?",
        ("check",),
        scheduled=True,
        options=(
            JobOption(
                "saves",
                "negflag",
                "--skip-saves",
                "Saved posts",
                "Every saved post and the post it quotes.",
            ),
            JobOption(
                "context",
                "negflag",
                "--skip-context",
                "Context posts",
                "A rolling share of thread and quote context.",
                # The CLI can skip context checks but not turn them on.
                config_default=lambda config: config.check.context_enabled,
                unavailable=lambda config: (
                    None if config.check.context_enabled else "Turned off in Settings."
                ),
            ),
            JobOption(
                "unavailable",
                "negflag",
                "--skip-unavailable",
                "Unavailable posts",
                "Recheck posts that may have come back.",
            ),
            JobOption(
                "detail_budget",
                "int",
                "--detail-budget",
                "Login lookups",
                "Most posts to look up with your login after FxTwitter. 0 skips them.",
                unit="posts",
                minimum=0,
                config_default=lambda config: config.check.detail_budget,
            ),
        ),
    ),
    JobSpec(
        "threads",
        "Expand conversations",
        "Replies and quotes for saved posts",
        ("threads", "expand"),
        sync_step=THREADS.key,
        options=(
            JobOption(
                "reply_linked_depth",
                "level",
                "--reply-linked-depth",
                "Include links in replies",
                "Also follow quotes and links in other people's replies, one hop.",
                config_default=lambda config: bool(config.sync.reply_linked_depth),
            ),
            JobOption(
                "max_linked_depth",
                "int",
                "--max-linked-depth",
                "Follow depth",
                "How far to follow quoted and linked posts. 0 turns this off.",
                unit="hops",
                minimum=0,
                config_default=lambda config: config.sync.max_linked_depth,
            ),
            _limit("threads", "Leave empty to expand every due thread."),
        ),
    ),
    JobSpec(
        "articles",
        "Refresh articles",
        "Article text and covers",
        ("articles", "refresh"),
        sync_step=ARTICLES.key,
        options=(
            JobOption(
                "all",
                "flag",
                "--all",
                "Refresh every article",
                "Not just articles saved as previews.",
            ),
            _limit("articles"),
        ),
    ),
    JobSpec(
        "media",
        "Download media",
        "Photos, GIFs and videos",
        ("media", "download"),
        sync_step=MEDIA.key,
        options=(
            JobOption(
                "photos_only", "flag", "--photos-only", "Photos only", "Skip videos and GIFs."
            ),
            JobOption(
                "retry_failed",
                "flag",
                "--retry-failed",
                "Retry failed downloads",
                "Include media items that failed before.",
            ),
            _limit(
                "items",
                "Leave empty for all media items. Videos and GIFs can include poster files.",
            ),
        ),
    ),
    JobSpec(
        "urls",
        "Link previews",
        "Titles and cards for saved links",
        ("unfurl",),
        sync_step=URLS.key,
        options=(
            JobOption(
                "retry_failed",
                "flag",
                "--retry-failed",
                "Retry failed links",
                "Include links that failed before, not only new ones.",
            ),
            _limit("links"),
        ),
    ),
    JobSpec(
        "tagging",
        "Automated tags",
        "Suggest tags for new posts",
        ("tag",),
        sync_step=TAGGING.key,
        options=(
            JobOption(
                "target",
                "text",
                None,
                "Only this post",
                "Leave empty to tag every untagged post.",
                placeholder="Post URL or ID",
            ),
            JobOption(
                "test",
                "flag",
                "--test",
                "Preview only",
                "Show tags for one post without saving them.",
            ),
            _limit("requests", "Most Gemini requests this run."),
            JobOption(
                "batch",
                "int",
                "--batch",
                "Posts per request",
                "Free mode only. Leave empty to use the setting.",
                unit="posts",
                minimum=1,
            ),
            JobOption(
                "model",
                "text",
                "--model",
                "Model",
                "Leave empty to use the model from Settings.",
            ),
        ),
    ),
    JobSpec(
        "ocr",
        "OCR",
        "Read the text in images and videos",
        ("ocr", "run"),
        sync_step=OCR.key,
        options=(
            JobOption(
                "frames",
                "negflag",
                "--no-frames",
                "Read videos",
                "Frames through each video and GIF, after the images.",
            ),
            JobOption(
                "new_languages",
                "flag",
                "--new-languages",
                "Read again with new languages",
                "Files read before a language you added since.",
            ),
            JobOption(
                "new_model",
                "flag",
                "--new-model",
                "Read again with the model in use",
                "Files a different model read before.",
            ),
            JobOption(
                "retry_failed",
                "flag",
                "--retry-failed",
                "Retry failed files",
                "Include files that couldn't be read before.",
            ),
            _limit("files", "Leave empty to read every file not read yet."),
        ),
    ),
    JobSpec(
        "import",
        "Import X archive",
        "Load posts from a downloaded archive",
        ("import", "x-archive"),
        options=(
            JobOption(
                "archive",
                "archive",
                None,
                "Archive",
                "The .zip you downloaded from X.",
            ),
            JobOption(
                "enrich",
                "negflag",
                "--no-enrich",
                "Fill in details after import",
                "Look up posts the archive only has partly.",
                disabled_when=(("offline", True),),
            ),
            JobOption(
                "detail_lookups",
                "int",
                "--detail-lookups",
                "Detail lookups",
                "Most posts to fill in now. Leave empty for all.",
                unit="posts",
                minimum=1,
                disabled_when=(("offline", True), ("enrich", False)),
            ),
            JobOption(
                "offline",
                "flag",
                "--offline",
                "Offline import",
                "Load the archive and its media without contacting X.",
            ),
            JobOption(
                "regen",
                "flag",
                "--regen",
                "Replace the earlier import",
                "Removes rows and media from earlier archive imports first. Synced posts are kept.",
                danger=True,
            ),
        ),
    ),
    JobSpec(
        "enrich",
        "First sync",
        "Fill in details for imported posts, then catch up with X",
        ("import", "enrich"),
        options=(_limit("posts", "Leave empty to fill in every post due now."),),
    ),
)
JOBS_BY_KEY = {job.key: job for job in JOBS}
JOBS_BY_TITLE = {job.title: job for job in JOBS}


class JobOptionsError(ValueError):
    """The run options don't fit the job's flags. ``options`` names the ones at fault."""

    def __init__(self, message: str, *options: str) -> None:
        super().__init__(message)
        self.options = options


def option_defaults(job: JobSpec, config: AppConfig) -> dict[str, Any]:
    """What each option is when left alone: the CLI's own defaults, from config."""

    defaults: dict[str, Any] = {}
    for option in job.options:
        if option.config_default is not None:
            defaults[option.key] = option.config_default(config)
        elif option.kind == "choice":
            defaults[option.key] = option.choices[0].value
        elif option.kind in {"flag", "level"}:
            defaults[option.key] = False
        elif option.kind == "negflag":
            defaults[option.key] = True
        else:
            defaults[option.key] = None
    return defaults


def _option_value(option: JobOption, value: Any) -> Any:
    if option.kind == "choice":
        if value not in {choice.value for choice in option.choices}:
            raise JobOptionsError(f"{option.label} must be one of its choices.", option.key)
        return value
    if option.kind in {"flag", "negflag", "level"}:
        if not isinstance(value, bool):
            raise JobOptionsError(f"{option.label} must be on or off.", option.key)
        return value
    if option.kind == "int":
        if value is None or value == "":
            return None
        if isinstance(value, bool) or not isinstance(value, int | str):
            raise JobOptionsError(f"{option.label} must be a whole number.", option.key)
        try:
            number = int(value)
        except ValueError as exc:
            raise JobOptionsError(f"{option.label} must be a whole number.", option.key) from exc
        if option.minimum is not None and number < option.minimum:
            raise JobOptionsError(f"{option.label} must be at least {option.minimum}.", option.key)
        if option.maximum is not None and number > option.maximum:
            raise JobOptionsError(f"{option.label} must be at most {option.maximum}.", option.key)
        return number
    if value is None:
        return None
    if not isinstance(value, str):
        raise JobOptionsError(f"{option.label} must be text.", option.key)
    text = value.strip()
    if text.startswith("-"):
        raise JobOptionsError(f"{option.label} can't start with a dash.", option.key)
    return text or None


def job_cli_args(
    job: JobSpec,
    options: dict[str, Any],
    config: AppConfig,
    *,
    staged_archive: str | None = None,
) -> list[str]:
    """The CLI arguments for one run: only options that differ from their default."""

    known = {option.key: option for option in job.options}
    unknown = sorted(set(options) - set(known))
    if unknown:
        raise JobOptionsError(f"Unknown option for {job.name}: {', '.join(unknown)}.", *unknown)
    defaults = option_defaults(job, config)
    values = {
        **defaults,
        **{key: _option_value(known[key], value) for key, value in options.items()},
    }
    args = list(job.cli)
    positional: list[str] = []
    for option in job.options:
        value = values[option.key]
        if option.unavailable_reason(config) or any(
            values.get(other) == wanted for other, wanted in option.disabled_when
        ):
            continue
        if option.kind == "archive":
            if not staged_archive:
                raise JobOptionsError("Choose an archive to import.", option.key)
            positional.append(staged_archive)
            continue
        if value == defaults[option.key] or value is None:
            continue
        if option.kind == "choice":
            flag = next(choice.flag for choice in option.choices if choice.value == value)
            if flag:
                args.append(flag)
        elif option.kind == "flag" and value:
            args.append(str(option.flag))
        elif option.kind == "negflag" and not value:
            args.append(str(option.flag))
        elif option.kind == "level":
            args.extend((str(option.flag), "1" if value else "0"))
        elif option.flag is None:
            positional.append(str(value))
        else:
            args.extend((option.flag, str(value)))
    return args + positional
