"""The internal routes the tagging MCP calls: who may call which, and the images they
return."""

from __future__ import annotations

import io
import tomllib

from PIL import Image

from tests.agent_tagging.conftest import AGENT, READER
from tweetnook.mcp.rules import BATCH_RULES
from tweetnook.web.deps import SESSION_COOKIE, create_session_token


def _browser(client):
    client.cookies.set(SESSION_COOKIE, create_session_token("login"))
    return client


def _jpeg(response) -> Image.Image:
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "image/jpeg"
    return Image.open(io.BytesIO(response.content))


def _tile(sheet: Image.Image, corner: tuple[int, int]) -> tuple[int, int, int]:
    """The color in the middle of a sheet's 384x256 tile."""
    return sheet.convert("RGB").getpixel((corner[0] + 192, corner[1] + 128))


def _about(color: tuple[int, int, int], red: int) -> bool:
    """The fixture photo with this much red, give or take what JPEG loses."""
    return all(abs(got - want) <= 5 for got, want in zip(color, (red, 80, 120), strict=True))


def _label(sheet: Image.Image, corner: tuple[int, int]) -> tuple[bool, ...]:
    """Which pixels of a tile's label are lit: the shape of the number drawn there."""
    x, y = corner
    pixels = sheet.convert("L").crop((x, y, x + 14, y + 16)).tobytes()
    lit = tuple(value > 128 for value in pixels)
    assert any(lit), "the tile has no label"
    return lit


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


def test_progress_counts_tagged_posts_and_live_claims_without_writing(archive, client) -> None:
    url = "/api/agent-tagging/progress"
    none = {"kept": 0, "queued": 0}
    for tweet_id in ("1", "2", "3"):
        archive.post(tweet_id)
    assert client.get(url).status_code == 401
    assert client.get(url, headers=READER).json() == {"tagged": 0, "claimed": 0, "gemini": none}

    client.post("/api/agent-tagging/batches", json={"count": 3}, headers=AGENT)
    result = {"post_id": "1", "tags": [], "description": "A blank screenshot, nothing to tag."}
    saved = client.post(
        "/api/agent-tagging/results", json={"client": "codex", "posts": [result]}, headers=AGENT
    )
    assert saved.json()["saved"] == 1
    assert client.get(url, headers=READER).json() == {"tagged": 1, "claimed": 2, "gemini": none}

    conn = archive.store.conn
    conn.execute("UPDATE agent_claims SET claimed_at = claimed_at - 3600")
    before = conn.total_changes
    assert client.get(url, headers=READER).json() == {"tagged": 1, "claimed": 0, "gemini": none}
    assert conn.total_changes == before


def test_preferences_are_saved_in_the_config_and_cleared(archive, client, paths) -> None:
    url = "/api/agent-tagging/preferences"
    assert client.get(url, headers=AGENT).json() == {
        "instructions": None,
        "built_in_rules": BATCH_RULES,
    }
    assert client.get("/api/agent-tagging/status", headers=AGENT).json()["has_preferences"] is False

    saved = client.put(url, json={"instructions": '  Use F1.\nNo "quotes".  '}, headers=AGENT)
    assert saved.json() == {"instructions": 'Use F1.\nNo "quotes".'}
    config = tomllib.loads(paths.config_file.read_text())
    assert config["agent_tagging"] == {"instructions": 'Use F1.\nNo "quotes".'}
    assert client.get(url, headers=AGENT).json()["instructions"] == 'Use F1.\nNo "quotes".'
    assert client.get("/api/agent-tagging/status", headers=AGENT).json()["has_preferences"] is True

    # Blank text clears them, and leaves no empty section behind.
    assert _browser(client).put(url, json={"instructions": " \n "}).json() == {"instructions": None}
    assert "agent_tagging" not in tomllib.loads(paths.config_file.read_text())


def test_preferences_that_are_too_long_or_missing_are_refused(archive, client) -> None:
    url = "/api/agent-tagging/preferences"
    client.put(url, json={"instructions": "Keep me"}, headers=AGENT)

    for body in ({"instructions": "x" * 4001}, {}, {"instructions": 5}):
        assert client.put(url, json=body, headers=AGENT).status_code == 422
    assert client.put(url, json={"instructions": "x"}, headers=READER).status_code == 403
    assert client.get(url, headers=READER).json()["instructions"] == "Keep me"

    longest = client.put(url, json={"instructions": f" {'x' * 4000} "}, headers=AGENT)
    assert len(longest.json()["instructions"]) == 4000


def test_a_batch_can_be_asked_for_at_random(archive, client) -> None:
    archive.post("1")
    url = "/api/agent-tagging/batches"

    batch = client.post(url, json={"order": "random"}, headers=AGENT)
    assert [post["id"] for post in batch.json()["posts"]] == ["1"]
    assert client.post(url, json={"order": "oldest"}, headers=AGENT).status_code == 422


def test_an_agent_cleans_up_and_only_the_browser_session_undoes_it(archive, client) -> None:
    url = "/api/agent-tagging/cleanups"
    archive.post("1")
    archive.store.save_tagging_result("1", tags=["Funny", "Lol"], description="", tagger="agent")
    drops = [{"action": "drop", "tag": tag, "why": "mood"} for tag in ("Funny", "Lol", "Nope")]
    body = {"client": "claude-code", "changes": drops}

    assert client.post(url, json=body, headers=READER).status_code == 403
    done = client.post(url, json=body, headers=AGENT)
    assert done.status_code == 201
    assert done.json() == {
        "id": 1,
        "merge": 0,
        "rename": 0,
        "drop": 2,
        "problems": ["Change 3: 'Nope' is not an existing tag"],
        "next_pass": None,
    }
    assert archive.store.saved_tags(["1"]) == {}

    [listed] = client.get(url, headers=AGENT).json()["cleanups"]
    assert (listed["client"], listed["state"], listed["undoable"]) == (
        "claude-code",
        "applied",
        True,
    )
    assert [change["tag"] for change in listed["changes"]] == ["Funny", "Lol"]

    assert client.post(f"{url}/1/undo", json={}, headers=AGENT).status_code == 403
    assert archive.store.saved_tags(["1"]) == {}

    browser = _browser(client)
    one = browser.post(f"{url}/1/undo", json={"number": 2}).json()
    assert (one["state"], [change["undone"] for change in one["changes"]]) == (
        "applied",
        [False, True],
    )
    assert archive.store.saved_tags(["1"])["1"]["tags"] == ["Lol"]
    assert browser.post(f"{url}/1/undo", json={"number": 2}).status_code == 409
    assert browser.post(f"{url}/1/undo", json={"number": 3}).status_code == 404
    assert browser.post(f"{url}/1/undo", json={}).json()["state"] == "undone"
    assert archive.store.saved_tags(["1"])["1"]["tags"] == ["Funny", "Lol"]
    assert browser.post(f"{url}/1/undo", json={}).status_code == 409
    assert browser.post(f"{url}/99/undo", json={}).status_code == 404


def test_a_cleanup_with_nothing_valid_is_refused(archive, client) -> None:
    response = client.post(
        "/api/agent-tagging/cleanups",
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
    # The fixture paints photo N in red N * 20: each tile shows its own photo.
    for red, corner in ((20, (0, 0)), (40, (384, 0)), (60, (0, 256))):
        assert _about(_tile(sheet, corner), red)

    # A choice of photos comes in the order asked for, each still under its own number.
    chosen = _jpeg(client.get("/api/agent-tagging/posts/1/sheet?numbers=3,1", headers=AGENT))
    assert chosen.size == (768, 256)
    assert _about(_tile(chosen, (0, 0)), 60) and _about(_tile(chosen, (384, 0)), 20)
    labels = {
        "1": (_label(sheet, (0, 0)), _label(chosen, (384, 0))),
        "2": (_label(sheet, (384, 0)),),
        "3": (_label(sheet, (0, 256)), _label(chosen, (0, 0))),
    }
    assert labels["1"][0] == labels["1"][1] and labels["3"][0] == labels["3"][1]
    assert len({drawn[0] for drawn in labels.values()}) == 3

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

    # Explicit closer frames return a larger 3x3 grid when requested. The clip is larger than
    # either tile size, so the size asked for shows.
    archive.video("1.mp4", (800, 600))
    assert _jpeg(client.get("/api/agent-tagging/posts/1/media/1/frames", headers=AGENT)).size == (
        3 * 384,
        2 * 288,
    )
    closer = client.get("/api/agent-tagging/posts/1/media/1/frames?count=9&cell=512", headers=AGENT)
    closer_grid = _jpeg(closer)
    closer_seconds = [float(at) for at in closer.headers["x-frame-seconds"].split(",")]
    assert len(closer_seconds) == 9 and closer_seconds == sorted(closer_seconds)
    assert closer_grid.size == (3 * 512, 3 * 384)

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
