---
title: Install Haku
description: Run Haku on your own server with Docker Compose.
---

## What you need

Docker with Docker Compose 2.8 or newer, on amd64 or arm64.

## Install

1. Download `compose.yaml` from the [newest release](https://github.com/satorusaka/Haku/releases/latest) into an empty folder.

   ```sh
   mkdir haku && cd haku
   curl -fLO https://github.com/satorusaka/Haku/releases/latest/download/compose.yaml
   ```

2. Optional, but strongly recommended: use HTTPS. Download the example settings as `.env`.

   ```sh
   curl -fL -o .env https://github.com/satorusaka/Haku/releases/latest/download/example.env
   ```

   Edit `.env`: remove the `#` before `HAKU_ORIGIN`, and set it to the address you want for Haku. The [other settings](settings.md) can stay as they are.

   ```sh
   HAKU_ORIGIN=https://haku.example.com
   ```

   Then point your reverse proxy at `127.0.0.1:3000`, with WebSockets on. [Set up HTTPS](reverse-proxy.md) has examples, and what to add for a proxy in Docker or on another server.

   To use [plain HTTP](#https-or-http), skip this step.

3. Start Haku.

   ```sh
   docker compose up -d --wait
   ```

4. Open the setup link that Haku wrote to its logs.

   ```sh
   docker compose logs haku
   ```

   Without HTTPS, on another device, put the server's address in place of `localhost`.

The link works once, for ten minutes. If it has expired, choose **Print a new code** on the setup page and look in the logs again.

Next, [set up Haku](first-setup.md) and [add your screens](add-a-display.md).

## HTTPS or HTTP

We strongly recommend HTTPS. If you [add it later](reverse-proxy.md#move-from-plain-http), you sign in and pair your screens again.

| | HTTPS | HTTP |
| --- | --- | --- |
| Passwords and sign-ins | Encrypted | Anyone on your network could read them |
| A screen that restarts while the server is away | Shows its pages | Stays empty until the server is back |
| [Single sign-on](single-sign-on.md) | Yes | No |
| Where Haku answers | At your HTTPS address | Only on your home network |

HTTP also works, for example to try Haku out. Haku uses it when `HAKU_ORIGIN` isn't set. Choose a password you don't use elsewhere.

[Keep Haku off the internet](reverse-proxy.md#keep-haku-off-the-internet) either way. A server that already has a public address, such as a VPS, needs HTTPS.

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

## If Haku doesn't start

- **`docker compose up` reports a failure:** run `docker compose logs migrate`, then `docker compose logs haku`. Fix the cause and start again. Don't delete the database volume.
- **The port is already in use:** [choose another one](#change-the-port).
- **The browser says the site can't provide a secure connection:** it switched to `https://`. Type the address with `http://` in front. If it still switches, turn off its HTTPS-only setting for this address.
- **A page says Haku needs an HTTPS address:** without HTTPS, Haku answers only at its private IP address, such as `http://<server-ip>:3000`, or a local name such as `nas.local`.
- **The server's address changed:** open Haku at the new one and sign in. On each screen, open the new address, then choose **Replace screen** on its display in Studio. Reserve the server's address in your router to keep it.
- **The address doesn't open:** on the server, run `curl http://127.0.0.1:3000/health/ready`, with your own port if you changed it. If that answers, check the server's firewall, or the proxy if you use one.
- **Studio opens, but displays don't update:** the proxy isn't passing [WebSockets](reverse-proxy.md) on.

## Change the Compose file

Put your changes in `compose.override.yaml`, because an [update](update.md#replace-composeyaml) sometimes replaces `compose.yaml`.
