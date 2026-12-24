---
title: Install Haku
description: Run Haku on your own server with Docker Compose.
---

## What you need

- Docker with Docker Compose, on an amd64 or arm64 machine that stays on.
- An HTTPS address for Haku, from a reverse proxy such as Caddy or nginx. Your displays have to trust its certificate, or they can't work offline.

## Install

1. Download `compose.yaml` and `example.env` from the [newest release](https://github.com/satorusaka/Haku/releases/latest) into an empty folder.
2. Rename `example.env` to `.env`, and set `HAKU_ORIGIN` in it to the HTTPS address you will open Haku at. The other [settings](settings.md) are optional.
3. Start Haku.

   ```sh
   docker compose up -d --wait
   ```

4. Point your [reverse proxy](reverse-proxy.md) at `http://127.0.0.1:3000`.
5. Open the setup link that Haku wrote to its logs.

   ```sh
   docker compose logs haku
   ```

The link carries a setup code that works once, for ten minutes. If it has expired, choose **Print a new code** on the setup page and look in the logs again. Anyone who can read the logs can use the code, so keep them private.

Studio then takes you from your account to a published first page.

## Copy the encryption key

On first start, Haku makes a folder called `secrets` beside `compose.yaml`. Copy `secrets/encryption/key` to somewhere away from this server. Without it, a backup can't bring back your sign-ins to other services.

```sh
sudo cp secrets/encryption/key /path/to/a/safe/place
```

## Set up a screen

Open `https://<your Haku address>/display` in the screen's browser, and set that as its home page. The address is the same for every screen.

The screen shows a code. In Studio, choose **Displays › Add display** and enter it.

## If Haku doesn't start

- **`docker compose up` reports a failure:** run `docker compose logs migrate`, then `docker compose logs haku`. Haku waits for the database to be ready, and `migrate` prepares it. Fix the cause and start again. Keep the database volume.
- **The address doesn't open:** on the server, run `curl http://127.0.0.1:3000/health/ready`. If that answers, Haku is running and the proxy is the part to check.
- **Studio opens, but displays don't update:** the proxy isn't passing [WebSockets](reverse-proxy.md) on.

## Change the Compose file

Put your own changes in a `compose.override.yaml`, which Docker Compose reads too. You can then replace `compose.yaml` when you [update](update.md).
