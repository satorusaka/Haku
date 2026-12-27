---
title: Install Haku
description: Run Haku on your own server with Docker Compose.
---

## What you need

Docker with Docker Compose 2.8 or newer, on amd64 or arm64.

## Install

On a server with a public address, such as a VPS, [set up HTTPS](reverse-proxy.md) before you start Haku.

1. Download `compose.yaml` from the [newest release](https://github.com/satorusaka/Haku/releases/latest) into an empty folder.

   ```sh
   mkdir haku && cd haku
   curl -fLO https://github.com/satorusaka/Haku/releases/latest/download/compose.yaml
   ```

2. Start Haku.

   ```sh
   docker compose up -d --wait
   ```

3. Open the setup link that Haku wrote to its logs.

   ```sh
   docker compose logs haku
   ```

   On another device, put the server's address in place of `localhost`, such as `192.168.1.20`.

The link works once, for ten minutes. If it has expired, choose **Print a new code** on the setup page and look in the logs again.

## Set up HTTPS

Haku starts over plain HTTP and answers only on your home network. Anyone on that network could read what you type, so choose a password you don't use elsewhere. Never forward Haku's port on your router.

[HTTPS](reverse-proxy.md) encrypts the connection. It also lets displays show their pages after a restart while the server is away, and lets you use [single sign-on](single-sign-on.md). You can add it at any time.

## Change the port

Haku listens on port `3000`. To use another port, set it in a file named `.env` beside `compose.yaml`:

```sh
HAKU_HOST_PORT=8090
```

Run `docker compose up -d --wait` again. If you use a proxy, point it at the new port. `HAKU_ORIGIN` is the proxy's address, so it doesn't change.

A proxy [on another server](reverse-proxy.md#a-proxy-on-another-server) also needs `HAKU_BIND_ADDRESS`. A proxy [in Docker](reverse-proxy.md#a-proxy-in-docker) uses Haku's own port, `8080`, which stays the same.

## Copy the encryption key

Keep a copy of `secrets/encryption/key` away from this server. Without it, a backup can't bring back your sign-ins to other services.

```sh
sudo cp secrets/encryption/key /path/to/a/safe/place
```

## Set up a screen

Open Haku's address with `/display` after it in the screen's browser, such as `http://192.168.1.20:3000/display`, and set that as its home page.

The screen shows a code. In Studio, choose **Displays › Add display** and enter it.

## If Haku doesn't start

- **`docker compose up` reports a failure:** run `docker compose logs migrate`, then `docker compose logs haku`. Fix the cause and start again. Don't delete the database volume.
- **The port is already in use:** [choose another one](#change-the-port).
- **The browser says the site can't provide a secure connection:** it switched to `https://`. Type the address with `http://` in front. If it still switches, turn off its HTTPS-only setting for this address.
- **A page says Haku needs an HTTPS address:** without HTTPS, Haku answers only at a private address such as `192.168.1.20`, or a local name such as `nas.local`.
- **The server's address changed:** open Haku at the new one and sign in. On each screen, open the new address, then choose **Replace screen** on its display in Studio. Reserve the server's address in your router to keep it.
- **The address doesn't open:** on the server, run `curl http://127.0.0.1:3000/health/ready`, with your own port if you changed it. If that answers, check the server's firewall, or the proxy if you use one.
- **Studio opens, but displays don't update:** the proxy isn't passing [WebSockets](reverse-proxy.md) on.

## Change the Compose file

Put your changes in `compose.override.yaml`, because an [update](update.md) replaces `compose.yaml`.
