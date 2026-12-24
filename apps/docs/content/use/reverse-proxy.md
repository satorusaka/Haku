---
title: Reverse proxy
description: Give Haku an HTTPS address with Caddy, nginx or another proxy.
---

Haku listens on `127.0.0.1:3000`. Your proxy handles HTTPS and passes the whole address on to it, WebSockets included. Use a certificate your displays trust.

## Caddy

```text
haku.example.com {
  reverse_proxy 127.0.0.1:3000
}
```

Caddy passes WebSockets on by itself.

## nginx

Start from the [nginx example](../../../../deploy/nginx.conf). It turns on WebSockets, allows 75 seconds without traffic and accepts uploads of up to 20 MB. In Nginx Proxy Manager, turn on **Websockets Support** and allow the same waiting time.

## A proxy on another server

Set `HAKU_BIND_ADDRESS` in `.env` to this server's private address, and point the proxy at that address and `HAKU_HOST_PORT`. Let only the proxy reach that port.

## A proxy in Docker

On the same server, a proxy in a container can join Haku's outbound network, `<project>_egress`, and use `http://haku:8080`. `<project>` is the name of the folder that holds `compose.yaml`, unless you chose another project name.

## Visitors' addresses

Haku ignores forwarded headers until you say which proxies to trust. Set `HAKU_TRUSTED_PROXIES` to the proxy's address as Haku sees it, which Docker can change. Separate several with commas.
