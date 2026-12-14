"""An archive of posts for agent tagging tests, with real image files where a test needs
to look at media."""

from __future__ import annotations

import json
from collections.abc import Iterator

import pytest

from tweetnook.agent_tagging.passes import AgentTagging
from tweetnook.config import XDGPaths
from tweetnook.storage import ArchiveStore
from tweetnook.storage.ocr import OcrIndex, OcrLine, OcrPart, OcrReading, OcrTarget

# Monday 2023-11-20 00:00 UTC, so a test's weeks don't depend on the day it runs.
MONDAY = 1_700_438_400
DAY = 24 * 3600
WEEK = 7 * DAY


class Archive:
    def __init__(self, store: ArchiveStore, paths: XDGPaths):
        self.store = store
        self.paths = paths

    def post(
        self,
        tweet_id: str,
        *,
        ts: int | None = MONDAY,
        text: str | None = None,
        quotes: str | None = None,
        photos: int = 0,
        photo_size: tuple[int, int] = (900, 600),
        video: str | None = None,
        state: str = "done",
        saved: bool = True,
    ) -> str:
        """A post, saved as a bookmark unless ``saved`` is False (a post only quoted).

        ``video`` is "file" for a saved video file, "still" for only its poster.
        """
        rows = [
            self.store._record(
                row_key=f"tweet_object:{tweet_id}",
                record_type="tweet_object",
                tweet_id=tweet_id,
                text=f"post {tweet_id}" if text is None else text,
                author_username="ann",
                author_display_name="Ann",
                created_at_ts=ts,
                enrichment_state=state,
                raw_json=json.dumps({"legacy": {}}),
            )
        ]
        if saved:
            rows.append(
                self.store._record(
                    row_key=f"tweet:bookmark::{tweet_id}",
                    record_type="tweet",
                    tweet_id=tweet_id,
                    collection_type="bookmark",
                    created_at_ts=ts,
                    sort_index=tweet_id,
                    text=f"post {tweet_id}" if text is None else text,
                )
            )
        if quotes:
            rows.append(
                self.store._record(
                    row_key=f"tweet_relation:{tweet_id}:quote_of:{quotes}",
                    record_type="tweet_relation",
                    tweet_id=tweet_id,
                    relation_type="quote_of",
                    target_tweet_id=quotes,
                )
            )
        for number in range(1, photos + 1):
            rows.append(
                self.store._record(
                    row_key=f"media:{tweet_id}:p{number}",
                    record_type="media",
                    tweet_id=tweet_id,
                    media_key=f"p{number}",
                    media_type="photo",
                    position=str(number),
                    local_path=self.image(f"{tweet_id}-p{number}.png", number, photo_size),
                )
            )
        if video:
            rows.append(
                self.store._record(
                    row_key=f"media:{tweet_id}:v",
                    record_type="media",
                    tweet_id=tweet_id,
                    media_key="v",
                    media_type="video",
                    position=str(photos + 1),
                    duration_millis="4000",
                    local_path=self.video(f"{tweet_id}.mp4") if video == "file" else None,
                    thumbnail_local_path=self.image(f"{tweet_id}-poster.png", 9),
                )
            )
        self.store._merge_records(rows)
        return tweet_id

    def ocr(self, tweet_id: str, media_key: str, text: str) -> None:
        """Text OCR read from one of a post's media: "p1" its first photo, "v" its video."""
        part = OcrPart.FRAMES if media_key == "v" else OcrPart.IMAGE
        line = OcrLine(text, 0.99, ((0, 0), (90, 0), (90, 20), (0, 20)))
        with OcrIndex(self.paths.ocr_db_file) as index:
            index.save(
                OcrTarget(tweet_id, media_key, 1, part, "media/unused"),
                [OcrReading(900, 600, (line,), 0 if media_key == "v" else None)],
                reader="test",
            )

    def image(self, name: str, shade: int, size: tuple[int, int] = (900, 600)) -> str:
        from PIL import Image

        self.paths.media_dir.mkdir(parents=True, exist_ok=True)
        Image.new("RGB", size, (shade * 20 % 256, 80, 120)).save(self.paths.media_dir / name)
        return f"media/{name}"

    def video(self, name: str) -> str:
        """A two-second clip whose frames darken as it plays."""
        import cv2
        import numpy as np

        self.paths.media_dir.mkdir(parents=True, exist_ok=True)
        path = self.paths.media_dir / name
        writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), 10, (160, 120))
        for index in range(20):
            writer.write(np.full((120, 160, 3), 250 - index * 10, dtype=np.uint8))
        writer.release()
        return f"media/{name}"


@pytest.fixture
def store(paths) -> Iterator[ArchiveStore]:
    archive = ArchiveStore(paths.database_path, create=True)
    yield archive
    archive.close()


@pytest.fixture
def archive(store, paths) -> Archive:
    return Archive(store, paths)


@pytest.fixture
def tagging(store, paths) -> AgentTagging:
    return AgentTagging(store, paths)
