---
title: Update Haku
description: Get fixes, move to a new version, and go back if you need to.
---

Haku never updates itself. Studio's About page says when a new version is out and what is new in it.

## Get fixes

The `compose.yaml` of a release runs the newest fixes of its minor version. The one from 0.2.0 moves to 0.2.1, 0.2.2 and so on. Fixes never change the database.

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

Your `.env`, `secrets` and `compose.override.yaml` stay as they are. You can skip versions. Displays keep showing their saved pages while Haku is away.

If the update of the database fails, nothing in it changes. Put the old version back to keep using Haku, and look at `docker compose logs migrate`.

## Choose another version

Set `HAKU_IMAGE` in `.env`, then pull and start as above.

| Image | What a pull brings |
| --- | --- |
| `ghcr.io/satorusaka/haku:0.2` | Fixes only. This is the default. |
| `ghcr.io/satorusaka/haku:0.2.0` | Nothing. It stays on that exact version. |
| `ghcr.io/satorusaka/haku:latest` | Every release, with its breaking changes. Read the notes and back up before each pull. |

A pull doesn't change `compose.yaml` itself. The release notes say when a new version needs the new file.

## Undo an update

**To an earlier fix:** set `HAKU_IMAGE` to its exact version, such as `ghcr.io/satorusaka/haku:0.2.0`, and start again. The database stays as it is.

**To an earlier minor version:** the older Haku can't use the newer database, so you also need the backup from before the update. You lose the changes made since.

1. Put back the old `compose.yaml`, or set `HAKU_IMAGE` to the old version.
2. Restore the backup, with the name of your file.

   ```sh
   docker compose stop haku
   docker compose run --rm restore haku-2026-12-23T101500Z.dump
   docker compose up -d --wait
   ```

Sign-ins and paired displays keep working. A restore that fails changes nothing. One that works first saves the database it replaces in `backups`, as a file ending in `-before-restore.dump`.
