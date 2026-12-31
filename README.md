# TweetNook

TweetNook is a self-hosted archive for your Twitter/X bookmarks, likes, and tweets that shows them almost exactly as they look on X, including threads, quoted posts, photos, videos, X Articles, and Community Notes. Import your official X archive for older history, pull in new bookmarks, likes, and tweets automatically, and search by words, author, date, tag, or text inside images and videos from any device on your network. It runs on your own computer or server, stays fast even with years of posts, and can also connect to AI assistants over MCP.

**[Try the live demo](https://gezerwezer.github.io/TweetNook/)** · [Install](#install) · [Documentation](#documentation)

[![TweetNook on desktop and mobile, showing filtered saved posts and an open conversation](docs/images/tweetnook-preview.png)](https://gezerwezer.github.io/TweetNook/)

## What it does

### Syncing and importing

You can start with an official X data export to bring in years of past tweets and likes, and TweetNook fills in the post details and media that X's export leaves out. From there, syncing adds your bookmarks (which X omits from official exports) and keeps new bookmarks, likes, and tweets coming in automatically, or on demand.

Everything you save is stored on your own disk rather than hotlinked from X. Photos, videos, GIFs, video captions, link previews, and profile avatars are all downloaded locally, and shortened `t.co` links are resolved to their real destinations so posts stay intact even if X removes them later.

TweetNook also preserves the surrounding context that usually gets lost. If you save a single reply from a longer thread, it pulls in the surrounding conversation; quoted posts and linked tweets are archived right alongside the posts that reference them; and long-form posts and X Articles are saved locally so you can read them offline.

Syncs run in the background on the computer where TweetNook is installed. If a large sync is stopped or hits rate limits, the next sync picks up where it left off. TweetNook can also check whether archived posts are still on X: flagging posts that disappear, catching previously unavailable posts if they come back, and keeping a history of Community Notes edits.

### Browsing and search

The web app looks and feels like X on both desktop and phone, with customizable themes and layouts (including a desktop split view for reading threads beside your feed). Switch between Bookmarks, Likes, Your tweets, and All, browse likes in the order you liked them, or shuffle in random order to resurface older posts.

Searching is quick and built for finding half-remembered posts. Start with a word or phrase, narrow it down with filters as you type, or paste a post URL directly into the search bar. Search covers post text, authors, tags, video captions, and text inside photos and videos through optional local OCR:

- `from:alice has:video -is:reply` — videos by Alice, excluding replies
- `"train station" in:media` — match text inside images, captions, or alt text
- `tag:"home cooking"` — posts with a tag you added
- `is:missing` — saved posts that are no longer on X

You can also organize posts with tags and notes, view past snapshots of an author's profile, and check archive stats like posting activity over time, top authors, deleted posts, and disk usage.

### AI assistants and API

**Agent search:** Connect Claude, ChatGPT, Codex, or another MCP client to search your archive, read threads, check video captions, and inspect images, with interactive post cards right in the conversation on supported clients. Paired with agent tagging, an assistant can track down a post in seconds from even a vague description of what was in it.

**Agent tagging:** Connect an AI agent to tag and describe your archive so posts stay easy to find later. It looks at the post's text, images, video (including audio where supported), captions, and quotes, writes a plain description of what the post is about, and adds concrete, searchable tags: specific people, characters, games, shows, events, or topics instead of generic buckets like "Meme" or "Screenshot". When a post alludes to a recent event, a newer release, or an unfamiliar reference, the agent researches it around the post's date to identify what it is actually about. On larger archives it starts with a small batch for you to review and steer with your own preferences, keeps tag naming consistent as your archive grows, leaves tags you add yourself untouched, and lets you undo tag cleanups in Settings.

**HTTP API:** A documented `/api/v1` API gives your scripts and apps access to the archive. Your own install hosts an interactive reference page at `/api/docs`, or you can view the [latest API reference](https://gezerwezer.github.io/TweetNook/api/docs/).

Setup instructions and separate read-only or read-and-write passwords are in **Settings → Add-ons**.

## Install

TweetNook runs on 64-bit macOS (13+) and Linux, or in Docker / WSL2 on Windows.

### One-step installer (macOS and Linux)

```bash
bash -c "$(curl -fsSL https://github.com/gezerwezer/tweetnook/releases/latest/download/install.sh)"
```

The installer sets up its own Python environment, asks how you want TweetNook to start and who should be able to access it, and lets you review your choices before making changes:

- **Linux servers (systemd):** Run as `root` (for example in a Proxmox container or VPS) or as a regular user with `sudo`. By default it creates a dedicated `tweetnook` system user, installs into `/opt/tweetnook`, and starts a `tweetnook.service` background service at boot.
- **macOS or manual startup:** Run as your regular user (without `sudo`). On Linux with systemd, pass `--no-service` if you prefer manual startup instead of a background service.

### Docker

```bash
curl -fLO https://github.com/gezerwezer/tweetnook/releases/latest/download/compose.yaml
docker compose up -d
```

Then open `http://localhost:8000`. See the [Docker guide](docs/docker.md) for storage, local-only access, updates, and reverse proxies.

### Python package

For macOS or Linux with Python 3.12 or newer:

```bash
uv tool install tweetnook
# or
python -m pip install tweetnook
```

## First run

If you installed manually rather than with Docker or the Linux background service, start the server:

```bash
tweetnook serve
```

Open `http://localhost:8000` (or the address shown in the terminal) in a desktop browser. The setup wizard walks through four steps:

1. **Import an archive (optional):** Upload an [official X data export](https://x.com/settings/download_your_data) (`.zip`) or start empty.
2. **Connect X (optional):** Paste your X session cookies using the [cookie guide](docs/getting-started.md#connect-x), or skip it if you do not want to sync from X. To import an archive with no network requests at all, start empty and use **Offline import** in **Jobs** (or run `tweetnook import x-archive --offline`).
3. **Choose what to sync:** Pick bookmarks, likes, and/or your own tweets, and turn on automatic syncing if you want.
4. **Set a password:** Protect the web app with a password, or continue without one if only you can reach the server.

After basic setup, you can optionally turn on image and video text recognition (OCR) and connect AI assistants.

You can also run syncing, imports, search, OCR, and maintenance from the command line, including offline imports:

```bash
tweetnook import x-archive /path/to/twitter-archive.zip --offline
tweetnook sync
tweetnook search 'from:alice has:video'
```

Run `tweetnook --help` or see the [CLI reference](docs/cli-reference.md) for the full command list.

## Updating

Updates keep your archive, settings, and add-ons intact:

- **Linux background service:** Run `tweetnook update` (stops the service, upgrades, and restarts it).
- **macOS or manual installer:** Stop TweetNook and re-run the installer command.
- **Docker:** Run `docker compose pull && docker compose up -d`.
- **Python package:** Run `uv tool upgrade tweetnook` or `python -m pip install -U tweetnook`.

## Privacy and security

Your archive is stored in a local SQLite database (`archive.db`) alongside a `media/` folder on your own machine.

- **External requests:** Syncing connects directly to X using the session cookies you provide. Checking whether posts are still on X, filling in missing details from exports, and **Load more replies** use FxTwitter (a public X embed service) by default, which can be turned off or pointed to a custom or self-hosted instance in **Settings → Advanced**.
- **Network access:** To keep TweetNook on the same computer, set its address to `127.0.0.1` in **Settings → Access** and restart (in Docker, bind `127.0.0.1:8000:8000` in `compose.yaml`). Because the web app serves plain HTTP, use a VPN like Tailscale or an HTTPS reverse proxy rather than exposing it directly to the internet.
- **Passwords and API access:** Set a web password whenever other devices can reach TweetNook; without one, anyone who can reach the server has full access to the web app, HTTP API, and Settings (including your app passwords). With sign-in enabled, AI clients and scripts use separate read-only or read-and-write app passwords that you can revoke anytime.

## Documentation

Start with the [user guides](docs/README.md), or open a topic directly:

- [Getting started](docs/getting-started.md) — installation, X cookies, first-run setup, and command-line setup
- [Docker](docs/docker.md) — Compose setup, storage, updates, and reverse proxies
- [Imports](docs/importing.md) — requesting and importing an official X archive
- [Syncing](docs/syncing.md) — automatic syncing, media downloads, threads, and checking deleted posts
- [Browsing](docs/web-app.md) — layouts, themes, media controls, profiles, stats, and tags
- [Search](docs/search.md) — search filters, image and video text search, and sorting
- [AI agents (MCP)](docs/ai-agents.md) — connecting Claude, ChatGPT, Codex, and other clients for search and tagging
- [HTTP API](docs/api.md) — endpoints, authentication, and examples
- [CLI reference](docs/cli-reference.md) — commands, flags, and environment variables
- [Maintenance](docs/maintenance.md) — backups, updates, pruning, and migration
- [Troubleshooting](docs/troubleshooting.md) — common issues and interrupted syncs

For contributing and architecture, see the [developer docs](docs/development/README.md).

## Support the project

TweetNook is free and open source. If you find it useful, you can [support it on GitHub Sponsors](https://github.com/sponsors/GezerWezer).

## Credits and license

TweetNook began as a fork of [TweetXVault](https://github.com/lhl/tweetxvault) and is developed independently. Thanks to [rrika](https://github.com/rrika) for sharing [research on archive like order](https://github.com/lhl/tweetxvault/issues/2). To migrate an existing TweetXVault archive, follow the [migration steps](docs/maintenance.md#migration).

Licensed under [Apache 2.0](LICENSE).

<a href="https://www.star-history.com/?repos=gezerwezer%2Ftweetnook&type=date&legend=bottom-right">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=gezerwezer/tweetnook&type=date&theme=dark&legend=bottom-right" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=gezerwezer/tweetnook&type=date&legend=bottom-right" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=gezerwezer/tweetnook&type=date&legend=bottom-right" />
 </picture>
</a>
