---
title: Reverse proxy
description: Give Haku an HTTPS address with Caddy, nginx or another proxy.
---

Haku listens on `127.0.0.1:3000`, unless you [changed the port](install.md#change-the-port). Your proxy handles HTTPS and passes everything on to it, WebSockets included. Use a certificate your displays trust.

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

## Visitors' addresses

To let Haku see visitors' own addresses, set `HAKU_TRUSTED_PROXIES` to the proxy's address as Haku sees it, which Docker can change.
