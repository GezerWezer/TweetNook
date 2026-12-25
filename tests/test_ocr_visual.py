"""Offline checks with generated pixels and a stand-in recogniser."""

from __future__ import annotations

import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

from tweetnook.enrichment import ocr_visual as reader
from tweetnook.storage.ocr import OcrLine

BOX = ((15, 10), (115, 10), (115, 30), (15, 30))


def picture(shift: int = 0) -> np.ndarray:
    frame = np.zeros((60, 160, 3), np.uint8)
    frame[13:27, 20 + shift : 110 + shift : 4] = 220
    frame[13:26, 25 + shift : 38 + shift] = 200
    return frame


class FakeReader(reader.VisualReader):
    def __init__(self):
        self.crops = []

    def detect(self, frame):
        return [np.array(BOX, dtype=np.float32)] if frame.any() else []

    def read(self, crop):
        self.crops.append(crop)
        return OcrLine("All aboard", 0.995, BOX)


class TestVisualReader(unittest.TestCase):
    def test_reads_a_stable_caption_once_and_bounds_sample_history(self):
        model = FakeReader()
        timeline = reader.Timeline(model)
        image = picture()
        for t in range(0, 6000, 100):
            timeline.step(t, image)
        self.assertEqual(model.crops, [])
        self.assertEqual(len(timeline.live), 1)
        self.assertEqual(timeline.live[0].samples, 6)
        self.assertLessEqual(len(timeline.recent), 19)
        result = timeline.readings(160, 60, 5900, 6000)
        self.assertEqual(len(model.crops), 1)
        self.assertEqual(result[0].lines[0].span, (0, 6000))

    def test_motion_is_measured_from_the_anchor_and_aligned_before_averaging(self):
        model = FakeReader()
        timeline = reader.Timeline(model)
        for t in [0, 100, 200]:
            timeline.step(t, picture())
        for t in [300, 400, 500, 600]:
            timeline.step(t, picture(14))
        track = timeline.live[0]
        self.assertEqual(track.offset, (14, 0))
        self.assertEqual(track.samples, 6)
        np.testing.assert_array_equal(track.candidate().image, picture()[10:30, 15:115])

    def test_local_change_ends_a_track_even_when_most_of_the_row_is_static(self):
        timeline = reader.Timeline(FakeReader())
        original = picture()
        changed = original.copy()
        changed[10:20, 105:115] = 160
        for t in range(0, 1900, 100):
            timeline.step(t, original if t < 900 else changed)
        self.assertEqual(len(timeline.finished), 1)
        self.assertEqual(timeline.finished[0][-1].span, (0, 880))
        self.assertEqual(len(timeline.live), 1)
        self.assertEqual(timeline.live[0].start, 900)

    def test_discards_a_flash_before_recognising_it(self):
        model = FakeReader()
        timeline = reader.Timeline(model)
        for t in range(0, 1000, 100):
            timeline.step(t, picture() if t in {0, 100} else np.zeros_like(picture()))
        self.assertEqual(timeline.readings(160, 60, 900, 1000), [])
        self.assertEqual(model.crops, [])

    def test_uncertain_reading_needs_confirmation(self):
        model = FakeReader()
        timeline = reader.Timeline(model)
        for t in range(0, 1000, 100):
            timeline.step(t, picture())
        with patch.object(
            model, "read", side_effect=[OcrLine("Mountain", 0.79, BOX), OcrLine("River", 0.81, BOX)]
        ) as read:
            self.assertIsNone(model.resolve(timeline.live[0]))
        self.assertEqual(read.call_count, 2)

    def test_constant_template_cannot_match_a_scene_cut(self):
        anchor = np.full((20, 100), 230, np.uint8)
        self.assertIsNone(reader._match(anchor, picture()[:, :, 0], (15, 10, 115, 30), (0, 0)))

    def test_one_frame_is_still_read(self):
        with patch.object(reader.ocr, "_frames", return_value=iter([(0, picture())])):
            rows, samples = reader.read_video(FakeReader(), Path("short.avi"))
        self.assertEqual(samples, 1)
        self.assertEqual(rows[0].lines[0].span, (0, 33))

    def test_a_line_on_a_held_frame_shows_until_the_next_one(self):
        blank = np.zeros_like(picture())
        # The line shows on two frames, the second held for 0.7 s.
        frames = [(0, picture()), (100, picture()), *((t, blank) for t in range(800, 1600, 40))]
        with patch.object(reader.ocr, "_frames", return_value=iter(frames)):
            rows, _ = reader.read_video(FakeReader(), Path("slides.mp4"))
        self.assertEqual([line.span for row in rows for line in row.lines], [(0, 800)])

    def test_only_clipped_boxes_lose_word_offsets(self):
        timeline = reader.Timeline(FakeReader())
        corners = ((-2, 38), (162, 38), (162, 62), (-2, 62))
        offsets = ((0.1, 0.8),)
        first = OcrLine("Mountain", 0.91, BOX, offsets, (0, 800))
        second = OcrLine("Valley", 0.98, corners, offsets, (0, 800))
        timeline.finished = [(100, 200, first), (100, 200, second)]
        rows = timeline.readings(160, 60, 700, 800)
        self.assertEqual(rows[0].lines[0], first)
        self.assertEqual(
            rows[0].lines[1],
            OcrLine("Valley", 0.98, ((0, 38), (159, 38), (159, 59), (0, 59)), None, (0, 800)),
        )
