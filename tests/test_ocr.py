"""OCR's saved text, line rules and run, with a stand-in for the model and the file readers."""

from __future__ import annotations

import sqlite3
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace

import pytest
from typer.testing import CliRunner

from tests.conftest import patch_cli
from tweetnook import cli
from tweetnook.config import XDGPaths
from tweetnook.core.locking import ProcessLock
from tweetnook.enrichment import ocr as reader
from tweetnook.enrichment import ocr_models, ocr_video
from tweetnook.enrichment.ocr import (
    READER,
    keep_line,
    model_reader,
    pending_targets,
    read_picture,
    reading_order,
    run_ocr,
    word_extents,
)
from tweetnook.enrichment.ocr_models import OcrModel
from tweetnook.storage.backend import ArchiveStore
from tweetnook.storage.ocr import OcrLine, OcrPart, OcrReading, OcrTarget, merge_lines

runner = CliRunner()


def _box(x: int, y: int, w: int = 100, h: int = 20) -> tuple[tuple[int, int], ...]:
    return ((x, y), (x + w, y), (x + w, y + h), (x, y + h))


def _line(text: str, x: int = 0, y: int = 0, score: float = 0.9) -> OcrLine:
    return OcrLine(text, score, _box(x, y))


def _reading(*texts: str, time_ms: int | None = None) -> OcrReading:
    return OcrReading(640, 360, tuple(_line(t, 0, 30 * i) for i, t in enumerate(texts)), time_ms)


def _target(tweet_id: str, key: str, part: OcrPart, position: int = 0) -> OcrTarget:
    return OcrTarget(tweet_id, key, position, part, f"media/{tweet_id}/{key}-{part}")


# Line rules


@pytest.mark.parametrize(
    "text",
    [
        "When the code works on the first try",
        "POV: you said yes",
        "Meeting at 10:30 on Monday",  # numbers beside real words still make a phrase
        "日本語のテキスト",
    ],
)
def test_content_lines_are_kept(text: str) -> None:
    assert keep_line(text, 0.9)


@pytest.mark.parametrize(
    "text",
    [
        "12:45",  # a clock
        "1.2K",  # a counter
        "x2",  # too few letters
        "FPS 144",  # a frame-rate overlay
        "16.6 ms",
        "Ping: 32",
        "GPU 98%",
        "Share",  # platform buttons
        "Reply Repost",
        "Subscribe",
    ],
)
def test_noise_lines_are_dropped(text: str) -> None:
    assert not keep_line(text, 0.95)


def test_confidence_decides_short_lines_only() -> None:
    assert not keep_line("Hello world", 0.5)  # below the floor for any line
    assert not keep_line("Hello", 0.6)  # short and unsure
    assert keep_line("Hello", 0.75)
    assert keep_line("Hello world again", 0.6)


def test_ocr_threads_use_the_cpus_the_process_may_run_on(monkeypatch) -> None:
    import os

    monkeypatch.setattr(reader, "cgroup_cpu_limit", lambda: None)
    # A container given CPUs 1-3 of a 4-core host.
    monkeypatch.setattr(os, "sched_getaffinity", lambda pid: {1, 2, 3}, raising=False)
    monkeypatch.setattr(os, "cpu_count", lambda: 4)
    assert reader.ocr_threads() == 3
    monkeypatch.setattr(os, "sched_getaffinity", lambda pid: {0}, raising=False)
    assert reader.ocr_threads() == 1
    # Without an affinity mask the core count is all there is to go on.
    monkeypatch.delattr(os, "sched_getaffinity", raising=False)
    monkeypatch.setattr(os, "cpu_count", lambda: 8)
    assert reader.ocr_threads() == 8
    monkeypatch.setattr(os, "cpu_count", lambda: None)
    assert reader.ocr_threads() == 1
    # A Docker --cpus quota caps a host whose every core is visible.
    monkeypatch.setattr(os, "cpu_count", lambda: 4)
    monkeypatch.setattr(reader, "cgroup_cpu_limit", lambda: 2)
    assert reader.ocr_threads() == 2


def test_cgroup_cpu_limit_reads_v2_and_v1_quotas(tmp_path: Path) -> None:
    def cgroup(name: str, files: dict[str, str]) -> Path:
        root = tmp_path / name
        for rel, text in files.items():
            (root / rel).parent.mkdir(parents=True, exist_ok=True)
            (root / rel).write_text(text)
        return root

    assert reader.cgroup_cpu_limit(cgroup("v2", {"cpu.max": "200000 100000\n"})) == 2
    assert reader.cgroup_cpu_limit(cgroup("v2-part", {"cpu.max": "150000 100000\n"})) == 2
    assert reader.cgroup_cpu_limit(cgroup("v2-open", {"cpu.max": "max 100000\n"})) is None
    v1 = {"cpu/cpu.cfs_quota_us": "50000\n", "cpu/cpu.cfs_period_us": "100000\n"}
    assert reader.cgroup_cpu_limit(cgroup("v1", v1)) == 1
    v1_open = {"cpu/cpu.cfs_quota_us": "-1\n", "cpu/cpu.cfs_period_us": "100000\n"}
    assert reader.cgroup_cpu_limit(cgroup("v1-open", v1_open)) is None
    assert reader.cgroup_cpu_limit(tmp_path / "none") is None


def test_sessions_built_for_ocr_flush_denormals_and_do_not_spin() -> None:
    pytest.importorskip("rapidocr", reason="OCR needs its packages")
    from rapidocr.inference_engine.onnxruntime.main import OrtInferSession

    class Config(dict):
        enable_cpu_mem_arena = False

    with reader._session_options():
        options = OrtInferSession._init_sess_opts(Config(intra_op_num_threads=3))
    assert options.get_session_config_entry("session.set_denormal_as_zero") == "1"
    assert options.get_session_config_entry("session.intra_op.allow_spinning") == "0"
    # Other RapidOCR users in the process get its own settings back.
    plain = OrtInferSession._init_sess_opts(Config(intra_op_num_threads=3))
    with pytest.raises(RuntimeError):
        plain.get_session_config_entry("session.intra_op.allow_spinning")


def test_the_engine_loads_every_model_with_its_session_options(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    rapidocr = pytest.importorskip("rapidocr", reason="OCR needs its packages")
    from rapidocr.inference_engine.onnxruntime.main import OrtInferSession

    class Config(dict):
        enable_cpu_mem_arena = False

    loaded: list[tuple[str, str, str]] = []

    class Rapid:
        def __init__(self, params) -> None:
            self.files = {
                task: Path(params[f"{task}.model_path"]).name
                for task in ("Det", "Rec")
                if f"{task}.model_path" in params
            }

        def _load(self, task: str) -> SimpleNamespace:
            options = OrtInferSession._init_sess_opts(Config(intra_op_num_threads=3))
            entry = options.get_session_config_entry
            loaded.append(
                (
                    self.files[task],
                    entry("session.set_denormal_as_zero"),
                    entry("session.intra_op.allow_spinning"),
                )
            )
            return SimpleNamespace(rec_image_shape=[3, 48, 320], rec_batch_num=6)

        def _load_det_model(self) -> SimpleNamespace:
            return self._load("Det")

        def _load_rec_model(self) -> SimpleNamespace:
            return self._load("Rec")

    monkeypatch.setattr(rapidocr, "RapidOCR", Rapid)
    reader.RapidOcrEngine(tmp_path, ["korean"])

    assert loaded == [
        ("PP-OCRv6_det_tiny.onnx", "1", "0"),
        ("PP-OCRv6_rec_small.onnx", "1", "0"),
        ("korean_PP-OCRv5_rec_mobile.onnx", "1", "0"),
    ]


def test_lines_read_top_to_bottom_then_left_to_right() -> None:
    lines = [
        OcrLine("second row right", 0.9, _box(300, 52)),
        OcrLine("first row", 0.9, _box(10, 10)),
        OcrLine("second row left", 0.9, _box(10, 48)),
        OcrLine("third row", 0.9, _box(10, 100)),
    ]
    assert [line.text for line in reading_order(lines)] == [
        "first row",
        "second row left",
        "second row right",
        "third row",
    ]


class _Picture:
    size = (1280, 720)


def test_a_picture_reading_keeps_content_lines_in_order() -> None:
    def engine(_picture: object) -> list[OcrLine]:
        return [
            OcrLine("bottom caption here", 0.9, _box(0, 600)),
            OcrLine("12:45", 0.99, _box(0, 0)),
            OcrLine("Top caption text", 0.9, _box(0, 40)),
        ]

    reading = read_picture(engine, _Picture())

    assert (reading.width, reading.height, reading.time_ms) == (1280, 720, None)
    assert [line.text for line in reading.lines] == ["Top caption text", "bottom caption here"]


def _corners(x0: float, x1: float, y0: float = 0, y1: float = 20) -> list[tuple[float, float]]:
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


LINE_BOX = ((0, 0), (200, 0), (200, 20), (0, 20))


def test_word_extents_are_fractions_along_the_line_box() -> None:
    pieces = [("Hello", _corners(0, 60)), ("big", _corners(80, 110)), ("world", _corners(130, 200))]
    assert word_extents(LINE_BOX, "Hello big world", pieces) == (
        (0.0, 0.3),
        (0.4, 0.55),
        (0.65, 1.0),
    )


def test_word_extents_follow_a_slanted_line() -> None:
    # A line running down at 45 degrees, from the middle of its left edge at (-5, 5) to the
    # middle of its right at (95, 105).
    box = ((0, 0), (100, 100), (90, 110), (-10, 10))
    word = [(40.0, 40.0), (60.0, 60.0), (55.0, 65.0), (35.0, 45.0)]
    assert word_extents(box, "word", [("word", word)]) == ((0.4, 0.6),)


def test_word_extents_count_words_as_search_does() -> None:
    # Punctuation isn't part of a word, and words outside the box are clamped to it.
    pieces = [("Me,", _corners(-10, 40)), ("at", _corners(50, 70)), ("3am!", _corners(90, 150))]
    assert word_extents(LINE_BOX, "Me, at 3am!", pieces) == ((0.0, 0.2), (0.25, 0.35), (0.45, 0.75))
    # The recogniser places CJK text a character at a time; without spaces it is one word.
    pieces = [
        ("日", _corners(0, 20)),
        ("本", _corners(20, 40)),
        ("語", _corners(40, 60)),
        ("test", _corners(100, 180)),
    ]
    assert word_extents(LINE_BOX, "日本語 test", pieces) == ((0.0, 0.3), (0.5, 0.9))


def test_word_extents_give_up_on_pieces_that_do_not_fit_the_text() -> None:
    assert word_extents(LINE_BOX, "Hello world", [("Other", _corners(0, 50))]) is None
    assert word_extents(LINE_BOX, "Hello world", [("Hello", _corners(0, 50))]) is None
    flat = ((5, 5), (5, 5), (5, 5), (5, 5))
    assert word_extents(flat, "Hello", [("Hello", _corners(0, 5))]) is None


def test_merging_keeps_each_line_once_despite_misreads() -> None:
    lines = [
        "Nobody: absolutely nobody",
        "Me at 3am:",
        "Nobody: absolutely nobady",  # the same caption misread in a later frame
        "ME AT 3AM",  # the same line in other case and punctuation
        "A different line entirely",
        "",
        "Day one of learning piano",
        "Day two of learning piano",  # a different word is a different line
    ]
    assert merge_lines(lines) == [
        "Nobody: absolutely nobody",
        "Me at 3am:",
        "A different line entirely",
        "Day one of learning piano",
        "Day two of learning piano",
    ]


def test_merging_folds_lines_read_without_spaces_or_as_pieces_of_longer_ones() -> None:
    lines = [
        "cable around the",  # a piece read before the whole line
        "Wrap the cable around the base",
        "WRAPTHE CABLE around the base",  # the same letters with a space read apart
        "ap the cable",  # its first word cut off at the edge of the picture
        "bas",  # most of one of its words
        "ba",  # too little of a word to say which
        "Wrap the rope",  # another word is another line
        "今日は良い天気",
        "良い天気",  # a stretch of a line in a script written without spaces
    ]
    assert merge_lines(lines) == [
        "Wrap the cable around the base",
        "ba",
        "Wrap the rope",
        "今日は良い天気",
    ]


# The archive's media


def _seed(store: ArchiveStore) -> None:
    def tweet(tweet_id: str) -> dict:
        return store._record(
            row_key=f"tweet:bookmark::{tweet_id}",
            record_type="tweet",
            tweet_id=tweet_id,
            collection_type="bookmark",
            text="post",
            created_at_ts=int(tweet_id),
            sort_index=tweet_id,
        )

    def media(
        tweet_id: str, key: str, position: int, kind: str, path, poster=None, duration=None
    ) -> dict:
        return store._record(
            row_key=f"media:{tweet_id}:{key}",
            record_type="media",
            tweet_id=tweet_id,
            media_key=key,
            position=position,
            media_type=kind,
            local_path=path,
            thumbnail_local_path=poster,
            duration_millis=duration,
        )

    store._merge_records(
        [
            tweet("10"),
            tweet("20"),
            # 10 quotes 5, which is core though nobody saved it; 7 is only context.
            store._record(
                row_key="relation:10:quote_of:5",
                record_type="tweet_relation",
                tweet_id="10",
                relation_type="quote_of",
                target_tweet_id="5",
            ),
            media("10", "3_b", 1, "video", "media/10/b.mp4", "media/10/b_thumb.jpg", "61000"),
            media("10", "3_a", 0, "photo", "media/10/a.jpg"),
            media("20", "3_c", 0, "animated_gif", None, "media/20/c_thumb.jpg"),
            media("20", "3_d", 1, "photo", None),  # not downloaded
            media("5", "3_e", 0, "photo", "media/5/e.jpg"),
            media("7", "3_f", 0, "photo", "media/7/f.jpg"),
        ]
    )


def test_targets_are_core_posts_saved_files_newest_post_first(tmp_path: Path) -> None:
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        _seed(store)
        targets = store.ocr_targets()

    assert [(t.tweet_id, t.media_key, t.part, t.rel_path, t.duration_ms) for t in targets] == [
        ("20", "3_c", OcrPart.POSTER, "media/20/c_thumb.jpg", None),
        ("10", "3_a", OcrPart.IMAGE, "media/10/a.jpg", None),
        ("10", "3_b", OcrPart.POSTER, "media/10/b_thumb.jpg", None),
        ("10", "3_b", OcrPart.FRAMES, "media/10/b.mp4", 61000),
        ("5", "3_e", OcrPart.IMAGE, "media/5/e.jpg", None),
    ]


def test_post_languages_count_core_posts_with_a_saved_file(tmp_path: Path) -> None:
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        _seed(store)

        def post(tweet_id: str, lang: str | None) -> dict:
            return store._record(
                row_key=f"tweet_object:{tweet_id}",
                record_type="tweet_object",
                tweet_id=tweet_id,
                lang=lang,
            )

        store._merge_records(
            [
                post("10", "ja"),
                post("20", "KO"),  # its GIF's poster is saved, its photo isn't
                post("5", "ko"),  # quoted by 10, so core
                post("7", "en"),  # context only
                store._record(
                    row_key="tweet:bookmark::30",
                    record_type="tweet",
                    tweet_id="30",
                    collection_type="bookmark",
                    text="post",
                    created_at_ts=30,
                    sort_index="30",
                ),
                post("30", None),  # saved, but has no media
            ]
        )
        counts = store.ocr_post_languages()

    assert counts == {"ja": 1, "ko": 2}


# What is saved


def _indexed(store: ArchiveStore, query: str) -> list[str]:
    """The posts whose media text the full-text index matches."""
    return [
        row[0]
        for row in store.conn.execute(
            "SELECT tweet_id FROM ocr_text WHERE id IN "
            "(SELECT rowid FROM ocr_text_fts WHERE ocr_text_fts MATCH ?) ORDER BY tweet_id",
            (query,),
        )
    ]


def test_saving_a_part_replaces_its_readings_and_refreshes_the_post_text(tmp_path: Path) -> None:
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        frames = _target("1", "3_v", OcrPart.FRAMES, position=0)
        photo = _target("1", "3_p", OcrPart.IMAGE, position=1)
        store.save_ocr(
            frames,
            [_reading("Caption one", time_ms=0), _reading("Caption two", time_ms=2000)],
            reader="old",
        )
        store.save_ocr(photo, [_reading("Photo words here", "Caption one")], reader=READER)
        # Stills come first whatever their position, and a repeated line is kept once.
        assert store.ocr_post_text("1")["text"] == ("Photo words here\nCaption one\nCaption two")

        store.save_ocr(frames, [_reading("Replaced caption", time_ms=500)], reader=READER)
        post = store.ocr_post_text("1")
        assert post["text"] == "Photo words here\nCaption one\nReplaced caption"
        assert [(r["media_key"], r["part"], r["time_ms"]) for r in post["readings"]] == [
            ("3_v", "frames", 500),
            ("3_p", "image", None),
        ]
        assert post["readings"][0]["lines"] == [
            {
                "text": "Replaced caption",
                "score": 0.9,
                "box": [[0, 0], [100, 0], [100, 20], [0, 20]],
            }
        ]
        assert store.ocr_part_states() == {
            ("1", "3_v", "frames"): (READER, None),
            ("1", "3_p", "image"): (READER, None),
        }


def test_a_video_whose_frames_found_text_leaves_its_poster_out_of_the_post_text(
    tmp_path: Path,
) -> None:
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        store.save_ocr(
            _target("1", "3_v", OcrPart.POSTER), [_reading("Poster frame words")], reader=READER
        )
        store.save_ocr(
            _target("1", "3_v", OcrPart.FRAMES), [_reading("Caption one", time_ms=0)], reader=READER
        )
        # Another video's frames found nothing, so its poster is all the text it has.
        store.save_ocr(
            _target("1", "4_v", OcrPart.POSTER, 1), [_reading("Title card")], reader=READER
        )
        store.save_ocr(_target("1", "4_v", OcrPart.FRAMES, 1), [], reader=READER)
        post = store.ocr_post_text("1")

    assert post is not None and post["text"] == "Title card\nCaption one"
    # The poster's reading is still saved, for the Tags dialog and search highlights.
    assert ("3_v", "poster") in [(r["media_key"], r["part"]) for r in post["readings"]]


def test_a_failed_part_is_recorded_and_its_old_text_removed(tmp_path: Path) -> None:
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        photo = _target("1", "3_p", OcrPart.IMAGE)
        store.save_ocr(photo, [_reading("Some caption text")], reader=READER)
        assert _indexed(store, "caption") != []

        store.save_ocr(photo, [], reader=READER, error="OSError: gone")

        assert store.ocr_part_states()[("1", "3_p", "image")] == (READER, "OSError: gone")
        assert _indexed(store, "caption") == []
        post = store.ocr_post_text("1")
        assert post["text"] == "" and post["readings"] == []
        assert post["parts"][0]["error"] == "OSError: gone"


def test_an_archive_ocr_has_not_read_has_no_media_text(tmp_path: Path) -> None:
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        assert store.ocr_part_states() == {}
        assert store.ocr_post_text("1") is None
        assert store.ocr_post_texts(["1"]) == {}
        assert store.ocr_matching_lines(["1"], ["anything"]) == {}


def test_the_text_index_survives_a_rewrite_of_the_database(tmp_path: Path) -> None:
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        for tweet_id in ("1", "2", "3"):
            photo = _target(tweet_id, "3_p", OcrPart.IMAGE)
            store.save_ocr(photo, [_reading(f"Caption number{tweet_id}")], reader=READER)
        store.save_ocr(_target("1", "3_p", OcrPart.IMAGE), [], reader=READER)

        store.optimize()  # VACUUM can renumber a table's rows, which the index refers to

        assert _indexed(store, "number3") == ["3"]
        assert _indexed(store, "caption") == ["2", "3"]


def test_matching_lines_follow_the_index_tokenizer(tmp_path: Path) -> None:
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        store.save_ocr(
            _target("1", "3_p", OcrPart.IMAGE),
            [_reading("Le CAFÉ est fermé", "Gardening tips", "Unrelated line")],
            reader=READER,
        )
        store.save_ocr(
            _target("1", "3_v", OcrPart.FRAMES),
            [_reading("garden party", time_ms=0), _reading("the end", time_ms=4000)],
            reader=READER,
        )
        store.save_ocr(_target("2", "3_q", OcrPart.IMAGE), [_reading("cafe menu")], reader=READER)

        matches = store.ocr_matching_lines(["1"], ["cafe", "garden*", '"the end"'])
        # A term matches whole words without `*`.
        assert store.ocr_matching_lines(["1"], ["gard"]) == {}
        assert _indexed(store, "cafe") == ["1", "2"]
    assert [(m["media_key"], m["time_ms"]) for m in matches["1"]] == [
        ("3_p", None),
        ("3_v", 0),
        ("3_v", 4000),
    ]
    assert [(line["text"], line["matched"]) for line in matches["1"][0]["lines"]] == [
        ("Le CAFÉ est fermé", [1]),
        ("Gardening tips", [0]),
    ]
    assert [line["matched"] for line in matches["1"][2]["lines"]] == [[0, 1]]  # the phrase
    assert "span" not in matches["1"][0]["lines"][0]  # a still's lines have no time on screen
    assert set(matches) == {"1"}  # only the posts asked about


def _saved_words(tmp_path: Path, line: OcrLine, term: str) -> list[list[float]]:
    """The places a search and the post's own text give a saved line's words."""
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        reading = OcrReading(640, 360, (line,))
        store.save_ocr(_target("1", "3_p", OcrPart.IMAGE), [reading], reader=READER)
        [match] = store.ocr_matching_lines(["1"], [term])["1"]
        text = store.ocr_post_text("1")
    assert text is not None
    [found], [read] = match["lines"], text["readings"][0]["lines"]
    assert found["words"] == read["words"]
    return found["words"]


def test_words_read_as_one_piece_are_told_apart_by_their_letters(tmp_path: Path) -> None:
    # The recogniser places "one-two" as a whole. Six letters at 1 and a hyphen at 0.55 fill
    # 0.2 to 0.855, a tenth of the line each.
    line = OcrLine(
        "so one-two go", 0.9, _box(0, 0), ((0, 0.1), (0.2, 0.855), (0.2, 0.855), (0.9, 1))
    )
    assert _saved_words(tmp_path, line, "two") == [
        [0, 0.1],
        pytest.approx([0.2, 0.5], abs=0.001),
        pytest.approx([0.555, 0.855], abs=0.001),
        [0.9, 1],
    ]


def test_marks_around_words_read_as_one_piece_take_up_room_too(tmp_path: Path) -> None:
    # Two marks at 0.55, one between the words and one before them, and four letters at 1.
    line = OcrLine("(no/on", 0.9, _box(0, 0), ((0, 1), (0, 1)))
    assert _saved_words(tmp_path, line, "no") == [
        pytest.approx([0.55 / 5.1, 2.55 / 5.1], abs=0.001),
        pytest.approx([3.1 / 5.1, 1], abs=0.001),
    ]


def test_a_line_that_reads_downwards_keeps_the_places_it_was_saved_with(tmp_path: Path) -> None:
    # Its words lie one under another, so the parts of its width would be wrong.
    line = OcrLine("low-noise", 0.9, _box(0, 0, 20, 100), ((0, 1), (0, 1)))
    assert _saved_words(tmp_path, line, "noise") == [[0, 1], [0, 1]]


def test_a_video_line_keeps_when_it_is_on_screen(tmp_path: Path) -> None:
    line = OcrLine("garden party", 0.9, _box(0, 0), span=(1250, 2400))
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        store.save_ocr(
            _target("1", "3_v", OcrPart.FRAMES),
            [OcrReading(640, 360, (line,), 1500)],
            reader=READER,
        )
        [match] = store.ocr_matching_lines(["1"], ["garden"])["1"]
        text = store.ocr_post_text("1")

    assert (match["time_ms"], match["lines"][0]["span"]) == (1500, [1250, 2400])
    assert text is not None and text["readings"][0]["lines"][0]["span"] == [1250, 2400]


# Choosing what to read


def test_pending_parts_put_stills_first_and_skip_what_the_reader_has_read(tmp_path: Path) -> None:
    targets = [
        _target("3", "v", OcrPart.FRAMES),
        _target("3", "p", OcrPart.IMAGE),
        _target("2", "q", OcrPart.IMAGE),
        _target("1", "r", OcrPart.IMAGE),
        _target("1", "s", OcrPart.POSTER),
    ]
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        store.save_ocr(targets[2], [], reader=READER)  # done
        store.save_ocr(targets[3], [], reader="older-reader/0")  # read by an older reader
        store.save_ocr(targets[4], [], reader=READER, error="OSError: unreadable")
        # Read by the Accurate model: done, until a run asks for the model in use.
        store.save_ocr(targets[1], [], reader=model_reader(OcrModel("small")))

        def keys(**options) -> list[str]:
            return [
                t.media_key for t in pending_targets(targets, store.ocr_part_states(), **options)
            ]

        assert keys() == ["r", "v"]
        assert keys(retry_failed=True) == ["r", "s", "v"]
        assert keys(frames=False) == ["r"]
        assert keys(force=True) == ["p", "q", "r", "s", "v"]
        assert keys(new_model=True) == ["p", "r", "v"]
        # From the Accurate model's side, the Balanced model's reads are the other ones, the
        # poster it failed on included.
        accurate = model_reader(OcrModel("small"))
        assert keys(new_model=True, reader=accurate) == ["q", "r", "s", "v"]


def test_rules_that_changed_how_videos_are_read_reread_only_videos(tmp_path: Path) -> None:
    targets = [
        _target("1", "v", OcrPart.FRAMES),
        _target("1", "p", OcrPart.POSTER),
        _target("1", "i", OcrPart.IMAGE),
    ]
    model = READER.rpartition("/")[0]
    for number, before in enumerate((f"{model}/2", f"{model}/3", f"{model}/4")):
        with closing(ArchiveStore(tmp_path / f"archive{number}.db", create=True)) as store:
            for target in targets:
                store.save_ocr(target, [], reader=before)
            pending = pending_targets(targets, store.ocr_part_states())
            assert [t.media_key for t in pending] == ["v"]
            # Stills read by the earlier rules are the same model's, not another's.
            pending = pending_targets(targets, store.ocr_part_states(), new_model=True)
            assert [t.media_key for t in pending] == ["v"]


def test_a_run_saves_each_file_and_carries_on_past_one_it_cannot_read(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    opened: list[str] = []

    def read_image(_engine: object, path: Path) -> OcrReading:
        opened.append(path.name)
        if path.name == "broken.jpg":
            raise OSError("cannot identify image file")
        return _reading(f"Caption in {path.stem}")

    def read_video(_engine: object, path: Path) -> tuple[list[OcrReading], int]:
        opened.append(path.name)
        return [_reading("Clip caption", time_ms=2000)], 12

    monkeypatch.setattr(reader, "read_image", read_image)
    monkeypatch.setattr(ocr_video, "read_video", read_video)
    card = OcrTarget("1", "card_a", 0, OcrPart.IMAGE, "media/1/card.jpg")
    targets = [
        card,
        # The same link-card image recorded under a second key is read once.
        OcrTarget("1", "card_b", 1, OcrPart.IMAGE, "media/1/card.jpg"),
        OcrTarget("1", "broken", 2, OcrPart.IMAGE, "media/1/broken.jpg"),
        OcrTarget("1", "clip", 3, OcrPart.FRAMES, "media/1/clip.mp4"),
    ]
    reports: list[int] = []
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        result = run_ocr(
            targets, tmp_path, store, engine=None, progress=lambda r: reports.append(r.done)
        )
        parts = store.ocr_part_states()
        text = store.ocr_post_texts(["1"])

    assert opened == ["card.jpg", "broken.jpg", "clip.mp4"]
    assert (result.images, result.videos, result.frames, result.failed) == (2, 1, 12, 1)
    assert result.with_text == 3
    assert reports == [1, 2, 3, 4]
    assert parts[("1", "card_b", "image")] == (READER, None)
    assert parts[("1", "broken", "image")][1] == "OSError: cannot identify image file"
    assert text == {"1": "Caption in card\nClip caption"}


def _timed_run(monkeypatch: pytest.MonkeyPatch, seconds: float) -> list[float]:
    """Make each still take ``seconds`` on a clock the test owns, which is returned."""
    clock = [100.0]

    def read_image(_engine: object, path: Path) -> OcrReading:
        clock[0] += seconds
        return _reading(f"Caption in {path.name}")

    monkeypatch.setattr(reader, "time", SimpleNamespace(monotonic=lambda: clock[0]))
    monkeypatch.setattr(reader, "read_image", read_image)
    return clock


def _saved_parts(db_path: Path) -> list[str]:
    """The media keys another connection sees as read, so only what was committed."""
    with closing(ArchiveStore(db_path, create=False, read_only=True)) as other:
        return sorted(key for _tweet_id, key, _part in other.ocr_part_states())


def test_a_run_saves_what_it_read_every_half_minute_and_at_its_end(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _timed_run(monkeypatch, 12.0)
    db_path = tmp_path / "archive.db"
    targets = [_target("1", key, OcrPart.IMAGE) for key in "abcde"]
    saved: list[list[str]] = []
    with closing(ArchiveStore(db_path, create=True)) as store:
        run_ocr(
            targets,
            tmp_path,
            store,
            engine=None,
            progress=lambda _: saved.append(_saved_parts(db_path)),
        )

    # The third file ends 36 s in; the last two wait for the end.
    assert saved == [[], [], ["a", "b", "c"], ["a", "b", "c"], ["a", "b", "c"]]
    assert _saved_parts(db_path) == ["a", "b", "c", "d", "e"]


def test_a_stopped_run_keeps_what_it_read(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _timed_run(monkeypatch, 1.0)
    targets = [_target("1", key, OcrPart.IMAGE) for key in "abc"]

    def stop(result: reader.OcrRunResult) -> None:
        if result.done == 2:
            raise KeyboardInterrupt

    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        with pytest.raises(KeyboardInterrupt):
            run_ocr(targets, tmp_path, store, engine=None, progress=stop)

    assert _saved_parts(tmp_path / "archive.db") == ["a", "b"]


def test_a_run_reads_on_while_another_job_writes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _timed_run(monkeypatch, 31.0)  # so every file is due to be saved
    db_path = tmp_path / "archive.db"
    targets = [_target("1", key, OcrPart.IMAGE) for key in "abc"]
    saved: list[list[str]] = []
    with (
        closing(ArchiveStore(db_path, create=True)) as store,
        closing(sqlite3.connect(db_path, isolation_level=None)) as job,
    ):
        store.conn.execute("PRAGMA busy_timeout = 1")
        job.execute("BEGIN IMMEDIATE")

        def progress(result: reader.OcrRunResult) -> None:
            saved.append(_saved_parts(db_path))
            if result.done == 2:
                job.execute("COMMIT")

        result = run_ocr(targets, tmp_path, store, engine=None, progress=progress)

    assert saved == [[], [], ["a", "b", "c"]]
    assert (result.images, result.failed) == (3, 0)


def test_a_finished_run_waits_for_another_job_before_its_last_save(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _timed_run(monkeypatch, 1.0)
    db_path = tmp_path / "archive.db"
    first, second = (_target("1", key, OcrPart.IMAGE) for key in "ab")
    with (
        closing(ArchiveStore(db_path, create=True)) as store,
        closing(sqlite3.connect(db_path, isolation_level=None)) as job,
    ):
        store.conn.execute("PRAGMA busy_timeout = 1")
        begin = store.transaction
        attempts = [0]

        def transaction(**options: bool):
            attempts[0] += 1
            if attempts[0] == 5:
                job.execute("COMMIT")
            return begin(**options)

        monkeypatch.setattr(store, "transaction", transaction)
        job.execute("BEGIN IMMEDIATE")
        run_ocr([first], tmp_path, store, engine=None)
        assert _saved_parts(db_path) == ["a"]

        # One that never ends is an error once the wait is over, not a silent loss.
        monkeypatch.setattr(store, "transaction", begin)
        monkeypatch.setattr(reader, "FINAL_SAVE_WAIT_S", 0.0)
        job.execute("BEGIN IMMEDIATE")
        with pytest.raises(sqlite3.OperationalError, match="locked"):
            run_ocr([second], tmp_path, store, engine=None)


def test_a_run_times_stills_and_videos_apart(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = [100.0]

    def read_image(_engine: object, path: Path) -> OcrReading:
        clock[0] += 1.0
        if path.name == "broken.jpg":
            raise OSError("cannot identify image file")
        return _reading("Caption")

    def read_video(_engine: object, _path: Path) -> tuple[list[OcrReading], int]:
        clock[0] += 5.0
        return [], 3

    monkeypatch.setattr(reader, "time", SimpleNamespace(monotonic=lambda: clock[0]))
    monkeypatch.setattr(reader, "read_image", read_image)
    monkeypatch.setattr(ocr_video, "read_video", read_video)
    targets = [
        OcrTarget("1", "card_a", 0, OcrPart.IMAGE, "media/1/card.jpg"),
        OcrTarget("1", "card_b", 1, OcrPart.IMAGE, "media/1/card.jpg"),  # read once, so 0 s
        OcrTarget("1", "broken", 2, OcrPart.IMAGE, "media/1/broken.jpg"),
        OcrTarget("1", "clip", 3, OcrPart.FRAMES, "media/1/clip.mp4"),
    ]
    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        result = run_ocr(targets, tmp_path, store, engine=None)

    # A failed still's second counts with the stills.
    assert (result.still_seconds, result.video_seconds, result.seconds) == (2.0, 5.0, 7.0)


def _video(key: str, duration_ms: int | None) -> OcrTarget:
    return OcrTarget("1", key, 0, OcrPart.FRAMES, f"media/1/{key}.mp4", duration_ms)


def test_remaining_time_costs_a_video_by_the_samples_its_length_allows() -> None:
    stills = [_target("1", key, OcrPart.IMAGE) for key in "abc"]
    videos = [
        _video("nine_seconds", 9_000),  # a sample every 1.5 s: 6
        _video("odd_length", 3_001),  # a part-step counts: 3
        _video("long", 600_000),  # capped at 300
        _video("gif", None),  # X gives GIFs no length: 2
    ]
    remaining = reader.RemainingTime([*stills, *videos])

    assert remaining(reader.OcrRunResult()) is None  # nothing timed yet
    # Two stills in 1 s: 0.5 s each, and a sample is taken to cost the same until a video
    # is read. 1 still and 311 samples left.
    two_stills = reader.OcrRunResult(images=2, still_seconds=1.0)
    assert remaining(two_stills) == pytest.approx(0.5 + 311 * 0.5)
    # The first video's 6 samples took 12 s: 2 s a sample for the 305 left.
    first_video = reader.OcrRunResult(images=3, videos=1, still_seconds=1.5, video_seconds=12.0)
    assert remaining(first_video) == pytest.approx(305 * 2.0)
    # A failed video counts as done, like a read one.
    failed = reader.OcrRunResult(images=3, videos=3, failed=1, video_seconds=20.0)
    assert remaining(failed) == 0.0


def test_remaining_time_for_videos_alone_uses_their_samples() -> None:
    remaining = reader.RemainingTime([_video("a", 3_000), _video("b", 6_000)])
    # 2 samples in 3 s: the other video's 4 take 6 s.
    assert remaining(reader.OcrRunResult(videos=1, video_seconds=3.0)) == pytest.approx(6.0)


# The command


def _help(*command: str) -> str:
    result = runner.invoke(cli.app, [*command, "--help"])
    assert result.exit_code == 0, result.output
    return " ".join(result.stdout.replace("│", " ").split())


def test_ocr_help_documents_every_command_and_option() -> None:
    group = runner.invoke(cli.app, ["ocr", "--help"]).stdout.replace("│", " ")
    listed = {line.split()[0] for line in group.splitlines() if line.strip()}
    run = _help("ocr", "run")
    models = _help("ocr", "models")
    download = _help("ocr", "download")
    remove = _help("ocr", "remove")
    model = _help("ocr", "model")

    assert {"run", "models", "model", "download", "remove"} <= listed
    assert "detector sizes, the script packs, and which are downloaded" in models
    assert "--limit" in run and "images, posters and videos" in run
    assert "--no-frames" in run and "only while a clip plays" in run
    assert "--force" in run and "already read" in run
    assert "--retry-failed" in run and "couldn't be read before" in run
    assert "--new-languages" in run and "script pack now installed" in run
    assert "--new-model" in run and "different model read before" in run
    assert "PACKS" in download and "tweetnook ocr models" in download
    assert "PACKS" in remove and "What they read stays saved" in remove
    assert "--unused-models" in remove and "doesn't need" in remove
    assert "DETECTOR" in model and "tiny, small or medium" in model
    assert "ocr run --new-model" in model


def _ready(monkeypatch: pytest.MonkeyPatch, packs: list[str]) -> list[tuple]:
    """Treat every model as downloaded; record how the engine is built."""
    built: list[tuple] = []

    def engine(models_dir: Path, installed: list[str], model: OcrModel) -> object:
        built.append((models_dir, list(installed), model))
        return SimpleNamespace(reader=reader.reader_name(installed, model))

    monkeypatch.setattr(ocr_models, "downloaded", lambda _dir, key: key.startswith("model:"))
    monkeypatch.setattr(ocr_models, "installed_packs", lambda _dir: list(packs))
    monkeypatch.setattr(reader, "RapidOcrEngine", engine)
    return built


def test_ocr_run_reads_core_media_into_the_archive(
    tmp_path: Path, paths: XDGPaths, config, monkeypatch: pytest.MonkeyPatch
) -> None:
    with closing(ArchiveStore(paths.database_path, create=True)) as store:
        _seed(store)
    patch_cli(monkeypatch, "load_config", lambda: (config, paths))
    built = _ready(monkeypatch, [])
    monkeypatch.setattr(reader, "read_image", lambda _e, path: _reading("Saved words", path.stem))
    monkeypatch.setattr(ocr_video, "read_video", lambda _e, path: ([], 3))

    first = runner.invoke(cli.app, ["ocr", "run", "--limit", "2"])
    second = runner.invoke(cli.app, ["ocr", "run", "--no-frames"])
    third = runner.invoke(cli.app, ["ocr", "run"])

    assert first.exit_code == 0, first.output
    assert "ocr: 2 images, 0 videos" in first.output
    assert "ocr: 2 images, 0 videos" in second.output  # the other stills; the video waits
    assert "ocr: 0 images, 1 videos (3 frames)" in third.output
    assert built == [(paths.ocr_models_dir, [], OcrModel("tiny"))] * 3
    with closing(ArchiveStore(paths.database_path, create=False)) as store:
        assert _indexed(store, "saved") == ["10", "20", "5"]
    assert "nothing to read" in runner.invoke(cli.app, ["ocr", "run"]).output


def test_ocr_run_leaves_the_archive_lock_to_other_jobs(
    paths: XDGPaths, config, monkeypatch: pytest.MonkeyPatch
) -> None:
    with closing(ArchiveStore(paths.database_path, create=True)) as store:
        _seed(store)
    patch_cli(monkeypatch, "load_config", lambda: (config, paths))
    _ready(monkeypatch, [])
    monkeypatch.setattr(reader, "read_image", lambda _e, path: _reading("Saved words", path.stem))
    sync = ProcessLock(paths.lock_file)
    sync.acquire()
    try:
        result = runner.invoke(cli.app, ["ocr", "run", "--no-frames"])
    finally:
        sync.release()

    assert result.exit_code == 0, result.output
    with closing(ArchiveStore(paths.database_path, create=False)) as store:
        assert _indexed(store, "saved") == ["10", "20", "5"]


def test_ocr_run_rereads_for_new_languages_only_when_asked(
    tmp_path: Path, paths: XDGPaths, config, monkeypatch: pytest.MonkeyPatch
) -> None:
    with closing(ArchiveStore(paths.database_path, create=True)) as store:
        _seed(store)
    patch_cli(monkeypatch, "load_config", lambda: (config, paths))
    monkeypatch.setattr(reader, "read_image", lambda _e, path: _reading("Saved words", path.stem))
    monkeypatch.setattr(ocr_video, "read_video", lambda _e, path: ([], 3))
    _ready(monkeypatch, [])
    assert runner.invoke(cli.app, ["ocr", "run"]).exit_code == 0

    _ready(monkeypatch, ["korean"])
    unchanged = runner.invoke(cli.app, ["ocr", "run"])
    reread = runner.invoke(cli.app, ["ocr", "run", "--new-languages", "--no-frames"])

    assert "nothing to read" in unchanged.output
    assert "ocr: 4 images, 0 videos" in reread.output
    with closing(ArchiveStore(paths.database_path, create=False)) as store:
        readers = {key: state[0] for key, state in store.ocr_part_states().items()}
    assert readers == {
        ("10", "3_a", "image"): f"{READER}+korean",
        ("10", "3_b", "poster"): f"{READER}+korean",
        ("10", "3_b", "frames"): READER,
        ("20", "3_c", "poster"): f"{READER}+korean",
        ("5", "3_e", "image"): f"{READER}+korean",
    }


def test_ocr_run_reads_with_the_chosen_model_and_rereads_only_when_asked(
    tmp_path: Path, paths: XDGPaths, config, monkeypatch: pytest.MonkeyPatch
) -> None:
    with closing(ArchiveStore(paths.database_path, create=True)) as store:
        _seed(store)
    patch_cli(monkeypatch, "load_config", lambda: (config, paths))
    monkeypatch.setattr(reader, "read_image", lambda _e, path: _reading("Saved words", path.stem))
    monkeypatch.setattr(ocr_video, "read_video", lambda _e, path: ([], 3))
    built = _ready(monkeypatch, [])
    assert runner.invoke(cli.app, ["ocr", "run", "--no-frames"]).exit_code == 0

    config.ocr.detector = "small"
    unchanged = runner.invoke(cli.app, ["ocr", "run", "--no-frames"])
    reread = runner.invoke(cli.app, ["ocr", "run", "--new-model", "--no-frames"])

    assert "nothing to read" in unchanged.output
    assert "ocr: 4 images, 0 videos" in reread.output
    assert built[-1][2] == OcrModel("small")
    with closing(ArchiveStore(paths.database_path, create=False)) as store:
        readers = {key: state[0] for key, state in store.ocr_part_states().items()}
    assert readers == {
        key: model_reader(OcrModel("small"))
        for key in (
            ("10", "3_a", "image"),
            ("10", "3_b", "poster"),
            ("20", "3_c", "poster"),
            ("5", "3_e", "image"),
        )
    }


def test_ocr_model_downloads_a_detector_size_before_saving_it(
    paths: XDGPaths, config, monkeypatch: pytest.MonkeyPatch
) -> None:
    from tweetnook.config import load_config_at

    patch_cli(monkeypatch, "load_config", lambda: (config, paths))
    fetched: list[str] = []
    monkeypatch.setattr(ocr_models, "download_models", lambda _dir, key: fetched.append(key))

    shown = runner.invoke(cli.app, ["ocr", "model"])
    chosen = runner.invoke(cli.app, ["ocr", "model", "medium"])
    saved = load_config_at(paths)[0].ocr
    unknown = runner.invoke(cli.app, ["ocr", "model", "best"])

    assert "In use: PP-OCRv6 with the tiny detector" in shown.output
    assert chosen.exit_code == 0, chosen.output
    assert "now using PP-OCRv6 with the medium detector" in chosen.output
    assert saved.detector == "medium"
    assert fetched == ["model:medium-small"]
    assert unknown.exit_code == 1 and "tiny, small, medium" in unknown.output


def test_ocr_models_lists_a_size_only_where_using_it_downloads_something(
    paths: XDGPaths, config, monkeypatch: pytest.MonkeyPatch
) -> None:
    patch_cli(monkeypatch, "load_config", lambda: (config, paths))
    shipped = {
        "PP-OCRv6_det_tiny.onnx",
        "PP-OCRv6_det_small.onnx",
        "PP-OCRv6_rec_small.onnx",
    }
    monkeypatch.setattr(
        ocr_models, "_bundled", lambda name: Path(name) if name in shipped else None
    )
    paths.ocr_models_dir.mkdir(parents=True)
    for name in ("PP-OCRv6_det_tiny.onnx", "PP-OCRv6_rec_small.onnx"):
        (paths.ocr_models_dir / name).write_bytes(b"weights")

    result = runner.invoke(cli.app, ["ocr", "models"])

    assert result.exit_code == 0, result.output
    listed = " ".join(result.output.split())
    assert "tiny downloaded (in use). Fastest" in listed
    assert "small no download needed. Reads more" in listed
    assert "medium 62 MB download. Finds" in listed


def test_a_detector_that_fails_to_download_leaves_the_saved_one(
    paths: XDGPaths, monkeypatch: pytest.MonkeyPatch
) -> None:
    from tweetnook.config import load_config_at, update_config_values

    update_config_values(paths, {"ocr.detector": "small"})
    patch_cli(monkeypatch, "load_config", lambda: load_config_at(paths))

    def fail(_dir, _key):
        raise ocr_models.ModelDownloadError("Couldn't download medium.onnx: timed out")

    monkeypatch.setattr(ocr_models, "download_models", fail)

    result = runner.invoke(cli.app, ["ocr", "model", "medium"])

    assert result.exit_code == 2 and "Couldn't download medium.onnx" in result.output
    assert load_config_at(paths)[0].ocr.detector == "small"


def test_ocr_run_explains_what_is_missing(
    paths: XDGPaths, config, monkeypatch: pytest.MonkeyPatch
) -> None:
    patch_cli(monkeypatch, "load_config", lambda: (config, paths))
    monkeypatch.setattr(ocr_models, "downloaded", lambda _dir, _key: False)
    no_model = runner.invoke(cli.app, ["ocr", "run"])

    assert no_model.exit_code == 1 and "tweetnook ocr download" in no_model.output


def test_ocr_run_gives_its_step_an_estimate_that_counts_videos_by_length(
    tmp_path: Path, paths: XDGPaths, config, monkeypatch: pytest.MonkeyPatch
) -> None:
    from io import StringIO

    from rich.console import Console

    from tweetnook.enrichment.ocr_archive import read_archive
    from tweetnook.jobs.pipeline import PipelineReporter

    with closing(ArchiveStore(paths.database_path, create=True)) as store:
        _seed(store)
    _ready(monkeypatch, [])
    clock = [0.0]

    def read_image(_engine: object, path: Path) -> OcrReading:
        clock[0] += 1.0
        return _reading("Saved words")

    monkeypatch.setattr(reader, "time", SimpleNamespace(monotonic=lambda: clock[0]))
    monkeypatch.setattr(reader, "read_image", read_image)
    monkeypatch.setattr(ocr_video, "read_video", lambda _e, _path: ([], 3))
    estimates: list[float | None] = []
    update_step = PipelineReporter.update_step

    def record(self, key, **kwargs):
        estimates.append(kwargs.get("estimate"))
        update_step(self, key, **kwargs)

    monkeypatch.setattr(PipelineReporter, "update_step", record)
    console = Console(file=StringIO())
    with PipelineReporter(console, "tweetnook ocr run", interactive=False):
        read_archive(config=config, paths=paths, console=console)

    # Four stills at 1 s each, then the 61 s video: 41 samples, each taken to cost a still.
    assert estimates == [3 + 41, 2 + 41, 1 + 41, 41, 0]


def test_pipeline_outcomes_split_every_file_read_into_one_stat():
    from tweetnook.enrichment.ocr_archive import pipeline_outcomes

    # 200 images and 60 videos read, 217 of them with text, so 43 without; 3 more failed.
    # The job panel splits stats on " · ", and the three cover all 263 files.
    result = reader.OcrRunResult(images=200, videos=60, frames=900, with_text=217, failed=3)
    assert pipeline_outcomes(result) == "217 with text · 43 no text · 3 failed"
