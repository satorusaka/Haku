---
title: Uptime Kuma
description: Show which of your services are up, and what went wrong.
---

![Heartbeats, Services headline, One service and Incidents](pictures/uptime-kuma-dark.webp)

## Set it up

In Studio, open **Extensions**, **Discover**, and install Uptime Kuma. Then open **Integrations**, **Add integration**, and choose **Connect** beside it. Enter Uptime Kuma's address, then sign in:

| Version | User name | Password or API key |
| --- | --- | --- |
| 2 | Yours | Your password |
| 3 (beta) | Anything | An API key. Turn on **API and MCP** in Uptime Kuma's General settings first. |

On version 2, an account with two-factor sign-in doesn't work, and neither does a password with `"` or `\` in it.

## Widgets

- **Heartbeats** (2×2, 4×2, 4×3, 4×4): every service with its last 20 checks and its uptime over 24 hours, those that are down first.
- **Services headline** (1×1, 2×1, 2×2, 4×2): all is up, or what is down, why and since when.
- **One service** (2×1, 2×2, 4×2): its response time over a day, its last checks and its uptime.
- **Incidents** (4×2, 4×3, 4×4): the latest times a service went down, for how long and why.

To show only some services, such as your media, put them in a group in Uptime Kuma and pick the group on the widget.

Each service is a sensor too, with its state and response time.

## Good to know

- Haku only reads.
- Paused services are left out, and maintenance doesn't count as trouble.
