# Deployment operations and recovery

Use the [v1 reference installation](compose.md) with a stable HTTPS origin, a versioned Haku image, and PostgreSQL 18. In the installation examples, `haku_compose` uses the repository's deployment file as its base. Include the same project name and override files you used when starting that installation.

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

This procedure upgrades an existing v1 installation. Start a separate fresh installation when moving from the preview. Back up first, then change `compose.yaml` or `HAKU_IMAGE` and start.

```sh
haku_compose run --rm backup
haku_compose up -d --wait
```

Compose stops the old Haku, runs the new image’s migrations, and then starts it. Displays keep showing their saved pages meanwhile.

Check that kiosks open `/display`, current Owner and display sessions, and WebSocket reconnect. Display settings are stored on the server from migration 0038 ([ADR-030](../decisions/ADR-030-display-settings.md)). After that upgrade, each paired display sends the brightness, fill, orientation and idle return it kept in its browser once, and the server keeps them only for displays whose settings were never saved. To use sunrise and sunset for Automatic appearance, the Owner sets the household location in Studio. An image refuses to serve an unexpected migration history. A failed migration rolls back as one transaction. Put the old image back to resume service after a failure. Plan PostgreSQL major upgrades separately.

### Undo an upgrade

When the upgrade ran migrations, the older image refuses to start on the newer database. Put back the old `compose.yaml` or `HAKU_IMAGE`, and restore the backup from before the upgrade. Changes made since that backup are lost.

```sh
haku_compose stop haku
haku_compose run --rm restore haku-2026-12-23T101500Z.dump
haku_compose up -d --wait
```

Sign-ins, paired displays and saved credentials keep working. The restore loads the backup beside the current database and swaps the two at the end, so a failed restore changes nothing. It also saves the database it replaced in `backups`, as a file ending in `-before-restore.dump`.

## Upgrading from v1 release candidates

The ADR-025 migration makes resources server-wide. It drops Space shares and keeps every published binding. Every resource starts enabled, and an Editor can now bind any enabled resource for displays in their Spaces. Existing connections keep their device control setting. Commands queued under a share keep their authority through the resource's new enablement. To keep a resource off every display and out of the widget picker, disable it on its integration page.

The ADR-018 migration preserves accounts, integrations, Space shares, and publications. Every existing connection starts with device control off. Previous widget approvals are discarded. Pending commands become canceled and commands that may already have reached a provider become unknown.

Use the updated Server, Studio, and Display Runtime together. Reload open clients after upgrading. Older local snapshots remain readable offline with controls disabled. In Studio, open Integrations and choose **Review device controls** on each connection the household should control. Review the affected published controls before choosing **Allow device control**. Existing displays pick up the change without a new publication.

Installed extension metadata, declarative artifacts and connection identities live in the database backup. A restored connection that runs extension code is disabled until the Owner enters its settings again, because a restore forgets stored secrets. The active and rollback releases are usable without GitHub. [Extension package guide](../sdk/extensions.md)

## Backup and restore

`haku_compose run --rm backup` writes a dated file to `backups`, beside `compose.yaml`. Haku can keep running. A file ending in `.part` is a backup that did not finish.

Copy the backups off the Docker host every day, and keep `secrets/encryption/key` in a separate place. Note the image version, HTTPS origin and proxy settings too. The last completed backup is the recovery point. The `v1_cache` volume needs no backup: Haku fetches those photos again.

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
