# Docker

The official Docker image (`ghcr.io/gezerwezer/tweetnook`) runs TweetNook on 64-bit Intel, AMD, and ARM machines with Docker and Docker Compose, including macOS, Linux, and Windows (Docker Desktop).

## Install

Create a folder for `compose.yaml`, download it, and start TweetNook:

```bash
mkdir tweetnook && cd tweetnook
curl -fLO https://github.com/gezerwezer/tweetnook/releases/latest/download/compose.yaml
docker compose up -d
```

Open `http://localhost:8000` (or the computer's IP address from another device) and complete [Setup](getting-started.md#setup). Until you set a web password in Setup, anyone who can reach port 8000 can open TweetNook. Ports published by Docker can bypass host firewalls such as `ufw`, so restrict the port to localhost under [Settings](#settings) first if needed.

The container restarts automatically with Docker until you stop it. Run the `docker compose` commands in this guide from the folder containing `compose.yaml`.

## Settings

Most settings live in the web app. A few are controlled in `compose.yaml`; run `docker compose up -d` after changing them:

| Setting | How to change in `compose.yaml` |
| --- | --- |
| Local-only access | Change `"8000:8000"` under `ports` to `"127.0.0.1:8000:8000"`. |
| Port | Change the first number, such as `"9000:8000"` to serve on port 9000. |
| Timezone | Set `TZ` to an IANA timezone such as `America/Detroit` so automatic syncs run in your local time (defaults to UTC). |

Because Docker manages the network binding, the host and port in `config.toml` are ignored and **Settings → Access** shows the container address as read-only. If you write your own Compose file instead of using `compose.yaml`, keep `init: true` and `stop_grace_period: 90s` so an active sync can save its place before exiting.

## Storage

By default, your archive, media, settings, and X login are stored in a named Docker volume (`tweetnook` mounted at `/data`). The volume survives container updates and recreation, though `docker compose down --volumes` deletes it.

To store files in a host folder instead, replace `tweetnook:/data` in `compose.yaml` with a bind mount such as `./data:/data`. On Linux, give the folder to UID/GID `1000` (the `tweetnook` user inside the container) before starting:

```bash
mkdir data && sudo chown 1000:1000 data
```

Keep the archive on a local disk. SQLite databases can be corrupted on network shares (NFS, SMB).

## Commands

Run [CLI commands](cli-reference.md) inside the running container:

```bash
docker compose exec tweetnook tweetnook stats
docker compose exec tweetnook tweetnook set-password
```

The `service`, `update`, and `web start` commands are for non-Docker installs. Manage the container with Docker Compose instead:

```bash
docker compose stop
docker compose start
docker compose restart
docker compose logs --tail 100
```

## Updates

[Back up](#backups) your archive first, then pull and recreate the container:

```bash
docker compose pull
docker compose up -d
```

The first start after a release can upgrade the database schema, which may take several minutes on a large archive. The web app does not respond until the upgrade finishes. Leave the container running and check `docker compose logs` for progress.

`compose.yaml` tracks the `latest` tag. To control when you move to a newer version, replace `latest` with a specific tag:

| Tag | What it tracks |
| --- | --- |
| `latest` | The newest stable release. |
| `1.7` | The newest `1.7.x` release. |
| `1.7.0` | That exact release, never updated in place. |

Between TweetNook releases, `latest` and the current minor tag (such as `1.7`) are rebuilt automatically when the base Python image receives security updates, so pulling periodically keeps the container up to date.

## Backups

Stop the container, copy `/data` out, and start it again:

```bash
docker compose stop
mkdir tweetnook-backup
docker compose cp tweetnook:/data/. ./tweetnook-backup
docker compose start
```

If you use a host bind mount (`./data:/data`), stop the container and copy `./data` directly. Keep backups private, as they include your X session cookies and passwords.

To restore a backup into a fresh volume, follow [Move an existing installation](#move-an-existing-installation) using `./tweetnook-backup/archive/tweetnook` and `./tweetnook-backup/config/tweetnook` as the source paths.

## Move an existing installation

Stop the existing TweetNook installation and keep its files until you have verified the Docker copy. This example moves a Linux service install (`/var/lib/tweetnook` and `/etc/tweetnook`; see [file locations](maintenance.md#file-locations) for other platforms). Run it before the first `docker compose up`:

```bash
docker compose run --rm --user root --entrypoint sh \
  -v /var/lib/tweetnook:/old/archive:ro -v /etc/tweetnook:/old/config:ro \
  tweetnook -ec 'mkdir -p /data/archive /data/config
    cp -a /old/archive /data/archive/tweetnook
    cp -a /old/config /data/config/tweetnook
    chown -R tweetnook:tweetnook /data'
docker compose up -d
```

Make sure you have enough disk space for a second copy of the archive while migrating.

Older TweetXVault (LanceDB) archives require the [migration add-on](maintenance.md#migration), which is not bundled in the Docker image. Migrate to SQLite on a regular installation before moving into Docker.

## HTTPS reverse proxy

Behind an HTTPS reverse proxy, browsers send an `https://` origin while TweetNook receives plain HTTP, causing browser changes to fail with `"Cross-origin writes are not allowed"` until TweetNook trusts the proxy. Set `FORWARDED_ALLOW_IPS` in `compose.yaml` to the proxy's address or Docker subnet:

```yaml
environment:
  FORWARDED_ALLOW_IPS: 172.18.0.0/16
```

For a proxy on the same Compose network, `docker network inspect` shows the subnet. If TweetNook has no published `ports` and only the proxy can reach it, you can set `FORWARDED_ALLOW_IPS: "*"`.

Your proxy must forward the original `Host` header and set `X-Forwarded-Proto`. Caddy does both by default. For nginx, add:

```nginx
proxy_set_header Host $http_host;
proxy_set_header X-Forwarded-Proto $scheme;
# Allow uploading large official X archive ZIPs through Setup:
client_max_body_size 0;
```

## If it doesn't start

Check the container logs first:

```bash
docker compose logs --tail 100
```

- **`Permission denied: '/data/config'`:** The mounted host folder is not owned by UID/GID `1000`. See [Storage](#storage).
- **Port already in use:** Change the published host port in `compose.yaml` (see [Settings](#settings)).
