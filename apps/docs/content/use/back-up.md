---
title: Back up and restore
description: Save Haku's data, move it to another server, and get back in without your password.
---

## Back up

```sh
docker compose run --rm backup
```

This writes a dated file to `backups`, beside `compose.yaml`. Haku can keep running. A file ending in `.part` is a backup that didn't finish.

Copy these off the server:

- the newest backup, every day if you can;
- `secrets/encryption/key`, once, to a different place from the backups;
- `.env`, `compose.yaml` and any `compose.override.yaml`.

Extensions and uploaded images are in the backup.

## Restore on the same server

```sh
docker compose stop haku
docker compose run --rm restore haku-2026-12-23T101500Z.dump
docker compose up -d --wait
```

## Move to another server

Use the version of Haku that made the backup, or a newer one.

1. In an empty folder on the new server, put `compose.yaml`, `.env` and any `compose.override.yaml`.
2. Add your copy of the encryption key, and the backup.

   ```sh
   mkdir -p -m 0700 secrets/encryption backups
   cp /path/to/encryption-key secrets/encryption/key
   cp /path/to/haku-2026-12-23T101500Z.dump backups/
   ```

3. Prepare the database, restore the backup and bring it up to date.

   ```sh
   docker compose run --rm migrate
   docker compose run --rm restore haku-2026-12-23T101500Z.dump
   docker compose run --rm migrate
   ```

4. If other people may have had the backup, [reset access](#reset-access) now.
5. Start Haku with `docker compose up -d --wait`.

At the same HTTPS address, sign-ins, paired displays and saved passwords keep working.

To rehearse this on the same server, use a folder with another name, and another `HAKU_ORIGIN` and `HAKU_HOST_PORT`.

### Reset access

```sh
docker compose run --rm --no-deps migrate invalidate-restored-access-v1
```

This signs everyone out, unpairs every display, and clears the saved passwords and settings of your integrations. Your displays and pages stay. Afterwards, sign in, pair each screen again by the code it shows, and enter each integration's password again.

## If you forget your password

Put the new password in a file only you can read, then run:

```sh
docker compose stop haku
docker compose run --rm --no-deps -T haku recover-owner-v1 < /path/to/new-password
docker compose up -d --wait haku
```

This also signs you out everywhere. Delete the file afterwards.
