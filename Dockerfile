# syntax=docker/dockerfile:1

# The publishing workflow passes this with a digest, so both architectures get the same base
# and the weekly rebuild can tell when it has changed.
ARG PYTHON_IMAGE=python:3.12-slim

FROM ${PYTHON_IMAGE} AS build
COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /usr/local/bin/uv
# The image's own Python runs the environment, so uv must not download another one. The
# server can't write to its own packages, so their bytecode is compiled here.
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_NO_CACHE=1 \
    UV_PROJECT_ENVIRONMENT=/opt/tweetnook \
    UV_PYTHON_DOWNLOADS=never
WORKDIR /src
# Dependencies first: they change less often than the code, so rebuilds reuse this layer.
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY README.md LICENSE ./
COPY tweetnook tweetnook
RUN uv sync --locked --no-dev --no-editable

FROM ${PYTHON_IMAGE}
LABEL org.opencontainers.image.title="TweetNook" \
      org.opencontainers.image.description="Self-hosted web archive for Twitter/X bookmarks, likes, tweets, and official exports." \
      org.opencontainers.image.source="https://github.com/gezerwezer/tweetnook" \
      org.opencontainers.image.licenses="Apache-2.0"
# A fixed ID, so a folder mounted from the host can be given to it by number.
RUN useradd --uid 1000 --user-group --home-dir /data --no-create-home --shell /usr/sbin/nologin tweetnook \
    && install -d -o tweetnook -g tweetnook /data
COPY --from=build /opt/tweetnook /opt/tweetnook
# One volume holds everything, so the settings and X login can't be left behind when only the
# archive is mounted. The address is fixed because the published port leads to it: a host or
# port saved by an archive from another install would leave the server unreachable.
ENV PATH=/opt/tweetnook/bin:$PATH \
    HOME=/data \
    XDG_CONFIG_HOME=/data/config \
    XDG_DATA_HOME=/data/archive \
    XDG_CACHE_HOME=/data/cache \
    TWEETNOOK_WEB_HOST=0.0.0.0 \
    TWEETNOOK_WEB_PORT=8000
USER tweetnook
WORKDIR /data
VOLUME /data
EXPOSE 8000
# The signal the systemd service stops with. After SIGTERM, Uvicorn ends the process by that
# signal before the server has cleared its process record.
STOPSIGNAL SIGINT
# The server doesn't listen until an archive upgrade finishes, which takes minutes on a large
# one. A static file answers without the web password.
HEALTHCHECK --interval=1m --timeout=10s --start-period=30m --start-interval=5s \
    CMD ["python", "-I", "-S", "-c", "import os, urllib.request as r; r.urlopen('http://127.0.0.1:' + os.environ['TWEETNOOK_WEB_PORT'] + '/static/favicon.svg', timeout=8)"]
ENTRYPOINT ["tweetnook"]
CMD ["serve"]
