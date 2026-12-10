from __future__ import annotations

import hashlib
from contextlib import closing
from pathlib import Path

from fastapi.testclient import TestClient

from tweetnook.config import XDGPaths
from tweetnook.storage.backend import ArchiveStore
from tweetnook.web import server
from tweetnook.web.deps import server_state
from tweetnook.web.media_preview import PREVIEW_MIN_BYTES, progressive_preview

APP_TOKEN = "tn_" + "k" * 40
SOI, EOI = b"\xff\xd8", b"\xff\xd9"


def _segment(marker: int, payload: bytes) -> bytes:
    return bytes([0xFF, marker]) + (len(payload) + 2).to_bytes(2, "big") + payload


def _frame(marker: int = 0xC2) -> bytes:
    # 8-bit, 16x16, three components with sampling and table bytes the parser never reads.
    return _segment(marker, bytes([8, 0, 16, 0, 16, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]))


def _scan(start: int, end: int, high: int, low: int, entropy: bytes, components=(1, 2, 3)) -> bytes:
    header = bytes([len(components)])
    header += b"".join(bytes([component, 0x00]) for component in components)
    return _segment(0xDA, header + bytes([start, end, high << 4 | low])) + entropy


TABLE = _segment(0xC4, bytes([0x00]) + bytes(16))
# Entropy data holding a stuffed FF and restart markers, which don't end a scan. A scan
# may also end with FF fill bytes before the next marker.
TRICKY = b"\x12\xff\x00\x34\xff\xd0\x56\xff\xd7\x78"
FILL = b"\xff\xff"


def _progressive(refinement_bytes: int = 64) -> tuple[bytes, bytes]:
    """A progressive JPEG and, built separately, the preview it should give."""
    kept = (
        SOI
        + _segment(0xE0, b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00")
        + _frame()
        + TABLE
        + _scan(0, 0, 0, 1, TRICKY + FILL)
        + _scan(1, 5, 0, 2, b"\x21" * 40, components=(1,))
        + TABLE
        + _scan(6, 63, 0, 2, b"\x22" * 40, components=(1,))
        + _scan(0, 0, 1, 0, b"\x23" * 8)
    )
    dropped = (
        TABLE
        + _scan(1, 63, 1, 0, b"\x24" * refinement_bytes, components=(2,))
        + _scan(1, 63, 1, 0, TRICKY + b"\x25" * refinement_bytes, components=(1,))
    )
    return kept + dropped + EOI, kept + EOI


def test_a_preview_leaves_out_the_trailing_ac_refinement_scans() -> None:
    data, expected = _progressive()

    assert progressive_preview(data) == expected


def test_files_without_trailing_refinements_have_no_preview() -> None:
    data, preview = _progressive()
    only_refinements = SOI + _frame() + _scan(1, 63, 1, 0, b"\x24" * 8, components=(1,)) + EOI

    assert progressive_preview(data.replace(_frame(), _frame(0xC0))) is None  # baseline
    assert progressive_preview(preview) is None  # ends with the DC refinement
    assert progressive_preview(only_refinements) is None
    assert progressive_preview(b"\x89PNG\r\n\x1a\n" + data[2:]) is None


def test_malformed_and_truncated_files_have_no_preview() -> None:
    data, _ = _progressive()
    sos = data.index(b"\xff\xda")

    for broken in (data[: sos + 3], data[: len(data) // 2], data[:-2], SOI + b"\x00" + data[2:]):
        assert progressive_preview(broken) is None


def test_media_serves_the_preview_only_when_asked_for_a_large_progressive_jpeg(
    tmp_path: Path,
) -> None:
    large, large_preview = _progressive(refinement_bytes=PREVIEW_MIN_BYTES)
    small, _ = _progressive()
    paths = XDGPaths(
        config_dir=tmp_path / "config", data_dir=tmp_path / "data", cache_dir=tmp_path / "cache"
    )
    paths.media_dir.mkdir(parents=True)
    files = {"large.jpg": large, "large.png": large, "small.jpg": small}
    for name, body in files.items():
        (paths.media_dir / name).write_bytes(body)

    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        store._merge_records(
            [
                {
                    "row_key": f"media:1:{name}",
                    "record_type": "media",
                    "tweet_id": "1",
                    "media_key": name,
                    "source": "tweet",
                    "media_type": "photo",
                    "position": position,
                    "local_path": f"media/{name}",
                    "thumbnail_local_path": f"media/{name}",
                }
                for position, name in enumerate(files)
            ]
        )
        server_state.update(
            {
                "paths": paths,
                "store": store,
                "password_hash": hashlib.sha256(b"secret").hexdigest(),
                "app_password": APP_TOKEN,
            }
        )
        # Without the lifespan, which would start Setup's gate.
        with closing(TestClient(server.app)) as client:
            unauthorized = client.get("/api/v1/tweets/1/media/large.jpg?preview=1")

            def get(path: str):
                response = client.get(
                    f"/api/v1/tweets/1/media/{path}",
                    headers={"Authorization": f"Bearer {APP_TOKEN}"},
                )
                assert response.status_code == 200
                return response

            preview = get("large.jpg?preview=1")
            whole = {
                "not asked for": (get("large.jpg"), large),
                "too small to be worth it": (get("small.jpg?preview=1"), small),
                "not a JPEG": (get("large.png?preview=1"), large),
                "a poster": (get("large.jpg/poster?preview=1"), large),
            }

    assert unauthorized.status_code == 401
    assert preview.content == large_preview
    assert preview.headers["content-type"] == "image/jpeg"
    assert preview.headers["cache-control"] == "private, max-age=2592000, immutable"
    assert {reason: response.content == body for reason, (response, body) in whole.items()} == {
        reason: True for reason in whole
    }
