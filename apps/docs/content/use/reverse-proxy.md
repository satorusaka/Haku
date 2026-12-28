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

For the DNS challenge, Caddy needs the [module for your DNS provider](https://caddy.community/t/how-to-use-dns-provider-modules-in-caddy-2/8148).

## nginx

Start from the [nginx example](../../../../deploy/nginx.conf). In Nginx Proxy Manager, turn on **Websockets Support**, and allow 75 seconds without traffic.

## Tailscale

Without a domain of your own, [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) gives Haku an HTTPS address. Every screen and computer that opens Haku needs Tailscale too.

```sh
sudo tailscale serve --bg 3000
```

Set `HAKU_ORIGIN` to the address it prints, such as `https://nas.example.ts.net`, without a `/` at the end.

The server's name in Tailscale then appears in a [public list of certificates](https://tailscale.com/docs/how-to/set-up-https-certificates). Rename the server first if the name says too much.

## A proxy on another server

Set `HAKU_BIND_ADDRESS` in `.env` to this server's private address, and point the proxy at that address and `HAKU_HOST_PORT`. Let only the proxy reach that port.

## A proxy in Docker

On the same server, a proxy in a container can join Haku's `<project>_egress` network and use `http://haku:8080`. `<project>` is the name of Haku's folder, unless you chose another.

The server's own address, such as `http://192.168.1.20:3000`, stops working for the proxy once `HAKU_ORIGIN` is set, and the proxy answers with error 502.

## Move from plain HTTP

After you set `HAKU_ORIGIN`:

1. Open Haku at its HTTPS address, sign in, and change your password in **Account settings**. That also ends any sign-in someone copied from the network. Ask each Editor to do the same.
2. Open `https://<your Haku address>/display` on each screen. In Studio, open its display, choose **Replace screen** and enter the code. **Add display** would make a new, empty one.
3. Change the address the screen starts with: the browser's home page, the kiosk app, or the icon on an iPad's Home Screen, which you remove and add again.
4. If you registered an OAuth app for Haku at another service, change its redirect address there.

Home Assistant and your other integrations stay connected. A screen you haven't moved yet keeps its last page and says **Reconnecting**.

To go back, remove `HAKU_ORIGIN`, start Haku again, and repeat steps 1 to 3 at the old address.

## Visitors' addresses

To let Haku see visitors' own addresses, set `HAKU_TRUSTED_PROXIES` to the proxy's address as Haku sees it, which Docker can change.
