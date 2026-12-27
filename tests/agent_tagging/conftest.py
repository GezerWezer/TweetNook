"""An archive of posts for agent tagging tests, with real image files where a test needs
to look at media."""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import UTC, datetime

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tweetnook.agent_tagging.passes import AgentTagging
from tweetnook.config import XDGPaths
from tweetnook.storage import ArchiveStore
from tweetnook.storage.ocr import OcrLine, OcrPart, OcrReading, OcrTarget
from tweetnook.web.deps import get_store, server_state
from tweetnook.web.errors import install_error_handlers
from tweetnook.web.routes import agent_tagging, mcp, media, ocr, status, tags, tweets

# Monday 2023-11-20 00:00 UTC, so a test's weeks don't depend on the day it runs.
MONDAY = 1_700_438_400
DAY = 24 * 3600
WEEK = 7 * DAY
APP_PASSWORD = "tn_" + "a" * 40
READ_ONLY = "tn_" + "b" * 40
AGENT = {"Authorization": f"Bearer {APP_PASSWORD}"}
READER = {"Authorization": f"Bearer {READ_ONLY}"}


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
        link_card: bool = False,
        state: str = "done",
        saved: bool = True,
    ) -> str:
        """A post, saved as a bookmark unless ``saved`` is False (a post only quoted).

        ``video`` is "file" for a saved video file, "still" for only its poster. ``link_card``
        saves the picture of a link's preview card, under the media key "card".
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
                # X's own date text, as captured posts carry it.
                created_at=(
                    datetime.fromtimestamp(ts, UTC).strftime("%a %b %d %H:%M:%S +0000 %Y")
                    if ts
                    else None
                ),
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
        if link_card:
            rows.append(
                self.store._record(
                    row_key=f"media:{tweet_id}:card",
                    record_type="media",
                    tweet_id=tweet_id,
                    media_key="card",
                    media_type="photo",
                    source="link_card",
                    position="0",
                    local_path=self.image(f"{tweet_id}-card.png", 5),
                )
            )
        self.store._merge_records(rows)
        return tweet_id

    def ocr(self, tweet_id: str, media_key: str, text: str) -> None:
        """Text OCR read from one of a post's media: "p1" its first photo, "v" its video."""
        part = OcrPart.FRAMES if media_key == "v" else OcrPart.IMAGE
        line = OcrLine(text, 0.99, ((0, 0), (90, 0), (90, 20), (0, 20)))
        self.store.save_ocr(
            OcrTarget(tweet_id, media_key, 1, part, "media/unused"),
            [OcrReading(900, 600, (line,), 0 if media_key == "v" else None)],
            reader="test",
        )

    def image(self, name: str, shade: int, size: tuple[int, int] = (900, 600)) -> str:
        from PIL import Image

        self.paths.media_dir.mkdir(parents=True, exist_ok=True)
        Image.new("RGB", size, (shade * 20 % 256, 80, 120)).save(self.paths.media_dir / name)
        return f"media/{name}"

    def video(self, name: str, size: tuple[int, int] = (160, 120)) -> str:
        """A two-second clip whose frames darken as it plays."""
        import cv2
        import numpy as np

        self.paths.media_dir.mkdir(parents=True, exist_ok=True)
        path = self.paths.media_dir / name
        writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), 10, size)
        for index in range(20):
            writer.write(np.full((size[1], size[0], 3), 250 - index * 10, dtype=np.uint8))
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


@pytest.fixture
def client(store, paths) -> Iterator[TestClient]:
    """The agent tagging routes, the MCP endpoints and the public API their tools call. No
    credential is set: a test sends AGENT or READER, or sets the session cookie."""
    saved = dict(server_state)
    server_state.clear()
    server_state.update(paths=paths, password_hash="login")
    server_state.update(app_password=APP_PASSWORD, read_only_app_password=READ_ONLY)
    app = FastAPI()
    install_error_handlers(app)
    for router in (
        agent_tagging.router,
        agent_tagging.owner_router,
        tweets.router,
        tags.router,
        media.router,
        ocr.router,
        status.router,
        mcp.router,
    ):
        app.include_router(router)
    app.dependency_overrides[get_store] = lambda: store
    with TestClient(app) as test_client:
        yield test_client
    server_state.clear()
    server_state.update(saved)
