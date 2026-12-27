---
title: Jellyfin
description: Show what Jellyfin is playing, and what is new on it.
---

![Now watching, Continue watching, Recently added and Media library](pictures/jellyfin-dark.webp)

## Set it up

1. In Jellyfin, open **Dashboard**, **API Keys**, and add a key.
2. In Studio, open **Extensions**, **Discover**, and install Jellyfin. Then open **Integrations**, **Add integration**, and choose **Connect** beside it. Enter Jellyfin's address and the key.

## Widgets

- **Now watching** (2×1, 2×2, 4×2, 4×4): the title, person, device and time left. Amber means Jellyfin is transcoding.
- **Continue watching** (2×2, 4×2, 4×4): what one person hasn't finished, then their next episodes. Pick the person on the widget.
- **Recently added** (2×2, 4×2, 4×4): the newest movies and shows that person may see.
- **Media library** (2×2, 4×2): how many movies, shows, episodes and songs you have, and what arrived this week, with the free space on the media disk.

To hide the server's name, turn off **Server name** in the widget's settings.

## Good to know

- Jellyfin has only full administrator keys. Haku encrypts yours, sends it only to that address, and only reads.
- The widgets only show. They can't pause or start anything.
- If changes take up to 15 seconds to show, a proxy between Haku and Jellyfin isn't passing WebSockets on.
