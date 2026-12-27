"""New installations, and what the installer refuses or shows."""

from __future__ import annotations

import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tomllib

import pytest

from tests.installer.conftest import INSTALLER, ROOT_LINUX, executable


def test_help_is_available_without_python_or_root_permissions(installation):
    result = installation.run("--help", TEST_UID="0")
    assert result.returncode == 0
    for flag in (
        "--service",
        "--no-service",
        "--legacy-migration",
        "--version",
        "--python",
        "--install-dir",
        "--bin-dir",
        "--details",
        "--access",
    ):
        assert flag in result.stdout
    assert "--access local|network Who can open the Web app" in result.stdout
    assert "Linux with running systemd defaults to a system-wide service" in result.stdout
    for path in ("/opt/tweetnook", "/usr/local/bin", "/var/lib/tweetnook", "/etc/tweetnook"):
        assert path in result.stdout
    assert "These defaults also apply without a terminal" in result.stdout
    assert "recommended choice is always option 1" in result.stdout
    assert "--details              Show file locations and maintenance commands" in result.stdout
    assert not installation.runtime.exists()


@pytest.mark.parametrize(
    ("args", "changes", "message"),
    [
        (["--unknown"], {}, "Unknown option"),
        (["--automated-tagging"], {}, "Unknown option"),
        (["--version"], {}, "requires a value"),
        (["--version", "--service"], {}, "requires a value"),
        (["--version", "package @ https://example.org"], {}, "version number"),
        (["--install-dir", "relative"], {}, "absolute directories"),
        (["--service", "--no-service"], {}, "Choose only one"),
        (["--access", "everyone"], {}, "local or network"),
        ([], {"TEST_UID": "0"}, "without sudo"),
        (["--no-service"], {"TEST_OS": "Linux", "TEST_UID": "0"}, "without sudo"),
        ([], {"TEST_OS": "MINGW64_NT"}, "macOS and Linux"),
        (["--service"], {}, "running systemd"),
        (["--service"], {"TEST_OS": "Linux"}, "running systemd"),
        ([], {"TEST_OS": "Linux", "TEST_UNIT_STATE": "loaded"}, "unit already exists"),
        ([], {"TEST_OS": "Linux", "TEST_UNIT_STATE": "masked"}, "unit already exists"),
    ],
)
def test_preflight_errors_leave_runtime_untouched(installation, args, changes, message):
    result = installation.run(*args, **changes)
    assert result.returncode != 0
    assert message in result.stderr
    assert not installation.runtime.exists()


@pytest.mark.parametrize(
    ("system", "message"),
    [
        ({"TEST_OS": "Linux", "TEST_MACHINE": "armv7l", "TEST_BITS": "32"}, "32-bit systems"),
        # Raspberry Pi OS runs its 32-bit system on a 64-bit kernel.
        ({"TEST_OS": "Linux", "TEST_MACHINE": "aarch64", "TEST_BITS": "32"}, "32-bit systems"),
        ({"TEST_OS": "Linux", "TEST_MACHINE": "riscv64"}, "processor (riscv64)"),
        ({"TEST_OS": "Linux", "TEST_LIBC": "musl libc (x86_64)"}, "Alpine Linux"),
        ({"TEST_MACOS": "12.7.6"}, "macOS 13 or later"),
    ],
)
def test_unsupported_system_is_refused_before_anything_changes(
    installation, tmp_path, system, message
):
    result = installation.run(**system)
    assert result.returncode == 1
    assert message in result.stderr
    assert not installation.runtime.exists()
    assert not installation.events()


@pytest.mark.parametrize(
    "system",
    [
        {"TEST_OS": "Linux", "TEST_MACHINE": "aarch64"},
        {"TEST_MACHINE": "arm64", "TEST_MACOS": "13.0"},
        {"TEST_MACOS": ""},
    ],
)
def test_supported_systems_are_not_refused(installation, system):
    result = installation.run(**system)
    assert result.returncode == 0, result.stderr


def test_fresh_manual_install_rerun_and_launcher_preserve_data(installation):
    archive = installation.runtime.parent / "tweetnook/archive.db"
    archive.parent.mkdir(parents=True)
    archive.write_bytes(b"existing archive")
    result = installation.run("--details")
    assert result.returncode == 0, result.stderr
    assert "Version   9.8.7" in result.stdout
    assert "TweetNook is installed" in result.stdout
    assert "TweetNook is running" not in result.stdout
    assert "export PATH=" in result.stdout
    assert "run this installer again" in result.stdout
    creation = next(e for e in installation.events() if e[0] == "uv")
    assert "--seed" in creation
    assert "--no-project" in creation
    assert creation[-1] == str(installation.runtime / "python")
    assert installation.pip_installs()[0][-1] == "tweetnook"
    assert "--upgrade" not in installation.pip_installs()[0]
    assert archive.read_bytes() == b"existing archive"
    # Without a terminal, a rerun updates the existing environment in place.
    result = installation.run("--no-service")
    assert result.returncode == 0, result.stderr
    assert "TweetNook is updated" in result.stdout
    assert "Already up to date (9.8.7)." in result.stdout
    assert len(installation.pip_installs()) == 2
    assert "--upgrade" in installation.pip_installs()[-1]
    assert len([e for e in installation.events() if e[0] == "uv"]) == 1
    assert archive.read_bytes() == b"existing archive"
    # Run the generated launcher, including literal quotes, dollars, and spaces in its path.
    result = subprocess.run(
        [str(installation.launcher), "serve"],
        env={"PATH": os.defpath, "TEST_EVENTS": str(archive.parent / "launcher-events")},
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    assert not (installation.runtime / ".install-lock").exists()


@pytest.mark.parametrize("choice", ["\n\n\n", "1\n\n\n", "2\n\n\n"])
def test_interactive_linux_startup_choice(installation, choice):
    code, output = installation.interactive(choice, TEST_OS="Linux", TEST_SYSTEMD="yes")
    assert code == 0, output
    assert "How should TweetNook run?" in output
    assert "Choose 1 or 2 (Enter for 1, q to cancel):" in output
    assert "1  Background service (recommended)" in output
    assert "tagging" not in output
    assert installation.pip_installs()[0][-1] == "tweetnook"
    assert ("TweetNook is running" in output) == (choice != "2\n\n\n")
    assert ("TweetNook is installed" in output) == (choice == "2\n\n\n")
    assert output.count("Ready to install") == 1


@pytest.mark.parametrize(
    ("platform", "service_expected"),
    [
        ({}, False),
        ({"TEST_OS": "Linux"}, False),
        ({"TEST_OS": "Linux", "TEST_SYSTEMD": "yes"}, True),
    ],
)
def test_unattended_platform_default(installation, platform, service_expected):
    result = installation.run(**platform)
    assert result.returncode == 0, result.stderr
    assert ("TweetNook is running" in result.stdout) == service_expected
    assert any("service" in event for event in installation.events()) == service_expected


def test_no_service_overrides_linux_service_default(installation):
    result = installation.run("--no-service", TEST_OS="Linux", TEST_SYSTEMD="yes")
    assert result.returncode == 0, result.stderr
    assert "TweetNook is installed" in result.stdout
    assert not any("service" in event for event in installation.events())


@pytest.mark.parametrize(
    ("platform", "expected"),
    [
        ({}, ["manual", "127.0.0.1", "false"]),
        ({"TEST_OS": "Linux"}, ["manual", "127.0.0.1", "false"]),
        ({"TEST_OS": "Linux", "TEST_SYSTEMD": "yes"}, ["service", "0.0.0.0", "false"]),
    ],
)
def test_unattended_access_default_keeps_a_saved_host(installation, platform, expected):
    result = installation.run(**platform)
    assert result.returncode == 0, result.stderr
    assert installation.access_writes() == [expected]


@pytest.mark.parametrize(
    ("platform", "first", "answer", "expected"),
    [
        ({}, "1  This computer only (recommended)", "2", ["manual", "0.0.0.0", "true"]),
        ({}, "1  This computer only (recommended)", "", ["manual", "127.0.0.1", "true"]),
        (
            {"TEST_OS": "Linux", "TEST_SYSTEMD": "yes"},
            "1  Other devices on your network (recommended)",
            "2",
            ["service", "127.0.0.1", "true"],
        ),
    ],
)
def test_interactive_access_page(installation, platform, first, answer, expected):
    # Only Linux with systemd is asked how TweetNook should run.
    startup = "\n" if platform else ""
    code, output = installation.interactive(f"{startup}{answer}\n\n", **platform)
    assert code == 0, output
    assert ("How should TweetNook run?" in output) == bool(platform)
    assert "Who can access TweetNook?" in output
    assert first in output
    label = "this computer only" if expected[1] == "127.0.0.1" else "other devices on your network"
    assert f"Access    {label}" in output
    # The sudo re-run receives the choice instead of applying the service default.
    assert installation.access_writes() == [expected]


def test_access_script_writes_host_and_keeps_a_saved_one(tmp_path):
    source = INSTALLER.read_text()
    script = source.split("<<'ACCESS'\n", 1)[1].split("\nACCESS\n", 1)[0]
    env = {**os.environ, "XDG_CONFIG_HOME": str(tmp_path), "HOME": str(tmp_path)}
    config = tmp_path / "tweetnook/config.toml"

    def apply(host, explicit):
        subprocess.run(
            [sys.executable, "-", "manual", host, explicit],
            input=script,
            env=env,
            text=True,
            check=True,
            timeout=30,
        )
        return tomllib.loads(config.read_text()).get("web", {})

    assert apply("127.0.0.1", "false") == {"host": "127.0.0.1"}
    assert apply("0.0.0.0", "false") == {"host": "127.0.0.1"}
    # 0.0.0.0 is the configuration default, so a deliberate choice clears the key.
    assert apply("0.0.0.0", "true") == {}


def test_migration_addon_exact_version_and_custom_directories(installation, tmp_path):
    runtime = tmp_path / "custom runtime"
    binary = tmp_path / "custom bin"
    result = installation.run(
        "--no-service",
        "--legacy-migration",
        "--version",
        "1.2.3rc1",
        "--python",
        "/custom/python3.12",
        "--install-dir",
        str(runtime),
        "--bin-dir",
        str(binary),
    )
    assert result.returncode == 0, result.stderr
    assert installation.pip_installs()[0][-1] == "tweetnook[legacy-migration]==1.2.3rc1"
    assert "/custom/python3.12" in installation.events()[0]
    assert (binary / "tweetnook").is_file()


@pytest.mark.parametrize("kind", ["file", "symlink", "other-path"])
def test_existing_commands_are_not_replaced(installation, tmp_path, kind):
    existing = installation.launcher
    existing.parent.mkdir(parents=True)
    if kind == "symlink":
        existing.symlink_to(tmp_path / "missing-target")
    elif kind == "file":
        existing.write_text("keep this command")
    else:
        existing = executable(tmp_path / "other-bin/tweetnook", "exit 0\n")
    changes = {"PATH": f"{existing.parent}{os.pathsep}{os.defpath}"} if kind == "other-path" else {}
    result = installation.run("--no-service", **changes)
    assert result.returncode != 0
    assert "existing command" in result.stderr or "already on PATH" in result.stderr
    assert not installation.runtime.exists()
    assert existing.is_symlink() if kind == "symlink" else existing.is_file()


def test_unmanaged_runtime_is_preserved(installation):
    installation.runtime.mkdir(parents=True)
    sentinel = installation.runtime / "keep"
    sentinel.write_text("untouched")
    result = installation.run("--no-service")
    assert result.returncode != 0
    assert "unmanaged runtime" in result.stderr
    assert sentinel.read_text() == "untouched"


def test_package_failure_does_not_publish_launcher_and_can_be_retried(installation):
    result = installation.run("--no-service", TEST_FAIL_INSTALL="yes")
    assert result.returncode != 0
    assert not installation.launcher.exists()
    assert not (installation.runtime / ".install-lock").exists()
    result = installation.run("--no-service")
    assert result.returncode == 0, result.stderr
    assert installation.launcher.is_file()


def test_failed_cli_smoke_check_does_not_publish_launcher(installation):
    result = installation.run("--no-service", TEST_FAIL_HELP="yes")
    assert result.returncode != 0
    assert not installation.launcher.exists()


def test_installer_lock_prevents_overlapping_runs(installation):
    assert installation.run("--no-service").returncode == 0
    lock = installation.runtime / ".install-lock"
    lock.mkdir()
    result = installation.run("--no-service")
    assert result.returncode != 0
    assert "Another installer" in result.stderr
    assert lock.is_dir()


def test_interrupted_environment_creation_resumes_without_deleting_files(installation):
    result = installation.run("--no-service", TEST_FAIL_SEED="yes")
    assert result.returncode != 0
    sentinel = installation.runtime / "venv/keep"
    sentinel.write_text("diagnostic data")
    result = installation.run("--no-service")
    assert result.returncode == 0, result.stderr
    assert sentinel.read_text() == "diagnostic data"
    assert installation.launcher.is_file()


@pytest.mark.parametrize("uid", ["0", "1000"])
def test_linux_system_service_uses_dedicated_account_and_paths(installation, tmp_path, uid):
    homes = {
        f"XDG_{kind}_HOME": str(tmp_path / f"custom {kind}") for kind in ("DATA", "CONFIG", "CACHE")
    }
    bin_dir = tmp_path / "custom command directory"
    result = installation.run(
        "--service",
        "--details",
        "--bin-dir",
        str(bin_dir),
        TEST_OS="Linux",
        TEST_SYSTEMD="yes",
        TEST_UID=uid,
        **homes,
    )
    assert result.returncode == 0, result.stderr
    service = next(e for e in installation.events() if "install" in e and "service" in e)
    assert service[1] == str(installation.system_runtime / "venv/bin/python")
    assert service[2:7] == ["-I", "-m", "tweetnook", "service", "install"]
    for kind, option in (
        ("/var/lib", "--data-home"),
        ("/etc", "--config-home"),
        ("/var/cache", "--cache-home"),
    ):
        assert service[service.index(option) + 1] == kind
    assert service[service.index("--user") + 1] == "tweetnook"
    admin = installation.admin_events()
    assert ("sudo" in admin) == (uid != "0")
    assert sum(event.startswith("useradd ") for event in admin) == 1
    for path in ("/var/lib/tweetnook", "/etc/tweetnook", "/var/cache/tweetnook"):
        assert f"install -d -m 750 -o 999 -g 999 {path}" in admin
    assert (
        installation.system_runtime / ".tweetnook-installer"
    ).read_text().strip() == "tweetnook-system-installer-v1"
    assert "TweetNook is running" in result.stdout
    commands = [
        shlex.split(line.strip()) for line in result.stdout.splitlines() if line.startswith("    /")
    ]
    assert commands == [
        [str(bin_dir / "tweetnook"), "service", "status"],
        [str(bin_dir / "tweetnook"), "service", "restart"],
        [str(bin_dir / "tweetnook"), "update"],
    ]
    # Exercise both printed commands through PATH, including a custom bin directory.
    for index, command in enumerate(commands):
        events_path = tmp_path / f"command-{index}.jsonl"
        subprocess.run(
            command,
            env={"PATH": f"{bin_dir}{os.pathsep}{os.defpath}", "TEST_EVENTS": str(events_path)},
            capture_output=True,
            text=True,
            check=True,
            timeout=10,
        )
        event = json.loads(events_path.read_text())
        assert event[1] == service[1]
        assert event[2:] == ["-I", "-m", "tweetnook.system_install", *command[1:]]


def test_failed_service_activation_does_not_claim_running(installation):
    result = installation.run(
        "--service", TEST_OS="Linux", TEST_SYSTEMD="yes", TEST_SERVICE_EXIT="1"
    )
    assert result.returncode != 0
    assert "did not remain active" in result.stderr
    assert "TweetNook is running" not in result.stdout


def test_service_install_refuses_existing_personal_environment(installation):
    assert installation.run("--no-service").returncode == 0
    python = installation.runtime / "venv/bin/python"
    result = installation.run(
        "--service",
        TEST_OS="Linux",
        TEST_SYSTEMD="yes",
        TEST_PROCESSES=f"1234 {python} -I -m tweetnook serve",
    )
    assert result.returncode != 0
    assert "existing personal installation" in result.stderr
    assert not any("service" in event for event in installation.events())


def test_root_service_install_does_not_require_sudo_or_home(installation, tmp_path):
    (tmp_path / "commands/sudo").unlink()
    result = installation.run(TEST_OS="Linux", TEST_SYSTEMD="yes", TEST_UID="0", HOME="")
    assert result.returncode == 0, result.stderr
    assert "TweetNook is running" in result.stdout
    assert "sudo" not in installation.admin_events()
    assert (installation.system_bin / "tweetnook").is_file()


def test_older_package_cannot_publish_system_launcher(installation):
    result = installation.run(
        "--service", TEST_OS="Linux", TEST_SYSTEMD="yes", TEST_UID="0", TEST_OLD_PACKAGE="yes"
    )
    assert result.returncode != 0
    assert "does not support system-wide installation" in result.stderr
    assert not installation.admin_events()
    assert not (installation.system_bin / "tweetnook").exists()


@pytest.mark.parametrize(
    "account",
    ["tweetnook:x:0:0::/var/lib/tweetnook:{shell}", "tweetnook:x:999:999::/home/existing:{shell}"],
)
def test_existing_incompatible_account_is_not_changed(installation, tmp_path, account):
    result = installation.run(
        "--service",
        TEST_OS="Linux",
        TEST_SYSTEMD="yes",
        TEST_UID="0",
        TEST_ACCOUNT=account.format(shell=tmp_path / "commands/nologin"),
    )
    assert result.returncode != 0
    assert "incompatible tweetnook account" in result.stderr
    assert not installation.admin_events()
    assert not (installation.system_bin / "tweetnook").exists()


def test_interrupted_system_install_reuses_compatible_account(installation, tmp_path):
    result = installation.run(
        "--service",
        TEST_OS="Linux",
        TEST_SYSTEMD="yes",
        TEST_UID="0",
        TEST_ACCOUNT=f"tweetnook:x:999:999::/var/lib/tweetnook:{tmp_path / 'commands/nologin'}",
    )
    assert result.returncode == 0, result.stderr
    assert not any(event.startswith("useradd ") for event in installation.admin_events())


def test_account_creation_failure_does_not_publish_command(installation, tmp_path):
    executable(tmp_path / "commands/useradd", "exit 17\n")
    result = installation.run("--service", TEST_OS="Linux", TEST_SYSTEMD="yes", TEST_UID="0")
    assert result.returncode == 17
    assert not (installation.system_bin / "tweetnook").exists()
    assert not (installation.system_runtime / ".install-lock").exists()


@pytest.mark.parametrize("unsafe", [{"TEST_OWNER": "1000"}, {"TEST_MODE": "775"}])
def test_system_install_refuses_user_replaceable_runtime_paths(installation, tmp_path, unsafe):
    result = installation.run(
        "--service",
        TEST_OS="Linux",
        TEST_SYSTEMD="yes",
        TEST_UID="0",
        TEST_UNSAFE_PARENT=str(tmp_path),
        **unsafe,
    )
    assert result.returncode != 0
    assert "root-owned and not writable by other users" in result.stderr
    assert not installation.system_runtime.exists()
    assert not (installation.system_bin / "tweetnook").exists()
    assert not installation.admin_events()


def test_uv_bootstrap_is_private_and_does_not_edit_profiles(installation, tmp_path):
    # Mask the uv on PATH and emulate the official download without network access.
    commands = tmp_path / "commands"
    uv = commands / "uv"
    private_uv = tmp_path / "bootstrap-uv"
    uv.rename(private_uv)
    installer = tmp_path / "download.sh"
    installer.write_text(
        'mkdir -p "$UV_UNMANAGED_INSTALL"\n'
        f'cp {shlex.quote(str(private_uv))} "$UV_UNMANAGED_INSTALL/uv"\n'
    )
    executable(
        commands / "curl",
        f'cp {shlex.quote(str(installer))} "${{@:$#}}"\n',
    )
    result = installation.run("--no-service")
    assert result.returncode == 0, result.stderr
    assert (installation.runtime / "bootstrap/uv").exists()
    assert not (installation.launcher.parent.parent.parent / ".profile").exists()


@pytest.mark.parametrize("answers", ["q\n", "\nq\n", "\n\nn\n", "\n\nq\n", "\x04"])
def test_interactive_cancellation_makes_no_changes(installation, tmp_path, answers):
    code, output = installation.interactive(answers, TEST_OS="Linux", TEST_SYSTEMD="yes")
    assert code == 0, output
    assert "Installation cancelled. No changes made." in output
    assert not installation.events()
    assert not installation.admin_events()
    assert not installation.system_runtime.exists()
    assert not list(tmp_path.glob("tweetnook-install.*"))


def test_interactive_invalid_choices_retry_and_review_once(installation):
    code, output = installation.interactive(
        "7\n1\n3\n\nmaybe\ny\n", TEST_OS="Linux", TEST_SYSTEMD="yes"
    )
    assert code == 0, output
    assert "Enter 1 or 2, or q to cancel." in output
    assert "Enter y to continue or n to cancel" in output
    assert output.count("Ready to install") == 1
    assert output.count("TweetNook installer") == 1
    assert "TweetNook is running" in output


def test_compact_success_hides_dependency_and_service_noise(installation, tmp_path):
    result = installation.run("--service", TEST_OS="Linux", TEST_SYSTEMD="yes")
    assert result.returncode == 0, result.stderr
    assert "Downloading dependency metadata" not in result.stdout
    assert "Created symlink" not in result.stdout
    assert "enabled and restarted" not in result.stdout
    assert "Installation details" not in result.stdout
    assert result.stdout.count("TweetNook is running") == 1
    assert "http://192.0.2.10:8000" in result.stdout
    assert "<server-or-container-IP>" not in result.stdout
    assert "\x1b" not in result.stdout
    assert not list(tmp_path.glob("tweetnook-install.*"))


def test_http_startup_failure_retains_diagnostics_without_success(installation, tmp_path):
    result = installation.run("--service", TEST_OS="Linux", TEST_SYSTEMD="yes", TEST_WEB_FAIL="1")
    assert result.returncode == 4
    assert "TweetNook is running" not in result.stdout
    assert "✗ Start the web app" in result.stdout
    assert "web app did not respond" in result.stderr
    assert "Diagnostic log:" in result.stderr
    assert "journalctl -u tweetnook" in result.stderr
    assert "enabled and restarted" not in result.stderr
    logs = list(tmp_path.glob("tweetnook-install.*"))
    assert len(logs) == 1
    assert "web app did not respond" in logs[0].read_text()
    assert logs[0].stat().st_mode & 0o777 == 0o600
    assert not (installation.system_runtime / ".install-lock").exists()


@pytest.mark.parametrize(
    ("status", "expected", "excluded"),
    [
        (
            "unknown http://127.0.0.1:9123 9123",
            "Open that IP address on port 9123",
            "Open in your browser to finish setup",
        ),
        (
            "local http://[::1]:9123 9123",
            "browser on this server",
            "hostname -I",
        ),
    ],
)
def test_local_and_unknown_addresses_have_honest_guidance(installation, status, expected, excluded):
    result = installation.run(
        "--service", TEST_OS="Linux", TEST_SYSTEMD="yes", TEST_WEB_STATUS=status
    )
    assert result.returncode == 0, result.stderr
    assert expected in result.stdout
    assert excluded not in result.stdout


def test_terminal_shows_the_logo_and_colors(installation):
    code, output = installation.interactive("\n\n", TERM="xterm-256color")
    assert code == 0, output
    # The arch is the accent color, inside a body in the terminal's own.
    assert '\x1b[38;5;39md888Y""Y888b\x1b[0m\x1b[1m  8888' in output
    assert "\x1b[32m✓\x1b[0m Install TweetNook" in output
    # Each step's row is redrawn in place while it works.
    assert "\r\x1b[?7l  \x1b[38;5;39m⠋\x1b[0m Install TweetNook" in output


def test_no_color_keeps_the_logo_without_colors(installation):
    code, output = installation.interactive("\n\n", TERM="xterm-256color", NO_COLOR="1")
    assert code == 0, output
    assert '8888  d888Y""Y888b  8888' in output
    assert not re.search(r"\x1b\[[0-9;]*m", output)


def test_output_that_is_not_a_terminal_is_plain(installation):
    result = installation.run(TERM="xterm-256color")
    assert result.returncode == 0, result.stderr
    assert "TweetNook installer" in result.stdout
    assert "88888" not in result.stdout
    assert "\x1b" not in result.stdout and "\r" not in result.stdout


def test_package_failure_exposes_the_error_and_preserves_exit_status(installation):
    result = installation.run("--no-service", TEST_FAIL_INSTALL="1")
    assert result.returncode == 9
    assert "✗ Install TweetNook" in result.stdout
    assert "Simulated package download failed" in result.stderr
    assert "Diagnostic log:" in result.stderr
    assert "TweetNook is installed" not in result.stdout


def test_malformed_address_check_result_cannot_claim_success(installation):
    result = installation.run(
        "--service", TEST_OS="Linux", TEST_SYSTEMD="yes", TEST_WEB_STATUS="invalid"
    )
    assert result.returncode != 0
    assert "invalid address" in result.stderr
    assert "TweetNook is running" not in result.stdout


def test_ctrl_c_during_installation_preserves_log_and_releases_lock(installation, tmp_path):
    code, output = installation.interactive(
        "\n\n\n",
        interrupt_at="Prepare Python environment",
        TEST_PAUSE_UV="1",
        TERM="xterm-256color",
    )
    assert code == 130, output
    assert "✗ Prepare Python environment" in output
    assert "Diagnostic log:" in output
    assert "TweetNook is installed" not in output
    assert not (installation.runtime / ".install-lock").exists()
    assert len(list(tmp_path.glob("tweetnook-install.*"))) == 1


@pytest.mark.parametrize(
    ("args", "changes", "status", "message"),
    [
        ((), {"TEST_OS": "Linux", "TEST_SYSTEMD": "yes"}, 0, "TweetNook is running"),
        (("--help",), {}, 0, "Usage: bash install.sh"),
        (("--version", "not-a-version"), {}, 1, "--version must be a version number"),
    ],
)
def test_pasting_in_root_login_shell_preserves_history_options_and_shell(
    installation, args, changes, status, message
):
    result = installation.pasted(*args, TEST_UID="0", **changes)
    assert result.returncode == 0, result.stderr
    if status == 0:
        assert message in result.stdout
    else:
        assert f"Error: {message}" in result.stderr
    assert "event not found" not in result.stderr
    parent = next(line for line in result.stdout.splitlines() if line.startswith("PARENT_ALIVE:"))
    _marker, code, flags = parent.split(":")
    assert int(code) == status
    assert "H" in flags and "i" in flags
    assert "e" not in flags and "u" not in flags
    assert "PARENT_PATH:" in result.stdout
    assert "trap --" not in result.stdout


def test_outer_and_embedded_installer_bash_syntax():
    source = INSTALLER.read_text()
    assert source.isascii(), "Pasted UTF-8 source is corrupted by Bash 3.2 readline in C locales."
    body = source.split("<<'TWEETNOOK_INSTALL_SCRIPT' || :\n", 1)[1].rsplit(
        "\nTWEETNOOK_INSTALL_SCRIPT\n", 1
    )[0]
    for args in ([str(INSTALLER)], ["-c", body]):
        result = subprocess.run(["/bin/bash", "-n", *args], capture_output=True, text=True)
        assert result.returncode == 0, result.stderr


def test_non_root_service_paste_elevates_without_a_file(installation, tmp_path):
    result = installation.pasted(TEST_OS="Linux", TEST_SYSTEMD="yes")
    assert "Needs administrator access." in result.stdout
    assert "sudo" in installation.admin_events()
    assert (
        installation.system_runtime / ".tweetnook-installer"
    ).read_text().strip() == "tweetnook-system-installer-v1"
    assert "PARENT_ALIVE:0:" in result.stdout
    assert not list(tmp_path.glob("tweetnook-install-source.*"))


def test_interrupt_during_elevation_does_not_claim_nothing_changed(installation, tmp_path):
    # The elevated install may already have changed the system when Ctrl-C arrives.
    (tmp_path / "commands/sudo").write_text('#!/bin/bash\nkill -INT "$PPID"\nexit 130\n')
    result = installation.run(TEST_OS="Linux", TEST_SYSTEMD="yes")
    assert result.returncode == 130
    assert "No changes made" not in result.stdout
    assert not list(tmp_path.glob("tweetnook-install-source.*"))


@pytest.mark.parametrize("run", ["run", "pasted"])
def test_refused_sudo_stops_the_install_and_removes_the_handoff(installation, tmp_path, run):
    (tmp_path / "commands/sudo").write_text("#!/bin/bash\nexit 7\n")
    result = getattr(installation, run)(TEST_OS="Linux", TEST_SYSTEMD="yes")
    if run == "run":
        assert result.returncode == 7
    else:
        assert "PARENT_ALIVE:7:" in result.stdout
    assert not installation.system_runtime.exists()
    assert not list(tmp_path.glob("tweetnook-install-source.*"))


def test_private_python_is_preferred_with_a_fallback(installation, tmp_path):
    preferences = tmp_path / "events.jsonl.preference"
    result = installation.run("--no-service", TEST_NO_MANAGED_PYTHON="1")
    assert result.returncode == 0, result.stderr
    assert preferences.read_text().split() == ["only-managed", "any"]


def test_requested_python_may_be_any_installed_one(installation, tmp_path):
    result = installation.run("--no-service", "--python", "/usr/bin/python3.13")
    assert result.returncode == 0, result.stderr
    assert (tmp_path / "events.jsonl.preference").read_text().split() == ["any"]


def test_service_account_matches_through_a_linked_directory(installation, tmp_path):
    # Red Hat's sudo finds /sbin/nologin where a root shell finds /usr/sbin/nologin.
    (tmp_path / "sbin").symlink_to(tmp_path / "commands")
    account = f"tweetnook:x:999:999::/var/lib/tweetnook:{tmp_path / 'sbin/nologin'}"
    result = installation.run(TEST_ACCOUNT=account, **ROOT_LINUX)
    assert result.returncode == 0, result.stderr
    assert "TweetNook is running" in result.stdout


def test_missing_tar_is_named(installation, tmp_path):
    commands = tmp_path / "commands"
    (commands / "uv").unlink()
    # A PATH without the system's own directories, where every Unix has tar.
    for name in ("bash", "cat", "sed", "tail", "wc", "mktemp", "mkdir", "rmdir", "rm", "dirname"):
        (commands / name).symlink_to(shutil.which(name))
    (commands / "basename").symlink_to(shutil.which("basename"))
    result = installation.run("--no-service", PATH=str(commands))
    assert result.returncode != 0
    assert "Install tar, then rerun this installer." in result.stderr


def test_sudo_keeps_proxy_settings_without_showing_them(installation, tmp_path):
    proxy = "http://user:p$ss@proxy.example:3128"
    executable(tmp_path / "commands/nologin", "exit 1\n")
    # The first command only the elevated copy runs records what reached it.
    executable(
        tmp_path / "commands/useradd",
        f'printf "%s" "$https_proxy" > {shlex.quote(str(tmp_path / "proxy"))}\n'
        'touch "$TEST_ACCOUNT_CREATED"\n',
    )
    sudo = tmp_path / "commands/sudo"
    sudo.write_text(
        sudo.read_text().replace("unset", 'printf "%s\\n" "$*" >> "$TEST_ADMIN_EVENTS"\nunset')
    )
    result = installation.run(TEST_OS="Linux", TEST_SYSTEMD="yes", https_proxy=proxy)
    assert result.returncode == 0, result.stderr
    assert (tmp_path / "proxy").read_text() == proxy
    assert not any("proxy.example" in event for event in installation.admin_events())


def test_path_hint_uses_the_users_path_not_sudos(installation, tmp_path):
    commands = f"{tmp_path / 'commands'}{os.pathsep}{os.defpath}"
    installation.system_bin.mkdir()
    linux = {"TEST_OS": "Linux", "TEST_SYSTEMD": "yes", "TEST_SUDO_PATH": commands}
    result = installation.run(PATH=f"{installation.system_bin}{os.pathsep}{commands}", **linux)
    assert result.returncode == 0, result.stderr
    assert "add its directory to PATH" not in result.stdout


def test_early_error_has_its_own_line_and_no_empty_log(installation, tmp_path):
    assert installation.run("--no-service").returncode == 0
    (installation.runtime / ".install-lock").mkdir()
    code, output = installation.interactive("\n\n", TERM="xterm-256color")
    assert code == 1
    error = next(line for line in output.splitlines() if "Another installer" in line)
    assert "Check requirements" not in error
    assert "Diagnostic log" not in output
    assert not list(tmp_path.glob("tweetnook-install.*"))


@pytest.mark.parametrize(
    ("status", "warned"),
    [
        ("network http://192.0.2.10:8000 8000 open", True),
        ("network http://192.0.2.10:8000 8000 password", False),
        ("local http://127.0.0.1:8000 8000 open", False),
    ],
)
def test_open_network_service_says_no_password_is_set(installation, status, warned):
    result = installation.run(TEST_WEB_STATUS=status, **ROOT_LINUX)
    assert result.returncode == 0, result.stderr
    assert ("No password is set yet" in result.stdout) == warned


@pytest.mark.parametrize("access", ["local", "network"])
def test_new_personal_install_open_to_the_network_mentions_a_password(installation, access):
    result = installation.run("--no-service", "--access", access)
    assert result.returncode == 0, result.stderr
    assert ("Until you add a password" in result.stdout) == (access == "network")
