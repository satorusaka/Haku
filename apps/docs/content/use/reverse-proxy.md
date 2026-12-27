---
title: Set up HTTPS
description: Give Haku an HTTPS address with Caddy, nginx or another reverse proxy.
---

We strongly recommend HTTPS. [Without it](install.md#https-or-http), passwords cross your network unencrypted.

Your reverse proxy handles HTTPS and passes everything on to Haku at `127.0.0.1:3000`, WebSockets included. Use your own port if you [changed it](install.md#change-the-port), and a certificate your displays trust.

Set `HAKU_ORIGIN` in `.env`, beside `compose.yaml`, to the address the proxy serves.

```sh
HAKU_ORIGIN=https://haku.example.com
```

Run `docker compose up -d --wait`. Haku now answers only at that address, and only the server itself can reach port `3000`.

If you used Haku over plain HTTP before, your pages and settings stay. [Sign in and add your screens again](#move-from-plain-http).

## Keep Haku off the internet

We don't recommend forwarding a port on your router to Haku or its proxy. HTTPS encrypts the connection, but anyone on the internet could still reach the sign-in page.

- **Away from home:** use a VPN to your home network, such as WireGuard or Tailscale.
- **Certificate:** use your proxy's DNS challenge. It proves that the domain is yours without opening a port. Point the domain at the proxy's private address.

## Caddy

```text
haku.example.com {
  reverse_proxy 127.0.0.1:3000
}
```

## nginx

Start from the [nginx example](../../../../deploy/nginx.conf). In Nginx Proxy Manager, turn on **Websockets Support**, and allow 75 seconds without traffic.

## A proxy on another server

Set `HAKU_BIND_ADDRESS` in `.env` to this server's private address, and point the proxy at that address and `HAKU_HOST_PORT`. Let only the proxy reach that port.

## A proxy in Docker

On the same server, a proxy in a container can join Haku's `<project>_egress` network and use `http://haku:8080`. `<project>` is the name of Haku's folder, unless you chose another.

## Move from plain HTTP

After you set `HAKU_ORIGIN`:

1. Open Haku at its HTTPS address, sign in, and change your password. That also ends any sign-in someone copied from the network.
2. Open `https://<your Haku address>/display` on each screen, and choose **Replace screen** on its display in Studio.
3. If you gave Haku's address to another service, such as in an OAuth app, change it there.

## Visitors' addresses

To let Haku see visitors' own addresses, set `HAKU_TRUSTED_PROXIES` to the proxy's address as Haku sees it, which Docker can change.
