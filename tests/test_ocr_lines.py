"""Comparing lines read from a video's frames, and merging one video's lines."""

from __future__ import annotations

from tweetnook.enrichment.ocr_lines import merge_video_lines, relation, same_place
from tweetnook.storage.ocr import OcrLine


def _line(
    text: str, span: tuple[int, int], score: float = 0.9, x: int = 20, y: int = 300, w: int = 400
) -> OcrLine:
    return OcrLine(text, score, ((x, y), (x + w, y), (x + w, y + 30), (x, y + 30)), span=span)


def _merged(*lines: OcrLine) -> list[tuple[int, str, tuple[int, int] | None]]:
    return [(index, line.text, line.span) for index, line in merge_video_lines(lines)]


def test_a_place_is_one_rows_height_with_one_box_across_the_other() -> None:
    whole = (20, 300, 420, 330)
    assert same_place(whole, (150, 302, 260, 331))  # a piece of the line
    assert same_place(whole, (5, 298, 430, 329))  # the line again, boxed a little wider
    assert not same_place(whole, (20, 340, 420, 370))  # the row below
    assert not same_place(whole, (20, 300, 420, 360))  # text twice the height
    assert not same_place((20, 300, 120, 330), (400, 300, 500, 330))  # the same row, apart


def test_a_line_read_now_is_the_same_a_piece_the_whole_or_other_text() -> None:
    assert relation("Wrap the cab1e", "Wrap the cable") == "same"
    assert relation("the cable", "Wrap the cable around") == "piece"
    assert relation("Wrap the cable around", "the cable") == "whole"
    assert relation("Around the mountain base", "Wrap the cable") == "other"
    assert relation("", "Wrap the cable") == "other"


def test_a_line_read_twice_while_on_screen_is_saved_once_for_both_times() -> None:
    assert _merged(
        _line("Wrap the cable", (0, 1500), score=0.95),
        _line("Wrap the cab1e", (1400, 3000), score=0.8),  # a misread as it fades
        _line("the cable", (2000, 2600)),  # a piece, read mid-fade
        _line("Wrap the cable", (0, 3000), y=100),  # the same words in another place
    ) == [
        (0, "Wrap the cable", (0, 3000)),
        (3, "Wrap the cable", (0, 3000)),
    ]


def test_a_truncated_read_does_not_replace_the_whole_line_however_confident() -> None:
    assert _merged(
        _line("NOTI A MORON", (0, 2000), score=0.89),
        _line("TIAMORONI", (500, 2000), score=0.96),
    ) == [(0, "NOTI A MORON", (0, 2000))]


def test_reads_of_about_the_same_length_choose_the_one_the_others_agree_with() -> None:
    assert _merged(
        _line("Wrap thc cahle", (0, 1000), score=0.91),  # scored best, but alone
        _line("Wrap the cable", (500, 1500), score=0.9),
        _line("Wrap the cable", (1000, 2000), score=0.9),
    ) == [(0, "Wrap the cable", (0, 2000))]


def test_across_a_gap_only_a_repeat_or_text_growing_from_its_start_is_one_line() -> None:
    assert _merged(
        _line("Loading", (0, 800)),
        _line("Loading complete", (1500, 3000)),  # typed on
        _line("OK", (3500, 4000)),
        _line("OKAY THEN", (4500, 6000)),  # shares only a short start
        _line("Nice", (6500, 7000)),
        _line("Nice", (7500, 8000)),  # back after a blink
        _line("Nice", (9500, 10000)),  # too long after to be one showing
    ) == [
        (0, "Loading complete", (0, 3000)),
        (2, "OK", (3500, 4000)),
        (3, "OKAY THEN", (4500, 6000)),
        (4, "Nice", (6500, 8000)),
        (6, "Nice", (9500, 10000)),
    ]


def test_a_line_back_after_another_caption_at_its_place_is_a_new_showing() -> None:
    assert _merged(
        _line("Wrap the cable", (0, 1000)),
        _line("Around the mountain base", (1000, 1600)),
        _line("Wrap the cable", (1600, 3000)),
    ) == [
        (0, "Wrap the cable", (0, 1000)),
        (1, "Around the mountain base", (1000, 1600)),
        (2, "Wrap the cable", (1600, 3000)),
    ]


def test_lines_in_scripts_without_spaces_merge_by_their_characters() -> None:
    assert _merged(
        _line("今日は良い天気ですね", (0, 2000), score=0.9),
        _line("良い天気ですね", (300, 1800), score=0.97),  # a piece, however confident
        _line("今日は良い天気ですわ", (1500, 2500), score=0.8),  # a misread of one character
        _line("明日は雨が降ります", (2500, 4000)),  # the next caption
    ) == [
        (0, "今日は良い天気ですね", (0, 2500)),
        (3, "明日は雨が降ります", (2500, 4000)),
    ]
