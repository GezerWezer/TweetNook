# Releases

Release work follows the [publishing checklist](../PUBLISH.md). Keep the package version, changelog, docs, generated browser assets and tag in agreement before publication.

## Build inputs

`pyproject.toml` uses Hatchling and defines the package, runtime dependencies, extras and source-distribution file list. `tweetnook/__init__.py` also carries the version. Wheels ship the Python application and bundled web assets; the source distribution includes maintained docs and the asset-build inputs.

Node isn't a runtime dependency. If browser dependency sources changed, build `web-tools` before packaging and include the generated vendor/CSS files and licenses. Regenerate Setup help when the cookie guide changes.

## Validation

```bash
uv sync --group dev
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run python scripts/build_setup_help.py
uv build
uvx twine check dist/*
```

Review expected artifacts in `dist/`, inspect wheel/sdist contents and install the wheel into a clean environment. Verify `tweetnook --version`, representative `--help`, server-first Setup, and optional-dependency behavior. Use temporary XDG roots so packaging checks don't change a personal archive.

## Updating across versions

`tweetnook update` runs the code of the version being replaced, so it can't learn anything about the new one. It stops the service, installs the package, then runs `tweetnook service finish-update --from-version OLD` from the new package. That hidden command starts the service, waits for the Web app, checks for a failed archive upgrade, and prints the result.

Every later release must keep that command's name and option, because older updaters call them. Put new post-install checks inside it. Data changes still belong in schema migrations, which run in a transaction, and the command must stay safe to run twice. If the installed version doesn't have the command, the updater starts the service itself and can't report an archive upgrade.

## Automation

A pushed `v*` tag triggers `.github/workflows/release.yml`:

1. Run the CI workflow (`.github/workflows/ci.yml`); nothing below starts unless it passes.
2. Build distributions and run Twine validation.
3. Publish through the protected PyPI environment using trusted publishing.
4. Create a GitHub Release with distributions, `install.sh` and `compose.yaml`.
5. Build, check and publish the [Docker image](#docker-image).
6. Build and deploy the static demonstration site to GitHub Pages, except for a [pre-release](#pre-releases).

Release notes are extracted from the matching changelog version's Upgrade notes, Added, Changed and Fixed sections. The workflow rejects an empty extraction and doesn't publish a Highlights section. It ends the notes with a comparison link to the preceding tag, when one exists (for a release, the preceding release's), and a link to GitHub Sponsors. That link isn't in `CHANGELOG.md`, where it would repeat under every version.

## Pre-releases

Any version that isn't plain `X.Y.Z` is published as a pre-release. Use Python's form in the package version and the tag, such as `1.7.0rc1` and `v1.7.0rc1`, and give it its own section in `CHANGELOG.md`, which its notes come from. Tag it on the branch it was built from and leave `main` alone, because `main` holds released code.

Nobody gets a pre-release without asking for it. GitHub marks it as one and keeps the last release as the latest, `latest` and the minor version stay where they are on the Docker image, and the public demo doesn't change. pip skips pre-releases, so installing or updating without a version still gets the last release. To try one, pass its version to the installer (`--version 1.7.0rc1`) or use its Docker tag. `tweetnook update` later moves it to the next release, but not to another pre-release.

## Docker image

`.github/workflows/docker.yml` builds the `Dockerfile` for amd64 and arm64 on runners of each architecture and runs `scripts/check_docker_image.sh` on both. CI stops there. Given a version, it pushes each image without a tag and then tags them together as `ghcr.io/gezerwezer/tweetnook`, so a tag never points at an image that only passed on one architecture. A release gets its version, its minor version and `latest`; a pre-release gets only its version.

The build installs the package from the checked-out tag with the versions in `uv.lock`, not from PyPI, so `docker build .` in a checkout makes the same image.

`.github/workflows/docker-rebuild.yml` runs weekly. It compares the base image's digest with the one recorded in the published image's annotations and, when they differ, rebuilds the latest release's tag and moves its minor version and `latest` to the result. The exact version keeps the image it was released with. Fixes in the locked Python packages still need a release. GitHub runs scheduled workflows only from `main`, and turns them off after 60 days without repository activity; turn it back on from the Actions tab. It can be started from there by hand too.

Both workflows sign in with the job's own token, so no registry secret is stored. The release job and the rebuild share a concurrency group, because a rebuild finishing during a release could move `latest` back.

## After publishing

Confirm the intended version appears on PyPI and the GitHub release, distribution assets and installer are attached, the workflow completed, `docker run --rm ghcr.io/gezerwezer/tweetnook:VERSION --version` works without signing in to GHCR, and the public demo loads under its repository base path. Test a clean install from the published package separately from a source checkout.

If publication partly succeeds, inspect which registry/artifact step completed before retrying. Don't assume an upload can be overwritten or replace an existing version's contents. Keep release credentials outside the repository.
