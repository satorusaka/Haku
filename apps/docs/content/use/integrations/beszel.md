---
title: Beszel
description: Show your servers and containers from a Beszel hub.
---

![Servers, Server and Containers](pictures/beszel-dark.webp)

## Set it up

1. **Add a read-only user.** Open `/_/` on your hub, such as `http://192.168.1.20:8090/_/`, and sign in as a superuser. Under **users**, add one with the **readonly** role.
2. **Share your servers with it.** For all of them, set `SHARE_ALL_SYSTEMS=true` in the hub's environment and restart it. Every Beszel user then sees every server. For only some, open each server under **systems** and add the user to **users**.
3. **Make a key.** Under **users**, open the user and choose **Impersonate**. Set how long it lasts in seconds, such as 31536000 for a year, and copy the token.
4. In Studio, open **Extensions**, **Discover**, and install Beszel. Then open **Integrations**, **Add integration**, and choose **Connect** beside it. Enter the hub's address and the token.

These steps are for Beszel 0.21. The **Create a key in Beszel** link in Studio opens a page that comes with 0.22.

## Widgets

- **Servers** (2×1, 4×2, 4×3, 4×4, 6×3): every server's CPU, memory and disk, with any that are down first.
- **Server** (2×2, 4×2, 4×3): one server. The larger sizes add its uptime and the last 24 hours of CPU.
- **Containers** (4×2 to 4×4): one server's running containers, unhealthy ones at the top.

Readings above 85% turn amber. Change that with **Warn above** in the widget's settings.

CPU, memory, disk and temperature are sensors too, for Haku's charts and gauges.

## "No servers shared with Haku"

The user can't see any servers yet. Do step 2. They show up within about a minute, without reconnecting.
