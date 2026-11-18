# Deployment operations and recovery

**Status:** Proposed release runbook and acceptance plan. The [Compose reference](compose.md) defines the target. Validate this runbook with a working Haku image before publishing install instructions.

## First launch and health

1. Choose the HTTPS hostname the displays will keep. Attach the existing proxy to the chosen network and configure the upstream. Prepare the protected secret files and the pinned app and PostgreSQL images.
2. Compose starts PostgreSQL and waits for an accepting server. The one-shot migration job authenticates with Haku's database role and applies pending migrations. Haku starts after a successful exit. If the migration fails, inspect its logs and solve the cause before retrying. Leave the database volume in place. [Compose startup conditions](https://docs.docker.com/compose/how-tos/startup-order/)
3. Check readiness. The proposed `/health/live` indicates the process is running. `/health/ready` indicates a usable database connection and compatible schema. A missing Home Assistant or OIDC connection should be an integration status, so Studio can still open. Compose dependency conditions gate Compose-managed startup. Haku should verify database and schema compatibility before accepting writes or display sessions on every start, including a restart by Docker. Haku also needs its own response to database loss after startup.
4. Retrieve the one-time setup code from the Haku server console and create the local owner at the HTTPS Studio address. Restrict access to the bootstrap output. Test local owner sign-in and optional OIDC linking. Configure Home Assistant in Studio and verify connectivity from Haku before binding an entity. [Owner setup and pairing](../architecture/security-model.md#mvp-owner-setup-and-sign-in)
5. Pair a browser and publish a page. Verify `wss` connectivity through the actual proxy and trusted HTTPS on the kiosk. A successful Studio page load alone does not exercise the display stream or offline cache.

Haku should report degraded readiness if PostgreSQL drops out and recover once the database is reachable again. Write endpoints should fail clearly while persistence is unavailable. On restarting or draining, stop accepting new commands, close streams, and let displays reconnect to the current published revision. Separate app health from the availability of each integration.

## What survives a restart

| Data | Where it lives | Recovery consideration |
| --- | --- | --- |
| Owner and display records, drafts, revisions, pairings, grants, integration configuration, schema state | PostgreSQL on the named `pg_data` volume | Back up the database. A container replacement should preserve the volume. |
| Database and encryption secrets | Protected host files mounted into the right containers | Keep the encryption key that matches the database backup. Keep secrets separate from ordinary config and protect them in storage and transit. |
| Image versions, canonical origin and proxy settings | Operator-managed Compose and proxy configuration | Preserve the stable HTTPS hostname, certificate trust, and referenced image versions. |
| Last rendered layout and reported values while offline | The display browser's cache | A display cache is a continuity feature. Recover the installation from the database and its keys. |

Do not use volume removal as part of an ordinary stop, upgrade, or restart. The first release should document an operator-run backup and restore. Scheduling can be added by the operator or implemented later.

## Upgrade and rollback

- Record the running application and PostgreSQL versions. Take and verify a backup before changing the schema or image.
- Keep PostgreSQL on the tested major for routine app upgrades. Select the new versioned Haku image, stop writes during schema change, and ensure the migration job runs with the new image before allowing the app to serve again. Retest the stable HTTPS URL, existing owner and display sessions, and WebSocket reconnect.
- An older app image is suitable for rollback only when it supports the resulting schema. Otherwise restore the corresponding database backup and key set while the proxy keeps Haku out of service.
- Treat a PostgreSQL major-version change as a separate operation with its own migration and restore plan. Changing the container tag alone is insufficient for a major data-format upgrade. [PostgreSQL upgrade guidance](https://www.postgresql.org/docs/18/upgrading.html)

## Backup and restore

Use a logical PostgreSQL archive for the first reference backup. For this small installation, use `pg_dump` in custom archive format and restore with `pg_restore`. Keep the database archive, the matching encryption key, the app and database version record, and the information needed to reprovision database roles and the proxy. A single-database dump does not include PostgreSQL cluster roles. Keep an encrypted copy off the Docker host and test restoration with the same supported database major. [pg_dump](https://www.postgresql.org/docs/18/app-pgdump.html) · [pg_restore](https://www.postgresql.org/docs/18/app-pgrestore.html)

Restore into a fresh database with the expected roles and version while Haku is isolated, using the key that matches the archived credentials. Start a compatible app image and verify owner login, display IDs and publications, integration credential decryption, and Home Assistant connectivity before repointing the proxy. An older backup can contain sessions or control grants that were revoked later. The proposed recovery procedure invalidates restored owner and display sessions and unused pairing links, and requires reviewing restored control grants before enabling actions. It preserves display IDs so owners can re-pair from new links without changing the launch addresses. The mechanism for recovery-time invalidation still needs implementation.

## Release acceptance checks

| Scenario | Pass condition |
| --- | --- |
| Fresh install | Compose validates, PostgreSQL waits for initialization, migrations succeed once, and Studio creates an owner over the proxy's HTTPS origin. A failed migration leaves the app unavailable. |
| Network boundaries | Only the reverse proxy is externally reachable for Haku. The proxy can reach Haku and cannot resolve or connect to PostgreSQL through the shared network. Haku can reach Home Assistant and the optional identity provider. |
| Browser workflow | The display pairs from the Studio link, receives a published revision and live state over WSS, and sends a permitted HTTP command. A browser restart while offline opens the cached layout. |
| Container lifecycle | Restart Haku and then PostgreSQL. Test reconnection and show that publications, grants, and credentials persist. Recreate Haku from the same image and verify it uses the existing database. |
| Restore and upgrade | Restore a backup to an isolated instance and verify its contents and key. Apply a sample migration, verify the same launch address and display resync, and exercise the rollback procedure. |
