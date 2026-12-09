from __future__ import annotations

import json
from io import StringIO

from rich.console import Console

from tweetnook.config import WebConfig, XDGPaths
from tweetnook.jobs.pipeline import PipelineReporter
from tweetnook.web.deps import server_state
from tweetnook.web.routes import activity


def _write_snapshot(path, *, pid: int, running: bool = True, title: str = "tweetnook sync"):
    path.write_text(
        json.dumps({"pid": pid, "running": running, "title": title, "steps": []}),
        encoding="utf-8",
    )


def test_stop_signals_the_running_worker(make_web_client) -> None:
    class Supervisor:
        active_run_id = "20261209T030002Z-6b1f491e81e1"

        @staticmethod
        def stop():
            return {"stopping": True, "run_id": Supervisor.active_run_id}

    server_state["job_supervisor"] = Supervisor()
    client = make_web_client(activity.router)

    response = client.post(f"/api/v1/runs/{Supervisor.active_run_id}/stop")

    assert response.status_code == 202
    assert response.json() == {"stopping": True, "run_id": Supervisor.active_run_id}


def test_stop_refuses_a_finished_or_unknown_run(paths, make_web_client) -> None:
    server_state["paths"] = paths
    with PipelineReporter(
        Console(file=StringIO()), "tweetnook sync", state_path=paths.activity_status_file
    ) as pipeline:
        run_id = pipeline.run_id
    client = make_web_client(activity.router)

    finished = client.post(f"/api/v1/runs/{run_id}/stop")
    assert finished.status_code == 409
    assert finished.json()["detail"]["code"] == "not_running"
    unknown = client.post("/api/v1/runs/20261209T030002Z-000000000000/stop")
    assert unknown.status_code == 404
    assert client.post("/api/v1/runs/not-a-run/stop").status_code == 404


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
    client = make_web_client(activity.router)

    listing = client.get("/api/v1/runs").json()["runs"]
    assert len(listing) == 1
    run_id = listing[0]["run_id"]
    assert listing[0]["origin"] == "cli"
    assert client.get(f"/api/v1/runs/{run_id}").json()["summary"] == "manual sync complete"
    assert "tweetnook sync: started" in client.get(f"/api/v1/runs/{run_id}/log").text
    assert client.get("/api/v1/runs/not-a-run/log").status_code == 404
    full = client.get(f"/api/v1/runs/{run_id}/log", params={"full": 1})
    assert full.status_code == 200
    assert "tweetnook sync: started" in full.text
    assert client.get("/api/v1/runs/not-a-run/log", params={"full": 1}).status_code == 404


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
    client = make_web_client(activity.router)
    run_id = client.get("/api/v1/runs").json()["runs"][0]["run_id"]
    run_dir = next(path for path in tmp_path.rglob(run_id) if path.is_dir())
    log = run_dir / "console.log"
    log.write_text("first\nsecond\npart", encoding="utf-8")

    first = client.get(f"/api/v1/runs/{run_id}/log", params={"offset": 0})
    assert first.text == "first\nsecond\n"
    offset = int(first.headers["X-Log-Offset"])
    assert offset == len("first\nsecond\n")

    with log.open("a", encoding="utf-8") as handle:
        handle.write("ial line\nthird\n")
    second = client.get(f"/api/v1/runs/{run_id}/log", params={"offset": offset})
    assert second.text == "partial line\nthird\n"
    assert int(second.headers["X-Log-Offset"]) == log.stat().st_size

    # A replaced, shorter log starts over instead of returning nothing.
    log.write_text("new\n", encoding="utf-8")
    restarted = client.get(f"/api/v1/runs/{run_id}/log", params={"offset": offset})
    assert restarted.text == "new\n"
    assert client.get(f"/api/v1/runs/{run_id}/log", params={"offset": -1}).status_code == 422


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
