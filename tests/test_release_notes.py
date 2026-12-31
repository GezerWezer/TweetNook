"""The publishing workflow's own scripts: release notes, and keeping pre-releases apart."""

import os
import re
import subprocess
import textwrap
from pathlib import Path

import pytest

WORKFLOW = Path(__file__).parents[1] / ".github/workflows/release.yml"


def _step_script(name: str) -> str:
    step = WORKFLOW.read_text().split(f"      - name: {name}\n", 1)[1]
    script = step.split("        run: |\n", 1)[1]
    return textwrap.dedent(re.split(r"^ {0,8}\S", script, maxsplit=1, flags=re.M)[0])


def _run_step(name: str, cwd: Path, **env: str) -> None:
    subprocess.run(
        ["bash", "-eu", "-c", _step_script(name)],
        cwd=cwd,
        env={**os.environ, "RUNNER_TEMP": str(cwd), **env},
        check=True,
        capture_output=True,
        text=True,
    )


def test_published_release_notes_include_upgrade_notes(tmp_path):
    (tmp_path / "CHANGELOG.md").write_text(
        "## [1.3.0] - 2026-11-02\n\n"
        "### Upgrade notes\n\nBack up the database before upgrading.\n\n"
        "### Added\n\nCatch up imported likes.\n\n"
        "### Changed\n\nPreserve playback positions.\n\n"
        "### Fixed\n\nKeep saved media.\n\n"
        "### Internal\n\nDo not publish this section.\n\n"
        "## [1.2.0] - 2026-10-25\n\n"
        "### Fixed\n\nDo not repeat the previous release.\n"
    )
    _run_step(
        "Prepare release notes",
        tmp_path,
        TAG="v1.3.0",
        REPOSITORY="example/tweetnook",
        PRERELEASE="false",
    )

    assert (tmp_path / "release-notes.md").read_text().strip() == (
        "### Upgrade notes\n\nBack up the database before upgrading.\n\n"
        "### Added\n\nCatch up imported likes.\n\n"
        "### Changed\n\nPreserve playback positions.\n\n"
        "### Fixed\n\nKeep saved media.\n\n\n"
        "TweetNook is free and open source. If you find it useful, you can "
        "[support it on GitHub Sponsors](https://github.com/sponsors/GezerWezer)."
    )


@pytest.mark.parametrize(
    ("tag", "kind", "previous"),
    [
        ("v1.7.0rc1", "--prerelease", "v1.6.0"),
        ("v1.7.0rc2", "--prerelease", "v1.7.0rc1"),
        ("v1.7.0", "--latest", "v1.6.0"),
        ("v1.7.1", "--latest", "v1.7.0"),
        ("v1.8.0b1", "--prerelease", "v1.7.1"),
    ],
)
def test_only_a_plain_version_becomes_the_latest_release(tmp_path, tag, kind, previous):
    def git(*args: str) -> None:
        identity = ["-c", "user.name=Test", "-c", "user.email=test@example.com"]
        subprocess.run(["git", *identity, *args], cwd=tmp_path, check=True, capture_output=True)

    git("init")
    tags = ["v1.6.0", "v1.7.0rc1", "v1.7.0rc2", "v1.7.0", "v1.7.1", "v1.8.0b1"]
    for each in tags[: tags.index(tag) + 1]:
        git("commit", "--allow-empty", "--no-gpg-sign", "-m", each)
        git("-c", "tag.gpgSign=false", "tag", each)
    (tmp_path / "CHANGELOG.md").write_text(f"## [{tag[1:]}] - 2027-01-02\n\n### Fixed\n\nA bug.\n")
    output = tmp_path / "output"
    _run_step("Tell a pre-release from a release", tmp_path, TAG=tag, GITHUB_OUTPUT=str(output))
    prerelease = output.read_text().strip().removeprefix("prerelease=")
    _run_step(
        "Prepare release notes",
        tmp_path,
        TAG=tag,
        REPOSITORY="example/tweetnook",
        PRERELEASE=prerelease,
    )
    gh = tmp_path / "gh"
    gh.write_text('#!/bin/sh\nprintf "%s\\n" "$@" > gh-arguments\n')
    gh.chmod(0o755)
    _run_step(
        "Create GitHub Release",
        tmp_path,
        TAG=tag,
        GH_REPO="example/tweetnook",
        PRERELEASE=prerelease,
        PATH=f"{tmp_path}{os.pathsep}{os.environ['PATH']}",
    )

    arguments = (tmp_path / "gh-arguments").read_text().splitlines()
    assert [each for each in arguments if each in {"--prerelease", "--latest"}] == [kind]
    assert f"Full changelog: [{previous}...{tag}]" in (tmp_path / "release-notes.md").read_text()
    # The demo job goes by the same answer.
    assert prerelease == ("true" if kind == "--prerelease" else "false")
