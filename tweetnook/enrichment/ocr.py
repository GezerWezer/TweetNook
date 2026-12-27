"""Read the text in archived images and videos with a local OCR model.

Captions in memes, screenshots and clips are often the only place a post says what it is
about. RapidOCR runs PP-OCRv6's tiny text detector and small recogniser on the CPU: about
half a second per image on a low-power x86 server, and the recogniser reads non-Latin scripts too.

Photos, link-card images and video posters are read first, newest post first, so search
gains the most text soonest. Videos and GIFs are then read through, so a caption that appears
only while a clip plays is found, with when it is on screen.

Script packs (see ocr_models) read the lines the base recogniser is unsure of again, and a
line keeps whichever reading scored best. A part records the packs it was read with, so
adding one leaves what is read alone until a run asks to read it again.
"""

from __future__ import annotations

import logging
import os
import re
import sqlite3
import time
from collections.abc import Callable, Collection, Iterator, Sequence
from contextlib import contextmanager, suppress
from copy import copy
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, Protocol

from tweetnook.enrichment.ocr_models import DEFAULT_MODEL, OcrModel, model_files, model_path
from tweetnook.storage.db import is_busy
from tweetnook.storage.ocr import (
    OcrLine,
    OcrPart,
    OcrReading,
    OcrTarget,
    PartStates,
    line_words,
)

if TYPE_CHECKING:
    from tweetnook.storage.backend import ArchiveStore

logger = logging.getLogger(__name__)

# A saved part's reader names the model's sizes and the reading rules: the image size and
# which lines are kept. Bumping the rules makes every part pending again, so bump it when a
# change should reread what is saved. A part read by another model stays done, and the next
# run reads it again only when asked (new_model), since choosing a model shouldn't reread a
# whole archive by itself.
_FAMILY = "rapidocr-ppocrv6"
_RULES = "5"
# Rules 3 to 5 changed only how videos are read, so stills read by rules 2 are still current.
_STILL_RULES = frozenset({"2", "3", "4", _RULES})
# Base lines scored under this are read again with each installed script pack. Lines in a
# script the base recogniser doesn't know come back as confident-looking nonsense only rarely;
# most score well under this.
RETRY_BELOW = 0.85
# Images are read at this longest side at most. Against 960 it found 6 points more of the
# words in 100 archive images for 6% more time, mostly small text in screenshots; larger sizes
# gained little outside dense photos like a bookshelf, and read more misreads.
MAX_SIDE = 1280
# RapidOCR's detector scales an image's short side up to 736 px with no limit on the long side,
# so an 11 x 500 divider became a 736 x 31648 input and took 2.4 GB, and a thinner one would
# exhaust any machine's memory. Thinner pictures are padded to this ratio first.
MAX_ASPECT = 8
MIN_SCORE = 0.55
# A video is looked at this often, and at most this many times, so a long recording can't take
# an hour (see ocr_video).
SAMPLE_MS = 1500
MAX_SAMPLES = 300

# Lines made only of these words are platform buttons and watermarks in screenshots.
_CHROME_WORDS = frozenset(
    "comments dislike follow following remix replies reply repost reposts share shorts "
    "subscribe subscribed subscriptions tiktok views".split()
)
# Frame-time, FPS, ping and load overlays, which game clips often carry.
_OVERLAY = re.compile(
    r"\d\s*(?:fps|ms)\b|\bfps\s*[:=]?\s*\d|\bping\s*[:=]?\s*\d|\b(?:cpu|gpu)\s*[:=]?\s*\d",
    re.IGNORECASE,
)


def keep_line(text: str, score: float) -> bool:
    """Whether a read line is content rather than noise.

    Clocks, counters, overlays, stray glyphs and app buttons are dropped. Text size isn't a
    signal: in a chat screenshot or a game HUD the messages and the noise are the same size.
    """
    letters = sum(c.isalpha() for c in text)
    if letters < 3 or score < MIN_SCORE:
        return False
    if score < 0.7 and letters < 6:
        return False
    # A few real words make a phrase even beside a date or a number.
    words = re.findall(r"[^\W\d_]+", text)
    phrase = sum(len(w) >= 3 for w in words) >= 2 or sum(len(w) >= 2 for w in words) >= 3
    visible = sum(not c.isspace() for c in text)
    if not phrase and letters < 0.5 * visible:
        return False
    if _OVERLAY.search(text):
        return False
    lowered = [w.lower() for w in words]
    return not (lowered and all(w in _CHROME_WORDS for w in lowered))


def _centre_y(line: OcrLine) -> float:
    return sum(y for _, y in line.box) / len(line.box)


def _height(line: OcrLine) -> float:
    ys = [y for _, y in line.box]
    return max(ys) - min(ys)


def reading_order(lines: list[OcrLine]) -> list[OcrLine]:
    """Lines top to bottom, and left to right within a row.

    The detector returns boxes in no particular order. A line shares the row of the line above
    it when their centres are closer than half the taller one's height.
    """
    rows: list[list[OcrLine]] = []
    for line in sorted(lines, key=_centre_y):
        if rows:
            anchor = rows[-1][0]
            if abs(_centre_y(line) - _centre_y(anchor)) < 0.5 * max(_height(line), _height(anchor)):
                rows[-1].append(line)
                continue
        rows.append([line])
    return [ln for row in rows for ln in sorted(row, key=lambda ln: min(x for x, _ in ln.box))]


Point = tuple[float, float]


def model_reader(model: OcrModel = DEFAULT_MODEL) -> str:
    """The reader name of a model on its own, without script packs."""
    return f"{_FAMILY}-{model.detector}-{model.recognizer}/{_RULES}"


READER = model_reader()


def reader_name(packs: Collection[str] = (), model: OcrModel = DEFAULT_MODEL) -> str:
    """The reader a part is saved with: its model's, then the packs it was read with."""
    return "+".join((model_reader(model), *sorted(packs)))


def _current_rules(base: str, part: OcrPart) -> bool:
    """Whether a saved reader's model read a part by the rules in use now."""
    family, _, rules = base.rpartition("/")
    current = {_RULES} if part is OcrPart.FRAMES else _STILL_RULES
    return family.startswith(f"{_FAMILY}-") and rules in current


def _model_of(reader: str) -> str:
    """A reader's model, without the rules it read by."""
    return reader.rpartition("/")[0]


def reader_packs(reader: str) -> tuple[str, frozenset[str]]:
    """A saved reader's base, and the script packs it was read with."""
    base, *packs = reader.split("+")
    return base, frozenset(packs)


def word_extents(
    box: tuple[tuple[int, int], ...], text: str, words: list[tuple[str, list[Point]]]
) -> tuple[tuple[float, float], ...] | None:
    """Where each of a line's words lies along its box, as (start, end) fractions.

    words is what the recogniser placed: each piece's text and corners. Each corner is
    projected onto the line from the middle of its left edge to the middle of its right, so a
    slanted line works too. The recogniser's pieces aren't always the line's words (it splits
    CJK text by character), so each piece is found in the text and a word spans the pieces it
    overlaps. None when a piece isn't where the text says or a word has no piece.
    """
    (x0, y0), (x1, y1), (x2, y2), (x3, y3) = box
    origin = ((x0 + x3) / 2, (y0 + y3) / 2)
    axis = ((x1 + x2) / 2 - origin[0], (y1 + y2) / 2 - origin[1])
    length2 = axis[0] ** 2 + axis[1] ** 2
    if not length2:
        return None

    def along(point: Point) -> float:
        offset = (point[0] - origin[0]) * axis[0] + (point[1] - origin[1]) * axis[1]
        return min(max(offset / length2, 0.0), 1.0)

    pieces: list[tuple[int, int, float, float]] = []
    position = 0
    for piece, corners in words:
        piece = piece.strip()
        start = text.find(piece, position) if piece else -1
        if start < 0 or not corners:
            return None
        position = start + len(piece)
        spans = [along(corner) for corner in corners]
        pieces.append((start, position, min(spans), max(spans)))
    extents = []
    for word in line_words(text):
        covering = [p for p in pieces if p[0] < word.end() and word.start() < p[1]]
        if not covering:
            return None
        start = min(p[2] for p in covering)
        end = max(p[3] for p in covering)
        extents.append((round(start, 3), round(end, 3)))
    return tuple(extents)


class Engine(Protocol):
    def __call__(self, picture: Any) -> list[OcrLine]:
        """Every line found in an RGB picture, with boxes in its pixels."""
        ...

    def detect(self, image: Any) -> list[Any]:
        """The corners of every line found in an RGB array, without reading them."""
        ...

    def read_crop(self, crop: Any, box: Any) -> OcrLine:
        """The line in a picture cropped to its box, whose text is empty if none was read."""
        ...


def cgroup_cpu_limit(root: Path = Path("/sys/fs/cgroup")) -> int | None:
    """The CPUs a cgroup's time quota allows, rounded up, or None when there is no quota.

    Docker's --cpus sets a quota rather than an affinity mask, so the process still sees every
    core of the host. cgroup v2 keeps it in cpu.max ("max 100000" when unlimited); v1 in
    cpu.cfs_quota_us (-1 when unlimited) and cpu.cfs_period_us.
    """
    try:
        quota, period = (root / "cpu.max").read_text().split()
    except (OSError, ValueError):
        try:
            quota = (root / "cpu" / "cpu.cfs_quota_us").read_text().strip()
            period = (root / "cpu" / "cpu.cfs_period_us").read_text().strip()
        except OSError:
            return None
    try:
        q, p = int(quota), int(period)
    except ValueError:  # "max"
        return None
    if q <= 0 or p <= 0:
        return None
    return max(1, -(-q // p))


def ocr_threads() -> int:
    """ONNX Runtime threads for each OCR session: the CPUs this process may run on.

    Left to itself, ONNX Runtime starts a thread per core of the host, not per CPU a container
    or affinity mask allows, nor per CPU of a container's time quota, and pins each thread to a
    core. In a container given 3 of an Intel N95's 4 cores, that made OCR 2.8 times slower than
    3 threads without spinning (see _session_options).
    """
    try:
        available = len(os.sched_getaffinity(0))
    except AttributeError:  # macOS and Windows have no affinity mask
        available = os.cpu_count() or 1
    limit = cgroup_cpu_limit()
    if limit is not None:
        available = min(available, limit)
    return max(1, available)


@contextmanager
def _session_options() -> Iterator[None]:
    """Build ONNX sessions that flush denormal floats to zero and don't spin.

    - PP-OCRv6's models store many weights as denormal floats, which x86 CPUs process tens of
      times slower than normal ones.
    - The detector, the recogniser and each script pack keep their own thread pool, and by
      default a pool's threads busy-wait after each run. The detector's were still spinning
      while the recogniser's worked, so a thread per CPU ran up to twice as many busy threads
      as CPUs; on a 3-CPU container that made 3 threads slower than 1. Without spinning they
      were the fastest setting.

    RapidOCR has no option for either, so its session options are wrapped while the engine
    builds its sessions. They are restored afterwards, so other RapidOCR users in the process
    are unaffected.
    """
    from rapidocr.inference_engine.onnxruntime.main import OrtInferSession

    original = OrtInferSession.__dict__["_init_sess_opts"]

    def options(cfg: Any) -> Any:
        built = original.__func__(cfg)
        built.add_session_config_entry("session.set_denormal_as_zero", "1")
        built.add_session_config_entry("session.intra_op.allow_spinning", "0")
        return built

    OrtInferSession._init_sess_opts = staticmethod(options)  # type: ignore[method-assign]
    try:
        yield
    finally:
        OrtInferSession._init_sess_opts = original  # type: ignore[method-assign]


class RapidOcrEngine:
    """RapidOCR with a model and any installed script packs.

    Models are loaded from models_dir (see ocr_models), so a run never downloads anything.
    """

    def __init__(
        self, models_dir: Path, packs: Sequence[str] = (), model: OcrModel = DEFAULT_MODEL
    ) -> None:
        from rapidocr import LangRec, ModelType, OCRVersion, RapidOCR

        det, rec = model_files(model.key)
        # Settings the model and the script packs share.
        shared = {
            # It warns for every image without text, burying a run's progress.
            "Global.log_level": "error",
            "Global.use_cls": False,
            "Global.return_word_box": True,
            "EngineConfig.onnxruntime.intra_op_num_threads": ocr_threads(),
            "EngineConfig.onnxruntime.inter_op_num_threads": 1,
        }
        self._ocr = RapidOCR(
            params={
                **shared,
                "Det.ocr_version": OCRVersion.PPOCRV6,
                "Det.model_type": ModelType(model.detector),
                "Det.model_path": str(model_path(models_dir, det)),
                "Rec.ocr_version": OCRVersion.PPOCRV6,
                "Rec.model_type": ModelType(model.recognizer),
                "Rec.model_path": str(model_path(models_dir, rec)),
                "Global.max_side_len": MAX_SIDE,
                # keep_line drops weak lines; a line in another script reaches the packs first.
                "Global.text_score": 0.0,
            }
        )
        self.reader = reader_name(packs, model)
        pack_engines = [
            RapidOCR(
                params={
                    **shared,
                    "Global.use_det": False,
                    "Rec.ocr_version": OCRVersion.PPOCRV5,
                    "Rec.model_type": ModelType.MOBILE,
                    "Rec.lang_type": LangRec(key),
                    "Rec.model_path": str(model_path(models_dir, model_files(key)[0])),
                }
            )
            for key in packs
        ]
        # RapidOCR builds its sessions on first use. Building them here applies the settings,
        # and a missing model stops the run before it starts.
        with _session_options():
            self._ocr._load_det_model()
            self._rec = self._ocr._load_rec_model()
            self._packs = [engine._load_rec_model() for engine in pack_engines]
        # Video lines are found and read in separate steps. These copies share the loaded models
        # and differ only in settings, which reading an image must not pick up.
        self._detector = copy(self._ocr)
        self._detector.use_rec = False
        self._rec_crop = _crop_recogniser(self._rec)
        self._pack_crops = [_crop_recogniser(pack) for pack in self._packs]

    def __call__(self, picture: Any) -> list[OcrLine]:
        import numpy as np

        image = _pad_thin(np.asarray(picture))
        # With detection and recognition on, the result is a RapidOCROutput. When no text was
        # found, its txts, scores, boxes and word_results are all None.
        result: Any = self._ocr(image)
        texts = result.txts
        if not texts:
            return []
        # One tuple of (text, score, corners) a line. RapidOCR drops a line's entry when it has
        # no words, which shifts the rest; word_extents rejects pieces that don't fit the line.
        word_results: Any = result.word_results or ()
        if len(word_results) != len(texts):
            word_results = [()] * len(texts)
        boxes = list(result.boxes)
        lines = [
            _line(text, score, box, words)
            for text, score, box, words in zip(
                texts, result.scores, boxes, word_results, strict=False
            )
        ]
        unsure = [i for i, line in enumerate(lines) if line.score < RETRY_BELOW]
        if self._packs and unsure:
            best = self._reread(image, [boxes[i] for i in unsure], [lines[i] for i in unsure])
            for i, line in zip(unsure, best, strict=True):
                lines[i] = line
        return lines

    def detect(self, image: Any) -> list[Any]:
        # With recognition off, the result is a TextDetOutput.
        result: Any = self._detector(_pad_thin(image))
        boxes = result.boxes
        return [] if boxes is None else list(boxes)

    def read_crop(self, crop: Any, box: Any) -> OcrLine:
        [line] = _recognise(self._rec_crop, [crop], [box])
        if line.score < RETRY_BELOW:
            for pack in self._pack_crops:
                line = _better(line, _recognise(pack, [crop], [box])[0])
        return line

    def _reread(self, image: Any, boxes: list[Any], lines: list[OcrLine]) -> list[OcrLine]:
        """The best reading of each line among the base recogniser's and every pack's."""
        crops = [crop_line(image, box) for box in boxes]
        for pack in self._packs:
            lines = list(map(_better, lines, _recognise(pack, crops, boxes)))
        return lines


def crop_line(image: Any, box: Any) -> Any:
    """The part of a picture inside a line's box, turned upright."""
    import numpy as np
    from rapidocr.utils.process_img import get_rotate_crop_image

    # A copy, since RapidOCR may reorder the corners it is given.
    return get_rotate_crop_image(image, np.array(box, dtype=np.float32, copy=True))


def _crop_recogniser(recogniser: Any) -> Any:
    """A recogniser set up for one line at a time, sharing the original's model.

    RapidOCR pads every crop to at least 320 columns, even a single short word, and to its
    batch's widest line. Less padding reads short labels better, and a batch of one keeps a
    line's reading from depending on its neighbours.
    """
    single = copy(recogniser)
    single.rec_image_shape = [3, 48, 160]
    single.rec_batch_num = 1
    return single


def _recognise(recogniser: Any, crops: list[Any], boxes: list[Any]) -> list[OcrLine]:
    """Each crop's line, with its words placed in image pixels as the full pipeline does."""
    import numpy as np
    from rapidocr.cal_rec_boxes import CalRecBoxes
    from rapidocr.ch_ppocr_rec import TextRecInput

    read: Any = recogniser(TextRecInput(img=crops, return_word_box=True))
    if not any(str(text).strip() for text in read.txts or ()):
        return [_line("", 0.0, box, ()) for box in boxes]
    placed = CalRecBoxes()(crops, np.array(boxes, dtype=np.float32), read)
    words: Any = placed.word_results or ()
    if len(words) != len(read.txts):
        words = [()] * len(read.txts)
    return [
        _line(text, score, box, at)
        for text, score, box, at in zip(read.txts, read.scores, boxes, words, strict=True)
    ]


def _better(line: OcrLine, other: OcrLine) -> OcrLine:
    return other if other.text and other.score > line.score else line


def _pad_thin(image: Any) -> Any:
    """The image padded at the right or bottom, in its mean colour, to at most MAX_ASPECT.

    Padding there leaves every box where it was in the original picture.
    """
    import numpy as np

    height, width = image.shape[:2]
    pad_x = max(0, -(-height // MAX_ASPECT) - width)
    pad_y = max(0, -(-width // MAX_ASPECT) - height)
    if not pad_x and not pad_y:
        return image
    fill = image.reshape(-1, image.shape[2]).mean(axis=0).astype(image.dtype)
    padded = np.empty((height + pad_y, width + pad_x, image.shape[2]), image.dtype)
    padded[...] = fill
    padded[:height, :width] = image
    return padded


def _line(text: Any, score: Any, box: Any, words: Any) -> OcrLine:
    corners = tuple((round(float(x)), round(float(y))) for x, y in box)
    text = " ".join(str(text).split())
    pieces = [(str(word), [(float(x), float(y)) for x, y in at]) for word, _, at in words]
    extents = word_extents(corners, text, pieces) if pieces else None
    return OcrLine(text, float(score), corners, extents)


def read_picture(engine: Engine, picture: Any) -> OcrReading:
    """The content lines of an RGB picture, in reading order."""
    width, height = picture.size
    kept = [line for line in engine(picture) if line.text and keep_line(line.text, line.score)]
    return OcrReading(width, height, tuple(reading_order(kept)))


def read_image(engine: Engine, path: Path) -> OcrReading:
    from PIL import Image

    with Image.open(path) as image:
        picture = image.convert("RGB")
    return read_picture(engine, picture)


@dataclass(slots=True)
class OcrRunResult:
    pending: int = 0  # parts this run set out to read
    images: int = 0
    videos: int = 0
    frames: int = 0  # video frames read
    with_text: int = 0  # parts in which text was kept
    failed: int = 0
    seconds: float = 0.0
    still_seconds: float = 0.0  # spent on images and posters, failed ones included
    video_seconds: float = 0.0  # spent on videos' frames, failed ones included

    @property
    def done(self) -> int:
        return self.images + self.videos + self.failed


def pending_targets(
    targets: list[OcrTarget],
    read: PartStates,
    *,
    frames: bool = True,
    force: bool = False,
    retry_failed: bool = False,
    languages: Collection[str] = (),
    reader: str = READER,
    new_model: bool = False,
) -> list[OcrTarget]:
    """The parts a run reads, stills first and then videos, each newest post first.

    read is what is saved (ocr_part_states), and reader the model in use
    (model_reader). A part is pending until a model has read it by the current rules. One
    that failed stays done until retry_failed or force asks for it again. languages names
    script packs: a part read without one of them is read again. new_model reads again the
    parts another model read.
    """
    if force:
        read = {}
    pending = []
    for target in targets:
        if target.part is OcrPart.FRAMES and not frames:
            continue
        state = read.get((target.tweet_id, target.media_key, str(target.part)))
        if state is not None:
            base, packs = reader_packs(state[0])
            current = (
                _current_rules(base, target.part)
                and (_model_of(base) == _model_of(reader) or not new_model)
                and packs.issuperset(languages)
            )
            if current and (state[1] is None or not retry_failed):
                continue
        pending.append(target)
    pending.sort(key=lambda target: target.part is OcrPart.FRAMES)  # stable: keeps post order
    return pending


# X records no length for GIFs. They are short loops: in a full archive's run one took about
# as long as two samples of a video.
GIF_SAMPLES = 2


def sample_count(target: OcrTarget) -> int:
    """The pictures a target's reading costs about as much as: one for a still, and for a
    video the samples its length allows."""
    if target.part is not OcrPart.FRAMES:
        return 1
    if target.duration_ms is None:
        return GIF_SAMPLES
    return max(1, min(-(-target.duration_ms // SAMPLE_MS), MAX_SAMPLES))


class RemainingTime:
    """Seconds left in a run of targets, from how long its stills and videos have taken.

    A run reads every still before any video, and a video costs several stills for each
    sample its length allows, so a rate averaged over the files read runs many times short
    once the videos start. Stills and video samples are timed apart, and until a video
    has been read a sample is taken to cost what a still does.
    """

    def __init__(self, targets: Sequence[OcrTarget]) -> None:
        # Totals before each target, as run_ocr reads them in order and counts each once.
        self._stills = [0]
        self._samples = [0]
        for target in targets:
            still = target.part is not OcrPart.FRAMES
            self._stills.append(self._stills[-1] + still)
            self._samples.append(self._samples[-1] + (0 if still else sample_count(target)))

    def __call__(self, result: OcrRunResult) -> float | None:
        done = min(result.done, len(self._stills) - 1)
        stills, samples = self._stills[done], self._samples[done]
        per_still = result.still_seconds / stills if stills else None
        per_sample = result.video_seconds / samples if samples else per_still
        if per_sample is None:
            return None
        if per_still is None:  # a run of videos only
            per_still = per_sample
        return (self._stills[-1] - stills) * per_still + (self._samples[-1] - samples) * per_sample


# Every commit to the archive drops the Web server's cached search pages and counts, so a run
# saves what it has read this often rather than after each file.
SAVE_EVERY_S = 30.0
# How long a finished run waits to save its last files while another job writes. Pruning a
# large archive rewrites the whole database, which takes minutes.
FINAL_SAVE_WAIT_S = 15 * 60.0

_Save = Callable[[OcrTarget, list[OcrReading], str | None], None]


@contextmanager
def _batched_saves(store: ArchiveStore, reader: str) -> Iterator[_Save]:
    """Save a run's files in batches, and the rest when the run ends or is stopped.

    A run doesn't hold the archive lock, so another job can be writing when a batch is due.
    The batch then waits for the next one while the run reads on.
    """
    unsaved: list[tuple[OcrTarget, list[OcrReading], str | None]] = []
    saved_at = time.monotonic()

    def flush() -> None:
        with store.transaction():
            for target, readings, error in unsaved:
                store.save_ocr(target, readings, reader=reader, error=error)
        unsaved.clear()

    def save(target: OcrTarget, readings: list[OcrReading], error: str | None) -> None:
        nonlocal saved_at
        unsaved.append((target, readings, error))
        now = time.monotonic()
        if now - saved_at < SAVE_EVERY_S:
            return
        saved_at = now
        try:
            flush()
        except sqlite3.OperationalError as exc:
            if not is_busy(exc):
                raise

    try:
        yield save
    except BaseException:
        # Stopping shouldn't wait for another job, nor should a failure here hide why it stopped.
        with suppress(sqlite3.Error):
            flush()
        raise
    deadline = time.monotonic() + FINAL_SAVE_WAIT_S
    while unsaved:
        try:
            flush()  # waits a few seconds itself for the database
        except sqlite3.OperationalError as exc:
            if not is_busy(exc) or time.monotonic() >= deadline:
                raise


def run_ocr(
    targets: list[OcrTarget],
    data_dir: Path,
    store: ArchiveStore,
    engine: Engine,
    *,
    reader: str = READER,
    progress: Callable[[OcrRunResult], None] | None = None,
) -> OcrRunResult:
    """Read each target, saving as it goes so a stopped run keeps its progress.

    A file that can't be read is saved with its error rather than stopping the run.
    """
    result = OcrRunResult(pending=len(targets))
    started = time.monotonic()
    # A link card's image can be recorded under more than one media key; read its file once.
    by_file: dict[tuple[str, OcrPart, str], list[OcrReading]] = {}
    with _batched_saves(store, reader) as save:
        for target in targets:
            file_key = (target.tweet_id, target.part, target.rel_path)
            readings = by_file.get(file_key)
            error = None
            target_started = time.monotonic()
            if readings is None:
                try:
                    if target.part is OcrPart.FRAMES:
                        # Here because it loads OpenCV, which importing this module shouldn't.
                        from tweetnook.enrichment import ocr_video

                        readings, frames_read = ocr_video.read_video(
                            engine, data_dir / target.rel_path
                        )
                        result.frames += frames_read
                    else:
                        readings = [read_image(engine, data_dir / target.rel_path)]
                except Exception as exc:
                    # Decoders raise many kinds of error for a damaged or missing file.
                    logger.warning("Couldn't read %s", target.rel_path, exc_info=True)
                    error = f"{type(exc).__name__}: {exc}"[:500]
                    readings = []
                else:
                    by_file[file_key] = readings
            save(target, readings, error)
            if error is not None:
                result.failed += 1
            elif target.part is OcrPart.FRAMES:
                result.videos += 1
            else:
                result.images += 1
            result.with_text += any(reading.lines for reading in readings)
            now = time.monotonic()
            if target.part is OcrPart.FRAMES:
                result.video_seconds += now - target_started
            else:
                result.still_seconds += now - target_started
            result.seconds = now - started
            if progress is not None:
                progress(result)
    result.seconds = time.monotonic() - started
    return result
