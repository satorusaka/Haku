---
title: AdGuard Home
description: Pause ad blocking from a display, and see what is blocked.
---

![Protection, Top list, Blocked and Just blocked](pictures/adguard-home-dark.webp)

## Set it up

In Studio, open **Extensions**, **Discover**, and install AdGuard Home. Then open **Integrations**, **Add integration**, and choose **Connect** beside it. Enter its address, user name and password. If it has no password, type anything in both.

AdGuard Home has no keys or read-only accounts, so this is the full administrator password. Haku encrypts it and sends it only to that address.

## Widgets

- **Protection** (2×1, 2×2, 4×2): whether blocking is on. The 4×2 pauses it for 5 minutes, 30 minutes or an hour. The smaller sizes pause it for 5 minutes.
- **Blocked** (2×1, 2×2, 4×2, 4×4): the share of requests blocked, with a bar per hour.
- **Top list** (4×2, 4×3 to 4×8): the most blocked sites, the busiest devices or the most visited sites.
- **Just blocked** (4×2, 4×3 to 4×8): the latest blocked sites, and which device asked.

The share blocked, the counts and the reply time are sensors too, for Haku's charts.

## Good to know

- A pause lifts everything AdGuard Home blocks, on every device, including blocked apps and parental control.
- Anyone at the display can pause. To only show the state, turn off **Allow pausing** in the widget's settings.
- Top list and Just blocked show the sites people in your home open.
- If you run two AdGuard Home servers, devices also ask the other one, so pause both. Add each as its own integration.
- The numbers need statistics turned on in AdGuard Home, and Just blocked needs the query log.
