# Deployment operations and recovery

Use the [reference installation](compose.md) with a stable HTTPS origin, a versioned Haku image, and PostgreSQL 18. Throughout these examples, `haku_compose` uses the repository's deployment file as its base. Include the same override files you used for the installation.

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

For recovery, use an isolated Compose project and fresh database volume, with the matching app image and encryption key. Keep Haku stopped and have only the `db` service running. Restore as the application role so restored objects have the expected owner, then explicitly invalidate access from the old snapshot.

```sh
haku_compose up -d --wait db
haku_compose exec -T db bash -ceu '
  export PGPASSWORD="$(cat /run/secrets/db_bootstrap_password)"
  exec pg_restore -h 127.0.0.1 -U haku_bootstrap -d haku \
    --role=haku_app --no-owner --no-privileges --exit-on-error
' < haku.dump
haku_compose run --rm --no-deps migrate invalidate-restored-access
haku_compose up -d --wait haku
```

The invalidation command removes owner sessions, unused pairing links, and control grants and revokes active display browser pairings. Display IDs and published revisions are preserved. Before reusing the original public origin, confirm you can sign in, re-pair displays, decrypt the Home Assistant credential, and grant only the controls you intend to restore.

## Preview acceptance

With Docker Compose, Node.js 24, and OpenSSL available, run the same disposable stack used by the Compose pull request check. It builds the image and exercises fresh install, migration failure, trusted HTTPS and WSS, network and role isolation, restart, a sample image upgrade, and restoration.

```sh
npm ci
bash deploy/check-compose.sh
```

Then exercise the browser's offline recovery and the actual Home Assistant and optional identity provider on the target installation.
