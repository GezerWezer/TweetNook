"""OCR's image and video readers on real files, with a stand-in for the model."""

from __future__ import annotations

from pathlib import Path

import pytest

from tweetnook.enrichment.ocr import read_image, read_video, sample_frames
from tweetnook.storage.ocr import OcrLine

Image = pytest.importorskip("PIL.Image")
cv2 = pytest.importorskip("cv2")
np = pytest.importorskip("numpy")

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
