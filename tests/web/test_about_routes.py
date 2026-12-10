import platform
from importlib.metadata import PackageNotFoundError
from types import SimpleNamespace

from tweetnook.web.deps import server_state
from tweetnook.web.routes import about


def test_about_reports_installed_version_and_runtime(make_web_client, monkeypatch) -> None:
    monkeypatch.setattr(about, "version", lambda name: "9.8.7" if name == "tweetnook" else "")
    client = make_web_client(about.router)

    response = client.get("/api/v1/about")

    assert response.status_code == 200
    assert response.json() == {
        "version": "9.8.7",
        "python": platform.python_version(),
        "archiving_since": None,
    }


def test_about_reports_unknown_version_without_package_metadata(
    make_web_client, monkeypatch
) -> None:
    def missing(_name: str) -> str:
        raise PackageNotFoundError("tweetnook")

    monkeypatch.setattr(about, "version", missing)
    client = make_web_client(about.router)

    assert client.get("/api/v1/about").json()["version"] == "unknown"


def test_about_dates_archiving_from_setup_completion_then_the_first_saved_row(
    make_web_client, monkeypatch
) -> None:
    store = SimpleNamespace(first_archived_at=lambda: "2024-05-02T10:00:00+00:00")
    client = make_web_client(about.router, store=store)

    def coordinator(completed_at):
        return SimpleNamespace(state=SimpleNamespace(completed_at=completed_at))

    monkeypatch.setitem(
        server_state, "setup_coordinator", coordinator("2025-01-07T18:30:00.123456+00:00")
    )
    assert client.get("/api/v1/about").json()["archiving_since"] == "2025-01-07T18:30:00Z"

    # Setup finished before its time was recorded: the archive's first saved row stands in.
    monkeypatch.setitem(server_state, "setup_coordinator", coordinator(None))
    assert client.get("/api/v1/about").json()["archiving_since"] == "2024-05-02T10:00:00Z"
