"""A sandbox that runs the installer without network, sudo, or a real archive."""

from __future__ import annotations

import json
import os
import pty
import select
import shlex
import signal
import subprocess
import sys
import time
from pathlib import Path

import pytest

INSTALLER = Path(__file__).resolve().parents[2] / "install.sh"


FAKE_PYTHON = """\
import json
import os
import shutil
import sys
import time
import zipfile
from pathlib import Path

args = sys.argv[1:]
with open(os.environ['TEST_EVENTS'], 'a') as log:
    log.write(json.dumps(['python', sys.argv[0], *args]) + '\\n')
if args[:1] == ['-I']:
    args = args[1:]
root = Path(sys.argv[0]).parent.parent
if args[:1] == ['-c']:
    if 'importlib.metadata' in args[1]:
        state = root / 'installed-version'
        if not state.exists():
            sys.exit(1)
        print(state.read_text())
    elif 'tweetnook.system_install' in args[1]:
        sys.exit(1 if os.environ.get('TEST_OLD_PACKAGE') else 0)
    elif 'sys.prefix' not in args[1]:
        raise AssertionError(args)
elif args[:2] == ['-m', 'pip']:
    if '--version' in args:
        sys.exit(0 if (root / 'pip-ready').exists() else 1)
    if os.environ.get('TEST_FAIL_INSTALL'):
        print('Simulated package download failed.', file=sys.stderr)
        sys.exit(9)
    print('Downloading dependency metadata ...')
    requirement = args[-1]
    latest = os.environ.get('TEST_LATEST', '9.8.7')
    version = requirement.split('==')[-1] if '==' in requirement else latest
    if 'download' in args:
        wheel = Path(args[args.index('--dest') + 1]) / f'tweetnook-{version}-py3-none-any.whl'
        with zipfile.ZipFile(wheel, 'w') as package:
            package.writestr('tweetnook/storage/schema.py', 'SCHEMA_VERSION = 15')
        sys.exit()
    if os.environ.get('TEST_PAUSE_UPDATE') and '--upgrade' in args:
        time.sleep(3)
    (root / 'installed-version').write_text(version)
    packages = root / 'lib/python3.12/site-packages'
    for old in packages.glob('tweetnook-*.dist-info'):
        shutil.rmtree(old)
    (packages / f'tweetnook-{version}.dist-info').mkdir(parents=True)
    (packages / f'tweetnook-{version}.dist-info/METADATA').touch()
    if '[legacy-migration]' in requirement:
        (packages / 'lancedb').mkdir(exist_ok=True)
elif args[:1] == ['-m'] and args[1] in ('tweetnook', 'tweetnook.system_install'):
    if args[2:] == ['--version']:
        print('tweetnook ' + (root / 'installed-version').read_text())
    elif args[2:] == ['--help']:
        sys.exit(5 if os.environ.get('TEST_FAIL_HELP') else 0)
    elif args[2:4] == ['service', 'install']:
        print('Created symlink /etc/systemd/system/example.service')
        print('TweetNook service enabled and restarted.')
    elif args[2:4] != ['service', 'install'] and args[2:] not in (
        ['serve'], ['update'], ['service', 'restart'], ['service', 'status']
    ):
        raise AssertionError(args)
elif args[:1] == ['-']:
    sys.prefix = str(root)
    source = sys.stdin.read()
    if 'update_config_values' in source:
        pass  # The access script is exercised against real config in its own test.
    elif 'def wait_for_web(' in source:
        if os.environ.get('TEST_WEB_FAIL'):
            print('The web app did not respond on port 8000.', file=sys.stderr)
            sys.exit(4)
        print(os.environ.get('TEST_WEB_STATUS', 'network http://192.0.2.10:8000 8000'))
    else:
        sys.argv = args
        exec(compile(source, '<installer-check>', 'exec'))
else:
    raise AssertionError(args)
"""


FAKE_UV = """\
import json
import os
import shutil
import sys
import time
from pathlib import Path

args = sys.argv[1:]
if os.environ.get('TEST_PAUSE_UV'):
    time.sleep(4)
with open(os.environ['TEST_EVENTS'], 'a') as log:
    log.write(json.dumps(['uv', *args, os.environ.get('UV_PYTHON_INSTALL_DIR')]) + '\\n')
with open(os.environ['TEST_EVENTS'] + '.preference', 'a') as log:
    log.write(os.environ.get('UV_PYTHON_PREFERENCE', 'any') + '\\n')
if os.environ.get('TEST_NO_MANAGED_PYTHON') and 'UV_PYTHON_PREFERENCE' in os.environ:
    sys.exit(2)
if 'venv' in args:
    root = Path(args[-1])
    root.mkdir(exist_ok='--allow-existing' in args)
    if os.environ.get('TEST_FAIL_SEED'):
        sys.exit(8)
    (root / 'bin').mkdir(exist_ok=True)
    (root / 'bin/python').unlink(missing_ok=True)
    (root / 'pyvenv.cfg').write_text('home = fake\\n')
    shutil.copy(os.environ['TEST_PYTHON'], root / 'bin/python')
    (root / 'pip-ready').touch()
elif 'pip' in args:
    python = Path(args[args.index('--python') + 1])
    (python.parent.parent / 'pip-ready').touch()
else:
    raise AssertionError(args)
"""


def executable(path: Path, body: str, *, python: bool = False) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text((f"#!{sys.executable}\n" if python else "#!/bin/bash\n") + body)
    path.chmod(0o755)
    return path


@pytest.fixture
def installation(tmp_path):
    home = tmp_path / "home with spaces 'quote' $literal"
    home.mkdir()
    commands = tmp_path / "commands"
    commands.mkdir()
    events = tmp_path / "events.jsonl"
    fake_python = executable(tmp_path / "fake-python", FAKE_PYTHON, python=True)
    fake_uv = executable(commands / "uv", FAKE_UV, python=True)
    executable(
        commands / "uname",
        """\
if [[ $1 == -m ]]; then echo "${TEST_MACHINE:-x86_64}"
else echo "${TEST_OS:-Darwin}"
fi
""",
    )
    executable(commands / "getconf", 'echo "${TEST_BITS:-64}"\n')
    executable(commands / "ldd", 'echo "${TEST_LIBC:-ldd (GNU libc) 2.41}"\n')
    executable(commands / "sw_vers", 'echo "${TEST_MACOS:-15.2}"\n')
    executable(
        commands / "id",
        'if [[ $1 == -u ]]; then echo "${TEST_UID:-1000}"; else echo archiver; fi\n',
    )
    executable(
        commands / "systemctl",
        """\
if [[ $* == *LoadState* ]]; then echo "${TEST_UNIT_STATE:-not-found}"
elif [[ $* == *ExecStart* ]]; then
    if [[ ${TEST_UNIT_PYTHON:-} ]]; then
        echo "{ path=$TEST_UNIT_PYTHON ; argv[]=$TEST_UNIT_PYTHON -m tweetnook serve ; pid=0 }"
    fi
elif [[ $* == *Version* ]]; then
    [[ ${TEST_SYSTEMD:-no} == yes ]] || exit 1
    echo 256
elif [[ $1 == is-active ]]; then exit "${TEST_SERVICE_EXIT:-0}"
elif [[ $1 == stop || $1 == start ]]; then printf "systemctl %s\\n" "$*" >> "$TEST_ADMIN_EVENTS"
else exit 99
fi
""",
    )
    executable(
        commands / "sudo",
        """\
printf "sudo\\n" >> "$TEST_ADMIN_EVENTS"
unset http_proxy https_proxy
exec env TEST_UID=0 PATH="${TEST_SUDO_PATH:-$PATH}" "$@"
""",
    )
    executable(
        commands / "getent",
        """\
if [[ ${TEST_ACCOUNT:-} ]]; then printf '%s\\n' "$TEST_ACCOUNT"
elif [[ -f $TEST_ACCOUNT_CREATED ]]; then
    printf 'tweetnook:x:999:999::/var/lib/tweetnook:%s\\n' "$(command -v nologin)"
else exit 2
fi
""",
    )
    executable(
        commands / "useradd",
        'printf "useradd %s\\n" "$*" >> "$TEST_ADMIN_EVENTS"\ntouch "$TEST_ACCOUNT_CREATED"\n',
    )
    executable(
        commands / "install",
        'printf "install %s\\n" "$*" >> "$TEST_ADMIN_EVENTS"\n',
    )
    executable(commands / "nologin", "exit 1\n")
    executable(
        commands / "runuser",
        '[[ $1 == -u && $3 == -- ]] || exit 98\nshift 3\nexec "$@"\n',
    )
    executable(
        commands / "stat",
        """\
if [[ $2 == %u ]]; then
    case "$3" in
        /var/lib/tweetnook|/etc/tweetnook|/var/cache/tweetnook) echo 999 ;;
        *)
            if [[ $3 == "${TEST_UNSAFE_PARENT:-}" ]]; then
                echo "${TEST_OWNER:-0}"
            else echo 0
            fi ;;
    esac
elif [[ $2 == %a ]]; then
    if [[ $3 == "${TEST_UNSAFE_PARENT:-}" ]]; then echo "${TEST_MODE:-755}"; else echo 755; fi
else exit 99
fi
""",
    )
    executable(commands / "ps", 'printf "%s\\n" "${TEST_PROCESSES:-}"\n')
    env = {
        "HOME": str(home),
        "TMPDIR": str(tmp_path),
        "PATH": f"{commands}{os.pathsep}{os.defpath}",
        "TEST_EVENTS": str(events),
        "TEST_PYTHON": str(fake_python),
        "TEST_UV": str(fake_uv),
        "TEST_ADMIN_EVENTS": str(tmp_path / "admin-events"),
        "TEST_ACCOUNT_CREATED": str(tmp_path / "account-created"),
    }

    class Installation:
        runtime = home / ".local/share/tweetnook-runtime"
        launcher = home / ".local/bin/tweetnook"
        system_runtime = tmp_path / "system runtime"
        system_bin = tmp_path / "system bin"

        def system_args(self, args, changes):
            # Keep system runtime/launcher writes inside this sandbox. Account and
            # state-directory provisioning commands are fakes, never host mutations.
            if changes.get("TEST_OS") == "Linux" and changes.get("TEST_SYSTEMD") == "yes":
                if "--no-service" not in args:
                    if "--install-dir" not in args:
                        args = (*args, "--install-dir", str(self.system_runtime))
                    if "--bin-dir" not in args:
                        args = (*args, "--bin-dir", str(self.system_bin))
            return args

        def run(self, *args, **changes):
            return self.run_exactly(*self.system_args(args, changes), **changes)

        def run_exactly(self, *args, **changes):
            return subprocess.run(
                ["/bin/bash", str(INSTALLER), *args],
                env={**env, **changes},
                stdin=subprocess.DEVNULL,
                capture_output=True,
                text=True,
                timeout=20,
                cwd=tmp_path,
            )

        def pasted(self, *args, **changes):
            args = self.system_args(args, changes)
            source = INSTALLER.read_text()
            # -i enables real interactive history expansion even with piped stdin.
            # The trailing commands must still run after installer exit/error.
            commands = (
                "set -H\n"
                f"set -- {shlex.join(args)}\n"
                f"{source}\n"
                'printf "PARENT_ALIVE:%s:%s\\n" "$?" "$-"\n'
                'printf "PARENT_PATH:%s\\n" "$PATH"\n'
                "trap -p EXIT INT TERM\n"
                "exit 0\n"
            )
            return subprocess.run(
                ["/bin/bash", "--noprofile", "--norc", "--login", "-i"],
                input=commands,
                env={**env, **changes},
                capture_output=True,
                text=True,
                timeout=20,
                cwd=tmp_path,
            )

        def hang_up_at(self, text, **changes):
            """Close a real controlling terminal mid-run, as a dropped SSH connection does."""
            args = self.system_args((), changes)
            pid, master = pty.fork()
            if pid == 0:
                os.chdir(tmp_path)
                environment = {**env, "TERM": "xterm", **changes}
                os.execve(
                    "/bin/bash", ["/bin/bash", str(INSTALLER), "--service", *args], environment
                )
            output = b""
            while text not in output.decode(errors="ignore"):
                output += os.read(master, 4096)
            time.sleep(0.5)
            os.close(master)
            os.waitpid(pid, 0)
            # The installer's own shell outlives the one that was reading the script.
            deadline = time.monotonic() + 10
            while (self.system_runtime / ".install-lock").exists():
                assert time.monotonic() < deadline, "The installer never cleaned up."
                time.sleep(0.1)

        def interactive(self, choice, *, interrupt_at=None, args=(), **changes):
            master, slave = pty.openpty()
            process = None
            try:
                process = subprocess.Popen(
                    ["/bin/bash", str(INSTALLER), *self.system_args(args, changes)],
                    env={**env, **changes},
                    stdin=slave,
                    stdout=slave,
                    stderr=slave,
                    cwd=tmp_path,
                    start_new_session=True,
                )
                os.close(slave)
                slave = None
                os.write(master, choice.encode())
                output = b""
                deadline = time.monotonic() + 20
                while True:
                    readable, _, _ = select.select(
                        [master], [], [], max(0, deadline - time.monotonic())
                    )
                    if not readable:
                        raise AssertionError(f"Interactive installer timed out: {output.decode()}")
                    try:
                        chunk = os.read(master, 4096)
                    except OSError:
                        break  # The terminal reports EIO when its slave closes on Linux.
                    if not chunk:
                        break
                    output += chunk
                    if interrupt_at and interrupt_at in output.decode(errors="ignore"):
                        os.killpg(process.pid, signal.SIGINT)
                        interrupt_at = None
                return process.wait(timeout=2), output.decode()
            finally:
                if process is not None and process.poll() is None:
                    process.kill()
                    process.wait()
                os.close(master)
                if slave is not None:
                    os.close(slave)

        def events(self):
            return (
                [json.loads(line) for line in events.read_text().splitlines()]
                if events.exists()
                else []
            )

        def access_writes(self):
            return [
                e[4:]
                for e in self.events()
                if e[0] == "python" and e[2:4] == ["-I", "-"] and len(e) == 7
            ]

        def pip_installs(self):
            return [e for e in self.events() if e[0] == "python" and "install" in e and "pip" in e]

        def admin_events(self):
            path = Path(env["TEST_ADMIN_EVENTS"])
            return path.read_text().splitlines() if path.exists() else []

    return Installation()


ROOT_LINUX = {"TEST_OS": "Linux", "TEST_SYSTEMD": "yes", "TEST_UID": "0"}
