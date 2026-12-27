---
title: Seerr
description: Show movie and show requests, and answer them.
---

![Seerr's widgets](pictures/seerr-dark.webp)

## Set it up

1. In Seerr, open **Settings**, **General**, and copy the API key.
2. In Studio, open **Extensions**, **Discover**, and install Seerr. Then open **Integrations**, **Add integration**, and choose **Connect** beside it. Enter Seerr's address and the key.

For download progress, turn on **Enable Scan** for Radarr and Sonarr in Seerr.

## Widgets

- **Waiting for approval** (2×1, 2×2, 4×2, 4×4): requests nobody has answered.
- **On the way** (2×2, 4×2, 4×4): approved, with download progress or the release date. Requests that Radarr or Sonarr didn't take show here too.
- **Recent requests** (2×2, 4×2, 4×4): the latest ones, and what became of them.
- **Request stats** (2×2, 4×2, 4×4): totals, and who asks most.
- **Reported problems** (2×2, 4×2): what people said is wrong with a title.
- **Trending** (2×2, 4×2, 4×4): what is popular now.

## Buttons

They are off until you turn them on in the widget's settings, because anyone at the display can tap them.

| Widget | Setting |
| --- | --- |
| Waiting for approval | **Allow approve and decline** |
| Reported problems | **Allow marking as fixed** |
| Trending | **Allow requesting**, as the person you pick, with their limits in Seerr. It asks for every season of a show. |

They don't work while **Enable CSRF Protection** is on in Seerr's network settings.

## Good to know

- Seerr has one key, and it can do everything an administrator can. Haku encrypts it and sends it only to that address.
- Posters come from The Movie Database (`image.tmdb.org`).
