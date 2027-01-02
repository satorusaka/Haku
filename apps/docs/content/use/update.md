---
title: Update Haku
description: Get fixes, move to a new version, and go back if you need to.
---

Haku never updates itself. Studio's About page says when a new version is out.

Displays reload themselves once the new version is running. Reload Studio yourself if it was open.

A new version may no longer show some widgets of an older extension. Haku then updates that extension within a few minutes, if its updates are automatic. If it can't, Studio's notifications say which extension needs an update.

## Get fixes

This moves 0.4.0 to 0.4.1, 0.4.2 and so on. Fixes never change the database.

```sh
docker compose pull
docker compose up -d --wait
```

## Move to a new minor version

A version such as 0.4.0 can have breaking changes, and can change the database. Haku [backs up the database](#automatic-backups) before it does.

1. Read the top of its [release notes](../../../../CHANGELOG.md), and of any version you skip. They say if you also need a [new `compose.yaml`](#replace-composeyaml), as you do for 0.4.0.
2. Set the version in `.env`, beside `compose.yaml`. Add the line if it isn't there.

   ```sh
   HAKU_IMAGE=ghcr.io/satorusaka/haku:0.4
   ```

3. Get it and start it.

   ```sh
   docker compose pull
   docker compose up -d --wait
   ```

If the update fails, your data is unchanged. `docker compose logs migrate` says why. You can [put the old version back](#undo-an-update) without restoring a backup.

### Replace compose.yaml

Only when the release notes say so. Do it before you pull:

```sh
curl -fLO https://github.com/satorusaka/Haku/releases/latest/download/compose.yaml
```

`HAKU_IMAGE` in `.env` still decides the version, so set that too.

### Automatic backups

When a new version changes the database, Haku first saves it in `backups`, as a file ending in `-before-update.dump`. If it can't, it doesn't update. It keeps the last three of these, and never deletes a backup you made.

This needs the `compose.yaml` of 0.4 or newer. With an older one, [back up yourself](back-up.md) before you update.

These backups are on the same server and don't include your encryption key, so [keep copies elsewhere](back-up.md) too.

## Choose what a pull brings

`HAKU_IMAGE` in `.env` can be any of these. Without it, Haku gets the fixes of the version your `compose.yaml` came with.

| Image | What a pull brings |
| --- | --- |
| `ghcr.io/satorusaka/haku:0.4` | Fixes only. We recommend this until Haku 1.0. |
| `ghcr.io/satorusaka/haku:0.4.0` | Nothing. |
| `ghcr.io/satorusaka/haku:latest` | Every release, with its breaking changes. |

With `latest`, you never change the version in `.env`. Any pull can bring breaking changes, so read the release notes before each one.

## Undo an update

**To an earlier fix:** set `HAKU_IMAGE` in `.env` to its exact version, such as `ghcr.io/satorusaka/haku:0.4.0`, and start again.

**To an earlier minor version:** the older Haku can't use the newer database, so you also need the backup from before the update. Look in `backups` for the newest file ending in `-before-update.dump`. You lose the changes made since.

1. Set `HAKU_IMAGE` in `.env` to the old version, such as `ghcr.io/satorusaka/haku:0.3`. If you replaced `compose.yaml`, put the old one back.
2. Restore the backup.

   ```sh
   docker compose stop haku
   docker compose run --rm restore haku-2026-12-23T101500Z-before-update.dump
   docker compose up -d --wait
   ```

A restore that fails changes nothing. One that works saves the data it replaced in `backups`, as a file ending in `-before-restore.dump`.
