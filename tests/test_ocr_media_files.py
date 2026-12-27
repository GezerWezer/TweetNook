"""OCR's image and video readers on real files, with a stand-in for the model."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import cv2
import numpy as np
import pytest
from PIL import Image
from rapidocr.ch_ppocr_rec.typings import TextRecOutput, WordInfo, WordType

from tweetnook.enrichment import ocr_video
from tweetnook.enrichment.ocr import RapidOcrEngine, _crop_recogniser, read_image
from tweetnook.enrichment.ocr_video import read_video
from tweetnook.storage.ocr import OcrLine

RED = (220, 30, 30)
BLUE = (30, 30, 220)
CAPTIONS = {RED: "Wrap the cable", BLUE: "Around the mountain base"}
BOX = ((10, 10), (200, 10), (200, 40), (10, 40))
LINE = ((10, 10), (150, 10), (150, 40), (10, 40))


class _ColourEngine:
    """Reads the caption that stands for a picture's colour, wherever it is in the picture."""

    def __init__(self) -> None:
        self.seen: list[tuple[int, int]] = []  # sizes of the images read whole
        self.looks = self.lines_read = 0

    @staticmethod
    def _caption(pixel) -> str:
        colour = min(
            CAPTIONS, key=lambda c: sum(abs(int(a) - b) for a, b in zip(pixel, c, strict=True))
        )
        return CAPTIONS[colour]

    def __call__(self, picture) -> list[OcrLine]:
        self.seen.append(picture.size)
        text = self._caption(np.asarray(picture)[0, 0])
        return [OcrLine(text, 0.9, BOX), OcrLine("12:45", 0.99, BOX)]

    def detect(self, image) -> list[np.ndarray]:
        self.looks += 1
        return [np.array(LINE, np.float32)] if image.any() else []

    def read_crop(self, crop, box) -> OcrLine:
        self.lines_read += 1
        return OcrLine(self._caption(crop[0, 0]), 0.99, LINE)


def _video(path: Path, seconds_of: list[tuple[float, tuple[int, int, int]]], fps: int = 10) -> Path:
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"MJPG"), fps, (160, 90))
    assert writer.isOpened()
    for seconds, rgb in seconds_of:
        frame = np.zeros((90, 160, 3), np.uint8)
        frame[:] = rgb[::-1]  # OpenCV writes BGR
        for _ in range(round(seconds * fps)):
            writer.write(frame)
    writer.release()
    return path


def _shown(readings) -> list[tuple[int | None, str, tuple[int, int] | None]]:
    return [(r.time_ms, line.text, line.span) for r in readings for line in r.lines]


def test_an_image_file_is_read_as_rgb_at_its_own_size(tmp_path: Path) -> None:
    path = tmp_path / "meme.png"
    Image.new("RGBA", (300, 120), (*BLUE, 255)).save(path)
    engine = _ColourEngine()

    reading = read_image(engine, path)

    assert engine.seen == [(300, 120)]
    assert (reading.width, reading.height, reading.time_ms) == (300, 120, None)
    assert [line.text for line in reading.lines] == ["Around the mountain base"]
    assert reading.lines[0].span is None


def test_a_video_keeps_each_line_once_with_when_it_is_on_screen(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(2, RED), (4, BLUE), (2, RED)])
    engine = _ColourEngine()

    readings, looks = read_video(engine, path)

    # Red returning at 6 s comes on screen again, so it is saved twice.
    assert [(text, span) for _, text, span in _shown(readings)] == [
        ("Wrap the cable", (0, 2000)),
        ("Around the mountain base", (2000, 6000)),
        ("Wrap the cable", (6000, 8000)),
    ]
    # Each showing is read once, however many times the frame it is on is looked at.
    assert engine.lines_read == 3
    assert looks == engine.looks


def test_a_caption_between_regular_looks_is_read(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(1.6, RED), (0.6, BLUE), (1.8, RED)])

    readings, _looks = read_video(_ColourEngine(), path)

    assert [(text, span) for _, text, span in _shown(readings)] == [
        ("Wrap the cable", (0, 1600)),
        ("Around the mountain base", (1600, 2200)),
        ("Wrap the cable", (2200, 4000)),
    ]


def test_a_clip_shorter_than_a_caption_keeps_its_text(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(0.3, BLUE)])

    readings, _read = read_video(_ColourEngine(), path)

    assert [(text, span) for _, text, span in _shown(readings)] == [
        ("Around the mountain base", (0, 300))
    ]


def test_frames_are_timed_by_when_they_are_shown() -> None:
    # Eight frames at these times, each 28 or so brighter than the one before, stored out of
    # order as B-frames. At the file's average rate they would fall every 171 ms.
    path = Path(__file__).parent / "fixtures" / "uneven_frames.mp4"
    shown = [0, 40, 80, 1200, 1240, 1290, 2500, 2540]

    frames = [(time_ms, frame.mean()) for time_ms, frame in ocr_video.frames(path)]

    assert [time_ms for time_ms, _ in frames] == shown
    assert [round((light - 5) / 32.6) for _, light in frames] == list(range(8))


def test_evenly_spaced_frames_are_timed_by_the_frame_rate(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(0.2, RED)], fps=30)

    assert [time_ms for time_ms, _ in ocr_video.frames(path)] == [0, 33, 67, 100, 133, 167]


@pytest.mark.parametrize(
    ("fps", "stamps", "times"),
    [
        (25, [0, 0, 0, 0], [0, 40, 80, 120]),  # none
        (25, [0, 40, 0, 120], [0, 40, 80, 120]),  # one missing
        (25, [0, 40, 40, 90], [0, 40, 80, 90]),  # one repeated
        (25, [0, 100, 60, 200], [0, 100, 140, 200]),  # one going back
        (25, [-20, 20, 60], [0, 20, 60]),  # starting before the video does
        (0, [0, 50, 0], [0, 50, 83]),  # no frame rate either
    ],
)
def test_frames_without_usable_timestamps_keep_the_usual_spacing(
    fps: float, stamps: list[float], times: list[int]
) -> None:
    class Capture:
        def __init__(self, _path: str) -> None:
            self.index = -1

        def isOpened(self) -> bool:
            return True

        def read(self) -> tuple[bool, object]:
            self.index += 1
            return self.index < len(stamps), None

        def get(self, prop: int) -> float:
            if prop == cv2.CAP_PROP_FPS:
                return fps
            assert prop == cv2.CAP_PROP_POS_MSEC
            return stamps[self.index]

        def release(self) -> None:
            pass

    with patch.object(cv2, "VideoCapture", Capture):
        assert [time_ms for time_ms, _ in ocr_video.frames(Path("clip.mp4"))] == times


def test_a_line_shows_until_the_next_frame_however_long_that_takes() -> None:
    def frames(_path: Path):
        # Red is drawn once and held for 0.9 s, blue moves on every 40 ms.
        for time_ms, rgb in [(0, RED), *((t, BLUE) for t in range(900, 2100, 40))]:
            yield time_ms, np.full((90, 160, 3), rgb[::-1], np.uint8)

    with patch.object(ocr_video, "frames", frames):
        readings, _read = read_video(_ColourEngine(), Path("clip.mp4"))

    assert [(line.text, line.span) for r in readings for line in r.lines] == [
        ("Wrap the cable", (0, 900)),
        ("Around the mountain base", (900, 2100)),
    ]


def test_a_clip_ending_on_two_frames_at_one_time_keeps_its_text() -> None:
    red = np.full((90, 160, 3), RED[::-1], np.uint8)
    frames = [(0, red), (40, red), (40, red)]
    with patch.object(ocr_video, "frames", return_value=iter(frames)):
        readings, _read = read_video(_ColourEngine(), Path("clip.mp4"))

    assert [line.span for r in readings for line in r.lines] == [(0, 80)]


def test_an_unreadable_video_raises(tmp_path: Path) -> None:
    path = tmp_path / "broken.mp4"
    path.write_bytes(b"not a video")
    with pytest.raises(OSError):
        read_video(_ColourEngine(), path)


def _corners(x0: float, x1: float, y0: float = 0, y1: float = 20) -> list[tuple[float, float]]:
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


class _RapidResult:
    def __init__(self, txts, scores, boxes, word_results) -> None:
        self.txts, self.scores, self.boxes, self.word_results = txts, scores, boxes, word_results


def test_the_engine_turns_rapidocr_words_into_extents() -> None:
    boxes = [_corners(0, 200), _corners(0, 100, 40, 60)]
    result = _RapidResult(
        ("Hello  world", "Second line"),
        (0.91, 0.8),
        boxes,
        (
            (("Hello", 0.9, _corners(0, 100)), ("world", 0.9, _corners(120, 200))),
            (("Second", 0.8, _corners(0, 60, 40, 60)), ("line", 0.8, _corners(70, 100, 40, 60))),
        ),
    )
    engine = object.__new__(RapidOcrEngine)
    engine._ocr = lambda _array: result
    engine._packs = []

    first, second = engine(Image.new("RGB", (200, 60)))

    assert (first.text, first.box) == ("Hello world", ((0, 0), (200, 0), (200, 20), (0, 20)))
    assert first.words == ((0.0, 0.5), (0.6, 1.0))
    assert second.words == ((0.0, 0.6), (0.7, 1.0))
    # RapidOCR leaves out a line without words, which would pair the rest with the wrong
    # lines, so no line gets words.
    result.word_results = result.word_results[:1]
    assert [line.words for line in engine(Image.new("RGB", (200, 60)))] == [None, None]
    # Finding nothing, RapidOCR leaves every field None, not only txts.
    result.txts = result.scores = result.boxes = result.word_results = None
    assert engine(Image.new("RGB", (200, 60))) == []


def test_the_engine_pads_thin_pictures_before_detection() -> None:
    seen = []
    engine = object.__new__(RapidOcrEngine)
    engine._ocr = lambda array: seen.append(array) or _RapidResult(None, None, None, None)
    engine._packs = []
    divider = np.zeros((500, 11, 3), np.uint8)
    divider[:, :, 0] = 200

    for picture in (divider, divider.transpose(1, 0, 2), np.zeros((60, 200, 3), np.uint8)):
        engine(Image.fromarray(picture))

    tall, wide, ordinary = seen
    # 500 / 8 rounds up to 63 px across, filled with the divider's own colour.
    assert tall.shape == (500, 63, 3)
    assert wide.shape == (63, 500, 3)
    assert (tall[:, :11] == divider).all()
    assert (tall[:, 11:] == (200, 0, 0)).all()
    assert ordinary.shape == (60, 200, 3)


def _pack(text: str, score: float, seen: list) -> object:
    """A script pack's recogniser that reads every crop as text, word by word."""

    def recognise(rec_input):
        seen.append([crop.shape[:2] for crop in rec_input.img])
        words = [list(word) for word in text.split()]
        cols, at = [], 0
        for word in words:
            cols.append([at + 2 * index for index in range(len(word))])
            at = cols[-1][-1] + 4
        info = WordInfo(
            words=words,
            word_cols=cols,
            word_types=[WordType.EN_NUM] * len(words),
            line_txt_len=float(at),
            confs=[score] * sum(map(len, words)),
            char_confs=[[score] * len(word) for word in words],
        )
        count = len(rec_input.img)
        return TextRecOutput(
            imgs=rec_input.img,
            txts=(text,) * count,
            scores=(score,) * count,
            word_results=(info,) * count,
        )

    return recognise


def test_unsure_lines_keep_the_best_reading_among_the_script_packs() -> None:
    result = _RapidResult(
        ("Pbnbet mnp", "Sure line"),
        (0.6, 0.95),
        [_corners(0, 200), _corners(0, 100, 40, 60)],
        (
            (("Pbnbet", 0.6, _corners(0, 120)), ("mnp", 0.6, _corners(140, 200))),
            (("Sure", 0.95, _corners(0, 40, 40, 60)), ("line", 0.95, _corners(50, 100, 40, 60))),
        ),
    )
    seen_a: list = []
    seen_b: list = []
    engine = object.__new__(RapidOcrEngine)
    engine._ocr = lambda _array: result
    engine._packs = [_pack("Привет мир", 0.9, seen_a), _pack("Plbet nip", 0.7, seen_b)]

    first, second = engine(Image.new("RGB", (200, 60)))

    assert seen_a == seen_b == [[(20, 200)]]  # only the unsure line, cropped to its box
    assert (first.text, first.score) == ("Привет мир", 0.9)
    assert first.box == ((0, 0), (200, 0), (200, 20), (0, 20))
    assert first.words is not None and len(first.words) == 2
    (a0, a1), (b0, b1) = first.words
    assert 0 <= a0 < a1 <= b0 < b1 <= 1
    assert (second.text, second.words) == ("Sure line", ((0.0, 0.4), (0.5, 1.0)))


def _recogniser(text: str, score: float, seen: list) -> SimpleNamespace:
    """A recogniser as RapidOCR builds it: called through its class, with settings it reads."""

    class Recogniser:
        def __init__(self) -> None:
            self.rec_image_shape, self.rec_batch_num = [3, 48, 320], 6

        def __call__(self, rec_input):
            seen.append((self.rec_image_shape, self.rec_batch_num))
            return _pack(text, score, [])(rec_input)

    return Recogniser()


def test_a_crop_is_read_alone_and_by_the_packs_when_unsure() -> None:
    seen: list = []
    base = _recogniser("Pbnbet  mnp", 0.6, seen)
    crop = np.zeros((20, 200, 3), np.uint8)
    box = np.array(((0, 0), (200, 0), (200, 20), (0, 20)), np.float32)
    engine = object.__new__(RapidOcrEngine)

    def read(recogniser, *packs) -> tuple[str, float]:
        engine._rec_crop = _crop_recogniser(recogniser)
        engine._pack_crops = [_crop_recogniser(pack) for pack in packs]
        line = engine.read_crop(crop, box)
        assert line.box == ((0, 0), (200, 0), (200, 20), (0, 20))
        return line.text, line.score

    assert read(base) == ("Pbnbet mnp", 0.6)
    # Short crops aren't padded as far as an image's lines are, whose settings stay as they were.
    assert seen == [([3, 48, 160], 1)]
    assert (base.rec_image_shape, base.rec_batch_num) == ([3, 48, 320], 6)
    assert read(base, _recogniser("Привет мир", 0.9, [])) == ("Привет мир", 0.9)
    assert read(base, _recogniser("Plbet", 0.5, [])) == ("Pbnbet mnp", 0.6)
    # A sure reading isn't read again, and one that found nothing is empty.
    assert read(_recogniser("Sure line", 0.95, []), _recogniser("Other", 0.99, [])) == (
        "Sure line",
        0.95,
    )
    assert read(_recogniser("", 0.0, [])) == ("", 0.0)


def test_finding_a_frames_lines_leaves_image_reading_as_it_was(tmp_path: Path) -> None:
    """RapidOCR remembers the steps a call turned off, so the engine turns recognition off on
    a copy."""
    box = _corners(10, 60)
    built: list = []

    class Rapid:
        def __init__(self, params) -> None:
            self.use_rec = True
            built.append(self)

        def _load_det_model(self) -> object:
            return object()

        def _load_rec_model(self) -> object:
            return SimpleNamespace(rec_image_shape=[3, 48, 320], rec_batch_num=6)

        def __call__(self, _image) -> _RapidResult:
            if not self.use_rec:
                return _RapidResult(None, None, np.array([box]), None)
            return _RapidResult(("Hello",), (0.9,), [box], ((("Hello", 0.9, box),),))

    with patch("rapidocr.RapidOCR", Rapid):
        engine = RapidOcrEngine(tmp_path)

    frame = np.zeros((90, 160, 3), np.uint8)
    assert [corners.tolist() for corners in engine.detect(frame)] == [[list(c) for c in box]]
    assert [line.text for line in engine(frame)] == ["Hello"]
    assert len(built) == 1  # one copy of the models serves both
