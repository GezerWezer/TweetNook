#!/usr/bin/env bash
# Start a built image with compose.yaml and check what only a container can get wrong: its user,
# volume, libraries, published port, health check and shutdown. The workflows run this before
# publishing. Needs Docker with Compose 2.24.4 or newer.
# Usage: scripts/check_docker_image.sh IMAGE
set -euo pipefail
cd "$(dirname "$0")/.."

image=${1:?Usage: scripts/check_docker_image.sh IMAGE}
project=tweetnook-check-$$
override=$(mktemp)
# Any free port, so the check can run beside a server that uses 8000.
cat > "$override" <<YAML
services:
  tweetnook:
    image: $image
    pull_policy: never
    ports: !override ["127.0.0.1::8000"]
    environment:
      TZ: America/Detroit
YAML

compose() {
    docker compose --progress quiet --project-name "$project" --file compose.yaml --file "$override" "$@"
}

cleanup() {
    compose down --volumes >/dev/null 2>&1 || true
    rm -f "$override"
}
trap cleanup EXIT

fail() {
    echo "FAILED: $*" >&2
    compose logs >&2 || true
    exit 1
}

start() {
    compose up --detach --wait --wait-timeout 60 || fail "the server did not become healthy"
    curl --fail --silent --output /dev/null "http://$(compose port tweetnook 8000)/static/favicon.svg" || fail "the published port did not answer"
}

# Removes the container, as an update does, and keeps the volume.
stop() {
    compose stop
    local code
    code=$(docker inspect --format '{{.State.ExitCode}}' "$(compose ps --all --quiet tweetnook)")
    [[ $code == 0 ]] || fail "stopping exited with code $code"
    compose down
}

docker run --rm "$image" --version

start
compose exec --no-TTY tweetnook python - <<'PY' || fail "the running container is not set up correctly"
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

import cv2
import rapidocr  # noqa: F401 - loads ONNX Runtime and its native libraries

from tweetnook.config import resolve_paths, update_config_values
from tweetnook.core.passwords import hash_password

assert os.getuid() == 1000, os.getuid()
assert time.tzname == ("EST", "EDT"), f"TZ was not applied: {time.tzname}"
# OCR reads videos through the FFmpeg that OpenCV bundles.
assert any(cv2.videoio_registry.getBackendName(b) == "FFMPEG" for b in cv2.videoio_registry.getBackends())


def status(path):
    try:
        return urllib.request.urlopen(f"http://127.0.0.1:8000{path}", timeout=10).status
    except urllib.error.HTTPError as error:
        return error.code


assert status("/") == 200
assert status("/api/v1/status") == 200
paths = resolve_paths()
assert {p.parts[1] for p in (paths.config_dir, paths.data_dir, paths.cache_dir)} == {"data"}
# A saved address must not move the server away from the published port, and the health check
# must still pass once a password is set. The next start tests both.
update_config_values(
    paths,
    {"web.host": "127.0.0.9", "web.port": 9999, "web.password_hash": hash_password("check")},
)
assert status("/api/v1/status") == 401
Path(paths.data_dir, "kept").touch()
PY
stop

start
compose exec --no-TTY tweetnook python -c '
import pathlib, urllib.error, urllib.request
assert pathlib.Path("/data/archive/tweetnook/kept").exists(), "the volume was not kept"
records = list(pathlib.Path("/data/archive/tweetnook").glob(".web-process-*.json"))
assert len(records) == 1, f"the first server left its process record: {records}"
try:
    urllib.request.urlopen("http://127.0.0.1:8000/api/v1/status", timeout=10)
except urllib.error.HTTPError as error:
    assert error.code == 401, error.code
else:
    raise AssertionError("the saved password was not used")
' || fail "a new container did not pick up the volume"
stop

echo "The image works."
