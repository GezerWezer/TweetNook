"""Rerunning the installer over an installation that already exists."""

from __future__ import annotations

from pathlib import Path

import pytest


def test_updates_keep_saved_access_unless_given(installation):
    assert installation.run("--no-service").returncode == 0
    code, output = installation.interactive("\n\n")
    assert code == 0, output
    assert "Who can access TweetNook?" not in output
    assert "Access:" not in output
    assert len(installation.access_writes()) == 1
    result = installation.run("--access", "network")
    assert result.returncode == 0, result.stderr
    assert "Access: other devices on your network" in result.stdout
    assert installation.access_writes()[-1] == ["manual", "0.0.0.0", "true"]


def test_symlinked_environment_is_not_followed(installation, tmp_path):
    assert installation.run("--no-service").returncode == 0
    original = installation.runtime / "venv"
    target = tmp_path / "original-environment"
    original.rename(target)
    original.symlink_to(target, target_is_directory=True)
    result = installation.run("--no-service")
    assert result.returncode != 0
    assert "environment must not be a symbolic link" in result.stderr
    assert (target / "installed-version").read_text() == "9.8.7"


def test_existing_environment_can_restore_missing_pip(installation):
    assert installation.run("--no-service").returncode == 0
    (installation.runtime / "venv/pip-ready").unlink()
    result = installation.run("--no-service")
    assert result.returncode == 0, result.stderr
    assert (installation.runtime / "venv/pip-ready").exists()
    assert "pip" in next(e for e in installation.events() if e[:3] == ["uv", "--no-config", "pip"])


def test_rerun_updates_to_the_requested_version(installation):
    assert installation.run("--no-service").returncode == 0
    result = installation.run("--no-service", "--version", "1.0.0")
    assert result.returncode == 0, result.stderr
    assert "Updated 9.8.7 \u2192 1.0.0" in result.stdout
    assert installation.pip_installs()[-1][-2:] == ["--upgrade", "tweetnook==1.0.0"]


def test_interrupted_install_does_not_switch_versions(installation):
    # Without a unit, a previous service run is resumed rather than updated.
    result = installation.run(TEST_OS="Linux", TEST_SYSTEMD="yes", TEST_UID="0")
    assert result.returncode == 0, result.stderr
    result = installation.run(
        "--version", "1.0.0", TEST_OS="Linux", TEST_SYSTEMD="yes", TEST_UID="0"
    )
    assert result.returncode != 0
    assert "Rerun without --version" in result.stderr
    assert len(installation.pip_installs()) == 1


def test_rerun_update_keeps_installed_addons(installation):
    assert installation.run("--no-service", "--legacy-migration").returncode == 0
    result = installation.run("--no-service", TEST_LATEST="9.9.0")
    assert result.returncode == 0, result.stderr
    assert "Ready to update" in result.stdout
    assert "Add-on: legacy archive migration (installed)" in result.stdout
    assert "Updated 9.8.7 \u2192 9.9.0" in result.stdout
    assert "\u2713 Update TweetNook" in result.stdout
    assert installation.pip_installs()[-1][-2:] == ["--upgrade", "tweetnook[legacy-migration]"]


def test_reinstall_keeps_version_and_can_add_an_addon(installation):
    assert installation.run("--no-service").returncode == 0
    result = installation.run(
        "--no-service", "--reinstall", "--legacy-migration", TEST_LATEST="9.9.0"
    )
    assert result.returncode == 0, result.stderr
    assert "Ready to reinstall" in result.stdout
    assert "TweetNook is reinstalled" in result.stdout
    assert "Reinstalled 9.8.7." in result.stdout
    repair, addon = installation.pip_installs()[-2:]
    assert repair[-3:] == ["--force-reinstall", "--no-deps", "tweetnook==9.8.7"]
    assert addon[-1] == "tweetnook[legacy-migration]==9.8.7"
    assert "--upgrade" not in addon


@pytest.mark.parametrize(
    ("args", "message"),
    [
        (("--reinstall",), "nothing to reinstall"),
        (("--reinstall", "--version", "1.0.0"), "nothing to reinstall"),
    ],
)
def test_reinstall_requires_an_existing_installation(installation, args, message):
    result = installation.run("--no-service", *args)
    assert result.returncode != 0
    assert message in result.stderr
    assert not installation.runtime.exists()


def test_reinstall_cannot_change_versions(installation):
    assert installation.run("--no-service").returncode == 0
    result = installation.run("--no-service", "--reinstall", "--version", "1.0.0")
    assert result.returncode != 0
    assert "--reinstall keeps the installed version (9.8.7)" in result.stderr
    assert len(installation.pip_installs()) == 1


@pytest.mark.parametrize(("answers", "reinstalled"), [("\n\n", False), ("2\n\n", True)])
def test_interactive_rerun_offers_update_and_reinstall(installation, answers, reinstalled):
    assert installation.run("--no-service").returncode == 0
    code, output = installation.interactive(answers)
    assert code == 0, output
    assert "TweetNook 9.8.7 is already installed" in output
    assert "1. Update to the latest version (recommended)" in output
    assert "2. Reinstall 9.8.7" in output
    assert "How should TweetNook run?" not in output
    assert "tagging" not in output
    assert ("Ready to reinstall" in output) == reinstalled
    assert ("Ready to update" in output) != reinstalled


@pytest.mark.parametrize("running", [True, False])
def test_adding_an_addon_requires_stopped_processes_in_this_environment(installation, running):
    assert installation.run("--no-service").returncode == 0
    python = (
        installation.runtime / "venv/bin/python" if running else Path("/another/env/bin/python")
    )
    result = installation.run(
        "--no-service",
        "--legacy-migration",
        TEST_PROCESSES=f"1234 {python} -I -m tweetnook serve",
    )
    if running:
        assert result.returncode != 0
        assert "Stop TweetNook processes" in result.stderr
        assert len(installation.pip_installs()) == 1
    else:
        assert result.returncode == 0, result.stderr
        assert installation.pip_installs()[-1][-1] == "tweetnook[legacy-migration]"


@pytest.mark.parametrize("uid", ["0", "1000"])
def test_existing_service_is_stopped_updated_and_restarted(installation, uid):
    linux = {"TEST_OS": "Linux", "TEST_SYSTEMD": "yes"}
    assert installation.run(TEST_UID="0", **linux).returncode == 0
    result = installation.run(TEST_UID=uid, TEST_UNIT_STATE="loaded", TEST_LATEST="9.9.0", **linux)
    assert result.returncode == 0, result.stderr
    assert "Ready to update" in result.stdout
    assert "The service stops briefly and restarts." in result.stdout
    assert "\u2713 Stop background service" in result.stdout
    assert "Updated 9.8.7 \u2192 9.9.0" in result.stdout
    assert "Open in your browser:" in result.stdout
    assert ("sudo" in installation.admin_events()) == (uid != "0")
    assert "systemctl stop tweetnook.service" in installation.admin_events()
    assert installation.pip_installs()[-1][-2:] == ["--upgrade", "tweetnook"]
    assert sum("service" in e and "install" in e for e in installation.events()) == 2
    assert sum(event.startswith("useradd ") for event in installation.admin_events()) == 1


def test_failed_service_update_starts_the_service_again(installation):
    linux = {"TEST_OS": "Linux", "TEST_SYSTEMD": "yes", "TEST_UID": "0"}
    assert installation.run(**linux).returncode == 0
    result = installation.run(TEST_UNIT_STATE="loaded", TEST_FAIL_INSTALL="1", **linux)
    assert result.returncode == 9
    assert "! Update TweetNook" in result.stdout
    assert "The background service was started again." in result.stderr
    assert installation.admin_events()[-2:] == [
        "systemctl stop tweetnook.service",
        "systemctl start tweetnook.service",
    ]


def test_existing_service_cannot_switch_to_manual_startup(installation):
    linux = {"TEST_OS": "Linux", "TEST_SYSTEMD": "yes", "TEST_UID": "0"}
    assert installation.run(**linux).returncode == 0
    result = installation.run(
        "--no-service",
        "--install-dir",
        str(installation.system_runtime),
        TEST_UNIT_STATE="loaded",
        **linux,
    )
    assert result.returncode != 0
    assert "already installed as a background service" in result.stderr
    assert len(installation.pip_installs()) == 1


@pytest.mark.parametrize("uid", ["0", "1000"])
def test_existing_service_is_never_migrated_or_reinstalled(installation, uid):
    result = installation.run(
        "--service", TEST_OS="Linux", TEST_SYSTEMD="yes", TEST_UID=uid, TEST_UNIT_STATE="loaded"
    )
    assert result.returncode != 0
    assert "Use tweetnook update" in result.stderr
    assert not installation.system_runtime.exists()
    assert not installation.admin_events()
