---
title: qui
description: Show what qBittorrent is downloading, through qui.
---

![Downloads, Speed, Finished and Clients](pictures/qui-dark.webp)

[qui](https://github.com/autobrr/qui) manages one or more qBittorrent clients. Haku reads them through it.

## Set it up

1. In qui, open **Settings**, **API Keys**, and create a key with the permissions below.
2. In Studio, open **Extensions**, **Discover**, and install qui. Then open **Integrations**, **Add integration**, and choose **Connect** beside it. Enter qui's address and the key.

| Permissions | What works |
| --- | --- |
| Instances: read, Torrents: read | Everything but the buttons |
| Instances: read, Torrents: write | Also pause and resume |
| Instances: write, Torrents: read | Also slowing down |

Permissions need qui 1.36 or later. An older key can do everything.

## Widgets

- **Downloads** (2×1, 2×2, 4×2, 4×3 to 4×8): progress, speed and time left, the closest to done first. Amber is stuck, grey is paused or waiting.
- **Speed** (2×1, 2×2, 4×2, 4×4): now and over the last hour. It starts empty.
- **Finished** (2×2, 4×2, 4×3 to 4×8): the latest finished torrents.
- **Clients** (2×2, 4×2, 4×3 to 4×8): each qBittorrent, with its speeds and free space.

Each widget shows one client, or up to eight added up. To show sizes instead of torrent names, turn off **Show names** in Downloads and Finished.

## Buttons

They are off at first, because anyone at the display can tap them.

- **Allow pause and resume** in Downloads.
- **Allow slowing down** in Speed. It uses qBittorrent's alternative speed limits.
