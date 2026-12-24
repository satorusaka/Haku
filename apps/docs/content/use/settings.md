---
title: Settings and secrets
description: What goes in .env, and the files Haku keeps beside it.
---

## Settings

Settings go in `.env`, beside `compose.yaml`. Run `docker compose up -d --wait` after you change one.

| Setting | What it does |
| --- | --- |
| `HAKU_ORIGIN` | Required. The HTTPS address of Studio and your displays. |
| `HAKU_IMAGE` | Which Haku to run. [Choose another version](update.md#choose-another-version) lists the options. |
| `HAKU_BIND_ADDRESS` | The address on the server where the proxy finds Haku. The default is `127.0.0.1`. |
| `HAKU_HOST_PORT` | The port on the server where the proxy finds Haku. The default is `3000`. |
| `HAKU_TRUSTED_PROXIES` | Proxies whose forwarded headers Haku believes, as addresses or CIDRs separated by commas. The default is none. |
| `HAKU_EXTENSION_AUTO_UPDATES` | `off` stops extensions from updating on their own, whatever Studio's update rule says. Haku still checks every day and tells you. |
| `HAKU_EXTENSION_CATALOG` | A public GitHub repository with your own extension catalog. |
| `HAKU_GITHUB_CLIENT_ID` | The client ID of a GitHub OAuth app with device flow turned on. Studio then offers **Connect GitHub**, which raises GitHub's limit of 60 requests an hour. It needs no client secret. |
| `HAKU_HOME_ASSISTANT_EXTENSION` | `off` goes back to the Home Assistant connection built into the server, from the extension that replaced it. Your widgets and sign-in stay either way. |

## Secrets

Haku makes these files on first start, in `secrets`. It keeps the ones it finds, and won't start if only some are missing.

| File | What it is |
| --- | --- |
| `secrets/encryption/key` | Unlocks the saved sign-ins to your services. Keep a copy away from the server, and apart from your backups. |
| `secrets/db-app/password`, `secrets/db-migration/password`, `secrets/db-admin/password` | The database's passwords. Changing a file doesn't change the password in the database. |

On Linux, Docker makes the folder as root, so use `sudo` to copy from it.

## Where Haku keeps data

| Docker volume | What is in it |
| --- | --- |
| `v1_pg_data` | The database: your displays, pages, widgets, extensions, and the background images you uploaded. |
| `v1_cache` | Photos from connected photo services, up to 2 GB. Haku fetches them again if it is empty. |

## Reaching other services

Haku runs in a container. When you type the address of a service on your network in Studio, use one the container can reach, such as the server's LAN address. `localhost` is the container itself.
