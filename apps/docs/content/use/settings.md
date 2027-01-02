---
title: Settings and secrets
description: What goes in .env, and the files Haku keeps beside it.
---

## Settings

Settings go in a file named `.env`, beside `compose.yaml`. All are optional. Run `docker compose up -d --wait` after you change one.

Each release has an `example.env` to start from.

```sh
curl -fLO https://github.com/satorusaka/Haku/releases/latest/download/example.env
cp -n example.env .env
```

| Setting | What it does |
| --- | --- |
| `HAKU_ORIGIN` | The [HTTPS address](reverse-proxy.md) of Studio and your displays. Strongly recommended. Without one, Haku runs over plain HTTP, on your home network only. |
| `HAKU_IMAGE` | Which Haku to run. [Change it to update](update.md#move-to-a-new-minor-version), or to [choose what a pull brings](update.md#choose-what-a-pull-brings). |
| `HAKU_BIND_ADDRESS` | The address Haku listens on. The default is `127.0.0.1` with `HAKU_ORIGIN` set, and all of the server's addresses without it. |
| `HAKU_HOST_PORT` | The [port](install.md#change-the-port) Haku listens on. The default is `3000`. |
| `HAKU_TRUSTED_PROXIES` | Proxies whose forwarded headers Haku believes, as addresses or CIDRs separated by commas. The default is none. |
| `HAKU_LOG_LEVEL` | How much Haku logs: `error`, `warn`, `info` or `debug`. The default is `info`. `debug` adds every request. |
| `HAKU_COMMUNITY_CATALOG` | A public GitHub repository to use as the [community catalog](extensions.md#community-extensions) in place of [Haku's own](https://github.com/satorusaka/haku-community-catalog). `off` removes it from Studio. |
| `HAKU_EXTENSION_AUTO_UPDATES` | `off` stops extensions from updating on their own, whatever Studio's update rule says. |
| `HAKU_EXTENSION_CATALOG` | A public GitHub repository to use as the official extension catalog in place of [Haku's own](https://github.com/satorusaka/haku-extension-catalog). `off` turns the catalog off. |
| `HAKU_GITHUB_CLIENT_ID` | The client ID of your own GitHub OAuth app, with device flow turned on, for **Connect GitHub** in Studio to use in place of Haku's app. Connecting raises GitHub's limit of 60 requests an hour. `off` hides it. |

## Secrets

Haku makes these files on first start. It won't start if only some are missing.

| File | What it is |
| --- | --- |
| `secrets/encryption/key` | Unlocks the saved sign-ins to your services. Keep a copy away from the server, and apart from your backups. |
| `secrets/db-app/password`, `secrets/db-migration/password`, `secrets/db-admin/password` | The database's passwords. Changing a file doesn't change the password in the database. |

On Linux, Docker makes the folder as root, so use `sudo` to copy from it.

## Where Haku keeps data

| Docker volume | What is in it |
| --- | --- |
| `v1_pg_data` | The database, with your displays, extensions and uploaded images. |
| `v1_cache` | Photos from connected services, up to 2 GB, and 7 days of [logs](#logs), up to 20 MB. Safe to delete. |

## Logs

In Studio, the Owner can choose **Download logs** on **About**, or **Download** beside an integration's log. The file has the last 7 days, without your passwords or keys. It does name your integrations, and may repeat what their services said, so read it before you share it.

On the server, `docker compose logs haku` shows the same lines, and the setup link.

## Reaching other services

When Studio asks for a service's address, use one that Haku's container can reach, such as the server's LAN address. `localhost` doesn't work.
