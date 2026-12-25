---
title: Install Haku
description: Run Haku on your own server with Docker Compose.
---

## What you need

- Docker with Docker Compose, on amd64 or arm64.
- An HTTPS address for Haku, from a reverse proxy such as Caddy or nginx. Your displays have to trust its certificate to work offline.

## Install

1. Download `compose.yaml` and `example.env` from the [newest release](https://github.com/satorusaka/Haku/releases/latest) into an empty folder.
2. Rename `example.env` to `.env`, and set `HAKU_ORIGIN` in it to Haku's HTTPS address. The other [settings](settings.md) are optional.
3. Start Haku.

   ```sh
   docker compose up -d --wait
   ```

4. Point your [reverse proxy](reverse-proxy.md) at `http://127.0.0.1:3000`.
5. Open the setup link that Haku wrote to its logs.

   ```sh
   docker compose logs haku
   ```

The link works once, for ten minutes. If it has expired, choose **Print a new code** on the setup page and look in the logs again.

## Change the port

Haku listens on port `3000`, and only on the server itself. To use another port, set it in `.env`:

```sh
HAKU_HOST_PORT=8090
```

Run `docker compose up -d --wait` again, and point your proxy at the new port. `HAKU_ORIGIN` is the proxy's address, so it doesn't change.

A proxy [on another server](reverse-proxy.md#a-proxy-on-another-server) also needs `HAKU_BIND_ADDRESS`. A proxy [in Docker](reverse-proxy.md#a-proxy-in-docker) uses Haku's own port, `8080`, which stays the same.

## Copy the encryption key

Keep a copy of `secrets/encryption/key` away from this server. Without it, a backup can't bring back your sign-ins to other services.

```sh
sudo cp secrets/encryption/key /path/to/a/safe/place
```

## Set up a screen

Open `https://<your Haku address>/display` in the screen's browser, and set that as its home page.

The screen shows a code. In Studio, choose **Displays › Add display** and enter it.

## If Haku doesn't start

- **`docker compose up` reports a failure:** run `docker compose logs migrate`, then `docker compose logs haku`. Fix the cause and start again. Don't delete the database volume.
- **The port is already in use:** [choose another one](#change-the-port).
- **The address doesn't open:** on the server, run `curl http://127.0.0.1:3000/health/ready`, with your own port if you changed it. If that answers, check the proxy.
- **Studio opens, but displays don't update:** the proxy isn't passing [WebSockets](reverse-proxy.md) on.

## Change the Compose file

Put your changes in `compose.override.yaml`, because an [update](update.md) replaces `compose.yaml`.
