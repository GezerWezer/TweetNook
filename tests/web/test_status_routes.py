from __future__ import annotations

import json
import os
import time
from io import StringIO
from types import SimpleNamespace

import pytest
from rich.console import Console

from tweetnook.config import XDGPaths
from tweetnook.jobs.pipeline import PipelineReporter
from tweetnook.storage.backend import ArchiveStore
from tweetnook.web import status as web_status
from tweetnook.web.deps import server_state
from tweetnook.web.routes import activity
from tweetnook.web.routes import status as status_routes


def _write_snapshot(path, *, pid: int, running: bool = True, title: str = "tweetnook sync"):
    path.write_text(
        json.dumps({"pid": pid, "running": running, "title": title, "steps": []}),
        encoding="utf-8",
    )


def test_status_returns_the_running_job(tmp_path, make_web_client, monkeypatch) -> None:
    status_file = tmp_path / "activity-status.json"
    _write_snapshot(status_file, pid=os.getpid(), title="tweetnook import enrich")
    server_state["paths"] = SimpleNamespace(activity_status_file=status_file, data_dir=tmp_path)
    monkeypatch.setattr(
        web_status,
        "latest_finished_snapshot",
        lambda *_args, **_kwargs: pytest.fail("active status must not scan finished-run history"),
    )
    client = make_web_client(status_routes.router)

    response = client.get("/api/v1/status")

    assert response.status_code == 200
    run = response.json()["run"]
    assert (run["job"], run["command"], run["state"]) == (
        "enrich",
        "tweetnook import enrich",
        "running",
    )
    assert response.json()["last_run"] is None


def test_finished_availability_check_is_the_last_run(tmp_path, make_web_client) -> None:
    status_file = tmp_path / "activity-status.json"
    server_state["paths"] = SimpleNamespace(activity_status_file=status_file, data_dir=tmp_path)
    client = make_web_client(status_routes.router)

    _write_snapshot(status_file, pid=os.getpid(), running=False, title="tweetnook check")
    status = client.get("/api/v1/status").json()

    assert status["run"] is None
    assert status["last_run"]["job"] == "check"


def test_status_ignores_finished_or_orphaned_snapshots(tmp_path, make_web_client) -> None:
    status_file = tmp_path / "activity-status.json"
    server_state["paths"] = SimpleNamespace(activity_status_file=status_file, data_dir=tmp_path)
    client = make_web_client(status_routes.router)

    _write_snapshot(status_file, pid=os.getpid(), running=False)
    finished = client.get("/api/v1/status").json()
    assert finished["run"] is None
    # It finished without recording a result.
    assert finished["last_run"]["state"] == "interrupted"
    assert finished["schedule"] == {"enabled": False, "next_run_at": None}
    assert finished["archive"] == {
        "state": "none",
        "last_synced_at": None,
        "pending_enrichment": None,
        "empty_filters": None,
    }
    assert finished["queue"] == []

    _write_snapshot(status_file, pid=2**31 - 1)
    orphaned = client.get("/api/v1/status").json()
    assert orphaned["run"] is None
    assert orphaned["last_run"]["state"] == "interrupted"


def test_reloaded_status_restores_failed_automatic_import_enrichment_pipeline(
    tmp_path, make_web_client
):
    paths = XDGPaths(
        config_dir=tmp_path / "config", data_dir=tmp_path, cache_dir=tmp_path / "cache"
    )
    server_state["paths"] = paths
    with PipelineReporter(
        Console(file=StringIO()),
        "tweetnook import enrich",
        interactive=False,
        state_path=paths.activity_status_file,
    ) as pipeline:
        pipeline.add_step("media", "Media", total=4, unit="files")
        pipeline.start_step("media", activity="Downloading")
        pipeline.fail_step("media", "Storage is full. Free or add disk space, then resume.")
    # The final run, rather than the ephemeral shared status file, is authoritative.
    paths.activity_status_file.unlink()
    client = make_web_client([activity.router, status_routes.router])
    status = client.get("/api/v1/status").json()
    assert status["run"] is None
    assert status["last_run"]["command"] == "tweetnook import enrich"
    assert status["last_run"]["state"] == "failed"
    assert status["last_run"]["progress"]["steps"][0]["state"] == "failed"
    history = client.get("/api/v1/runs").json()["runs"]
    assert history[0]["state"] == "failed"


def test_newer_orphaned_run_cannot_be_hidden_by_an_older_success(tmp_path, make_web_client):
    paths = XDGPaths(
        config_dir=tmp_path / "config", data_dir=tmp_path, cache_dir=tmp_path / "cache"
    )
    server_state["paths"] = paths
    with PipelineReporter(
        Console(file=StringIO()),
        "tweetnook sync",
        interactive=False,
        state_path=paths.activity_status_file,
    ):
        pass
    paths.activity_status_file.write_text(
        json.dumps(
            {
                "run_id": "later-unrecorded-run",
                "title": "tweetnook import enrich",
                "pid": 2**31 - 1,
                "running": True,
                "started_at": 2**40,
                "steps": [],
            }
        )
    )
    status = make_web_client(status_routes.router).get("/api/v1/status").json()
    assert status["run"] is None
    assert status["last_run"]["run_id"] == "later-unrecorded-run"
    assert status["last_run"]["state"] == "interrupted"


class _Store:
    def __init__(self):
        self.queries = 0

    def latest_sync_at(self):
        self.queries += 1
        return "2026-12-03T18:49:49.881046+00:00"

    def count_incomplete_initial_enrichment(self):
        return 12


def test_archive_counts_are_queried_again_only_when_a_job_starts_or_ends(
    tmp_path, make_web_client, monkeypatch
) -> None:
    # A running job's counts are also refreshed on a timer; keep it from firing mid-test.
    monkeypatch.setattr(web_status, "_FACTS_REFRESH_SECONDS", 10**9)
    status_file = tmp_path / "activity-status.json"
    server_state["paths"] = SimpleNamespace(activity_status_file=status_file, data_dir=tmp_path)
    store = server_state["store"] = _Store()
    # Read from the archive itself, which this stand-in has none of.
    monkeypatch.setattr(web_status, "empty_filters", lambda store: ["tag:"])
    client = make_web_client(status_routes.router)

    archive = client.get("/api/v1/status").json()["archive"]
    assert archive == {
        "state": "ready",
        "last_synced_at": "2026-12-03T18:49:49Z",
        "pending_enrichment": 12,
        "empty_filters": ["tag:"],
    }
    client.get("/api/v1/status")
    assert store.queries == 1
    running = {"pid": os.getpid(), "running": True, "run_id": "a", "title": "tweetnook sync"}
    status_file.write_text(json.dumps(running))
    client.get("/api/v1/status")
    assert store.queries == 2
    client.get("/api/v1/status")
    assert store.queries == 2
    status_file.write_text(json.dumps({**running, "running": False}))
    assert client.get("/api/v1/status").json()["last_run"]["run_id"] == "a"
    assert store.queries == 3


def test_status_lists_the_queue_and_the_schedule_as_data(tmp_path, make_web_client) -> None:
    server_state["paths"] = SimpleNamespace(
        activity_status_file=tmp_path / "activity-status.json", data_dir=tmp_path
    )
    server_state["job_supervisor"] = SimpleNamespace(
        active=False,
        active_run_id=None,
        last_result=None,
        queue=[
            {
                "run_id": "queued-media",
                "kind": "media",
                "origin": "schedule",
                "title": "x",
                "queued_at": 1765249200.0,
            }
        ],
    )
    server_state["schedule_manager"] = SimpleNamespace(
        status=lambda: {"enabled": True, "next_run_at": 1765260000, "relative": "in 3 hours"}
    )

    status = make_web_client(status_routes.router).get("/api/v1/status").json()

    assert status["queue"] == [
        {
            "job": "media",
            "run_id": "queued-media",
            "origin": "schedule",
            "position": 1,
            "queued_at": "2025-12-09T03:00:00Z",
            "retry_at": None,
            "removable": True,
        }
    ]
    assert status["schedule"] == {"enabled": True, "next_run_at": "2025-12-09T06:00:00Z"}


@pytest.mark.parametrize(
    ("upgrade_error", "init_run", "active_run", "expected"),
    [
        (None, None, None, "none"),
        (None, "init", "init", "initializing"),
        (None, "init", "other", "none"),
        ("Restart to retry the upgrade.", None, None, "error"),
    ],
)
def test_archive_state_before_the_archive_opens(
    tmp_path, make_web_client, upgrade_error, init_run, active_run, expected
) -> None:
    server_state["paths"] = SimpleNamespace(
        activity_status_file=tmp_path / "activity-status.json", data_dir=tmp_path
    )
    server_state["setup_coordinator"] = SimpleNamespace(
        archive_upgrade_error=upgrade_error,
        state=SimpleNamespace(archive_init_run_id=init_run),
    )
    server_state["job_supervisor"] = SimpleNamespace(
        active=False, active_run_id=active_run, last_result=None, queue=[]
    )

    status = make_web_client(status_routes.router).get("/api/v1/status").json()

    assert status["archive"]["state"] == expected
    assert status["archive"]["pending_enrichment"] is None


def test_a_settled_status_file_is_read_once(tmp_path, monkeypatch) -> None:
    status_file = tmp_path / "activity-status.json"
    server_state["paths"] = SimpleNamespace(activity_status_file=status_file, data_dir=tmp_path)
    status_file.write_text(json.dumps({"pid": os.getpid(), "running": True, "run_id": "a"}))
    then = time.time() - 5
    os.utime(status_file, (then, then))
    reads = []
    real = type(status_file).read_text

    def counting(path, *args, **kwargs):
        reads.append(path)
        return real(path, *args, **kwargs)

    monkeypatch.setattr(type(status_file), "read_text", counting)
    assert web_status.read_active_snapshot()["run_id"] == "a"
    assert web_status.read_active_snapshot()["run_id"] == "a"
    assert reads == [status_file]
    status_file.write_text(json.dumps({"pid": os.getpid(), "running": True, "run_id": "b"}))
    assert web_status.read_active_snapshot()["run_id"] == "b"


def test_status_counts_come_from_the_archive(tmp_path, make_web_client) -> None:
    store = ArchiveStore(tmp_path / "archive.db", create=True)
    store.conn.executemany(
        "INSERT INTO archive (record_type, enrichment_state) VALUES ('tweet_object', ?)",
        [("pending",), ("transient_failure",), ("done",)],
    )
    store.conn.execute(
        """
        INSERT INTO archive (record_type, collection_type, updated_at)
        VALUES ('sync_state', 'bookmark', '2026-08-10T14:30:00+00:00')
        """
    )
    store.conn.commit()
    server_state["store"] = store
    server_state["paths"] = SimpleNamespace(
        activity_status_file=tmp_path / "activity-status.json", data_dir=tmp_path
    )
    try:
        client = make_web_client(status_routes.router)
        archive = client.get("/api/v1/status").json()["archive"]
        # Tagging runs no job, so the next status must notice it by itself.
        store.set_post_tags("1", ["cats"])
        tagged = client.get("/api/v1/status").json()["archive"]
    finally:
        store.close()
    empty = archive.pop("empty_filters")
    assert "tag:" in empty and "in:media" in empty
    assert tagged["empty_filters"] == [name for name in empty if name != "tag:"]
    assert archive == {
        "state": "ready",
        "last_synced_at": "2026-08-10T14:30:00Z",
        "pending_enrichment": 2,
    }
