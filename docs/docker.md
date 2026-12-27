# Docker

The image runs TweetNook on 64-bit Intel, AMD and ARM computers. You need Docker with Compose.

## Install

Make a folder for the compose file, download it, and start TweetNook:

```bash
mkdir tweetnook && cd tweetnook
curl -fLO https://github.com/gezerwezer/tweetnook/releases/latest/download/compose.yaml
docker compose up -d
```

Open `http://localhost:8000`, or use the computer's IP address from another device, and complete [Setup](getting-started.md#setup). Until you finish it and choose a web password, anyone who can reach the port can open TweetNook. Ports published by Docker can bypass a firewall such as `ufw`.

TweetNook starts again with Docker unless you stop it. Run the commands in this guide from the folder with `compose.yaml`.

## Settings

Most settings are in the web app. A few belong in `compose.yaml`; run `docker compose up -d` after changing them.

| To change | Edit |
| --- | --- |
| Who can connect | Use `"127.0.0.1:8000:8000"` under `ports` to open TweetNook on this computer only. |
| The port | Change the first number: `"9000:8000"` serves it on port 9000. |
| The timezone for schedules | Set `TZ` to a name such as `America/Detroit`. It starts as UTC. |

The host and port in `config.toml` have no effect in Docker, so Settings > Access doesn't offer to change them.

## Storage

Your archive, media, settings and X login are in the `tweetnook` volume, which stays when you update or remove the container. `docker compose down --volumes` deletes it.

To use a folder instead, replace `tweetnook:/data` with a path such as `./data:/data` and give that folder to the container's user first:

```bash
mkdir data && sudo chown 1000:1000 data
```

Keep the archive on a local disk. SQLite databases can be damaged on a network share.

## Commands

Run [commands](cli-reference.md) in the running container:

```bash
docker compose exec tweetnook tweetnook stats
docker compose exec tweetnook tweetnook set-password
```

The `service`, `update` and `web start` commands manage other kinds of installation. Use Docker's own commands instead:

```bash
docker compose stop
docker compose start
docker compose logs --tail 100
```

## Updates

[Back up](#backups) first, then:

```bash
docker compose pull
docker compose up -d
```

The first start after an update can upgrade the archive, which takes several minutes on a large one. The web app doesn't respond until it finishes. Don't stop the container during this; `docker compose logs` shows the upgrade message.

`compose.yaml` uses the `latest` image. To choose when you move to a new version, replace `latest` with one of these:

| Tag | What you get |
| --- | --- |
| `latest` | The newest release. |
| `1.7` | The newest 1.7 release. |
| `1.7.0` | Exactly that image, which never changes. |

Between releases, `latest` and the newest release's shorter tag are rebuilt when the Python image they are based on gets fixes, so it's worth pulling now and then.

## Backups

Stop TweetNook, copy its files out, and start it again:

```bash
docker compose stop
mkdir tweetnook-backup
docker compose cp tweetnook:/data/. ./tweetnook-backup
docker compose start
```

Keep the copy private: it holds your X login. To restore it, start with an empty volume and [copy it in](#move-an-existing-installation) from `./tweetnook-backup/archive/tweetnook` and `./tweetnook-backup/config/tweetnook`.

## Move an existing installation

Stop the old TweetNook and keep its files until you've checked the new one. This example uses the folders of the installer's Linux service; [file locations](maintenance.md#file-locations) lists the others. Run it before the first `docker compose up`:

```bash
docker compose run --rm --user root --entrypoint sh \
  -v /var/lib/tweetnook:/old/archive:ro -v /etc/tweetnook:/old/config:ro \
  tweetnook -ec 'mkdir -p /data/archive /data/config
    cp -a /old/archive /data/archive/tweetnook
    cp -a /old/config /data/config/tweetnook
    chown -R tweetnook:tweetnook /data'
docker compose up -d
```

It needs room for a second copy of the archive.

Archives from before TweetNook used SQLite need the [migration add-on](maintenance.md#migration), which the image doesn't include. Migrate with another installation first.

## HTTPS reverse proxy

TweetNook refuses changes from the browser with "Cross-origin writes are not allowed" until it trusts the proxy in front of it. Set `FORWARDED_ALLOW_IPS` in `compose.yaml` to the address or network the proxy connects from:

```yaml
environment:
  FORWARDED_ALLOW_IPS: 172.18.0.0/16
```

For a proxy in the same compose project, `docker network inspect` shows the network. If only the proxy can reach TweetNook, because it has no `ports`, you can use `"*"`.

The proxy has to pass on the original `Host` header and set `X-Forwarded-Proto`. Caddy does both by default. For nginx:

```nginx
proxy_set_header Host $http_host;
proxy_set_header X-Forwarded-Proto $scheme;
```

## If it doesn't start

`docker compose logs --tail 100` shows why. `Permission denied: '/data/config'` means the folder you mounted belongs to another user; see [storage](#storage).
