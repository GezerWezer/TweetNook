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
import time
from collections import deque
from collections.abc import Callable, Collection, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, replace
from difflib import SequenceMatcher
from itertools import pairwise
from pathlib import Path
from typing import Any, Protocol

from tweetnook.enrichment.ocr_lines import compact, merge_video_lines, relation, same_place
from tweetnook.enrichment.ocr_models import DEFAULT_MODEL, OcrModel, model_files, model_path
from tweetnook.storage.ocr import (
    OcrIndex,
    OcrLine,
    OcrPart,
    OcrReading,
    OcrTarget,
    PartStates,
    line_words,
)

logger = logging.getLogger(__name__)

# A saved part's reader names the model's sizes and the reading rules: the image size and
# which lines are kept. Bumping the rules makes every part pending again, so bump it when a
# change should reread what is saved. A part read by another model stays done, and the next
# run reads it again only when asked (new_model), since choosing a model shouldn't reread a
# whole archive by itself.
_FAMILY = "rapidocr-ppocrv6"
_RULES = "4"
# Rules 3 and 4 changed only how videos are read, so stills read by rules 2 are still current.
_STILL_RULES = frozenset({"2", "3", _RULES})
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
# A video is read every two seconds, and each line found is followed between reads. Reading
# every frame times captions exactly but cost 19 s of CPU a second of video in a sample of
# archive clips, over 20 times what this does. A sample that looks like the one before is
# skipped: most clips hold a caption over a picture that hardly changes.
FRAME_STEP_MS = 2000
FRAME_CHANGE = 6.0  # mean absolute difference, 0-255, between 64x36 greyscale thumbnails
MAX_FRAMES = 150  # samples read per video, so a long recording can't take an hour
# A line is on screen while its patch of the picture looks as it did. When the patch changes,
# the recogniser reads that line alone again, which tells a moving background behind a caption
# from the caption changing.
LINE_CHANGE = 12.0  # mean absolute greyscale difference, 0-255, of a line's patch
LINE_RECHECK_MS = 250  # a changed patch is read again at most this often
# A read of other text this confident is a new caption and ends the line at once. A weaker or
# empty read may be a blur or a hand passing over it, so the line ends only after LINE_MISSES
# such checks in a row.
NEW_TEXT_SCORE = 0.8
LINE_MISSES = 2
# Captions that change every second fall between samples. When a line leaves, or a check of it
# fails, the band of the picture it was in is watched for a second, and read once it has held
# still for WATCH_STILL_MS, which finds the caption that replaces it. Stillness is timed rather
# than counted in frames, so a 60 fps screen recording mid-scroll doesn't settle between two
# frames and read blurred text.
WATCH_MS = 1000
WATCH_STILL_MS = 170
# A line read again this soon after it left, at its place, is the same line back from a blur.
REOPEN_MS = 1000
# A line first read under RETRY_BELOW is read again by itself this much later, and dropped
# unless it says the same: a misread of moving text rarely survives a second look, and a
# caption does. In a sample of clips, nearly all it dropped was garbage.
CONFIRM_MS = 300
# A due sample waits up to MOTION_WAIT_MS while the picture moves from frame to frame (the mean
# absolute difference of 64x36 thumbnails), so it reads a still frame rather than a blurred one.
MOTION = 2.5
MOTION_WAIT_MS = 300
# Reading during an animation, or text moving across the screen, gives misreads that last a
# few frames, while a caption stays up long enough to read. Dropping lines shown for less than
# this kept the share of misread lines at what two-second samples saved.
MIN_SHOWN_MS = 500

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

    def read_line(self, image: Any, box: tuple[tuple[int, int], ...]) -> tuple[str, float]:
        """The text in one line's box of an RGB array, and the recogniser's confidence."""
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

    def read_line(self, image: Any, box: tuple[tuple[int, int], ...]) -> tuple[str, float]:
        import numpy as np
        from rapidocr.ch_ppocr_rec import TextRecInput
        from rapidocr.utils.process_img import get_rotate_crop_image

        crop = get_rotate_crop_image(image, np.array(box, dtype=np.float32))
        rec: Any = self._rec(TextRecInput(img=[crop]))
        if not rec.txts:
            return "", 0.0
        line = _line(rec.txts[0], rec.scores[0], box, ())
        if self._packs and line.score < RETRY_BELOW:
            line = self._reread(image, [box], [line])[0]
        return line.text, line.score

    def _reread(self, image: Any, boxes: list[Any], lines: list[OcrLine]) -> list[OcrLine]:
        """The best reading of each line among the base recogniser's and every pack's."""
        import numpy as np
        from rapidocr.cal_rec_boxes import CalRecBoxes
        from rapidocr.ch_ppocr_rec import TextRecInput
        from rapidocr.utils.process_img import get_rotate_crop_image

        corners = np.array(boxes, dtype=np.float32)
        crops = [get_rotate_crop_image(image, box.copy()) for box in corners]
        best = list(lines)
        for recognise in self._packs:
            rec: Any = recognise(TextRecInput(img=crops, return_word_box=True))
            if not rec.txts:
                continue
            # Places each word on the line in image pixels, as the full pipeline does.
            rec = CalRecBoxes()(crops, corners, rec)
            words: Any = rec.word_results or ()
            if len(words) != len(rec.txts):
                words = [()] * len(rec.txts)
            for i, (text, score, box, placed) in enumerate(
                zip(rec.txts, rec.scores, boxes, words, strict=False)
            ):
                if float(score) > best[i].score and str(text).strip():
                    best[i] = _line(text, score, box, placed)
        return best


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


def read_picture(engine: Engine, picture: Any, *, time_ms: int | None = None) -> OcrReading:
    """The content lines of an RGB picture, in reading order."""
    width, height = picture.size
    kept = [line for line in engine(picture) if line.text and keep_line(line.text, line.score)]
    return OcrReading(width, height, tuple(reading_order(kept)), time_ms)


def read_image(engine: Engine, path: Path) -> OcrReading:
    from PIL import Image

    with Image.open(path) as image:
        picture = image.convert("RGB")
    return read_picture(engine, picture)


def _frames(path: Path) -> Iterator[tuple[int, Any]]:
    """(time in ms, BGR frame) for every frame of a video, in order.

    The time is when the frame is shown, from its own timestamp. Counting frames at the file's
    frame rate drifts from what a player shows, since that rate is only an average and many
    videos space their frames unevenly.

    Frames are decoded in order rather than seeked to: a seek lands on the keyframe before
    and decodes forward from there anyway, and some files seek inaccurately.
    """
    import cv2

    capture = cv2.VideoCapture(str(path))
    if not capture.isOpened():
        raise OSError(f"Can't open video {path}")
    try:
        fps = capture.get(cv2.CAP_PROP_FPS)
        usual_ms = 1000.0 / fps if fps > 0 else 33.0
        time_ms = -usual_ms
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            # OpenCV gives 0 for a frame without a timestamp. One that doesn't move on from the
            # frame before is taken to come at the usual spacing after it.
            shown_ms = capture.get(cv2.CAP_PROP_POS_MSEC)
            time_ms = shown_ms if shown_ms > max(time_ms, 0.0) else time_ms + usual_ms
            yield round(time_ms), frame
    finally:
        capture.release()


def _same_text(text: str, other: str) -> bool:
    """Whether two readings of a line say the same thing, allowing a misread letter or two."""
    a, b = (" ".join(word.group().casefold() for word in line_words(t)) for t in (text, other))
    return bool(a) and (a == b or SequenceMatcher(None, a, b, autojunk=False).ratio() >= 0.8)


Rect = tuple[int, int, int, int]  # x0, y0, x1, y1 in pixels


def _rect(box: tuple[tuple[int, int], ...], shape: tuple[int, ...]) -> Rect:
    height, width = shape[:2]
    xs = [x for x, _ in box]
    ys = [y for _, y in box]
    return (
        max(0, min(xs)),
        max(0, min(ys)),
        min(width, max(xs) + 1),
        min(height, max(ys) + 1),
    )


def _patch(grey: Any, rect: Rect) -> Any:
    import numpy as np

    x0, y0, x1, y1 = rect
    return grey[y0:y1, x0:x1].astype(np.int16)


def _difference(patch: Any, other: Any) -> float:
    import numpy as np

    if patch.shape != other.shape or not patch.size:
        return 255.0
    return float(np.abs(patch - other).mean())


@dataclass(slots=True)
class _Track:
    """A line on screen: when it came on, the last frame it was seen in, and its patch then."""

    line: OcrLine
    read: int  # which of the reader's reads found it
    box: tuple[tuple[int, int], ...]
    rect: Rect
    patch: Any
    start: int
    seen: int
    checked: int
    misses: int = 0  # failed checks in a row
    confirm_at: int | None = None  # when an unsure line is read again; None once confirmed


@dataclass(slots=True)
class _Watch:
    """A band of the picture where a line left, until new text settles in it."""

    rect: Rect
    patch: Any
    until: int
    still_since: int
    changed: bool = True


def _reworded(line: OcrLine, text: str, score: float) -> OcrLine:
    """A line with a better reading of its box, keeping its word positions while the words
    number the same."""
    same_count = len(line_words(text)) == len(line_words(line.text))
    return replace(line, text=text, score=score, words=line.words if same_count else None)


def _grown(
    box: tuple[tuple[int, int], ...], shape: tuple[int, ...], by: int = 2
) -> tuple[tuple[int, int], ...]:
    """A box grown by a few pixels each way, within the picture."""
    height, width = shape[:2]
    cx = sum(x for x, _ in box) / len(box)
    cy = sum(y for _, y in box) / len(box)
    return tuple(
        (
            min(max(x + (by if x > cx else -by), 0), width - 1),
            min(max(y + (by if y > cy else -by), 0), height - 1),
        )
        for x, y in box
    )


class _VideoReader:
    """Reads one video's frames in order; see read_video."""

    def __init__(self, engine: Engine) -> None:
        self.engine = engine
        self.reads: list[tuple[int, int, int]] = []  # (time_ms, width, height) that found lines
        self.tracks: list[_Track] = []
        self.ended: list[_Track] = []
        self.watches: list[_Watch] = []
        # Greyscale frames since about the last sample, to find when a line first showed.
        self.recent: deque[tuple[int, Any]] = deque()
        self.samples = 0
        self.extra = 0
        self.due_ms = 0.0
        self.thumb: Any = None  # the last sample's thumbnail
        self.last_thumb: Any = None  # the last frame's
        self.motion = 0.0
        self.times: list[int] = []  # every frame's

    def step(self, time_ms: int, frame: Any) -> bool:
        """Follow the lines into one frame and read it if it's due. False once the video has
        used its samples."""
        import cv2

        self.times.append(time_ms)
        grey = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        thumb = cv2.resize(grey, (64, 36)).astype("int16")
        self.motion = 0.0 if self.last_thumb is None else _difference(thumb, self.last_thumb)
        self.last_thumb = thumb
        self._follow(time_ms, frame, grey)
        sample = self._sample_due(time_ms, thumb)
        if sample and self.samples >= MAX_FRAMES:
            return False
        settled = self._settled(time_ms, grey)
        if sample:
            self.samples += 1
            self._read(time_ms, frame, grey)
        elif settled and self.extra < MAX_FRAMES:
            self.extra += 1
            self._read(time_ms, frame, grey)
        # One frame each ~30 ms is enough to date a line's start, and bounds the memory a 60 fps
        # video takes.
        if not self.recent or time_ms - self.recent[-1][0] >= 30:
            self.recent.append((time_ms, grey))
        while time_ms - self.recent[0][0] > FRAME_STEP_MS + 100:
            self.recent.popleft()
        return True

    def _follow(self, time_ms: int, frame: Any, grey: Any) -> None:
        import cv2

        rgb = None
        for track in list(self.tracks):
            if track.confirm_at is not None and time_ms >= track.confirm_at:
                if rgb is None:
                    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                if not self._confirm(track, rgb, grey, time_ms):
                    continue
            patch = _patch(grey, track.rect)
            if _difference(patch, track.patch) < LINE_CHANGE:
                track.seen, track.misses = time_ms, 0
                continue
            if time_ms - track.checked < LINE_RECHECK_MS:
                continue
            track.checked = time_ms
            if rgb is None:
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            text, score = self.engine.read_line(rgb, track.box)
            if score >= MIN_SCORE and _same_text(text, track.line.text):
                track.patch, track.seen, track.misses = patch, time_ms, 0
                if score > track.line.score + 0.02:  # a clearly better reading of the line
                    track.line = _reworded(track.line, text, score)
                continue
            if score < NEW_TEXT_SCORE:
                track.misses += 1
                if track.misses < LINE_MISSES:
                    # Its band is watched already: if new text is settling there, the read
                    # that triggers ends this line in its place, without waiting another check.
                    self._watch(track.rect, grey, time_ms)
                    continue
            self._end(track, grey, time_ms)

    def _confirm(self, track: _Track, rgb: Any, grey: Any, time_ms: int) -> bool:
        """Read an unsure line again, and drop it unless it says the same. False if dropped."""
        import numpy as np

        # An unchanged frame would give the recogniser the same crop and so the same misread.
        # A slightly larger one, rather than a shifted one, doesn't cut off edge letters.
        unchanged = np.array_equal(_patch(grey, track.rect), track.patch)
        box = _grown(track.box, grey.shape) if unchanged else track.box
        text, score = self.engine.read_line(rgb, box)
        if score >= MIN_SCORE and _same_text(text, track.line.text):
            if score > track.line.score:
                track.line = _reworded(track.line, text, score)
        elif score >= RETRY_BELOW and relation(text, track.line.text) in ("same", "whole"):
            # A confident reading of the box as the line settles, after a fade or a scroll.
            track.line = _reworded(track.line, text, score)
        else:
            self._end(track, grey, time_ms)
            return False
        track.confirm_at = None
        return True

    def _end(self, track: _Track, grey: Any, time_ms: int) -> None:
        self.tracks.remove(track)
        if track.confirm_at is not None:
            return  # an unsure line that was never confirmed is dropped
        self.ended.append(track)
        self._watch(track.rect, grey, time_ms)

    def _watch(self, rect: Rect, grey: Any, time_ms: int) -> None:
        """Watch the band of the picture across a line's place.

        A band that overlaps one watched already joins it, so lines leaving together, or one
        line failing check after check, start one read when they settle, not one each.
        """
        x0, y0, x1, y1 = rect
        half = (y1 - y0) // 2
        band = _rect(((0, y0 - half), (grey.shape[1], y1 + half)), grey.shape)
        for watch in self.watches:
            if band[1] < watch.rect[3] and watch.rect[1] < band[3]:
                band = (0, min(band[1], watch.rect[1]), band[2], max(band[3], watch.rect[3]))
                watch.rect, watch.patch = band, _patch(grey, band)
                watch.until = max(watch.until, time_ms + WATCH_MS)
                watch.still_since, watch.changed = time_ms, True
                return
        self.watches.append(_Watch(band, _patch(grey, band), time_ms + WATCH_MS, time_ms))

    def _sample_due(self, time_ms: int, thumb: Any) -> bool:
        if time_ms + 0.5 < self.due_ms:
            return False
        if self.motion > MOTION and time_ms - self.due_ms < MOTION_WAIT_MS:
            return False
        self.due_ms = time_ms + FRAME_STEP_MS
        if self.thumb is not None and _difference(thumb, self.thumb) < FRAME_CHANGE:
            return False
        self.thumb = thumb
        return True

    def _settled(self, time_ms: int, grey: Any) -> bool:
        """Whether a watched band changed and has since held still for WATCH_STILL_MS."""
        self.watches = [watch for watch in self.watches if time_ms <= watch.until]
        settled = False
        for watch in self.watches:
            patch = _patch(grey, watch.rect)
            if _difference(patch, watch.patch) >= LINE_CHANGE:
                watch.still_since, watch.changed = time_ms, True
            watch.patch = patch
            if watch.changed and time_ms - watch.still_since >= WATCH_STILL_MS:
                watch.changed = False
                settled = True
        return settled

    def _at_place(
        self, line: OcrLine, rect: Rect, grey: Any, time_ms: int
    ) -> tuple[_Track | None, bool]:
        """The live line a newly read one is at the place of, and whether it read only a piece
        of it. A line at its place with other text has been replaced, and ends."""
        for track in [t for t in self.tracks if same_place(t.rect, rect)]:
            found = relation(line.text, track.line.text)
            if found in ("same", "whole"):
                return track, False
            if found == "piece":
                return track, True
            self._end(track, grey, time_ms)
        return None, False

    def _read(self, time_ms: int, frame: Any, grey: Any) -> None:
        import cv2
        from PIL import Image

        reading = read_picture(
            self.engine, Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)), time_ms=time_ms
        )
        found = False
        for line in reading.lines:
            rect = _rect(line.box, grey.shape)
            patch = _patch(grey, rect)
            same = next((t for t in self.tracks if _same_text(t.line.text, line.text)), None)
            if same is None:
                same, piece = self._at_place(line, rect, grey, time_ms)
                if piece:
                    continue
            if same is not None:
                same.box, same.rect, same.patch, same.seen = line.box, rect, patch, time_ms
                same.misses = 0
                if same.confirm_at is not None and _same_text(same.line.text, line.text):
                    same.confirm_at = None  # a second full read agrees
                if (
                    len(compact(line.text)) > 1.15 * len(compact(same.line.text))
                    or line.score > same.line.score
                ):
                    same.line = line
                continue
            back = next(
                (
                    t
                    for t in reversed(self.ended)
                    if time_ms - t.seen <= REOPEN_MS
                    and same_place(t.rect, rect)
                    and _same_text(t.line.text, line.text)
                ),
                None,
            )
            if back is not None:
                self.ended.remove(back)
                back.box, back.rect, back.patch, back.seen = line.box, rect, patch, time_ms
                back.misses = 0
                if line.score > back.line.score:
                    back.line = line
                self.tracks.append(back)
                continue
            # The line showed from the earliest recent frame its patch looks the same in, but
            # not before the last line at its place left: until then that line was showing.
            floor = max((t.seen for t in self.ended if same_place(t.rect, rect)), default=None)
            start = time_ms
            for then, old in reversed(self.recent):
                if floor is not None and then <= floor:
                    break
                if _difference(_patch(old, rect), patch) >= LINE_CHANGE:
                    break
                start = then
            confirm_at = time_ms + CONFIRM_MS if line.score < RETRY_BELOW else None
            self.tracks.append(
                _Track(
                    line, len(self.reads), line.box, rect, patch, start, time_ms, time_ms,
                    confirm_at=confirm_at,
                )
            )  # fmt: skip
            found = True
        if found:
            self.reads.append((time_ms, reading.width, reading.height))
            self.watches = []

    def readings(self) -> list[OcrReading]:
        """Each read that found lines, with the lines it found that stayed up long enough,
        after repeats, pieces and misreads of a line are merged into it."""
        until_ms = dict(pairwise(self.times))  # a frame shows until the next one
        if self.times:
            # Nothing says how long the last one shows, so it gets as long as the one before.
            before_ms, last_ms = self.times[-2:] if len(self.times) > 1 else (0, self.times[-1])
            until_ms[last_ms] = last_ms + ((last_ms - before_ms) or 33)
        by_read: dict[int, list[OcrLine]] = {}
        for track in [*self.ended, *self.tracks]:
            if track.confirm_at is not None:
                continue  # the video ended before an unsure line was read again
            until = until_ms[track.seen]
            whole_clip = track.start == self.times[0] and track.seen == self.times[-1]
            if until - track.start < MIN_SHOWN_MS and not whole_clip:
                continue
            line = replace(track.line, span=(track.start, until))
            by_read.setdefault(track.read, []).append(line)
        shown = [(read, line) for read in sorted(by_read) for line in reading_order(by_read[read])]
        lines: dict[int, list[OcrLine]] = {}
        for index, line in merge_video_lines([line for _, line in shown]):
            lines.setdefault(shown[index][0], []).append(line)
        return [
            OcrReading(width, height, tuple(reading_order(lines[index])), time_ms)
            for index, (time_ms, width, height) in enumerate(self.reads)
            if index in lines
        ]


def read_video(engine: Engine, path: Path) -> tuple[list[OcrReading], int]:
    """The lines a video shows, each with when it is on screen, and how many frames were read.

    A frame is read every FRAME_STEP_MS unless it looks like the last one read, waiting briefly
    for the picture to hold still, and when the band a line left settles. Each line read is
    followed through the frames until it leaves, and kept once each time it comes on screen, in
    the reading of the frame it was first read in, if it stayed up for MIN_SHOWN_MS or the whole
    clip. Lines that are one line read more than once are then merged (merge_video_lines).
    """
    reader = _VideoReader(engine)
    for time_ms, frame in _frames(path):
        if not reader.step(time_ms, frame):
            break
    return reader.readings(), reader.samples + reader.extra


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


@dataclass(frozen=True)
class VideoReader:
    """A video-only reader with its own rule version, separate from still images."""

    name: str
    read: Callable[[Path], tuple[list[OcrReading], int]]


def pending_targets(
    targets: list[OcrTarget],
    read: PartStates,
    *,
    frames: bool = True,
    force: bool = False,
    retry_failed: bool = False,
    languages: Collection[str] = (),
    reader: str = READER,
    video_reader_name: str | None = None,
    new_model: bool = False,
) -> list[OcrTarget]:
    """The parts a run reads, stills first and then videos, each newest post first.

    read is what is saved (OcrIndex.read_parts), and reader the model in use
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
            if target.part is OcrPart.FRAMES and video_reader_name is not None:
                current = state[0] == video_reader_name
            else:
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
    return max(1, min(-(-target.duration_ms // FRAME_STEP_MS), MAX_FRAMES))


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


def run_ocr(
    targets: list[OcrTarget],
    data_dir: Path,
    index: OcrIndex,
    engine: Engine,
    *,
    reader: str = READER,
    video_reader: VideoReader | None = None,
    progress: Callable[[OcrRunResult], None] | None = None,
) -> OcrRunResult:
    """Read each target and save it as it finishes, so a stopped run keeps its progress.

    A file that can't be read is saved with its error rather than stopping the run.
    """
    result = OcrRunResult(pending=len(targets))
    started = time.monotonic()
    # A link card's image can be recorded under more than one media key; read its file once.
    by_file: dict[tuple[str, OcrPart, str], list[OcrReading]] = {}
    for target in targets:
        video = video_reader if target.part is OcrPart.FRAMES else None
        file_key = (target.tweet_id, target.part, target.rel_path)
        readings = by_file.get(file_key)
        error = None
        target_started = time.monotonic()
        if readings is None:
            try:
                if target.part is OcrPart.FRAMES:
                    path = data_dir / target.rel_path
                    readings, frames_read = video.read(path) if video else read_video(engine, path)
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
        index.save(target, readings, reader=video.name if video else reader, error=error)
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
