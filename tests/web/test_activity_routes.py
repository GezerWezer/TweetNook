from __future__ import annotations

import json
import os
from io import StringIO

import pytest
from rich.console import Console

from tweetnook.config import WebConfig, XDGPaths
from tweetnook.jobs.activity_history import reserve_run, update_run_metadata
from tweetnook.jobs.pipeline import PipelineReporter
from tweetnook.web.deps import server_state
from tweetnook.web.routes import activity
from tweetnook.web.runs import run_model, run_summary, saved_run_model


def _write_snapshot(path, *, pid: int, running: bool = True, title: str = "tweetnook sync"):
    path.write_text(
        json.dumps({"pid": pid, "running": running, "title": title, "steps": []}),
        encoding="utf-8",
    )


def test_stop_signals_the_running_worker(paths, make_web_client) -> None:
    run_id = "20261209T030002Z-6b1f491e81e1"
    reserve_run(
        paths.data_dir,
        run_id=run_id,
        title="tweetnook sync",
        command=["tweetnook", "sync"],
        origin="web",
        started_at=1796785202,
    )
    # As the supervisor records a worker it launched; this process stands in for it.
    update_run_metadata(paths.data_dir, run_id, status="starting", pid=os.getpid())
    stops = []

    class Supervisor:
        active_run_id = run_id

        @staticmethod
        def stop(*, run_id):
            stops.append(run_id)

    server_state["paths"] = paths
    server_state["job_supervisor"] = Supervisor()
    client = make_web_client(activity.internal_router)

    response = client.post(f"/api/activity/runs/{run_id}/stop")

    assert response.status_code == 202
    assert stops == [run_id]
    # The run is still running until its worker saves its progress and exits.
    assert response.json() == {
        "run": {
            "run_id": run_id,
            "job": "sync",
            "command": "tweetnook sync",
            "origin": "web",
            "state": "running",
            "outcome": None,
            "started_at": "2026-12-09T03:00:02.000Z",
            "finished_at": None,
            "summary": "",
        }
    }


def test_stop_refuses_a_finished_or_unknown_run(paths, make_web_client) -> None:
    server_state["paths"] = paths
    with PipelineReporter(
        Console(file=StringIO()), "tweetnook sync", state_path=paths.activity_status_file
    ) as pipeline:
        run_id = pipeline.run_id
    client = make_web_client(activity.internal_router)

    finished = client.post(f"/api/activity/runs/{run_id}/stop")
    assert finished.status_code == 409
    assert finished.json()["detail"]["code"] == "not_running"
    unknown = client.post("/api/activity/runs/20261209T030002Z-000000000000/stop")
    assert unknown.status_code == 404
    assert client.post("/api/activity/runs/not-a-run/stop").status_code == 404


def test_activity_history_endpoints_return_manual_cli_logs(tmp_path, make_web_client) -> None:
    paths = XDGPaths(
        config_dir=tmp_path / "config", data_dir=tmp_path, cache_dir=tmp_path / "cache"
    )
    server_state["paths"] = paths
    with PipelineReporter(
        Console(file=StringIO()),
        "tweetnook sync",
        interactive=False,
        state_path=paths.activity_status_file,
    ) as pipeline:
        pipeline.final_note("manual sync complete")
    client = make_web_client([activity.router, activity.internal_router])

    listing = client.get("/api/v1/runs").json()
    assert len(listing["runs"]) == 1 and listing["next_cursor"] is None
    run_id = listing["runs"][0]["run_id"]
    assert listing["runs"][0]["origin"] == "cli"
    assert listing["runs"][0]["state"] == "succeeded"
    detail = client.get(f"/api/v1/runs/{run_id}").json()
    assert detail["summary"] == "manual sync complete"
    assert (detail["job"], detail["state"], detail["progress"]["active_step"]) == (
        "sync",
        "succeeded",
        None,
    )
    assert "tweetnook sync: started" in client.get(f"/api/activity/runs/{run_id}/log").text
    assert client.get("/api/activity/runs/not-a-run/log").status_code == 404
    full = client.get(f"/api/activity/runs/{run_id}/log", params={"full": 1})
    assert full.status_code == 200
    assert "tweetnook sync: started" in full.text
    assert client.get("/api/activity/runs/not-a-run/log", params={"full": 1}).status_code == 404


def test_schedule_endpoints_persist_validated_settings(tmp_path, make_web_client) -> None:
    paths = XDGPaths(
        config_dir=tmp_path / "config", data_dir=tmp_path, cache_dir=tmp_path / "cache"
    )

    class Manager:
        reloaded = False

        def status(self):
            return {
                "configured": self.reloaded,
                "description": "Every 4 hours",
                "relative": "in 4 hours",
                "date": "today",
            }

        def reload(self, *, reset, config=None):
            assert reset is True
            assert config.schedule.time == "18:45"
            self.reloaded = True

    manager = Manager()
    server_state.update({"paths": paths, "schedule_manager": manager})
    client = make_web_client(activity.internal_router)

    response = client.put(
        "/api/activity/schedule",
        json={
            "enabled": True,
            "cadence": "daily",
            "time": "18:45",
            "randomize_time": False,
            "random_offset_min_hours": 0.5,
            "random_offset_max_hours": 2.5,
            "timezone": "UTC",
        },
    )

    assert response.status_code == 200
    assert response.json()["configured"] is True
    saved = paths.config_file.read_text(encoding="utf-8")
    assert "enabled = true" in saved
    assert 'time = "18:45"' in saved
    assert "randomize_time = false" in saved
    assert "random_offset_min_hours = 0.5" in saved
    assert "random_offset_max_hours = 2.5" in saved
    assert 'timezone = "UTC"' in saved
    assert (
        client.put(
            "/api/activity/schedule", json={"cadence": "hours", "every_hours": 0}
        ).status_code
        == 422
    )
    assert (
        client.put(
            "/api/activity/schedule",
            json={
                "randomize_time": True,
                "random_offset_min_hours": 2,
                "random_offset_max_hours": -1,
            },
        ).status_code
        == 422
    )


def _reserve(paths, name: str, minute: int, prefix: str) -> None:
    reserve_run(
        paths.data_dir,
        run_id=f"20261209T030000Z-{prefix}0000000000{name}",
        title="tweetnook sync" if int(name) % 2 == 0 else "tweetnook check",
        command=["tweetnook"],
        origin="schedule",
        started_at=1796785200 + 60 * minute,
    )


def test_runs_page_by_cursor_and_filter_by_job(paths, make_web_client) -> None:
    server_state["paths"] = paths
    # Alternating sync and check, oldest first. Runs 2 and 3 started at the same moment, and
    # the IDs order the rest differently from their start times.
    for name, minute, prefix in (("0", 0, "e"), ("1", 1, "a"), ("2", 2, "c"), ("3", 2, "d")):
        _reserve(paths, name, minute, prefix)
    _reserve(paths, "4", 4, "b")
    client = make_web_client(activity.router)

    first = client.get("/api/v1/runs", params={"limit": 2}).json()
    second = client.get("/api/v1/runs", params={"limit": 2, "cursor": first["next_cursor"]}).json()
    third = client.get("/api/v1/runs", params={"limit": 2, "cursor": second["next_cursor"]}).json()
    ids = [run["run_id"][-1] for page in (first, second, third) for run in page["runs"]]
    assert ids == ["4", "3", "2", "1", "0"]
    assert third["next_cursor"] is None
    assert first["runs"][0]["started_at"] == "2026-12-09T03:04:00.000Z"

    changed = client.get("/api/v1/runs", params={"job": "sync", "cursor": first["next_cursor"]})
    assert changed.status_code == 400
    assert changed.json()["detail"]["code"] == "invalid_cursor"
    syncs = client.get("/api/v1/runs", params={"job": "sync"}).json()["runs"]
    assert [run["run_id"][-1] for run in syncs] == ["4", "2", "0"]
    assert {run["job"] for run in syncs} == {"sync"}
    assert client.get("/api/v1/runs", params={"job": "nope"}).status_code == 404
    first = client.get("/api/v1/runs", params={"cursor": "", "limit": 1}).json()["runs"]
    assert first[0]["run_id"].endswith("4")
    assert client.get("/api/v1/runs", params={"limit": 0}).status_code == 422
    assert client.get("/api/v1/runs", params={"limit": 201}).status_code == 422
    bad = client.get("/api/v1/runs", params={"cursor": "not a cursor"})
    assert bad.status_code == 400
    assert bad.json()["detail"] == {"code": "invalid_cursor", "message": "Invalid cursor."}


def test_activity_run_log_offset_returns_only_new_complete_lines(tmp_path, make_web_client) -> None:
    paths = XDGPaths(
        config_dir=tmp_path / "config", data_dir=tmp_path, cache_dir=tmp_path / "cache"
    )
    server_state["paths"] = paths
    with PipelineReporter(
        Console(file=StringIO()),
        "tweetnook sync",
        interactive=False,
        state_path=paths.activity_status_file,
    ) as pipeline:
        pipeline.final_note("manual sync complete")
    client = make_web_client([activity.router, activity.internal_router])
    run_id = client.get("/api/v1/runs").json()["runs"][0]["run_id"]
    run_dir = next(path for path in tmp_path.rglob(run_id) if path.is_dir())
    log = run_dir / "console.log"
    log.write_text("first\nsecond\npart", encoding="utf-8")

    first = client.get(f"/api/activity/runs/{run_id}/log", params={"offset": 0})
    assert first.text == "first\nsecond\n"
    offset = int(first.headers["X-Log-Offset"])
    assert offset == len("first\nsecond\n")

    with log.open("a", encoding="utf-8") as handle:
        handle.write("ial line\nthird\n")
    second = client.get(f"/api/activity/runs/{run_id}/log", params={"offset": offset})
    assert second.text == "partial line\nthird\n"
    assert int(second.headers["X-Log-Offset"]) == log.stat().st_size

    # A replaced, shorter log starts over instead of returning nothing.
    log.write_text("new\n", encoding="utf-8")
    restarted = client.get(f"/api/activity/runs/{run_id}/log", params={"offset": offset})
    assert restarted.text == "new\n"
    assert client.get(f"/api/activity/runs/{run_id}/log", params={"offset": -1}).status_code == 422


def test_schedule_save_error_does_not_echo_submitted_values(
    paths: XDGPaths, make_web_client, monkeypatch
) -> None:
    class Manager:
        def status(self):
            return {}

    server_state.update({"paths": paths, "schedule_manager": Manager()})
    client = make_web_client(activity.internal_router)

    def invalid(*args, **kwargs):
        WebConfig.model_validate({"port": "secret-bearing-input"})

    monkeypatch.setattr(activity, "save_server_config", invalid)
    response = client.put("/api/activity/schedule", json={"enabled": False})
    assert response.status_code == 400
    assert "secret-bearing-input" not in response.json()["detail"]["message"]
    assert "port" in response.json()["detail"]["message"]


@pytest.mark.parametrize(
    ("outcome", "state"),
    [
        ("paused", "succeeded"),
        ("no_work", "succeeded"),
        ("succeeded", "succeeded"),
        ("failed", "failed"),
        ("partial", "failed"),
        ("stopped", "stopped"),
        (None, "interrupted"),
    ],
)
def test_run_result_survives_summary_and_detail(outcome, state):
    record = {"outcome": outcome}
    for model in (
        run_summary(record),
        run_model(record),
        saved_run_model({**record, "snapshot": {"outcome": "succeeded"}}),
    ):
        assert (model["state"], model["outcome"]) == (state, outcome)
    for status in ("running", "queued"):
        assert run_summary({**record, "status": status})["outcome"] is None
