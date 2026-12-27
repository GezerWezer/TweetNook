from __future__ import annotations

import email
import hashlib
import random
import time
from contextlib import closing
from pathlib import Path

from fastapi.testclient import TestClient

from tweetnook.config import XDGPaths
from tweetnook.storage.backend import ArchiveStore
from tweetnook.web import deps, server
from tweetnook.web.deps import SESSION_COOKIE, SESSION_RENEW_AGE, server_state

PASSWORD_HASH = hashlib.sha256(b"secret").hexdigest()
APP_TOKEN = "tn_" + "k" * 40
READER_TOKEN = "tn_" + "r" * 40


def _paths(tmp_path: Path) -> XDGPaths:
    paths = XDGPaths(
        config_dir=tmp_path / "config",
        data_dir=tmp_path / "data",
        cache_dir=tmp_path / "cache",
    )
    (paths.media_dir / "1").mkdir(parents=True)
    return paths


def _media(tweet_id: str, media_key: str, local_path: str | None, **fields) -> dict:
    return {
        "row_key": f"media:{tweet_id}:{media_key}",
        "record_type": "media",
        "tweet_id": tweet_id,
        "media_key": media_key,
        "source": "tweet",
        "media_type": "photo",
        "position": 0,
        "local_path": local_path,
        **fields,
    }


def _serve(paths: XDGPaths, store: ArchiveStore) -> None:
    server_state.update(
        {
            "paths": paths,
            "store": store,
            "password_hash": PASSWORD_HASH,
            "app_password": APP_TOKEN,
            "read_only_app_password": READER_TOKEN,
        }
    )


def test_media_is_looked_up_by_post_and_key_and_stays_in_the_media_folder(tmp_path: Path) -> None:
    paths = _paths(tmp_path)
    media = paths.media_dir / "1"
    (media / "3_1.jpg").write_bytes(b"photo")
    (media / "7_2.mp4").write_bytes(b"video")
    (media / "7_2_thumb.jpg").write_bytes(b"poster")
    (media / "card.jpg").write_bytes(b"card")
    (paths.data_dir / "outside.txt").write_text("secret")
    (media / "escape.jpg").symlink_to(paths.data_dir / "outside.txt")
    bearer = {"Authorization": f"Bearer {APP_TOKEN}"}

    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        store._merge_records(
            [
                _media("1", "3_1", "media/1/3_1.jpg"),
                _media(
                    "1",
                    "7_2",
                    "media/1/7_2.mp4",
                    media_type="video",
                    thumbnail_local_path="media/1/7_2_thumb.jpg",
                ),
                _media("1", "link-card:ab", "media/1/card.jpg", source="link_card"),
                _media("1", "3_3", "media/1/escape.jpg"),
                _media("1", "3_4", "media/../outside.txt"),
                _media("1", "3_5", None),
            ]
        )
        _serve(paths, store)
        # Without the lifespan, which would start Setup's gate.
        client = TestClient(server.app)
        with closing(client):
            unauthorized = client.get("/api/v1/tweets/1/media/3_1")
            with_password = client.get("/api/v1/tweets/1/media/3_1", auth=("tweetnook", "secret"))

            def get(path: str):
                return client.get(path, headers=bearer)

            photo = get("/api/v1/tweets/1/media/3_1")
            read_only = client.get(
                "/api/v1/tweets/1/media/3_1", headers={"Authorization": f"Bearer {READER_TOKEN}"}
            )
            video = get("/api/v1/tweets/1/media/7_2")
            poster = get("/api/v1/tweets/1/media/7_2/poster")
            card = get("/api/v1/tweets/1/media/link-card%3Aab")
            missing = {
                "a photo has no poster": get("/api/v1/tweets/1/media/3_1/poster"),
                "symlink out of the media folder": get("/api/v1/tweets/1/media/3_3"),
                "saved path out of the media folder": get("/api/v1/tweets/1/media/3_4"),
                "not downloaded yet": get("/api/v1/tweets/1/media/3_5"),
                "unknown key": get("/api/v1/tweets/1/media/3_9"),
                "another post's media": get("/api/v1/tweets/2/media/3_1"),
                # The storage layout is never an address.
                "file path": get("/media/1/3_1.jpg"),
            }

    assert unauthorized.status_code == 401
    assert with_password.status_code == 401  # Media is API: the web password isn't its login.
    assert photo.status_code == 200
    assert photo.content == b"photo"
    assert photo.headers["content-type"] == "image/jpeg"
    assert photo.headers["cache-control"] == "private, max-age=2592000, immutable"
    assert read_only.status_code == 200 and read_only.content == b"photo"
    assert video.content == b"video"
    assert video.headers["content-type"] == "video/mp4"
    assert poster.content == b"poster"
    assert card.content == b"card"
    assert {reason: response.status_code for reason, response in missing.items()} == {
        reason: 404 for reason in missing
    }
    assert missing["unknown key"].json() == {
        "detail": {"code": "not_found", "message": "Media file not found"}
    }


def test_media_accepts_session_cookies_and_streams_large_files(tmp_path: Path) -> None:
    paths = _paths(tmp_path)
    # About 3 MB: several file chunks, with no part like another.
    body = random.Random(1).randbytes(3_000_000)
    (paths.media_dir / "1" / "7_1.mp4").write_bytes(body)
    fresh = deps.create_session_token(PASSWORD_HASH)
    issued = int(time.time()) - SESSION_RENEW_AGE - 60
    aging = f"{issued}.{deps._session_signature(issued, PASSWORD_HASH)}"
    forged = f"{issued + 1}.{deps._session_signature(issued, PASSWORD_HASH)}"

    with closing(ArchiveStore(tmp_path / "archive.db", create=True)) as store:
        store._merge_records([_media("1", "7_1", "media/1/7_1.mp4", media_type="video")])
        _serve(paths, store)

        # Without the lifespan, as above.
        def get(token: str, **kwargs):
            client = TestClient(server.app, cookies={SESSION_COOKIE: token})
            try:
                return client.get("/api/v1/tweets/1/media/7_1", **kwargs)
            finally:
                client.close()

        whole = get(fresh)
        ranged = get(fresh, headers={"Range": "bytes=1048570-2097160"})
        renewed = get(aging, headers={"Range": "bytes=0-9"})
        refused = get(forged)
        outside = get(fresh, headers={"Range": f"bytes={len(body)}-"})
        malformed = get(fresh, headers={"Range": "invalid"})
        multiple = get(fresh, headers={"Range": "bytes=0-9,1048570-1048589"})

    assert whole.status_code == 200 and whole.content == body
    assert "set-cookie" not in whole.headers
    assert ranged.status_code == 206 and ranged.content == body[1048570:2097161]
    # An aging session takes the full check, which reissues the cookie.
    assert renewed.status_code == 206 and renewed.content == body[:10]
    assert SESSION_COOKIE in renewed.headers["set-cookie"]
    assert refused.status_code == 401
    # As the reference says: plain text, with the size in Content-Range.
    assert outside.status_code == 416
    assert outside.headers["content-range"] == f"bytes */{len(body)}"
    assert outside.headers["content-type"].startswith("text/plain")
    assert malformed.status_code == 400
    assert malformed.headers["content-type"].startswith("text/plain")
    assert multiple.status_code == 206
    head = f"Content-Type: {multiple.headers['content-type']}\r\n\r\n".encode()
    message = email.message_from_bytes(head + multiple.content)
    assert message.get_content_type() == "multipart/byteranges"
    assert [
        (part.get_content_type(), part["content-range"], part.get_payload(decode=True))
        for part in message.get_payload()
    ] == [
        ("video/mp4", f"bytes 0-9/{len(body)}", body[:10]),
        ("video/mp4", f"bytes 1048570-1048589/{len(body)}", body[1048570:1048590]),
    ]
