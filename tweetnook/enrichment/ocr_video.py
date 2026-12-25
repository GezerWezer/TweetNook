"""Experimental visual tracking for video frames with the balanced model."""

from __future__ import annotations

from collections import defaultdict, deque
from dataclasses import dataclass, replace
from pathlib import Path

import cv2
import numpy as np
from rapidocr.cal_rec_boxes import CalRecBoxes
from rapidocr.ch_ppocr_rec import TextRecInput
from rapidocr.utils.process_img import get_rotate_crop_image

from tweetnook.enrichment import ocr
from tweetnook.enrichment.ocr_lines import merge_video_lines
from tweetnook.storage.ocr import OcrLine, OcrReading

type Offset = tuple[int, int]
type Rect = tuple[int, int, int, int]

CHECK_MS = 80
SAMPLE_MS = 1500
MIN_MS = 475
MAX_SAMPLES = 2 * ocr.MAX_FRAMES
# Looks that come early, because a line went or new text arrived, have their own allowance.
# A video full of quick captions would otherwise use up the looks that carry it to its end.
MAX_EARLY = MAX_SAMPLES
# A line on screen for less than MIN_MS is usually a caption caught mid-animation, which
# misreads. One the model is this sure of is a real caption that was only up briefly.
BRIEF_SCORE = 0.95
# A line scoring less than this is read again from another crop, and dropped if they disagree.
SURE_SCORE = 0.90


def _delta(a: np.ndarray, b: np.ndarray) -> float:
    return cv2.norm(a, b, cv2.NORM_L1) / a.size


def _match(anchor: np.ndarray, grey: np.ndarray, rect: Rect, offset: Offset) -> Offset | None:
    """Follow translation relative to the original patch so small shifts can't compound."""
    x, y, u, v = rect
    dx, dy = offset
    patch = grey[y + dy : v + dy, x + dx : u + dx]
    if patch.shape != anchor.shape:
        return None
    # A changing digit can be a small part of a long, otherwise static row.
    # Inspect local differences when most of the patch agrees.
    delta = cv2.absdiff(anchor, patch)
    difference = cv2.mean(delta)[0]
    if difference < 20 and anchor.shape[1] >= 2 * anchor.shape[0]:
        cells = min(48, 2 * anchor.shape[1] // anchor.shape[0])
        changes = cv2.resize(delta, (cells, 2), interpolation=cv2.INTER_AREA)
        if changes.max() > 42 and changes.max() > difference * 4:
            return None
    if difference < 9:
        return offset
    # Normalised correlation tolerates a background changing behind a caption.
    # OpenCV returns a perfect score for a constant template, including on a scene cut.
    if cv2.meanStdDev(anchor)[1][0, 0] < 1:
        return None
    if cv2.matchTemplate(patch, anchor, cv2.TM_CCOEFF_NORMED)[0, 0] >= 0.68:
        return offset
    pad = 26 if anchor.size < 14000 else 10
    left, top = max(0, x + dx - pad), max(0, y + dy - pad)
    area = grey[top : v + dy + pad, left : u + dx + pad]
    scores = cv2.matchTemplate(area, anchor, cv2.TM_CCOEFF_NORMED)
    _, score, _, (col, row) = cv2.minMaxLoc(scores)
    return (left + col - x, top + row - y) if score >= 0.76 else None


class Arrivals:
    """Notices text appearing between looks, from how a small copy of the frame changes.

    Overlaid text arrives as strong edges that then hold still, in one part of the frame. The
    average over the whole frame barely moves when a subtitle appears, and moves all the time
    when the camera does, so cells are compared on their own.
    """

    SIDE = 320
    CELL = 20
    CHANGED, STILL, EDGES, CELLS = 20, 4, 25, 2

    def __init__(self) -> None:
        self.looked: np.ndarray | None = None
        self.previous: np.ndarray | None = None
        self.current: np.ndarray | None = None

    def add(self, grey: np.ndarray) -> None:
        h, w = grey.shape
        scale = self.SIDE / max(h, w)
        size = (max(1, round(w * scale)), max(1, round(h * scale)))
        self.previous = self.current
        self.current = cv2.resize(grey, size, interpolation=cv2.INTER_AREA)

    def _cells(self, values: np.ndarray) -> np.ndarray:
        h, w = values.shape
        size = (max(1, round(w / self.CELL)), max(1, round(h / self.CELL)))
        return cv2.resize(values.astype(np.float32), size, interpolation=cv2.INTER_AREA)

    def waiting(self) -> bool:
        """Whether text seems to have appeared since the last look, and is holding still."""
        if self.looked is None or self.previous is None or self.current is None:
            return False
        changed = self._cells(cv2.absdiff(self.current, self.looked)) > self.CHANGED
        if np.count_nonzero(changed) < self.CELLS:
            return False
        still = self._cells(cv2.absdiff(self.current, self.previous)) < self.STILL
        edges = self._cells(cv2.convertScaleAbs(cv2.Laplacian(self.current, cv2.CV_16S)))
        return np.count_nonzero(changed & still & (edges > self.EDGES)) >= self.CELLS

    def look(self) -> None:
        self.looked = self.current


@dataclass
class Crop:
    image: np.ndarray
    box: np.ndarray
    time_ms: int


def _crop(frame: np.ndarray, box: np.ndarray) -> np.ndarray:
    return get_rotate_crop_image(frame, np.array(box, dtype=np.float32, copy=True))


class Track:
    """Bounded evidence for one box, independent of how long it stays on screen."""

    def __init__(
        self, time_ms: int, grey: np.ndarray, frame: np.ndarray, box: np.ndarray, rect: Rect
    ):
        self.start = self.last = self.detected = time_ms
        self.rect = rect
        self.offset = (0, 0)
        x, y, u, v = rect
        self.anchor = grey[y:v, x:u].copy()
        self.box = box
        self.first = self.best = _crop(frame, box)
        self.best_at = time_ms
        self.best_box = box
        self.quality = self._sharpness(self.anchor)
        self.total = self.first.astype(np.float32)
        self.samples = 1
        self.alternate = self._alternate(frame, box, time_ms)

    @staticmethod
    def _sharpness(patch: np.ndarray) -> float:
        return cv2.meanStdDev(cv2.Laplacian(patch, cv2.CV_16S))[1][0, 0]

    def _alternate(self, frame: np.ndarray, box: np.ndarray, time_ms: int) -> Crop:
        # A second view gives end letters more room and cuts down vertical padding.
        h = self.rect[3] - self.rect[1]
        corners = box + h * np.array([[-0.12, 0.06], [0.12, 0.06], [0.12, -0.06], [-0.12, -0.06]])
        return Crop(_crop(frame, corners), corners, time_ms)

    def backdate(self, recent: deque[tuple[int, np.ndarray]]) -> None:
        offset = (0, 0)
        for time_ms, grey in reversed(recent):
            found = _match(self.anchor, grey, self.rect, offset)
            if found is None:
                break
            self.start, offset = time_ms, found

    def covers(self, rect: Rect) -> bool:
        x, y, u, v = rect
        a, b, c, d = self.rect
        dx, dy = self.offset
        return max(abs(x - a - dx), abs(u - c - dx)) < max((u - x) * 0.16, 6) and max(
            abs(y - b - dy), abs(v - d - dy)
        ) < max((v - y) * 0.4, 4)

    def follow(self, time_ms: int, grey: np.ndarray, frame: np.ndarray) -> bool:
        offset = _match(self.anchor, grey, self.rect, self.offset)
        if offset is None:
            return False
        self.last, self.offset = time_ms, offset
        age = time_ms - self.detected
        if age >= 1200:
            return True
        if age >= 300 and self.alternate.time_ms == self.detected:
            self.alternate = self._alternate(frame, self.box + offset, time_ms)
        x, y, u, v = self.rect
        dx, dy = offset
        quality = self._sharpness(grey[y + dy : v + dy, x + dx : u + dx])
        if quality > self.quality or self.samples < 6:
            image = _crop(frame, self.box + offset)
            if quality > self.quality:
                self.best, self.quality = image, quality
                self.best_at = time_ms
                self.best_box = self.box + offset
            if (
                self.samples < 6
                and image.shape == self.first.shape
                and _delta(self.first, image) < 14
            ):
                self.total += image
                self.samples += 1
        return True

    def candidate(self) -> Crop:
        image = self.best
        # Average only aligned, similar crops. Give half the weight to the sharpest
        # observation to avoid washing out narrow strokes.
        if self.samples > 1 and image.shape == self.first.shape and _delta(self.first, image) < 14:
            mean = cv2.convertScaleAbs(self.total, alpha=1 / self.samples)
            image = cv2.addWeighted(image, 0.5, mean, 0.5, 0)
        return Crop(image, self.best_box, self.best_at)


class VisualReader:
    """Use a dedicated RapidOCR instance. Detection mode and padding are mutable."""

    def __init__(self, models_dir: Path):
        self.engine = ocr.RapidOcrEngine(models_dir)
        self.recognise = self.engine._rec
        # The smallest input otherwise has 320 columns, even for a single short label.
        # A separate batch per crop also decouples padding from neighbouring lines.
        self.recognise.rec_image_shape = [3, 48, 160]
        self.recognise.rec_batch_num = 1

    def detect(self, frame: np.ndarray) -> list[np.ndarray]:
        result = self.engine._ocr(ocr._pad_thin(frame), use_rec=False)
        return list(result.boxes) if result.boxes is not None else []

    def read(self, crop: Crop) -> OcrLine:
        images = [crop.image]
        result = self.recognise(TextRecInput(img=images, return_word_box=True))
        if not result.txts or not result.txts[0].strip():
            return ocr._line("", 0.0, crop.box, ())
        placed = CalRecBoxes()(images, np.array([crop.box], np.float32), result)
        return ocr._line(result.txts[0], result.scores[0], crop.box, placed.word_results[0])

    def resolve(self, track: Track, brief: bool = False) -> tuple[int, OcrLine] | None:
        crop = track.candidate()
        line = self.read(crop)
        if not ocr.keep_line(line.text, line.score):
            return None
        if line.score >= (BRIEF_SCORE if brief else SURE_SCORE):
            return crop.time_ms, line
        if brief:
            return None
        # Real text reads much the same from a slightly different crop; texture doesn't.
        other = self.read(track.alternate)
        if not ocr.keep_line(other.text, other.score) or not ocr._same_text(line.text, other.text):
            return None
        return max((crop.time_ms, line), (track.alternate.time_ms, other), key=lambda r: r[1].score)


def _visible_line(line: OcrLine, width: int, height: int) -> OcrLine:
    # A retry can sample beyond the edge of the frame. Word offsets are fractions of
    # that padded box and can't be used to highlight individual words after clipping.
    box = tuple((min(max(x, 0), width - 1), min(max(y, 0), height - 1)) for x, y in line.box)
    return line if box == line.box else replace(line, box=box, words=None)


class Timeline:
    def __init__(self, reader: VisualReader):
        self.reader = reader
        self.recent: deque[tuple[int, np.ndarray]] = deque()
        self.live: list[Track] = []
        self.finished: list[tuple[int, int, OcrLine]] = []
        self.following: dict[int, int] = {}  # each frame followed, to the time of the next one
        self.due = 100
        self.extra = float("inf")
        self.detected = -SAMPLE_MS
        self.samples = self.early = 0
        self.previous = self.thumb = None
        self.arrivals = Arrivals()

    def finish(self, track: Track, end: int, brief: bool = False) -> None:
        result = self.reader.resolve(track, brief)
        if result is not None:
            time_ms, line = result
            line = replace(line, span=(track.start, end))
            self.finished.append((track.detected, time_ms, line))

    def sample(self, t: int, grey: np.ndarray, frame: np.ndarray) -> None:
        self.samples += 1
        self.early += t - self.detected < SAMPLE_MS
        self.detected = t
        self.arrivals.look()
        for box in self.reader.detect(frame):
            rect = ocr._rect(np.rint(box).astype(int).tolist(), grey.shape)
            x, y, u, v = rect
            if u <= x + 2 or v <= y + 2:
                continue
            if any(a.last == t and a.covers(rect) for a in self.live):
                continue
            track = Track(t, grey, frame, box, rect)
            track.backdate(self.recent)
            self.live.append(track)

    def gone(self, track: Track) -> int:
        """When a line that has left stopped showing: soon after the last frame followed with it,
        or once that frame gave way to the next, if it was held for longer."""
        return max(track.last + CHECK_MS, self.following.get(track.last, 0))

    def step(self, t: int, bgr: np.ndarray) -> None:
        grey = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        frame = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        small = cv2.resize(grey, (64, 36))
        motion = _delta(self.previous, small) if self.previous is not None else 0
        self.previous = small
        self.arrivals.add(grey)
        for track in self.live.copy():
            if track.follow(t, grey, frame) or t - track.last < 170:
                continue
            self.live.remove(track)
            end = self.gone(track)
            duration = end - track.start
            height = track.rect[3] - track.rect[1]
            if duration >= MIN_MS or (duration >= 300 and height >= grey.shape[0] * 0.03):
                self.finish(track, end)
                self.extra = min(self.extra, track.last + 400)
            else:
                self.finish(track, end, brief=True)

        # Regular discovery waits for motion to subside. A disappearing line
        # schedules a closer look for its replacement, even on a static slide.
        due = t >= self.due and (motion < 2.5 or t >= self.due + 250)
        early = self.early < MAX_EARLY
        if due or (early and t >= self.extra and t - self.detected >= 420):
            forced = early and t >= self.extra
            if t >= self.due:
                self.due = t + SAMPLE_MS
            if forced:
                self.extra = float("inf")
            if forced or self.thumb is None or _delta(small, self.thumb) >= ocr.FRAME_CHANGE:
                self.thumb = small
                self.sample(t, grey, frame)
                if forced and not any(a.detected == t for a in self.live):
                    self.due = min(self.due, t + 260)
        elif early and t - self.detected >= 240 and self.arrivals.waiting():
            self.thumb = small
            self.sample(t, grey, frame)
        self.recent.append((t, grey))
        while t - self.recent[0][0] > SAMPLE_MS + 350:
            self.recent.popleft()

    def readings(self, width: int, height: int, last: int, end: int) -> list[OcrReading]:
        for track in self.live:
            until = end if track.last == last else min(end, self.gone(track))
            whole = until - track.start >= MIN_MS or (track.start == 0 and track.last == last)
            self.finish(track, until, brief=not whole)
        self.finished.sort(key=lambda item: item[0])
        readings: dict[int, list[OcrLine]] = defaultdict(list)
        for index, line in merge_video_lines([candidate for _, _, candidate in self.finished]):
            readings[self.finished[index][1]].append(line)
        return [
            OcrReading(
                width,
                height,
                tuple(
                    _visible_line(line, width, height) for line in ocr.reading_order(readings[t])
                ),
                t,
            )
            for t in sorted(readings)
        ]


def read_video(reader: VisualReader, path: Path) -> tuple[list[OcrReading], int]:
    timeline = Timeline(reader)
    last = -CHECK_MS
    previous = None
    step = 33
    for t, frame in ocr._frames(path):
        if previous is not None:
            step = max(1, t - previous)
            if previous == last:
                timeline.following[last] = t
        previous = t
        if t - last < CHECK_MS:
            continue
        last = t
        timeline.step(t, frame)
        if timeline.samples - timeline.early >= MAX_SAMPLES:
            break
    if previous is None:
        return [], 0
    if not timeline.samples:
        timeline.sample(
            previous,
            cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY),
            cv2.cvtColor(frame, cv2.COLOR_BGR2RGB),
        )
        last = previous
    height, width = frame.shape[:2]
    return timeline.readings(width, height, last, previous + step), timeline.samples
