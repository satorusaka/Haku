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

Record the current image and PostgreSQL versions and take a verified backup. This procedure upgrades an existing v1 installation. Start a separate fresh installation when moving from the preview. Stop Haku during the migration. Update `HAKU_IMAGE` in `.env`, then run the one-shot job with the new image before starting the application.

```sh
haku_compose stop haku
haku_compose up -d --wait db
haku_compose up --no-deps --force-recreate --exit-code-from migrate migrate
haku_compose up -d --wait haku
```

Check that kiosks open `/display`, current Owner and display sessions, and WebSocket reconnect. Display settings are stored on the server from migration 0038 ([ADR-030](../decisions/ADR-030-display-settings.md)). After that upgrade, each paired display sends the brightness, fill, orientation and idle return it kept in its browser once, and the server keeps them only for displays whose settings were never saved. To use sunrise and sunset for Automatic appearance, the Owner sets the household location in Studio. An image refuses to serve an unexpected migration history. A failed migration rolls back as one transaction. Verify the old image can start against the unchanged history if you need to resume service after a failure. When an older image requires the old schema, restore the matching backup and encryption key using a fresh volume. Plan PostgreSQL major upgrades separately.

## Upgrading from v1 release candidates

The ADR-025 migration makes resources server-wide. It drops Space shares and keeps every published binding. Every resource starts enabled, and an Editor can now bind any enabled resource for displays in their Spaces. Existing connections keep their device control setting. Commands queued under a share keep their authority through the resource's new enablement. To keep a resource off every display and out of the widget picker, disable it on its integration page.

The ADR-018 migration preserves accounts, integrations, Space shares, and publications. Every existing connection starts with device control off. Previous widget approvals are discarded. Pending commands become canceled and commands that may already have reached a provider become unknown.

Use the updated Server, Studio, and Display Runtime together. Reload open clients after upgrading. Older local snapshots remain readable offline with controls disabled. In Studio, open Integrations and choose **Review device controls** on each connection the household should control. Review the affected published controls before choosing **Allow device control**. Existing displays pick up the change without a new publication.

Installed extension metadata, declarative artifacts and connection identities live in the database backup. A restored connection that runs extension code is disabled until the Owner enters its settings again, because a restore forgets stored secrets. The active and rollback releases are usable without GitHub. [Extension package guide](../sdk/extensions.md)

## Backup and restore

Store a PostgreSQL logical archive, the matching Haku encryption key, and the image versions, HTTPS origin, and proxy settings. The archive does not carry cluster roles. The reference bootstrap script provisions them in a fresh volume. Keep protected copies off the Docker host in separate locations. Take a daily archive and record its checksum. The last completed archive is the recovery point. The `v1_cache` volume needs no backup: Haku fetches those photos again.

```sh
umask 077
haku_compose exec -T db bash -ceu '
  export PGPASSWORD="$(cat /run/secrets/db_bootstrap_password)"
  exec pg_dump -h 127.0.0.1 -U haku_bootstrap -Fc haku_v1
' > haku.dump
```

### Restore into a separate installation

From the checkout that matches the backed-up Haku image, give recovery its own configuration and Compose project. Docker Compose assigns separate networks and volumes to that project.

```sh
recovery_project="haku-recovery-$(openssl rand -hex 6)"
recovery_root="$HOME/haku-recovery"
install -d -m 0700 "$recovery_root"
recovery_dir=$(mktemp -d "$recovery_root/restore.XXXXXX")
cp compose.yaml "$recovery_dir/"
cp .env.example "$recovery_dir/.env"
install -d -m 0700 "$recovery_dir/deploy/secrets"
install -d -m 0755 "$recovery_dir/deploy/postgres-init"
install -m 0755 deploy/postgres-init/*.sh "$recovery_dir/deploy/postgres-init/"

haku_recovery() {
  HAKU_BIND_ADDRESS=127.0.0.1 HAKU_HOST_PORT=0 \
    docker compose --project-name "$recovery_project" --env-file "$recovery_dir/.env" \
    -f "$recovery_dir/compose.yaml" "$@"
}
```

In `$recovery_dir/.env`, set `HAKU_IMAGE` and `HAKU_POSTGRES_IMAGE` to the backed-up image references and `HAKU_ORIGIN` to a separate recovery HTTPS hostname. The recovery helper requests an unused loopback port. Use `haku_recovery config` to confirm the resolved project, image, and origin before importing data.

Set the two paths below to your protected archive and its matching encryption key. Generate new database passwords for the recovery instance.

```sh
backup_archive=/path/to/haku.dump
backup_key=/path/to/haku-encryption-key
(
  set -eC
  umask 022
  openssl rand -hex 32 > "$recovery_dir/deploy/secrets/db-bootstrap-password"
  openssl rand -hex 32 > "$recovery_dir/deploy/secrets/db-migration-password"
  openssl rand -hex 32 > "$recovery_dir/deploy/secrets/db-app-password"
  cat "$backup_key" > "$recovery_dir/deploy/secrets/haku-encryption-key"
)
```

Run recovery in a fresh database volume. The import runs as the migration role in one transaction and retains the schema grants for the serving role. Access invalidation and app startup run only after the import succeeds.

```sh
(
  if docker volume inspect "${recovery_project}_v1_pg_data" >/dev/null 2>&1; then
    printf 'The recovery volume already exists. Prepare a new recovery project.\n' >&2
    exit 1
  fi

  haku_recovery up -d --wait db &&
    haku_recovery exec -T db bash -ceu '
      export PGPASSWORD="$(cat /run/secrets/db_bootstrap_password)"
      exec pg_restore -h 127.0.0.1 -U haku_bootstrap -d haku_v1 \
        --role=haku_migrator --no-owner --single-transaction
    ' < "$backup_archive" &&
    haku_recovery run --rm --no-deps migrate invalidate-restored-access-v1 &&
    haku_recovery up -d --wait haku
)
```

If recovery fails, inspect that project's `db` and `migrate` logs and prepare a new project for the next attempt.

After Haku starts, get its address with `haku_recovery port haku 8080`. Use a proxy on the Docker host to route the recovery HTTPS hostname to that HTTP upstream.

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
