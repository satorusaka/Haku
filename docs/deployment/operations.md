# Deployment operations and recovery

Use the [reference installation](compose.md) with a stable HTTPS origin, a versioned Haku image, and PostgreSQL 18. In the installation examples, `haku_compose` uses the repository's deployment file as its base. Include the same project name and override files you used when starting that installation.

```sh
haku_compose() {
  docker compose --env-file deploy/.env -f deploy/compose.yaml "$@"
}
```

## First launch and health

1. Start the stack using `haku_compose up -d --wait`. Compose waits for PostgreSQL to accept network connections, runs `migrate` to completion, and then starts Haku. If the migration fails, inspect `haku_compose logs migrate`, address the cause, and retry. Keep the database volume.
2. Check `/health/live` to see whether Haku answers and `/health/ready` to confirm that Haku can reach PostgreSQL and that the installed migrations match the running image.
3. Create the local owner with the setup code, add a display, and pair a browser over the proxy. Verify Studio publication, WSS state updates, and offline reopening on the reference kiosk.

A database outage makes readiness return HTTP 503. A missing Home Assistant or OIDC connection is handled in the relevant application workflow. Haku closes display WebSockets on shutdown so browsers can reconnect to the active publication.

## Upgrade and rollback

Record the current image and PostgreSQL versions and take a verified backup. Stop Haku during the migration. Update `HAKU_IMAGE` in `deploy/.env`, then run the one-shot job with the new image before starting the application.

```sh
haku_compose stop haku
haku_compose up -d --wait db
haku_compose up --no-deps --force-recreate --exit-code-from migrate migrate
haku_compose up -d --wait haku
```

Check the stable launch URL, current owner and display sessions, and WebSocket reconnect. An image refuses to serve a schema with migrations it does not recognize. When an older image requires the old schema, restore the matching backup and encryption key using a fresh volume. Plan PostgreSQL major upgrades separately.

## Backup and restore

Store a PostgreSQL logical archive, the matching Haku encryption key, and the image versions, HTTPS origin, and proxy settings. The archive does not carry cluster roles. The reference bootstrap script provisions them in a fresh volume. Keep a protected copy of the encryption key and archive off the Docker host.

```sh
umask 077
haku_compose exec -T db bash -ceu '
  export PGPASSWORD="$(cat /run/secrets/db_bootstrap_password)"
  exec pg_dump -h 127.0.0.1 -U haku_bootstrap -Fc haku
' > haku.dump
```

### Restore into a separate installation

From the checkout that matches the backed-up Haku image, give recovery its own configuration, Compose project, and proxy network.

```sh
recovery_project="haku-recovery-$(openssl rand -hex 6)"
recovery_network="$recovery_project-proxy"
recovery_root="$HOME/haku-recovery"
install -d -m 0700 "$recovery_root"
recovery_dir=$(mktemp -d "$recovery_root/restore.XXXXXX")
cp deploy/compose.yaml "$recovery_dir/"
cp deploy/.env.example "$recovery_dir/.env"
cp -R deploy/postgres-init "$recovery_dir/"
install -d -m 0700 "$recovery_dir/secrets"
docker network create "$recovery_network"

haku_recovery() {
  HAKU_PROXY_NETWORK="$recovery_network" HAKU_PROXY_ALIAS=haku-recovery \
    docker compose --project-name "$recovery_project" --env-file "$recovery_dir/.env" \
    -f "$recovery_dir/compose.yaml" "$@"
}
```

Use a dedicated recovery proxy on the new network and route a separate HTTPS hostname to `http://haku-recovery:8080`. In `$recovery_dir/.env`, set `HAKU_IMAGE` to the backed-up image version, `HAKU_ORIGIN` to the recovery HTTPS origin, and `HAKU_TRUSTED_PROXIES` to the recovery proxy address. The recovery helper sets the dedicated network and alias. Use `haku_recovery config` to confirm the resolved project, image, network, and origin before importing data.

Set the two paths below to your protected archive and its matching encryption key. Generate new database passwords for the recovery instance.

```sh
backup_archive=/path/to/haku.dump
backup_key=/path/to/haku-encryption-key
(
  set -eC
  umask 022
  openssl rand -hex 32 > "$recovery_dir/secrets/db-bootstrap-password"
  openssl rand -hex 32 > "$recovery_dir/secrets/db-app-password"
  cat "$backup_key" > "$recovery_dir/secrets/haku-encryption-key"
)
```

Run recovery in a fresh database volume. The import runs as the application role in one transaction. Access invalidation and app startup run only after the import succeeds.

```sh
(
  if docker volume inspect "${recovery_project}_pg_data" >/dev/null 2>&1; then
    printf 'The recovery volume already exists. Prepare a new recovery project.\n' >&2
    exit 1
  fi

  haku_recovery up -d --wait db &&
    haku_recovery exec -T db bash -ceu '
      export PGPASSWORD="$(cat /run/secrets/db_bootstrap_password)"
      exec pg_restore -h 127.0.0.1 -U haku_bootstrap -d haku \
        --role=haku_app --no-owner --no-privileges --single-transaction
    ' < "$backup_archive" &&
    haku_recovery run --rm --no-deps migrate invalidate-restored-access &&
    haku_recovery up -d --wait haku
)
```

If recovery fails, inspect that project's `db` and `migrate` logs and prepare a new project for the next attempt.

The invalidation command removes owner sessions, unused pairing links, and control grants and revokes active display browser pairings. Display IDs and published revisions are preserved. Before reusing the original public origin, confirm you can sign in, re-pair displays, decrypt the Home Assistant credential, and grant only the controls you intend to restore.

## Preview acceptance

With Docker Compose, Node.js 24, and OpenSSL available, run the same disposable stack used by the Compose pull request check. It builds the image and exercises fresh install, migration failure, trusted HTTPS and WSS, network and role isolation, restart, a sample image upgrade, and restoration.

```sh
npm ci
bash deploy/check-compose.sh
```

Then exercise the browser's offline recovery and the actual Home Assistant and optional identity provider on the target installation.
