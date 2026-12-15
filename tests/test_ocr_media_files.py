"""OCR's image and video readers on real files, with a stand-in for the model."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
import pytest
from PIL import Image
from rapidocr.ch_ppocr_rec.typings import TextRecOutput, WordInfo, WordType

from tweetnook.enrichment.ocr import RapidOcrEngine, read_image, read_video, sample_frames
from tweetnook.storage.ocr import OcrLine

RED = (220, 30, 30)
BLUE = (30, 30, 220)
CAPTIONS = {RED: "Red caption on screen", BLUE: "Blue caption on screen"}


def _colour_engine(seen: list[tuple[int, int]]):
    """Reads the caption that stands for a picture's colour, wherever it is in the picture."""

    def engine(picture) -> list[OcrLine]:
        seen.append(picture.size)
        pixel = np.asarray(picture)[0, 0]
        colour = min(
            CAPTIONS, key=lambda c: sum(abs(int(a) - b) for a, b in zip(pixel, c, strict=True))
        )
        box = ((10, 10), (200, 10), (200, 40), (10, 40))
        return [OcrLine(CAPTIONS[colour], 0.9, box), OcrLine("12:45", 0.99, box)]

    return engine


def _video(path: Path, seconds_of: list[tuple[int, tuple[int, int, int]]], fps: int = 10) -> Path:
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"MJPG"), fps, (160, 90))
    assert writer.isOpened()
    for seconds, rgb in seconds_of:
        frame = np.zeros((90, 160, 3), np.uint8)
        frame[:] = rgb[::-1]  # OpenCV writes BGR
        for _ in range(seconds * fps):
            writer.write(frame)
    writer.release()
    return path


def test_an_image_file_is_read_as_rgb_at_its_own_size(tmp_path: Path) -> None:
    path = tmp_path / "meme.png"
    Image.new("RGBA", (300, 120), (*BLUE, 255)).save(path)
    seen: list[tuple[int, int]] = []

    reading = read_image(_colour_engine(seen), path)

    assert seen == [(300, 120)]
    assert (reading.width, reading.height, reading.time_ms) == (300, 120, None)
    assert [line.text for line in reading.lines] == ["Blue caption on screen"]


def test_frames_are_sampled_every_two_seconds_skipping_unchanged_ones(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(4, RED), (2, BLUE), (3, RED)])

    times = [time_ms for time_ms, _picture in sample_frames(path)]

    # Samples fall at 0, 2, 4, 6 and 8 s; 2 s and 8 s look like the sample before them.
    assert times == [0, 4000, 6000]


def test_a_video_keeps_the_frames_that_show_new_text(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(2, RED), (2, BLUE), (2, BLUE), (2, RED)])
    seen: list[tuple[int, int]] = []

    readings, read = read_video(_colour_engine(seen), path)

    # The blue frames at 2 s and 4 s differ only in time, so the second is never read. Red
    # returning at 6 s is new again after blue.
    assert read == 3
    assert [(r.time_ms, [line.text for line in r.lines]) for r in readings] == [
        (0, ["Red caption on screen"]),
        (2000, ["Blue caption on screen"]),
        (6000, ["Red caption on screen"]),
    ]
    assert seen == [(160, 90)] * 3


def test_an_unreadable_video_raises(tmp_path: Path) -> None:
    path = tmp_path / "broken.mp4"
    path.write_bytes(b"not a video")
    with pytest.raises(OSError):
        read_video(_colour_engine([]), path)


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
