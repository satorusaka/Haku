---
title: Synology
description: Show the health, storage, drives and backups of a Synology NAS.
---

![NAS, Storage, Drives and Backups](pictures/synology-dark.webp)

This extension hasn't been tried on a real NAS yet.

## Set it up

1. In DSM, create a user for Haku, without 2-factor authentication.
2. In Studio, open **Extensions**, **Discover**, and install Synology. Then open **Integrations**, **Add integration**, and choose **Connect** beside it. Enter the NAS's address, such as `https://192.168.1.20:5001`, and that user's name and password.

For a self-signed certificate, compare and trust it on the integration's page.

DSM shows drives and backups only to an administrator. A user who may only monitor the system can be enough for load and volumes.

## Widgets

- **NAS** (2×1, 2×2, 4×2, 4×4): load, memory and space, and the first thing that needs a look. The day's chart starts empty.
- **Storage** (2×1, 2×2, 4×2, 4×4): how full each volume and USB disk is. It turns amber from 90%.
- **Drives** (2×2, 4×2, 4×4): each drive's temperature and health.
- **Backups** (2×2, 4×2, 4×4): Hyper Backup's last result and next run, problems first.

Processor, memory, temperatures, network speed and volumes are sensors too, for Haku's charts.

## Good to know

- An administrator's password can do everything on the NAS. Haku encrypts it, sends it only to that address, and only reads. With `http://` it crosses your network unencrypted.
- Haku tries a refused password once, then waits until you replace it, so DSM doesn't block Haku.
