# Getting started

Install TweetNook on your computer or server, then finish setup in a desktop browser. If you prefer to stay in the terminal, jump to [Command-line setup](#command-line-setup).

## Installation

TweetNook runs on 64-bit Intel, AMD, or ARM machines with macOS 13+ or Linux (other than Alpine). On Windows, run TweetNook in [Docker](docker.md) or WSL2.

### One-step installer (macOS and Linux)

```bash
bash -c "$(curl -fsSL https://github.com/gezerwezer/tweetnook/releases/latest/download/install.sh)"
```

The installer sets up its own Python environment, asks how you want TweetNook to start and whether other devices on your network or only this computer should reach it, and shows a summary before making changes.

- **Linux servers (systemd):** Run as `root` (for example in a Proxmox container or VPS) or as a regular user with `sudo`. By default it creates a dedicated `tweetnook` system user, installs into `/opt/tweetnook`, and starts `tweetnook.service` automatically at boot.
- **macOS or manual startup:** Run as your regular user (without `sudo`). Start TweetNook yourself with `tweetnook serve` (keep that terminal open), or run it in the background with `tweetnook web start`. See [maintenance](maintenance.md) for stopping and restarting each mode.

To skip the interactive prompts:

```bash
# Manual startup (macOS or Linux)
bash -c "$(curl -fsSL https://github.com/gezerwezer/tweetnook/releases/latest/download/install.sh)" -- --no-service

# System-wide background service (Linux with systemd)
bash -c "$(curl -fsSL https://github.com/gezerwezer/tweetnook/releases/latest/download/install.sh)" -- --service
```

You can also pass `--access local` or `--access network` to set who can reach the web app, or `--legacy-migration` if you are bringing over an older [TweetXVault archive](maintenance.md#migration).

### Docker

Follow the [Docker guide](docker.md) to start TweetNook with Docker Compose, then continue with [Setup](#setup).

### Python package

For macOS or Linux with Python 3.12 or newer:

```bash
uv tool install tweetnook
# or
python -m pip install tweetnook
```

Then start the server with `tweetnook serve` (or `tweetnook web start` to run it in the background).

## Setup

Open the address TweetNook prints (usually `http://localhost:8000`) in a desktop browser. Setup walks through four steps:

1. **Import an archive (optional):** Upload an [official X data export](https://x.com/settings/download_your_data) (`.zip`), migrate an older TweetXVault archive, or start empty. Keep the original ZIP somewhere safe. Imports continue in the background while you finish the rest of setup, filling in public post details through FxTwitter and downloading media. For an import that makes no network requests at all, start empty here and run **Jobs → Import X archive → Offline import** afterward (or use `tweetnook import x-archive --offline`).
2. **Connect X (optional):** Paste `auth_token`, `ct0`, and your numeric User ID using the [browser steps below](#connect-x). If you imported an archive, your User ID fills in automatically. Skip this step if you do not want to sync from X.
3. **Choose what to sync:** Pick bookmarks, likes, your own tweets, or any combination (bookmarks and likes are selected by default), and turn on automatic syncing if you want.
4. **Protect your archive:** Create a web password, or continue without one if only you can reach the server. Without a password, anyone who can reach TweetNook has full access to your archive, HTTP API, and Settings, so set one whenever other devices on your network can reach it.

After basic setup, you can optionally turn on image and video text recognition (OCR) and connect AI clients for [agent search or agent tagging](ai-agents.md). Any of these can also be set up later in **Settings → Add-ons**.

If you imported an archive, TweetNook keeps filling in available post details and downloading media in the background. Once setup finishes with X connected, it also starts your first sync. You can check progress in the activity panel, and return to **Settings → Access** anytime to update your X cookies or reopen setup.

## Connect X

> [!CAUTION]
> Your X session cookies act like a password. `auth_token` and `ct0` give access to your X session. Keep them private, and never include them in screenshots, issue reports, or shared configuration files.

<details>
<summary><strong>Chrome / Chromium / Helium / Microsoft Edge / Opera / Brave</strong></summary>

### 1. Open Twitter/X

Go to:

```text
https://x.com/
```

Make sure you are logged in.

### 2. Open developer tools

Press the shortcut for your computer:

**Windows / Linux**

```text
Ctrl + Shift + I
```

**macOS**

```text
Cmd + Option + I
```

You can also right-click anywhere on the page and choose **Inspect**.

### 3. Open the Application tab

In Developer Tools, select:

```text
Application
```

If it is hidden, open the `»` menu at the top of Developer Tools and choose **Application**.

### 4. Open Twitter/X cookies

In the left sidebar, expand:

```text
Storage
└── Cookies
```

Then select:

```text
https://x.com
```

Depending on your browser/session, you may also see cookies associated with:

```text
https://twitter.com
```

### 5. Find `auth_token`

Find the row whose **Name** is:

```text
auth_token
```

Copy the contents of its **Value** field.

### 6. Find `ct0`

Find the row whose **Name** is:

```text
ct0
```

Copy the contents of its **Value** field.

### 7. Find your numeric account ID

Find the row whose **Name** is:

```text
twid
```

Copy the numeric account ID from its **Value** field.
Use only the digits, leaving off `u%3D` or `u=`.
For example:

```text
u%3D123456789
```

gives the account ID:

```text
123456789
```

### 8. Save the connection

Paste `auth_token` and `ct0` into TweetNook's Twitter/X connection step. Paste the digits from `twid` into User ID, or keep the correct ID if your imported archive has filled it in. Likes and Your tweets need this ID. Test the connection before continuing.

</details>

<details>
<summary><strong>Firefox</strong></summary>

### 1. Open Twitter/X

Go to:

```text
https://x.com/
```

Make sure you are logged in.

### 2. Open developer tools

**Windows / Linux**

```text
Ctrl + Shift + I
```

**macOS**

```text
Cmd + Option + I
```

You can also right-click the page and choose **Inspect**.

### 3. Open the Storage tab

Select:

```text
Storage
```

If the tab is hidden, use the `»` menu in Developer Tools.

### 4. Open Twitter/X cookies

In the left sidebar, expand:

```text
Cookies
```

Then select:

```text
https://x.com
```

You may also see relevant cookies under:

```text
https://twitter.com
```

### 5. Find `auth_token`

Use the filter box and search for:

```text
auth_token
```

Select the matching cookie and copy its **Value**.

### 6. Find `ct0`

Search for:

```text
ct0
```

Select the matching cookie and copy its **Value**.

### 7. Find your numeric account ID

Find the cookie named:

```text
twid
```

Copy the numeric account ID from its **Value**.
Use only the digits, leaving off `u%3D` or `u=`.
For example:

```text
u%3D123456789
```

gives the account ID:

```text
123456789
```

### 8. Save the connection

Paste `auth_token` and `ct0` into TweetNook's Twitter/X connection step. Paste the digits from `twid` into User ID, or keep the correct ID if your imported archive has filled it in. Likes and Your tweets need this ID. Test the connection before continuing.

</details>

<details>
<summary><strong>Safari</strong></summary>

Safari's developer tools may need to be enabled first.

### 1. Enable Safari developer features

Open:

```text
Safari → Settings
```

Depending on your Safari version, look under **Advanced** and enable the option to show developer features / the Develop menu.

After enabling it, a **Develop** menu should appear in Safari's menu bar.

### 2. Open Twitter/X

Go to:

```text
https://x.com/
```

Make sure you are logged in.

### 3. Open Web Inspector

Use:

```text
Develop → Show Web Inspector
```

or the keyboard shortcut:

```text
Cmd + Option + I
```

### 4. Open the Storage section

In Web Inspector, select:

```text
Storage
```

Then locate the cookies associated with:

```text
x.com
```

Depending on your session, you may also find relevant entries associated with:

```text
twitter.com
```

### 5. Find `auth_token`

Locate the cookie named:

```text
auth_token
```

Copy its **Value**.

### 6. Find `ct0`

Locate the cookie named:

```text
ct0
```

Copy its **Value**.

### 7. Find your numeric account ID

Locate the cookie named:

```text
twid
```

Copy the numeric account ID from its **Value**.
Use only the digits, leaving off `u%3D` or `u=`.
For example:

```text
u%3D123456789
```

gives the account ID:

```text
123456789
```

### 8. Save the connection

Paste `auth_token` and `ct0` into TweetNook's Twitter/X connection step. Paste the digits from `twid` into User ID, or keep the correct ID if your imported archive has filled it in. Likes and Your tweets need this ID. Test the connection before continuing.

</details>

## Command-line setup

You can import, sync, and search without starting the web app:

1. Find your config folder in [file locations](maintenance.md#file-locations) and create a private `config.toml` if one does not exist. Copy your X values using [Connect X](#connect-x) and add them under `[auth]`:

   ```toml
   [auth]
   auth_token = "YOUR_AUTH_TOKEN"
   ct0 = "YOUR_CT0"
   user_id = "YOUR_NUMERIC_USER_ID"
   ```

   Direct Python installs also accept [credential environment variables](maintenance.md#credentials).
2. Verify your credentials:

   ```bash
   tweetnook auth check
   ```

3. Import an official export or start a sync:

   ```bash
   tweetnook import x-archive /path/to/twitter-archive.zip
   tweetnook sync
   ```

   To import local files without connecting to X, add `--offline` and skip step 2.
4. Inspect your archive with `tweetnook stats`, `tweetnook view all`, or `tweetnook search 'coffee'`.

On a Linux service install, the global `tweetnook` command runs under the `tweetnook` service account and reads `/etc/tweetnook/config.toml`; direct `pip` or `uv` installs use your own account's paths.

Automatic syncing only runs while the web server is running (as the Linux service, in Docker, or via `tweetnook serve` / `tweetnook web start`). Running `tweetnook sync` from the terminal performs a single sync.

Next, [browse your archive](web-app.md), [import older history](importing.md), [configure syncing](syncing.md), or [connect an AI agent](ai-agents.md).
