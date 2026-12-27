---
title: Plex
description: Show what Plex is playing, and what is new on it.
---

![Now watching, Continue watching, Recently added and Media library](pictures/plex-dark.webp)

## Set it up

1. In Studio, open **Extensions**, **Discover**, and install Plex. Then open **Integrations**, **Add integration**, and choose **Connect** beside it. Enter Plex's address, such as `192.168.1.20:32400`.
2. On the integration's page, choose **Sign in to Plex** and enter the code at [plex.tv/link](https://plex.tv/link). Plex calls Haku an unverified app there. Check that the code matches.

## Widgets

- **Now watching** (2×1, 2×2, 4×2, 4×4): the title, person, device and time left. Amber means Plex is transcoding.
- **Continue watching** (2×2, 4×2, 4×4): what the account you signed in with hasn't finished, then its next episodes.
- **Recently added** (2×2, 4×2, 4×4): the newest movies and shows.
- **Media library** (2×2, 4×2): how many movies, shows, episodes and songs you have, and what arrived this week.

To hide the server's name, turn off **Server name** in the widget's settings.

## Good to know

- The sign-in stands for your whole Plex account. Haku encrypts it, sends it only to your server and plex.tv, and only reads. **Revoke** on the same page ends it.
- The widgets only show. They can't pause or start anything.
- If changes take up to 15 seconds to show, a proxy between Haku and Plex isn't passing WebSockets on.
