"""OCR's image and video readers on real files, with a stand-in for the model."""

from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

import cv2
import numpy as np
import pytest
from PIL import Image
from rapidocr.ch_ppocr_rec.typings import TextRecOutput, WordInfo, WordType

from tweetnook.enrichment import ocr
from tweetnook.enrichment.ocr import RapidOcrEngine, read_image, read_video
from tweetnook.storage.ocr import OcrLine

RED = (220, 30, 30)
DARK_RED = (170, 20, 20)  # reads as the red caption over a changed background
BLUE = (30, 30, 220)
CAPTIONS = {RED: "Wrap the cable", BLUE: "Around the mountain base"}
BOX = ((10, 10), (200, 10), (200, 40), (10, 40))


class _ColourEngine:
    """Reads the caption that stands for a picture's colour, wherever it is in the picture."""

    def __init__(self) -> None:
        self.seen: list[tuple[int, int]] = []  # sizes of the pictures read whole
        self.lines_read = 0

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

    def read_line(self, image, box) -> tuple[str, float]:
        self.lines_read += 1
        (x, y), *_ = box
        return self._caption(image[y, x]), 0.9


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
    path = _video(tmp_path / "clip.avi", [(2, RED), (2, BLUE), (2, BLUE), (2, RED)])
    engine = _ColourEngine()

    readings, read = read_video(engine, path)

    # Samples fall every 2 s, each waiting a frame while the picture changes. The one at 4 s
    # looks like the one before, so it isn't read; blue is followed through it. Red returning
    # at 6 s comes on screen again, too long after it left to be the same showing.
    assert read == 3
    assert engine.seen == [(160, 90)] * 3
    assert _shown(readings) == [
        (0, "Wrap the cable", (0, 2000)),
        (2100, "Around the mountain base", (2000, 6000)),
        (6100, "Wrap the cable", (6000, 8000)),
    ]


def test_a_caption_between_samples_is_read_where_the_last_one_left(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(1, RED), (1, BLUE), (2, RED)])
    engine = _ColourEngine()

    readings, read = read_video(engine, path)

    # Red leaves at 1 s. Its band holds still for 170 ms, so the frame at 1.2 s is read, and
    # blue is dated back to the first frame that looks like it. The sample at 2 s looks like the
    # one at 0 s, so red returning is read where blue left. It is a second showing, not the
    # first one back, since blue was at its place in between.
    assert read == 3
    assert _shown(readings) == [
        (0, "Wrap the cable", (0, 1000)),
        (1200, "Around the mountain base", (1000, 2000)),
        (2200, "Wrap the cable", (2000, 4000)),
    ]


def test_a_changed_background_reads_the_line_again_rather_than_ending_it(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(1, RED), (1, DARK_RED)])
    engine = _ColourEngine()

    readings, read = read_video(engine, path)

    assert read == 1
    assert engine.lines_read == 1  # once when the patch changed, then it looks the same again
    assert _shown(readings) == [(0, "Wrap the cable", (0, 2000))]


def test_text_shown_too_briefly_to_read_is_dropped(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(2, RED), (0.3, BLUE), (1.7, RED)])

    readings, _read = read_video(_ColourEngine(), path)

    # Blue shows for 0.3 s, as a misread in an animation does. Red read again at its place
    # half a second after it left is the same line back from the flash.
    assert _shown(readings) == [(0, "Wrap the cable", (0, 4000))]


def test_a_clip_shorter_than_a_caption_keeps_its_text(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(0.3, BLUE)])

    readings, _read = read_video(_ColourEngine(), path)

    assert _shown(readings) == [(0, "Around the mountain base", (0, 300))]


GREEN = (30, 200, 30)
GREY = (200, 200, 200)  # a blur passing over a caption
PINK = (240, 120, 160)  # a caption mid-fade


class _ScriptEngine:
    """Reads what a script gives for the colour of a picture: its whole lines, by colour, and
    the text in one line's box."""

    def __init__(
        self,
        whole: dict[tuple[int, int, int], list[tuple[str, float]]],
        line: dict[tuple[int, int, int], tuple[str, float]],
    ) -> None:
        self.whole, self.line = whole, line
        self.boxes: list[tuple[tuple[int, int], ...]] = []  # boxes read by themselves

    def _colour(self, pixel) -> tuple[int, int, int]:
        colours = {*self.whole, *self.line}
        return min(
            colours, key=lambda c: sum(abs(int(a) - b) for a, b in zip(pixel, c, strict=True))
        )

    def __call__(self, picture) -> list[OcrLine]:
        colour = self._colour(np.asarray(picture)[0, 0])
        return [OcrLine(text, score, BOX) for text, score in self.whole.get(colour, [])]

    def read_line(self, image, box) -> tuple[str, float]:
        self.boxes.append(box)
        return self.line.get(self._colour(image[box[0][1], box[0][0]]), ("", 0.0))


def test_a_blur_passing_over_a_caption_does_not_split_it(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(1, RED), (0.1, GREY), (1, RED)])
    engine = _ScriptEngine(
        {RED: [("Wrap the cable", 0.9)]}, {RED: ("Wrap the cable", 0.9), GREY: ("", 0.0)}
    )

    readings, _read = read_video(engine, path)

    assert _shown(readings) == [(0, "Wrap the cable", (0, 2100))]


def test_a_piece_of_a_caption_read_mid_fade_adds_no_line(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(2, RED), (2, PINK)])
    caption = ("Wrap the cable", 0.9)
    engine = _ScriptEngine(
        {RED: [caption], PINK: [("Wrap the", 0.9)]}, {RED: caption, PINK: caption}
    )

    readings, read = read_video(engine, path)

    assert read == 2
    assert _shown(readings) == [(0, "Wrap the cable", (0, 4000))]


def test_a_caption_read_whole_later_keeps_the_whole_text(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(2, RED), (2, PINK)])
    engine = _ScriptEngine(
        {RED: [("Wrap the cable", 0.9)], PINK: [("Wrap the cable tightly", 0.9)]},
        {RED: ("Wrap the cable", 0.9), PINK: ("Wrap the cable", 0.9)},
    )

    readings, _read = read_video(engine, path)

    assert _shown(readings) == [(0, "Wrap the cable tightly", (0, 4000))]


# What an unsure line's box reads 300 ms later, and the line saved, if any.
@pytest.mark.parametrize(
    ("first", "again", "saved"),
    [
        (("Mind the gap", 0.7), ("Mind the gap", 0.95), [("Mind the gap", 0.95)]),
        (("Mind the gap", 0.7), ("x", 0.6), []),  # a misread that didn't survive
        (("Mind the gap", 0.7), ("Mind the gap", 0.5), []),  # too unsure to confirm it
        # A confident reading of more of the line, as it settles
        (("Mind the", 0.7), ("Mind the gap", 0.95), [("Mind the gap", 0.95)]),
        (("Mind the gap", 0.95), ("x", 0.6), [("Mind the gap", 0.95)]),  # sure: not read again
    ],
)
def test_an_unsure_line_is_kept_only_if_read_again_it_says_the_same(
    tmp_path: Path, first, again, saved
) -> None:
    path = _video(tmp_path / "clip.avi", [(2, GREEN)])
    engine = _ScriptEngine({GREEN: [first]}, {GREEN: again})

    readings, _read = read_video(engine, path)

    assert [(line.text, line.score) for r in readings for line in r.lines] == saved
    if first[1] < 0.85:
        # The frame hadn't changed, so a box 2 px larger each way is read, within the picture.
        assert engine.boxes == [((8, 8), (159, 8), (159, 42), (8, 42))]


def test_frames_are_timed_by_when_they_are_shown() -> None:
    # Eight frames at these times, each 28 or so brighter than the one before, stored out of
    # order as B-frames. At the file's average rate they would fall every 171 ms.
    path = Path(__file__).parent / "fixtures" / "uneven_frames.mp4"
    shown = [0, 40, 80, 1200, 1240, 1290, 2500, 2540]

    frames = [(time_ms, frame.mean()) for time_ms, frame in ocr._frames(path)]

    assert [time_ms for time_ms, _ in frames] == shown
    assert [round((light - 5) / 32.6) for _, light in frames] == list(range(8))


def test_evenly_spaced_frames_are_timed_by_the_frame_rate(tmp_path: Path) -> None:
    path = _video(tmp_path / "clip.avi", [(0.2, RED)], fps=30)

    assert [time_ms for time_ms, _ in ocr._frames(path)] == [0, 33, 67, 100, 133, 167]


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
            return fps if prop == cv2.CAP_PROP_FPS else stamps[self.index]

        def release(self) -> None:
            pass

    with patch.object(cv2, "VideoCapture", Capture):
        assert [time_ms for time_ms, _ in ocr._frames(Path("clip.mp4"))] == times


def test_a_line_shows_until_the_next_frame_however_long_that_takes() -> None:
    def frames(_path: Path):
        # Red is drawn once and held for 0.9 s, blue moves on every 40 ms.
        for time_ms, rgb in [(0, RED), *((t, BLUE) for t in range(900, 2100, 40))]:
            yield time_ms, np.full((90, 160, 3), rgb[::-1], np.uint8)

    with patch.object(ocr, "_frames", frames):
        readings, _read = read_video(_ColourEngine(), Path("clip.mp4"))

    assert [(line.text, line.span) for r in readings for line in r.lines] == [
        ("Wrap the cable", (0, 900)),
        ("Around the mountain base", (900, 2100)),
    ]


def test_a_clip_ending_on_two_frames_at_one_time_keeps_its_text() -> None:
    red = np.full((90, 160, 3), RED[::-1], np.uint8)
    frames = [(0, red), (40, red), (40, red)]
    with patch.object(ocr, "_frames", return_value=iter(frames)):
        readings, _read = read_video(_ColourEngine(), Path("clip.mp4"))

    assert [line.span for r in readings for line in r.lines] == [(0, 73)]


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


def test_the_engine_reads_one_line_and_asks_the_packs_when_unsure() -> None:
    seen: list = []
    engine = object.__new__(RapidOcrEngine)
    engine._rec = _pack("Pbnbet  mnp", 0.6, seen)
    engine._packs = []
    image = np.zeros((60, 200, 3), np.uint8)
    box = ((0, 0), (200, 0), (200, 20), (0, 20))

    assert engine.read_line(image, box) == ("Pbnbet mnp", 0.6)
    assert seen == [[(20, 200)]]  # the line's box alone
    engine._packs = [_pack("Привет мир", 0.9, [])]
    assert engine.read_line(image, box) == ("Привет мир", 0.9)
    engine._rec = _pack("Sure line", 0.95, [])
    engine._packs = [_pack("Other", 0.99, [])]  # a sure reading isn't read again
    assert engine.read_line(image, box) == ("Sure line", 0.95)
