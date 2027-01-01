---
title: Immich
description: Show your own photos as widgets, backgrounds and photo frames.
---

![Photo library and Photos by month](pictures/immich-dark.webp)

Immich comes with Haku. It needs Immich 3 or later.

## Set it up

![Connecting Immich in Studio](pictures/connect-immich-dark.webp)

1. In Immich, open **Account Settings**, **API Keys**, and create a key with the permissions below.
2. In Studio, open **Integrations**, **Add integration**, and choose **Connect** beside Immich.
3. Enter Immich's address and the key.

| Permissions | What works |
| --- | --- |
| `album.read`, `asset.read`, `asset.view`, `person.read`, `memory.read`, `tag.read` | Photos |
| `asset.statistics` | Also the counts |
| `server.storage` | Also the storage used |
| `user.read` | Also the account's name |

Haku only reads. To leave out albums other people share with you, turn off **Shared albums** under **Settings** on Immich's page.

## Show photos

- **Photos widget:** add **Photos** to a page.
- **Background:** open a page's background in the editor and pick Immich.
- **Full page:** Photos is also a full page, for a photo frame.

For each, choose favourites, photos from this day in past years, all photos, albums, people, tags or single photos. You also set how often it changes, the order, and how much to dim or blur it. A background can also have a [**Filter**](../display-settings.md#background).

**Prefer photos that fit** picks tall photos for tall places and wide ones for wide places.

## Library widgets

- **Photo library** (2×1, 2×2, 4×2, 4×4): how many photos and videos you have.
- **Photos by month** (2×2, 4×2): how many you took each month.

They count the photos of the account the key belongs to, once an hour.

Two complications for [full pages](../full-pages.md) show your number of photos and the free storage.
