# Docker Compose and reverse proxy

The [root Compose file](../../compose.yaml) publishes Haku at `127.0.0.1:3000` for an existing HTTPS reverse proxy. Docker Compose creates the app's outbound network and the private database network. PostgreSQL and the one-shot migration job use the private network only.

## Choose an image and configure the deployment

For a source build, run both builds from the repository root. The Haku image includes React Studio at `/studio/` and the React Display Runtime at `/display/`. The PostgreSQL image starts from official PostgreSQL 18.7 with pinned Alpine security packages.

```sh
docker build -t haku:local \
  --build-arg HAKU_BUILD_COMMIT="$(git rev-parse HEAD)" \
  --build-arg HAKU_BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)" .
docker build -f deploy/postgres.Dockerfile -t haku-postgres:local .
```

The two build arguments are optional. Studio’s About page shows them.

For a packaged v1 build, use its matching source checkout and set `HAKU_IMAGE` and `HAKU_POSTGRES_IMAGE` to the release’s immutable image references. Set the `HAKU_BUILD_VERSION` build argument when preparing a versioned Haku image.

From the repository root, copy the template and create the secret files for a fresh installation. Keep all secrets in protected host storage.

```sh
cp -n .env.example .env
install -d -m 0700 deploy/secrets
(
  set -C
  umask 022
  openssl rand -hex 32 > deploy/secrets/db-bootstrap-password
  openssl rand -hex 32 > deploy/secrets/db-migration-password
  openssl rand -hex 32 > deploy/secrets/db-app-password
  openssl rand -base64 32 > deploy/secrets/haku-encryption-key
)
```

The secret directory is owner-only on the host. The commands give each generated file mode `0644` inside that directory because Compose bind mounts preserve host permissions and the PostgreSQL and Haku containers use different non-root UIDs. Docker mounts each file only into its designated services. If your host supports a shared GID or POSIX ACLs, you can use those to narrow file-level access further while keeping both services able to read the database password. Keep the directory out of version control. Protect the encryption key and the database archive in separate backup locations.

Edit `.env` to configure the deployment. The container uses its own database settings and file-mounted secrets.

| Setting | Value |
| --- | --- |
| `HAKU_IMAGE` | `haku:local` for the source build or the immutable image reference for a packaged v1 build. |
| `HAKU_POSTGRES_IMAGE` | `haku-postgres:local` for the source build or the matching PostgreSQL image digest for a packaged v1 build. |
| `HAKU_V1_EXTENSION_CATALOG` | Optional public GitHub repository URL for the curated extension catalog |
| `HAKU_V1_GITHUB_CLIENT_ID` | Optional client id of a GitHub OAuth app with device flow enabled. Studio then offers "Connect GitHub", which raises extension reads from 60 GitHub API calls an hour for the network to the account's limit. No client secret is needed. |
| `HAKU_V1_EXTENSION_AUTO_UPDATES` | Optional. `off` stops extensions updating on their own, whatever the Owner's update rule says. Haku still checks for updates every day and lists them in Studio's notifications. |
| `HAKU_HOME_ASSISTANT_EXTENSION` | Optional. Home Assistant runs as an extension that comes with Haku. `off` moves its connections back to the one built into the server when Haku next starts, and removing it moves them to the extension again. Connections keep their widgets, settings and sign-in both ways. |
| `HAKU_ORIGIN` | The stable trusted HTTPS origin for Studio, display launch, and OIDC |
| `HAKU_BIND_ADDRESS` | Address on the Docker host for the published app port. Defaults to `127.0.0.1`. |
| `HAKU_HOST_PORT` | Published app port on the Docker host. Defaults to `3000`. |
| `HAKU_TRUSTED_PROXIES` | Optional proxy addresses or CIDRs as seen by Haku. Separate multiple entries with commas. Forwarded headers are untrusted by default. |

If you're using the published image, run `docker compose pull` after setting `HAKU_IMAGE`. Start the stack, then open the setup link from the app logs (`docker compose logs haku`). It carries the one-time Owner setup code, which works for ten minutes, and Studio takes you from the account to a published first page. If the code has expired, **Print a new code** on the setup page writes a new one to the logs. Protect access to those logs.

```sh
docker compose up -d --wait
docker compose logs haku
```

A fresh v1 install uses the project-scoped `v1_pg_data` volume at the PostgreSQL 18 storage path, `/var/lib/postgresql`. To retain a preview instance, keep its original checkout, project, configuration, image, archive and key. Use a distinct Compose project and HTTPS origin for v1.

The `v1_cache` volume holds photos from connected photo services, at `HAKU_CACHE_DIR` in the container. Haku keeps it under 2 GiB, dropping the photos used least recently, and fetches them again when it is empty. Uploaded background images live in the database, not here.

PostgreSQL creates `haku_migrator` and `haku_app` during first initialization. The migrator owns the database and schema. The app login is restricted to the operations required to serve v1. The DB service alone has the PostgreSQL bootstrap password. Changing a secret file for an existing volume also requires changing that PostgreSQL role's password. Keep the role names when rotating passwords.

Haku reaches Home Assistant and the optional identity provider over the Compose-managed outbound network. Use provider addresses reachable from the container. An extension reaches a service on your network at the address you type for it in Studio, so publish that service on a LAN address the container can reach.

## Proxy

For a proxy running directly on the Docker host, route the configured HTTPS origin to `http://127.0.0.1:3000`. Forward the entire origin, including WebSocket upgrades at `/api/v1/runtime/stream`. The proxy should set forwarding headers from the incoming request chain it trusts. For example, use this Caddy route.

```caddyfile
haku.example.com {
  reverse_proxy 127.0.0.1:3000
}
```

For a proxy on another host, set `HAKU_BIND_ADDRESS` to the Docker host's private address and use that address and `HAKU_HOST_PORT` as the upstream. Limit access to the published port to the proxy. If you trust forwarded headers, check the proxy's source address from the container because Docker may translate it.

A containerized proxy on the same Docker host can join the Compose project's `<project>_egress` network and route to `http://haku:8080`.

With NGINX or Nginx Proxy Manager, enable WebSocket forwarding and allow at least 75 seconds of upstream idle time. The [NGINX example](../../deploy/nginx.conf) shows the headers and timeout. Use HTTPS trusted by the kiosk browser for secure sessions and offline service-worker support.

### Kiosk auto-start address

Set every kiosk's auto-start (or home page) address to `https://<your Haku address>/display`. The same address works for every display. A new browser shows a code; add it in Studio by that code (Displays › Add display, or the bell). Kiosks set up before 18 December 2026 opened `/display/<display id>`; change their address to `/display` once. Their pairing carries over.

## Optional OpenID Connect

Put the OIDC client secret into a single-line file at `deploy/secrets/oidc-client-secret` and give the Haku container read access using the same host file permissions described above. Put the issuer and client ID in `.env`. Save the settings below as `oidc.override.yaml` and start the stack with `docker compose -f compose.yaml -f oidc.override.yaml up -d --wait`.

```yaml
services:
  haku:
    environment:
      HAKU_OIDC_ISSUER: ${HAKU_OIDC_ISSUER:?Set the OIDC issuer}
      HAKU_OIDC_CLIENT_ID: ${HAKU_OIDC_CLIENT_ID:?Set the OIDC client ID}
      HAKU_OIDC_CLIENT_SECRET_FILE: /run/secrets/oidc_client_secret
    secrets: [oidc_client_secret]

secrets:
  oidc_client_secret:
    file: ./deploy/secrets/oidc-client-secret
```

Register `${HAKU_ORIGIN}/api/v1/auth/oidc/callback` with the provider. Sign in locally once to link the identity in Studio.
