---
title: Update Haku
description: Get fixes, move to a new version, and go back if you need to.
---

Haku never updates itself. Studio's About page says when a new version is out.

Displays reload themselves once the new version is running. Reload Studio yourself if it was open.

A new version may no longer show some widgets of an older extension. Haku then updates that extension within a few minutes, if its updates are automatic. If it can't, Studio's notifications say which extension needs an update.

## Get fixes

This moves 0.2.0 to 0.2.1, 0.2.2 and so on. Fixes never change the database.

```sh
docker compose pull
docker compose up -d --wait
```

## Move to a new minor version

A version such as 0.3.0 can have breaking changes, and can change the database.

1. Read the top of its [release notes](../../../../CHANGELOG.md).
2. Back up, get the new `compose.yaml` and start it.

   ```sh
   docker compose run --rm backup
   curl -fLO https://github.com/satorusaka/Haku/releases/latest/download/compose.yaml
   docker compose pull
   docker compose up -d --wait
   ```

You can skip versions.

If the database update fails, your data is unchanged. [Put the old version back](#undo-an-update) without restoring a backup, and look at `docker compose logs migrate`.

## Choose another version

Set `HAKU_IMAGE` in `.env`, then pull and start as above.

| Image | What a pull brings |
| --- | --- |
| `ghcr.io/satorusaka/haku:0.2` | Fixes only. This is the default. |
| `ghcr.io/satorusaka/haku:0.2.0` | Nothing. |
| `ghcr.io/satorusaka/haku:latest` | Every release, with its breaking changes. Back up first. |

The release notes say when a version also needs the new `compose.yaml`.

## Undo an update

**To an earlier fix:** set `HAKU_IMAGE` to its exact version, such as `ghcr.io/satorusaka/haku:0.2.0`, and start again.

**To an earlier minor version:** the older Haku can't use the newer database, so you also need the backup from before the update. You lose the changes made since.

1. Put back the old `compose.yaml`, or set `HAKU_IMAGE` to the old version.
2. Restore the backup.

   ```sh
   docker compose stop haku
   docker compose run --rm restore haku-2026-12-23T101500Z.dump
   docker compose up -d --wait
   ```

A restore that fails changes nothing. One that works saves the data it replaced in `backups`, as a file ending in `-before-restore.dump`.
