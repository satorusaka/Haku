---
title: Settings and secrets
description: What goes in .env, and the files Haku keeps beside it.
---

## Settings

Settings go in a file named `.env`, beside `compose.yaml`. All are optional. Each release has an `example.env` to start from. Run `docker compose up -d --wait` after you change one.

| Setting | What it does |
| --- | --- |
| `HAKU_ORIGIN` | The [HTTPS address](reverse-proxy.md) of Studio and your displays. Without one, Haku runs over plain HTTP, on your home network only. |
| `HAKU_IMAGE` | Which Haku to run. [Choose another version](update.md#choose-another-version) lists the options. |
| `HAKU_BIND_ADDRESS` | The address Haku listens on. The default is `127.0.0.1` with `HAKU_ORIGIN` set, and all of the server's addresses without it. |
| `HAKU_HOST_PORT` | The [port](install.md#change-the-port) Haku listens on. The default is `3000`. |
| `HAKU_TRUSTED_PROXIES` | Proxies whose forwarded headers Haku believes, as addresses or CIDRs separated by commas. The default is none. |
| `HAKU_EXTENSION_AUTO_UPDATES` | `off` stops extensions from updating on their own, whatever Studio's update rule says. |
| `HAKU_EXTENSION_CATALOG` | A public GitHub repository to use as the extension catalog in place of [Haku's own](https://github.com/satorusaka/haku-extension-catalog). `off` turns the catalog off. |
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
| `v1_cache` | Photos from connected services, up to 2 GB. Safe to delete. |

## Reaching other services

When Studio asks for a service's address, use one that Haku's container can reach, such as the server's LAN address. `localhost` doesn't work.
