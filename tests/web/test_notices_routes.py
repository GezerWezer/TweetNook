from tweetnook.web.deps import server_state
from tweetnook.web.notices import NoticeStore
from tweetnook.web.routes import notices


def test_notice_routes_list_and_persist_dismissal(tmp_path, make_web_client) -> None:
    store = NoticeStore(tmp_path / "notices.json")
    store.add("one", "First", "First message", severity="info", action="setup")
    store.add("two", "Second", "Second message", severity="warning", action="schedule")
    server_state["notices"] = store
    client = make_web_client(notices.router)

    listing = client.get("/api/notices")
    assert listing.status_code == 200
    assert [item["id"] for item in listing.json()["notices"]] == ["two", "one"]
    assert listing.json()["version"] == 2

    # A write answers with the inbox after it, carrying the version of its own change.
    dismissed = client.post("/api/notices/dismiss", json={"ids": ["one"]})
    assert dismissed.status_code == 200
    assert dismissed.json()["version"] == 3
    assert [(item["id"], item["dismissed"]) for item in dismissed.json()["notices"]] == [
        ("two", False),
        ("one", True),
    ]
    assert client.get("/api/notices").json() == dismissed.json()
    # Every change moves the version the event stream sends; a no-op doesn't.
    for ids in (["one"], ["unknown"], []):
        again = client.post("/api/notices/dismiss", json={"ids": ids})
        assert again.json()["version"] == 3

    restarted = NoticeStore(tmp_path / "notices.json")
    states = {item["id"]: item["dismissed"] for item in restarted.list()}
    assert states == {"two": False, "one": True}


def test_repeats_of_a_problem_are_dismissed_as_one_change(tmp_path, make_web_client) -> None:
    store = NoticeStore(tmp_path / "notices.json")
    for notice_id in ("job-1", "job-2", "other", "job-3"):
        store.add(notice_id, "tweetnook sync", "X rejected the session.")
    server_state["notices"] = store
    client = make_web_client(notices.router)

    response = client.post("/api/notices/dismiss", json={"ids": ["job-3", "job-2", "job-1"]})
    # Four adds, then one change for all three, so open pages refetch once.
    assert response.json()["version"] == 5
    assert [(item["id"], item["dismissed"]) for item in response.json()["notices"]] == [
        ("job-3", True),
        ("other", False),
        ("job-2", True),
        ("job-1", True),
    ]


def test_notice_routes_dismiss_all_and_clear_history(tmp_path, make_web_client) -> None:
    store = NoticeStore(tmp_path / "notices.json")
    store.add("one", "First", "First message")
    store.add("two", "Second", "Second message", run_id="run-2")
    store.add("three", "Third", "Third message")
    store.dismiss("one")
    server_state["notices"] = store
    client = make_web_client(notices.router)

    def states(response):
        return [(item["id"], item["dismissed"]) for item in response.json()["notices"]]

    dismissed = client.post("/api/notices/dismiss-all")
    assert states(dismissed) == [("three", True), ("two", True), ("one", True)]
    assert dismissed.json()["version"] == 5
    assert client.post("/api/notices/dismiss-all").json()["version"] == 5
    store.add("four", "Fourth", "Still unread")

    cleared = client.delete("/api/notices/dismissed")
    assert states(cleared) == [("four", False)]
    assert cleared.json()["version"] == 7
    restarted = NoticeStore(tmp_path / "notices.json")
    assert [(item["id"], item["dismissed"]) for item in restarted.list()] == [("four", False)]


def test_notice_keeps_run_link_and_skips_redundant_writes(tmp_path) -> None:
    path = tmp_path / "notices.json"
    store = NoticeStore(path)
    store.add("job", "Sync failed", "Worker exited", run_id="run-1")
    store.add("plain", "Setup", "No run")
    items = {item["id"]: item for item in store.list()}
    assert items["job"]["run_id"] == "run-1"
    assert "run_id" not in items["plain"]

    assert store.dismiss("job") is True
    path.unlink()
    assert store.dismiss("job") is False
    assert store.dismiss("missing") is False
    assert not path.exists()


def test_notices_remain_readable_when_full_disk_prevents_persistence(tmp_path, monkeypatch):
    import errno

    from tweetnook.web.notices import NoticeStore

    def full(*args, **kwargs):
        raise OSError(errno.ENOSPC, "No space left on device")

    monkeypatch.setattr("tweetnook.web.notices.atomic_write_json", full)
    notices = NoticeStore(tmp_path / "notices.json")
    notices.add("disk-full", "Storage is full", "Free disk space, then resume.")
    assert notices.list()[0]["title"] == "Storage is full"
    assert notices.dismiss("disk-full") is True
    assert notices.list()[0]["dismissed"] is True
