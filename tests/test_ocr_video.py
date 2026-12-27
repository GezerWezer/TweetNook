"""Offline checks with generated pixels and a stand-in recogniser."""

from __future__ import annotations

import unittest
from pathlib import Path
from unittest.mock import patch

import cv2
import numpy as np

from tweetnook.enrichment import ocr_video as reader
from tweetnook.storage.ocr import OcrLine

BOX = ((15, 10), (115, 10), (115, 30), (15, 30))


def picture(shift: int = 0) -> np.ndarray:
    frame = np.zeros((60, 160, 3), np.uint8)
    frame[13:27, 20 + shift : 110 + shift : 4] = 220
    frame[13:26, 25 + shift : 38 + shift] = 200
    return frame


class FakeEngine:
    def __init__(self):
        self.crops = []

    def detect(self, frame):
        return [np.array(BOX, dtype=np.float32)] if frame.any() else []

    def read_crop(self, crop, _box):
        self.crops.append(crop)
        return OcrLine("All aboard", 0.995, BOX)


class TestVideoReader(unittest.TestCase):
    def test_reads_a_stable_caption_once_and_bounds_sample_history(self):
        model = FakeEngine()
        timeline = reader.Timeline(model)
        image = picture()
        for t in range(0, 6000, 100):
            timeline.step(t, t + 100, image)
        self.assertEqual(model.crops, [])
        self.assertEqual(len(timeline.live), 1)
        self.assertEqual(timeline.live[0].samples, 6)
        self.assertLessEqual(len(timeline.recent), 19)
        result = timeline.readings(160, 60, 5900, 6000)
        self.assertEqual(len(model.crops), 1)
        self.assertEqual(result[0].lines[0].span, (0, 6000))

    def test_motion_is_measured_from_the_anchor_and_aligned_before_averaging(self):
        model = FakeEngine()
        timeline = reader.Timeline(model)
        for t in [0, 100, 200]:
            timeline.step(t, t + 100, picture())
        for t in [300, 400, 500, 600]:
            timeline.step(t, t + 100, picture(14))
        track = timeline.live[0]
        self.assertEqual(track.offset, (14, 0))
        self.assertEqual(track.samples, 6)
        np.testing.assert_array_equal(track.candidate().image, picture()[10:30, 15:115])

    def test_local_change_ends_a_track_even_when_most_of_the_row_is_static(self):
        timeline = reader.Timeline(FakeEngine())
        original = picture()
        changed = original.copy()
        changed[10:20, 105:115] = 160
        for t in range(0, 1900, 100):
            timeline.step(t, t + 100, original if t < 900 else changed)
        self.assertEqual(len(timeline.finished), 1)
        self.assertEqual(timeline.finished[0][-1].span, (0, 900))
        self.assertEqual(len(timeline.live), 1)
        self.assertEqual(timeline.live[0].start, 900)

    def test_keeps_a_brief_line_only_when_the_model_is_sure_of_it(self):
        for score, kept in ((0.99, ["All aboard"]), (0.93, [])):
            with self.subTest(score=score):
                model = FakeEngine()
                timeline = reader.Timeline(model)
                with patch.object(
                    model, "read_crop", return_value=OcrLine("All aboard", score, BOX)
                ) as read:
                    for t in range(0, 1000, 100):
                        shown = t in {0, 100}
                        timeline.step(t, t + 100, picture() if shown else np.zeros_like(picture()))
                    rows = timeline.readings(160, 60, 900, 1000)
                self.assertEqual([line.text for row in rows for line in row.lines], kept)
                self.assertEqual(read.call_count, 1)

    def test_an_uncertain_line_is_kept_when_a_second_crop_agrees(self):
        cases = (
            ("River", 0.81, None),
            ("Mountain", 0.85, "Mountain"),
            ("Mountains", 0.75, "Mountain"),
        )
        for other, score, expected in cases:
            with self.subTest(other=other):
                model = FakeEngine()
                timeline = reader.Timeline(model)
                for t in range(0, 1000, 100):
                    timeline.step(t, t + 100, picture())
                readings = [OcrLine("Mountain", 0.79, BOX), OcrLine(other, score, BOX)]
                with patch.object(model, "read_crop", side_effect=readings) as read:
                    result = timeline.resolve(timeline.live[0])
                self.assertEqual(result and result[1].text, expected)
                self.assertEqual(read.call_count, 2)

    def test_looks_when_a_subtitle_appears_over_a_still_picture(self):
        scene = np.full((360, 640, 3), 90, np.uint8)
        subtitle = scene.copy()
        cv2.putText(subtitle, "All aboard", (200, 330), 0, 1.4, (255, 255, 255), 4)
        box = np.array([(195, 295), (445, 295), (445, 340), (195, 340)], np.float32)
        model = FakeEngine()
        timeline = reader.Timeline(model)
        # Up only between two regular looks, and too small to change the frame's average.
        with patch.object(
            model, "detect", side_effect=lambda f: [box] if f[295:340].max() > 200 else []
        ):
            for t in range(0, 1500, 100):
                timeline.step(t, t + 100, subtitle if 400 <= t < 1000 else scene)
        rows = timeline.readings(640, 360, 1400, 1500)
        self.assertEqual([line.span for row in rows for line in row.lines], [(400, 1000)])

    def test_quick_captions_do_not_use_up_the_looks_a_long_video_needs(self):
        times = range(0, 12000, 100)

        def read(max_early: int) -> tuple[int, int, list[int]]:
            consumed = []
            model = FakeEngine()
            looks = []

            def detect(frame):
                looks.append(int(frame[0, 0, 0]) * 100)
                return [np.array(BOX, dtype=np.float32)]

            def frames(_path):
                for t in times:
                    consumed.append(t)
                    # The shot changes every 1.5 s, and a caption every 600 ms.
                    frame = np.full((360, 640, 3), 90 + 40 * (t // 1500 % 2), np.uint8)
                    text, y = (("All aboard", 330), ("Mind the gap", 60))[t // 600 % 2]
                    cv2.putText(frame, text, (200, y), 0, 1.4, (255, 255, 255), 4)
                    frame[0, 0] = t // 100  # tells the detector which frame this is
                    yield t, frame

            # Twelve seconds have at most eight looks at the regular pace of one every 1.5 s.
            with (
                patch.object(reader, "frames", frames),
                patch.object(reader, "MAX_SAMPLES", 9),
                patch.object(reader, "MAX_EARLY", max_early),
                patch.object(model, "detect", side_effect=detect),
            ):
                _, samples = reader.read_video(model, Path("captions.avi"))
            return consumed[-1], samples, looks

        for max_early in (0, 5):
            with self.subTest(max_early=max_early):
                end, samples, looks = read(max_early)
                self.assertEqual(end, times[-1])
                self.assertEqual(len(looks), samples)
                # The regular looks go on to the end, whatever the captions used up.
                self.assertGreaterEqual(looks[-1], 10500)
                self.assertGreater(samples, max_early)
                self.assertLessEqual(samples, 8 + max_early)
        # With room for them, the captions between regular looks are looked at too.
        end, samples, _ = read(1000)
        self.assertEqual(end, times[-1])
        self.assertGreater(samples, 16)

    def test_camera_motion_does_not_look_like_arriving_text(self):
        noise = np.random.default_rng(7).integers(0, 256, (360, 1600), np.uint8)
        noise = cv2.GaussianBlur(noise, (0, 0), 4)
        noise = cv2.normalize(noise, None, 0, 255, cv2.NORM_MINMAX)
        arrivals = reader.Arrivals()
        arrivals.add(noise[:, :640])
        arrivals.look()
        for step in range(1, 12):
            arrivals.add(noise[:, step * 40 : step * 40 + 640])
            self.assertFalse(arrivals.waiting())

    def test_constant_template_cannot_match_a_scene_cut(self):
        anchor = np.full((20, 100), 230, np.uint8)
        self.assertIsNone(reader._match(anchor, picture()[:, :, 0], (15, 10, 115, 30), (0, 0)))

    def test_one_frame_is_still_read(self):
        with patch.object(reader, "frames", return_value=iter([(0, picture())])):
            rows, samples = reader.read_video(FakeEngine(), Path("short.avi"))
        self.assertEqual(samples, 1)
        self.assertEqual(rows[0].lines[0].span, (0, 33))

    def test_a_line_on_a_held_frame_shows_until_the_next_one(self):
        blank = np.zeros_like(picture())
        # The line shows on two frames, the second held for 0.7 s.
        frames = [(0, picture()), (100, picture()), *((t, blank) for t in range(800, 1600, 40))]
        with patch.object(reader, "frames", return_value=iter(frames)):
            rows, _ = reader.read_video(FakeEngine(), Path("slides.mp4"))
        self.assertEqual([line.span for row in rows for line in row.lines], [(0, 800)])

    def test_only_clipped_boxes_lose_word_offsets(self):
        timeline = reader.Timeline(FakeEngine())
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
