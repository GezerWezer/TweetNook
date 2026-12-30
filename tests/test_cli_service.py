import json
import sqlite3
import subprocess
from types import SimpleNamespace

import pytest
from typer.testing import CliRunner

from tweetnook import __version__
from tweetnook import cli_service as service
from tweetnook.cli import app
from tweetnook.jobs.supervisor import WORKER_INTERRUPT_TIMEOUT, WORKER_TERMINATE_TIMEOUT
from tweetnook.storage.schema import SCHEMA_VERSION


def account():
    return SimpleNamespace(pw_name="archiver", pw_dir="/home/archiver", pw_uid=1000)


@pytest.fixture
def root_user(monkeypatch):
    monkeypatch.setattr(service.os, "geteuid", lambda: 0)


@pytest.fixture
def unprivileged_service(tmp_path, monkeypatch):
    unit_path = tmp_path / "tweetnook.service"
    python = tmp_path / "service environment/bin/python"
    python.parent.mkdir(parents=True)
    python.touch()
    unit_path.write_text(service.render_unit(account(), python=str(python)))
    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    monkeypatch.setattr(service.os, "geteuid", lambda: 1000)
    monkeypatch.setattr(service.shutil, "which", lambda _name: "/usr/bin/sudo")
    return unit_path


def test_unit_uses_exact_environment_and_bounded_graceful_cgroup_shutdown():
    unit = service.render_unit(account(), python="/opt/archive env/bin/python")
    assert 'ExecStart="/opt/archive env/bin/python" -m tweetnook serve' in unit
    assert "User=archiver" in unit
    assert "Restart=on-failure" in unit
    assert "KillMode=control-group" in unit
    assert "KillSignal=SIGINT" in unit
    assert service.SERVICE_STOP_TIMEOUT > WORKER_INTERRUPT_TIMEOUT + WORKER_TERMINATE_TIMEOUT
    assert 'Environment="XDG_DATA_HOME=/home/archiver/.local/share"' in unit


def test_unit_escaping_and_invalid_paths():
    assert service._quote("$HOME%") == '"$HOME%%"'
    assert service._quote("$HOME%", expand_variables=True) == '"$$HOME%%"'
    with pytest.raises(ValueError):
        service._quote("injected\nUser=root")
    with pytest.raises(ValueError):
        service.render_unit(account(), python="/python", data_home=service.Path("relative"))


def test_install_enable_start_and_uninstall_preserve_data(tmp_path, monkeypatch):
    unit_path = tmp_path / "tweetnook.service"
    data = tmp_path / "archive.db"
    data.write_bytes(b"preserve")
    calls = []
    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    monkeypatch.setattr(service, "service_user", lambda name: account())
    monkeypatch.setattr(service, "_systemctl", lambda *args: calls.append(args))
    runner = CliRunner()
    result = runner.invoke(service.service_app, ["install", "--user", "archiver"])
    assert result.exit_code == 0, result.output
    assert service.sys.executable in unit_path.read_text()
    assert calls == [
        ("daemon-reload",),
        ("enable", service.UNIT_NAME),
        ("restart", service.UNIT_NAME),
    ]
    result = runner.invoke(service.service_app, ["uninstall"])
    assert result.exit_code == 0
    assert calls[-2:] == [("disable", "--now", service.UNIT_NAME), ("daemon-reload",)]
    assert not unit_path.exists()
    assert data.read_bytes() == b"preserve"


def test_reinstall_reloads_code_in_an_already_active_service(tmp_path, monkeypatch):
    """Model start's no-op on active units, the cause of mixed API/static versions."""
    unit_path = tmp_path / "tweetnook.service"
    state = {"installed": "old", "running": None, "starts": 0}

    def systemctl(*args):
        if args[0] == "restart" or (args[:2] == ("enable", "--now") and state["running"] is None):
            assert service.sys.executable in unit_path.read_text()
            state["running"] = state["installed"]
            state["starts"] += 1

    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    monkeypatch.setattr(service, "service_user", lambda name: account())
    monkeypatch.setattr(service, "_systemctl", systemctl)
    runner = CliRunner()
    assert runner.invoke(app, ["service", "install"]).exit_code == 0
    assert state["running"] == "old"
    assert state["starts"] == 1
    # A package upgrade replaces static files but leaves imported Python in memory.
    state["installed"] = "new"
    result = runner.invoke(app, ["service", "install"])
    assert result.exit_code == 0, result.output
    assert state["running"] == "new"
    assert state["starts"] == 2
    assert "enabled and restarted" in result.output


@pytest.mark.parametrize("failed_action", ["daemon-reload", "enable", "restart"])
def test_install_reports_activation_failure_without_claiming_success(
    tmp_path, monkeypatch, failed_action
):
    calls = []

    def systemctl(*args):
        calls.append(args)
        if args[0] == failed_action:
            raise subprocess.CalledProcessError(1, ["systemctl", *args])

    monkeypatch.setattr(service, "UNIT_PATH", tmp_path / "tweetnook.service")
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    monkeypatch.setattr(service, "service_user", lambda name: account())
    monkeypatch.setattr(service, "_systemctl", systemctl)
    result = CliRunner().invoke(app, ["service", "install"])
    assert result.exit_code == 1
    assert calls[-1][0] == failed_action
    assert "enabled and restarted" not in result.output


def test_install_refuses_unmanaged_unit(tmp_path, monkeypatch):
    unit = tmp_path / "unit"
    unit.write_text("[Service]\nUser=someone\n")
    monkeypatch.setattr(service, "UNIT_PATH", unit)
    with pytest.raises(ValueError, match="not managed"):
        service._owned_unit()


def test_service_user_sudo_default_and_direct_root_requires_user(monkeypatch):
    monkeypatch.delenv("SUDO_USER", raising=False)
    monkeypatch.setattr(service.os, "geteuid", lambda: 0)
    with pytest.raises(ValueError, match="--user"):
        service.service_user(None)
    monkeypatch.setenv("SUDO_USER", "archiver")
    monkeypatch.setattr(service.pwd, "getpwnam", lambda name: account())
    assert service.service_user(None).pw_name == "archiver"
    with pytest.raises(ValueError, match="Invalid"):
        service.service_user("archiver\nUser=root")


def test_service_reports_missing_systemd(monkeypatch):
    monkeypatch.setattr(service.sys, "platform", "darwin")
    result = CliRunner().invoke(service.service_app, ["status"])
    assert result.exit_code == 1
    assert "systemd" in result.output


def write_managed_unit(unit_path, python):
    unit_path.write_text(service.render_unit(account(), python=str(python)))


@pytest.mark.parametrize("directory", ["runtime with spaces", "runtime%name", "runtime$name"])
def test_service_update_resolves_escaped_runtime_path(tmp_path, monkeypatch, directory):
    python = tmp_path / directory / "bin/python"
    python.parent.mkdir(parents=True)
    python.touch()
    unit_path = tmp_path / "tweetnook.service"
    write_managed_unit(unit_path, python)
    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    assert service._service_python() == str(python)


def test_update_uses_managed_service_python_in_order(tmp_path, monkeypatch, root_user):
    unit_path = tmp_path / "tweetnook.service"
    service_python = tmp_path / "service-python"
    service_python.touch()
    write_managed_unit(unit_path, service_python)
    original_unit = unit_path.read_bytes()
    legacy_data = tmp_path / "legacy-user-data"
    legacy_data.mkdir()
    archive = legacy_data / "archive.db"
    archive.write_bytes(b"existing archive")
    events = []
    versions = iter(["0.0.9\n", "0.0.10\n"])

    def systemd(**kwargs):
        events.append(("systemd", kwargs))

    def systemctl(*args):
        events.append(("systemctl", *args))

    def verify_service_running():
        events.append(("verify-service",))

    def run(command, **kwargs):
        events.append(("run", command, kwargs))
        stdout = next(versions) if command[1] == "-c" else ""
        return SimpleNamespace(stdout=stdout, returncode=2)

    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", systemd)
    monkeypatch.setattr(service, "_systemctl", systemctl)
    monkeypatch.setattr(service, "_verify_service_running", verify_service_running)
    monkeypatch.setattr(service.subprocess, "run", run)

    result = CliRunner().invoke(app, ["update"])

    assert result.exit_code == 0, result.output
    assert events == [
        ("systemd", {}),
        (
            "run",
            [str(service_python), "-m", "pip", "--version"],
            {"check": True, "capture_output": True, "text": True},
        ),
        (
            "run",
            [str(service_python), "-c", "import tweetnook; print(tweetnook.__version__)"],
            {"check": True, "capture_output": True, "text": True},
        ),
        ("systemctl", "stop", service.UNIT_NAME),
        (
            "run",
            [
                str(service_python),
                "-m",
                "pip",
                "install",
                "--no-cache-dir",
                "--upgrade",
                "tweetnook",
            ],
            {"check": True},
        ),
        (
            "run",
            [
                str(service_python),
                "-I",
                "-m",
                "tweetnook",
                "service",
                "finish-update",
                "--help",
            ],
            {"check": False, "capture_output": True},
        ),
        ("systemctl", "start", service.UNIT_NAME),
        ("verify-service",),
        (
            "run",
            [str(service_python), "-c", "import tweetnook; print(tweetnook.__version__)"],
            {"check": True, "capture_output": True, "text": True},
        ),
    ]
    assert "TweetNook updated: 0.0.9 → 0.0.10" in result.output
    assert "TweetNook service restarted." in result.output
    assert unit_path.read_bytes() == original_unit
    assert archive.read_bytes() == b"existing archive"


def test_update_reports_already_current(tmp_path, monkeypatch, root_user):
    unit_path = tmp_path / "tweetnook.service"
    service_python = tmp_path / "service-python"
    service_python.touch()
    write_managed_unit(unit_path, service_python)
    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    monkeypatch.setattr(service, "_systemctl", lambda *args: None)
    monkeypatch.setattr(service, "_verify_service_running", lambda: None)
    monkeypatch.setattr(
        service.subprocess,
        "run",
        lambda command, **kwargs: SimpleNamespace(stdout="0.0.9\n", returncode=2),
    )

    result = CliRunner().invoke(app, ["update"])

    assert result.exit_code == 0, result.output
    assert "TweetNook is already up to date (0.0.9)." in result.output
    assert "TweetNook service restarted." in result.output


def test_update_restarts_service_after_pip_failure(tmp_path, monkeypatch, root_user):
    unit_path = tmp_path / "tweetnook.service"
    service_python = tmp_path / "service-python"
    service_python.touch()
    write_managed_unit(unit_path, service_python)
    events = []

    def systemctl(*args):
        events.append(("systemctl", *args))

    def verify_service_running():
        events.append(("verify-service",))

    def run(command, **kwargs):
        if command[1:4] == ["-m", "pip", "install"]:
            events.append(("pip", command))
            raise subprocess.CalledProcessError(1, command)
        return SimpleNamespace(stdout="0.0.9\n")

    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    monkeypatch.setattr(service, "_systemctl", systemctl)
    monkeypatch.setattr(service, "_verify_service_running", verify_service_running)
    monkeypatch.setattr(service.subprocess, "run", run)

    result = CliRunner().invoke(app, ["update"])

    assert result.exit_code == 1
    assert events == [
        ("systemctl", "stop", service.UNIT_NAME),
        (
            "pip",
            [
                str(service_python),
                "-m",
                "pip",
                "install",
                "--no-cache-dir",
                "--upgrade",
                "tweetnook",
            ],
        ),
        ("systemctl", "start", service.UNIT_NAME),
        ("verify-service",),
    ]
    assert "TweetNook update failed" in result.output
    assert "TweetNook service restarted." in result.output


def test_update_refuses_live_manual_web_server_before_subprocesses(
    tmp_path, monkeypatch, root_user
):
    unit_path = tmp_path / "tweetnook.service"
    service_python = tmp_path / "service-python"
    service_python.touch()
    data_home = tmp_path / "data"
    pid_file = data_home / "tweetnook" / ".web.pid"
    pid_file.parent.mkdir(parents=True)
    pid_file.write_text("4321")
    unit_path.write_text(
        service.render_unit(account(), python=str(service_python), data_home=data_home)
    )
    calls = []
    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    monkeypatch.setattr(service, "_is_tweetnook_serve_process", lambda pid: pid == 4321)
    monkeypatch.setattr(service, "_systemctl", lambda *args: calls.append(args))
    monkeypatch.setattr(service.subprocess, "run", lambda *args, **kwargs: calls.append(args))

    result = CliRunner().invoke(app, ["update"])

    assert result.exit_code == 1
    assert calls == []
    assert "manual TweetNook Web server is still running (PID: 4321)" in result.output
    assert "tweetnook web stop" in result.output


def test_update_does_not_claim_restart_when_service_dies_after_start(
    tmp_path, monkeypatch, root_user
):
    unit_path = tmp_path / "tweetnook.service"
    service_python = tmp_path / "service-python"
    service_python.touch()
    write_managed_unit(unit_path, service_python)
    systemctl_calls = []
    versions = iter(["0.0.9\n"])

    def run(command, **kwargs):
        stdout = next(versions) if command[1] == "-c" else ""
        return SimpleNamespace(stdout=stdout, returncode=2)

    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    monkeypatch.setattr(service, "_systemctl", lambda *args: systemctl_calls.append(args))
    monkeypatch.setattr(
        service,
        "_verify_service_running",
        lambda: (_ for _ in ()).throw(ValueError("inactive/failed")),
    )
    monkeypatch.setattr(service.subprocess, "run", run)

    result = CliRunner().invoke(app, ["update"])

    assert result.exit_code == 1
    assert systemctl_calls == [
        ("stop", service.UNIT_NAME),
        ("start", service.UNIT_NAME),
    ]
    assert "managed service did not stay running" in result.output
    assert "inactive/failed" in result.output
    assert "TweetNook service restarted." not in result.output


def prepare_handoff(tmp_path, monkeypatch, *, finish_code):
    unit_path = tmp_path / "tweetnook.service"
    service_python = tmp_path / "service-python"
    service_python.touch()
    write_managed_unit(unit_path, service_python)
    commands = []
    systemctl_calls = []

    def run(command, **kwargs):
        commands.append(command)
        finishing = "finish-update" in command and "--help" not in command
        return SimpleNamespace(stdout="0.0.9\n", returncode=finish_code if finishing else 0)

    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    monkeypatch.setattr(service, "_systemctl", lambda *args: systemctl_calls.append(args))
    monkeypatch.setattr(service.subprocess, "run", run)
    return service_python, commands, systemctl_calls


def test_update_hands_off_to_the_installed_version(tmp_path, monkeypatch, root_user):
    service_python, commands, systemctl_calls = prepare_handoff(
        tmp_path, monkeypatch, finish_code=0
    )
    result = CliRunner().invoke(app, ["update"])
    assert result.exit_code == 0, result.output
    assert commands[-1] == [
        str(service_python),
        "-I",
        "-m",
        "tweetnook",
        "service",
        "finish-update",
        "--from-version",
        "0.0.9",
    ]
    # Starting the service and reporting the result belong to the new version.
    assert systemctl_calls == [("stop", service.UNIT_NAME)]
    assert "TweetNook updated" not in result.output


def test_update_returns_the_installed_versions_failure(tmp_path, monkeypatch, root_user):
    prepare_handoff(tmp_path, monkeypatch, finish_code=1)
    result = CliRunner().invoke(app, ["update"])
    assert result.exit_code == 1
    assert "TweetNook service restarted." not in result.output


def prepare_finish(tmp_path, monkeypatch, *, states=None):
    unit_path = tmp_path / "tweetnook.service"
    unit_path.write_text(
        service.OWNERSHIP_MARKER
        + f'Environment="XDG_DATA_HOME={tmp_path}"\n'
        + f'Environment="XDG_CONFIG_HOME={tmp_path}"\n'
    )
    systemctl_calls = []
    waits = []
    sequence = iter(states or [("active", "running", 5)] * 3)
    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    monkeypatch.setattr(service, "_systemctl", lambda *args: systemctl_calls.append(args))
    monkeypatch.setattr(service, "_verify_service_running", lambda: None)
    monkeypatch.setattr(service, "_service_runtime_state", lambda: next(sequence))
    monkeypatch.setattr(
        service,
        "_wait_for_service_web",
        lambda host, port, alive: waits.append((host, port, alive())),
    )
    return tmp_path / "tweetnook", systemctl_calls, waits


def test_finish_update_starts_the_service_and_waits_for_its_web_app(tmp_path, monkeypatch):
    data_dir, systemctl_calls, waits = prepare_finish(tmp_path, monkeypatch)
    data_dir.mkdir()
    (data_dir / "config.toml").write_text('[web]\nhost = "127.0.0.1"\nport = 9123\n')
    (data_dir / "notices.json").write_text(json.dumps([{"id": "other", "message": "Unrelated"}]))
    result = CliRunner().invoke(app, ["service", "finish-update", "--from-version", "0.0.1"])
    assert result.exit_code == 0, result.output
    assert systemctl_calls == [("start", service.UNIT_NAME)]
    assert waits == [("127.0.0.1", 9123, True)]
    assert f"TweetNook updated: 0.0.1 → {__version__}" in result.output
    # No archive yet, so nothing is upgraded.
    assert "Upgrading the archive" not in result.output
    assert "TweetNook service restarted." in result.output


def write_archive(path, version, columns="row_key TEXT, alt_text TEXT"):
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.execute(f"CREATE TABLE archive ({columns})")
    conn.execute(f"PRAGMA user_version = {version}")
    conn.commit()
    conn.close()


def test_finish_update_announces_a_pending_archive_upgrade(tmp_path, monkeypatch):
    data_dir, systemctl_calls, _ = prepare_finish(tmp_path, monkeypatch)
    write_archive(data_dir / "archive.db", 13)
    result = CliRunner().invoke(app, ["service", "finish-update", "--from-version", "1.3.1"])
    assert result.exit_code == 0, result.output
    assert f"Upgrading the archive from schema v13 to v{SCHEMA_VERSION}." in result.output
    assert "don't stop TweetNook" in result.output
    assert systemctl_calls == [("start", service.UNIT_NAME)]


def test_finish_update_announces_the_upgrade_of_an_early_v16_archive(tmp_path, monkeypatch):
    data_dir, _, _ = prepare_finish(tmp_path, monkeypatch)
    write_archive(data_dir / "archive.db", 16, columns="row_key TEXT")
    result = CliRunner().invoke(app, ["service", "finish-update", "--from-version", "0.0.1"])
    assert result.exit_code == 0, result.output
    assert "Upgrading the archive. This can take" in result.output
    assert "v16 to v16" not in result.output


def test_finish_update_skips_the_notice_for_a_current_archive(tmp_path, monkeypatch):
    data_dir, _, _ = prepare_finish(tmp_path, monkeypatch)
    write_archive(data_dir / "archive.db", SCHEMA_VERSION)
    result = CliRunner().invoke(app, ["service", "finish-update", "--from-version", "0.0.1"])
    assert result.exit_code == 0, result.output
    assert "Upgrading the archive" not in result.output
    assert "don't stop" not in result.output
    assert f"TweetNook updated: 0.0.1 → {__version__}" in result.output


def test_finish_update_warns_generically_when_the_archive_is_unreadable(tmp_path, monkeypatch):
    data_dir, _, _ = prepare_finish(tmp_path, monkeypatch)
    data_dir.mkdir()
    (data_dir / "archive.db").write_bytes(b"not a database" * 16)
    result = CliRunner().invoke(app, ["service", "finish-update", "--from-version", "0.0.1"])
    assert result.exit_code == 0, result.output
    assert "If it upgrades the archive" in result.output
    assert "don't stop TweetNook" in result.output


def test_finish_update_reports_a_failed_archive_upgrade(tmp_path, monkeypatch):
    data_dir, _, _ = prepare_finish(tmp_path, monkeypatch)
    data_dir.mkdir()
    (data_dir / "notices.json").write_text(
        json.dumps(
            [
                {
                    "id": "archive-upgrade",
                    "message": "Upgrading the archive needs about 2.7 GB of free disk space",
                    "dismissed": True,
                }
            ]
        )
    )
    result = CliRunner().invoke(app, ["service", "finish-update", "--from-version", "0.0.1"])
    assert result.exit_code == 1
    assert "needs about 2.7 GB" in result.output
    assert "TweetNook updated" not in result.output
    assert "TweetNook service restarted." not in result.output


def test_finish_update_reports_a_web_app_that_never_starts(tmp_path, monkeypatch):
    prepare_finish(tmp_path, monkeypatch)

    def unavailable(host, port, alive):
        raise ValueError("The TweetNook web app did not respond")

    monkeypatch.setattr(service, "_wait_for_service_web", unavailable)
    result = CliRunner().invoke(app, ["service", "finish-update", "--from-version", "0.0.1"])
    assert result.exit_code == 1
    assert "did not respond" in result.output
    assert "journalctl" in result.output


def test_finish_update_help_describes_its_option():
    wide = {"COLUMNS": "200"}
    result = CliRunner().invoke(app, ["service", "finish-update", "--help"], env=wide)
    assert result.exit_code == 0
    assert "--from-version" in result.output
    assert "before this update" in result.output
    # Internal to the updater, so it stays out of the command list.
    assert "finish-update" not in CliRunner().invoke(app, ["service", "--help"]).output


@pytest.mark.parametrize("status", [200, 401])
def test_wait_for_service_web_accepts_the_app_and_its_login_challenge(monkeypatch, status):
    connections = []

    class Connection:
        def __init__(self, host, port, timeout):
            connections.append((host, port))

        def request(self, method, path):
            pass

        def getresponse(self):
            return SimpleNamespace(status=status)

        def close(self):
            pass

    monkeypatch.setattr(service.http.client, "HTTPConnection", Connection)
    service._wait_for_service_web("0.0.0.0", 9123, alive=lambda: pytest.fail("not needed"))
    assert connections == [("127.0.0.1", 9123)]


def test_wait_for_service_web_stops_when_the_service_restarts(monkeypatch):
    class Refused:
        def __init__(self, *args, **kwargs):
            pass

        def request(self, method, path):
            raise OSError("connection refused")

        def close(self):
            pass

    monkeypatch.setattr(service.http.client, "HTTPConnection", Refused)
    with pytest.raises(ValueError, match="stopped or restarted"):
        service._wait_for_service_web("127.0.0.1", 9123, alive=lambda: False)


def test_verify_service_running_reports_systemd_state(monkeypatch):
    calls = []

    def run(command, **kwargs):
        calls.append((command, kwargs))
        return SimpleNamespace(stdout="ActiveState=failed\nSubState=failed\nMainPID=0\n")

    monkeypatch.setattr(service.time, "sleep", lambda seconds: calls.append(("sleep", seconds)))
    monkeypatch.setattr(service.subprocess, "run", run)

    with pytest.raises(ValueError, match="failed/failed") as error:
        service._verify_service_running()

    assert "Another process may own the configured Web port" in str(error.value)
    assert calls == [
        ("sleep", service.SERVICE_STARTUP_SETTLE_SECONDS),
        (
            [
                "systemctl",
                "show",
                service.UNIT_NAME,
                "--property=ActiveState",
                "--property=SubState",
                "--property=MainPID",
            ],
            {"check": True, "capture_output": True, "text": True},
        ),
    ]


def test_update_refuses_unmanaged_service_before_subprocesses(tmp_path, monkeypatch, root_user):
    unit_path = tmp_path / "tweetnook.service"
    unit_path.write_text("[Service]\nExecStart=/usr/bin/python -m tweetnook serve\n")
    calls = []
    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    monkeypatch.setattr(service, "_systemctl", lambda *args: calls.append(args))
    monkeypatch.setattr(service.subprocess, "run", lambda *args, **kwargs: calls.append(args))

    result = CliRunner().invoke(app, ["update"])

    assert result.exit_code == 1
    assert calls == []
    assert "not managed by TweetNook" in result.output


def test_update_missing_pip_leaves_service_running(tmp_path, monkeypatch, root_user):
    unit_path = tmp_path / "tweetnook.service"
    service_python = tmp_path / "service-python"
    service_python.touch()
    write_managed_unit(unit_path, service_python)
    systemctl_calls = []
    subprocess_calls = []

    def run(command, **kwargs):
        subprocess_calls.append(command)
        raise subprocess.CalledProcessError(1, command)

    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    monkeypatch.setattr(service, "_systemctl", lambda *args: systemctl_calls.append(args))
    monkeypatch.setattr(service.subprocess, "run", run)

    result = CliRunner().invoke(app, ["update"])

    assert result.exit_code == 1
    assert subprocess_calls == [[str(service_python), "-m", "pip", "--version"]]
    assert systemctl_calls == []
    assert "update preflight failed" in result.output


@pytest.mark.parametrize("arguments", [["update"], ["service", "restart"]])
@pytest.mark.parametrize(("child_status", "expected_status"), [(0, 0), (1, 1), (27, 27), (-2, 130)])
def test_commands_elevate_once_with_exact_interpreter_and_forward_status(
    unprivileged_service, monkeypatch, arguments, child_status, expected_status
):
    calls = []

    def run(command, **kwargs):
        calls.append((command, kwargs))
        return SimpleNamespace(returncode=child_status)

    monkeypatch.setattr(service.subprocess, "run", run)
    monkeypatch.setattr(
        service,
        "_systemctl",
        lambda *args: pytest.fail("Parent must not repeat the elevated operation"),
    )
    result = CliRunner().invoke(app, arguments)
    assert result.exit_code == expected_status, result.output
    assert calls == [
        (
            ["/usr/bin/sudo", service.sys.executable, "-I", "-m", "tweetnook", *arguments],
            {"check": False},
        )
    ]
    assert "requesting sudo" in result.output
    assert "Stopping TweetNook" not in result.output
    assert "service restarted" not in result.output


@pytest.mark.parametrize("arguments", [["update"], ["service", "restart"]])
@pytest.mark.parametrize("unit_state", ["missing", "unmanaged", "symlink"])
def test_commands_reject_invalid_service_before_elevation(
    unprivileged_service, monkeypatch, arguments, unit_state
):
    if unit_state == "missing":
        unprivileged_service.unlink()
    elif unit_state == "unmanaged":
        unprivileged_service.write_text("[Service]\nUser=someone\n")
    else:
        target = unprivileged_service.with_name("other.service")
        unprivileged_service.rename(target)
        unprivileged_service.symlink_to(target)
    monkeypatch.setattr(
        service.subprocess, "run", lambda *args, **kwargs: pytest.fail("Must not request sudo")
    )
    result = CliRunner().invoke(app, arguments)
    assert result.exit_code == 1, result.output
    assert "not installed" in result.output or "not managed" in result.output
    assert "requesting sudo" not in result.output


@pytest.mark.parametrize("arguments", [["update"], ["service", "restart"]])
def test_missing_sudo_reports_actionable_error_without_service_changes(
    unprivileged_service, monkeypatch, arguments
):
    monkeypatch.setattr(service.shutil, "which", lambda _name: None)
    monkeypatch.setattr(
        service.subprocess, "run", lambda *args, **kwargs: pytest.fail("Must not run subprocesses")
    )
    result = CliRunner().invoke(app, arguments)
    assert result.exit_code == 1, result.output
    assert "Install sudo or run this command as root" in result.output


@pytest.mark.parametrize("arguments", [["update"], ["service", "restart"]])
def test_failed_elevation_launch_does_not_continue(unprivileged_service, monkeypatch, arguments):
    def run(*args, **kwargs):
        raise OSError("sudo could not be executed")

    monkeypatch.setattr(service.subprocess, "run", run)
    monkeypatch.setattr(
        service, "_systemctl", lambda *args: pytest.fail("Must not continue after failed elevation")
    )
    result = CliRunner().invoke(app, arguments)
    assert result.exit_code == 1, result.output
    assert "sudo could not be executed" in result.output


@pytest.mark.parametrize("arguments", [["update"], ["service", "restart"]])
def test_unsupported_platform_never_requests_sudo(monkeypatch, arguments):
    monkeypatch.setattr(service.sys, "platform", "darwin")
    monkeypatch.setattr(service.os, "geteuid", lambda: 1000)
    monkeypatch.setattr(
        service.subprocess, "run", lambda *args, **kwargs: pytest.fail("Must not request sudo")
    )
    result = CliRunner().invoke(app, arguments)
    assert result.exit_code == 1, result.output
    assert "Linux with a running systemd" in result.output
    assert "requesting sudo" not in result.output


def test_root_restart_runs_directly_once(tmp_path, monkeypatch, root_user):
    unit_path = tmp_path / "tweetnook.service"
    write_managed_unit(unit_path, tmp_path / "python")
    monkeypatch.setattr(service, "UNIT_PATH", unit_path)
    monkeypatch.setattr(service, "_systemd", lambda **kwargs: None)
    calls = []
    monkeypatch.setattr(service, "_systemctl", lambda *args: calls.append(args))
    monkeypatch.setattr(
        service.subprocess, "run", lambda *args, **kwargs: pytest.fail("Root must not invoke sudo")
    )
    result = CliRunner().invoke(app, ["service", "restart"])
    assert result.exit_code == 0, result.output
    assert calls == [("restart", service.UNIT_NAME)]
    assert "requesting sudo" not in result.output


def test_status_does_not_request_sudo(unprivileged_service, monkeypatch):
    calls = []
    monkeypatch.setattr(service, "_systemctl", lambda *args: calls.append(args))
    result = CliRunner().invoke(app, ["service", "status"])
    assert result.exit_code == 0, result.output
    assert calls == [("status", service.UNIT_NAME)]
    assert "requesting sudo" not in result.output


def test_service_and_serve_help():
    runner = CliRunner()
    assert "foreground" in runner.invoke(app, ["serve", "--help"]).output
    result = runner.invoke(app, ["service", "install", "--help"])
    assert result.exit_code == 0
    assert "restart to load installed code" in " ".join(result.output.split())
    for flag in ["--user", "--data-home", "--config-home", "--cache-home"]:
        assert flag in result.output
    for command in ["start", "stop", "restart", "status", "uninstall"]:
        assert runner.invoke(app, ["service", command, "--help"]).exit_code == 0
    for command in [["update"], ["service", "restart"]]:
        result = runner.invoke(app, [*command, "--help"])
        assert result.exit_code == 0
        assert "requests sudo if needed" in " ".join(result.output.split())
