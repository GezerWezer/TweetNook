"""The internal routes the tagging MCP calls: who may call which, and the images they
return."""

from __future__ import annotations

import hashlib
import io

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from tweetnook.web.deps import SESSION_COOKIE, create_session_token, get_store, server_state
from tweetnook.web.errors import install_error_handlers
from tweetnook.web.routes import agent_tagging as routes

APP_PASSWORD = "tn_" + "a" * 40
READ_ONLY = "tn_" + "b" * 40
AGENT = {"Authorization": f"Bearer {APP_PASSWORD}"}
READER = {"Authorization": f"Bearer {READ_ONLY}"}


@pytest.fixture
def client(store, paths):
    saved = dict(server_state)
    server_state.clear()
    server_state.update(paths=paths, password_hash="login")
    for field, password in (
        ("app_password_hash", APP_PASSWORD),
        ("read_only_app_password_hash", READ_ONLY),
    ):
        server_state[field] = "sha256$1$" + hashlib.sha256(password.encode()).hexdigest()
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(routes.router)
    app.include_router(routes.owner_router)
    app.dependency_overrides[get_store] = lambda: store
    with TestClient(app) as test_client:
        yield test_client
    server_state.clear()
    server_state.update(saved)


def _browser(client):
    client.cookies.set(SESSION_COOKIE, create_session_token("login"))
    return client


def _jpeg(response) -> Image.Image:
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "image/jpeg"
    return Image.open(io.BytesIO(response.content))


def test_an_agent_tags_a_batch_with_the_app_password(archive, client) -> None:
    archive.post("1")
    archive.post("2")

    batch = client.post(
        "/api/agent-tagging/batches", json={"pass": "tag", "count": 5}, headers=AGENT
    )
    assert [post["id"] for post in batch.json()["posts"]] == ["1", "2"]

    saved = client.post(
        "/api/agent-tagging/results",
        json={
            "pass": "tag",
            "client": "claude-code",
            "posts": [
                {
                    "post_id": "1",
                    "tags": [{"tag": "Cats", "why": "a cat"}],
                    "description": "A cat asleep on a warm laptop keyboard.",
                },
                {
                    "post_id": "2",
                    "tags": [],
                    "description": "A blank screenshot with nothing to tag at all.",
                },
            ],
        },
        headers=AGENT,
    ).json()

    assert saved["saved"] == 2 and saved["left"] == 0
    assert client.get("/api/agent-tagging/status", headers=AGENT).json()["tagged"] == 2


def test_a_read_only_app_password_reads_but_cannot_tag(archive, client) -> None:
    archive.post("1")

    assert client.get("/api/agent-tagging/status", headers=READER).status_code == 200
    response = client.post("/api/agent-tagging/batches", json={}, headers=READER)
    assert response.status_code == 403
    assert client.get("/api/agent-tagging/status").status_code == 401


def test_only_the_browser_session_applies_or_dismisses_a_plan(archive, client) -> None:
    archive.post("1")
    archive.store.save_tagging_result("1", tags=["Funny"], description="", tagger="agent")
    plan = client.post(
        "/api/agent-tagging/cleanup-plans",
        json={"client": "agent", "changes": [{"action": "drop", "tag": "Funny", "why": "mood"}]},
        headers=AGENT,
    )
    assert plan.status_code == 201
    plan_id = plan.json()["id"]

    refused = client.post(
        f"/api/agent-tagging/cleanup-plans/{plan_id}/apply", json={}, headers=AGENT
    )
    assert refused.status_code == 403
    assert archive.store.saved_tags(["1"])["1"]["tags"] == ["Funny"]

    applied = _browser(client).post(f"/api/agent-tagging/cleanup-plans/{plan_id}/apply", json={})
    assert applied.json() == {"outcome": ["1. dropped Funny"]}
    assert client.post(f"/api/agent-tagging/cleanup-plans/{plan_id}/dismiss").status_code == 409
    assert client.post("/api/agent-tagging/cleanup-plans/99/apply", json={}).status_code == 404


def test_a_proposal_with_nothing_valid_is_refused(archive, client) -> None:
    response = client.post(
        "/api/agent-tagging/cleanup-plans",
        json={"changes": [{"action": "drop", "tag": "Nope"}]},
        headers=AGENT,
    )

    assert response.status_code == 422
    assert "'Nope' is not an existing tag" in response.json()["detail"]["message"]


def test_photos_come_downscaled_and_many_as_a_numbered_sheet(archive, client) -> None:
    archive.post("1", photos=3)

    photo = _jpeg(client.get("/api/agent-tagging/posts/1/media/2/image?size=300", headers=AGENT))
    assert max(photo.size) == 300

    sheet = _jpeg(client.get("/api/agent-tagging/posts/1/sheet?numbers=1,2,3", headers=AGENT))
    # Three tiles of at most 384 pixels, two columns.
    assert sheet.size == (768, 512)

    missing = client.get("/api/agent-tagging/posts/1/media/9/image", headers=AGENT)
    assert missing.status_code == 404
    unknown = client.get("/api/agent-tagging/posts/404/media/1/image", headers=AGENT)
    assert unknown.status_code == 404


def test_a_video_comes_as_a_grid_of_frames_with_their_times(archive, client) -> None:
    archive.post("1", video="file")
    archive.post("2", video="still")

    response = client.get("/api/agent-tagging/posts/1/media/1/frames", headers=AGENT)
    grid = _jpeg(response)

    seconds = [float(at) for at in response.headers["x-frame-seconds"].split(",")]
    assert len(seconds) == 6 and seconds == sorted(seconds) and seconds[-1] < 2
    assert grid.size == (3 * 160, 2 * 120)
    # Frames darken as the clip plays, so the grid's first tile is brighter than its last.
    first = grid.crop((0, 20, 160, 120)).convert("L").getextrema()[1]
    last = grid.crop((320, 140, 480, 240)).convert("L").getextrema()[1]
    assert first > last + 50

    # Only the poster of the second video is saved: its still, but no frames.
    assert client.get("/api/agent-tagging/posts/2/media/1/frames", headers=AGENT).status_code == 404
    assert _jpeg(client.get("/api/agent-tagging/posts/2/media/1/image", headers=AGENT))


def test_a_media_path_outside_the_media_folder_is_not_served(archive, client, paths) -> None:
    archive.post("1", photos=1)
    secret = paths.data_dir / "secret.png"
    Image.new("RGB", (10, 10)).save(secret)
    with archive.store.transaction():
        archive.store.conn.execute(
            "UPDATE archive SET local_path = 'media/../secret.png' WHERE record_type = 'media'"
        )

    response = client.get("/api/agent-tagging/posts/1/media/1/image", headers=AGENT)

    assert response.status_code == 404
