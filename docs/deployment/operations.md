# Deployment operations and recovery

These steps are for an installation set up as in [Install and settings](compose.md). In the installation examples, `haku_compose` uses the repository's deployment file as its base. Include the same project name and override files you used when starting that installation.

```sh
haku_compose() {
  docker compose -f compose.yaml "$@"
}
```

## First launch and health

1. Start the stack using `haku_compose up -d --wait`. Compose waits for PostgreSQL to accept network connections, runs `migrate` to completion, and then starts Haku. If the migration fails, inspect `haku_compose logs migrate`, address the cause, and retry. Keep the database volume.
2. Check `/health/live` to see whether Haku answers and `/health/ready` to confirm that Haku can reach PostgreSQL and that the installed migrations match the running image.
3. Follow the setup link from the logs to create the local owner, add a display, and pair a browser over the proxy. Verify Studio publication, WSS state updates, and offline reopening on the reference kiosk.

If Haku loses its PostgreSQL ownership connection, it stops serving and exits. Compose restarts the app after the database becomes available. A missing Home Assistant or OIDC connection is handled in the relevant application workflow. Haku closes display WebSockets on shutdown so browsers can reconnect to the active publication.

The reference services use Docker’s local log driver with five 20 MB segments per container. Use `haku_compose logs` to inspect them. Protect access to the startup logs because they contain the short-lived first-use code. [Docker log rotation](https://docs.docker.com/engine/logging/drivers/local/)

Haku retains active publications and protects history referenced by retained commands, navigation and widget bindings. The history task keeps the newest 20 display revisions and up to 200 revisions from the last 30 days per display. It keeps the newest 10 widget versions and up to 128 versions from the last 90 days per widget, plus the active and previous versions. Take regular archives if you need older history.

## Upgrade and rollback

[Update](compose.md#update) covers getting fixes with a pull and choosing a version. For a new minor version, read the top of the [release notes](../../CHANGELOG.md) first: breaking changes, settings and any steps for you. Back up, replace `compose.yaml` with the new release’s, pull, and start.

```sh
haku_compose run --rm backup
# Replace compose.yaml here.
haku_compose pull
haku_compose up -d --wait
```

Your settings stay in `.env`. Skipping versions works, because every image has every migration. Compose stops the old Haku, runs the new image’s migrations, and then starts it. Displays keep showing their saved pages meanwhile.

Check that kiosks open `/display`, current Owner and display sessions, and WebSocket reconnect. An image refuses to serve an unexpected migration history. A failed migration rolls back as one transaction. Put the old image back to resume service after a failure. Plan PostgreSQL major upgrades separately.

### Undo an upgrade

To go back to an earlier fix, set `HAKU_IMAGE` in `.env` to its exact version, such as `ghcr.io/satorusaka/haku:0.1.0`, and start again. The database stays the same.

When the upgrade ran migrations, the older image refuses to start on the newer database. Put back the old `compose.yaml` or `HAKU_IMAGE`, and restore the backup from before the upgrade. Changes made since that backup are lost.

```sh
haku_compose stop haku
haku_compose run --rm restore haku-2026-12-23T101500Z.dump
haku_compose up -d --wait
```

Sign-ins, paired displays and saved credentials keep working. The restore loads the backup beside the current database and swaps the two at the end, so a failed restore changes nothing. It also saves the database it replaced in `backups`, as a file ending in `-before-restore.dump`.

## Backup and restore

`haku_compose run --rm backup` writes a dated file to `backups`, beside `compose.yaml`. Haku can keep running. A file ending in `.part` is a backup that did not finish.

Copy the backups off the Docker host every day, and keep `secrets/encryption/key` in a separate place. Note the image version, HTTPS origin and proxy settings too. The last completed backup is the recovery point. The `v1_cache` volume needs no backup: Haku fetches those photos again. Installed extensions are part of the backup and work without GitHub. [Extension package guide](../sdk/extensions.md)

### Restore on another server

Use the Haku version that made the backup, or a newer one. In an empty folder, put `compose.yaml`, `.env`, your copy of the encryption key and the backup. To rehearse on the same host, use a different folder name, `HAKU_ORIGIN` and `HAKU_HOST_PORT`, because the folder name keeps the two installations apart.

```sh
mkdir -p -m 0700 secrets/encryption backups
cp /path/to/encryption-key secrets/encryption/key
cp /path/to/haku-2026-12-23T101500Z.dump backups/
docker compose run --rm migrate
docker compose run --rm restore haku-2026-12-23T101500Z.dump
docker compose run --rm migrate
docker compose run --rm --no-deps migrate invalidate-restored-access-v1
docker compose up -d --wait
```

The first `migrate` prepares the new database, and the second brings the restored data up to the image’s version. `invalidate-restored-access-v1` resets access, for a backup that is old or that others may have had. Leave it out when you are only moving Haku to another server: sign-ins, paired displays and saved credentials then keep working at the same `HAKU_ORIGIN`.

The reset revokes human and display sessions, waiting display requests, and invitations. It clears stored provider credentials, sign-ins and extension settings, and disables integrations and integration writes. Haku preserves display IDs, published revisions, and resource identities. Sign in again, add each kiosk again by the code it shows at `/display`, and replace each integration credential before enabling it. For Home Assistant, use Edit connection to enter its address again with a token, or sign in again. Review affected publications in Studio before enabling device control.

## Owner password recovery

Stop the app. Run the recovery command with the serving login, with the new password on standard input. It takes the same database lock as the app and revokes all Owner sessions. Restart the app and sign in with the new password.

```sh
haku_compose stop haku
haku_compose run --rm --no-deps -T haku recover-owner-v1 < /path/to/protected/new-owner-password
haku_compose up -d --wait haku
```

## Deployment acceptance

Use Docker Compose, Node.js 24 and OpenSSL. The Compose check builds the reference image and tests fresh setup, the published HTTPS port, database restrictions, failed and successful migration, a stand-in Home Assistant reconnecting, Owner password recovery, and backup and restore. The client check uses an installed Chromium browser to verify Studio and the kiosk against disposable services.

```sh
npm ci
bash deploy/check-compose.sh
bash deploy/check-v1-clients.sh
```

Record live Home Assistant and optional identity provider checks separately when authorized.
