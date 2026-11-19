# Docker Compose and reverse proxy

The [root Compose file](../../compose.yaml) publishes Haku at `127.0.0.1:3000` for an existing HTTPS reverse proxy. Docker Compose creates the app's outbound network and the private database network. PostgreSQL and the one-shot migration job use the private network only.

## Choose an image and configure the deployment

For the published preview, extract the source archive that matches your [release tag](https://github.com/satorusaka/Haku/releases/tag/v0.1.0-preview.1). Sign in to GitHub Container Registry with a collaborator account and a classic personal access token with `read:packages`. [Registry authentication](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry#authenticating-to-the-container-registry)

For a source build, run `docker build -t haku:local .` from the repository root.

From the repository root, copy the template and create the secret files for a fresh installation. Keep all secrets in protected host storage.

```sh
cp -n .env.example .env
install -d -m 0700 deploy/secrets
(
  set -C
  umask 022
  openssl rand -hex 32 > deploy/secrets/db-bootstrap-password
  openssl rand -hex 32 > deploy/secrets/db-app-password
  openssl rand -base64 32 > deploy/secrets/haku-encryption-key
)
```

The secret directory is owner-only on the host. The commands give each generated file mode `0644` inside that directory because Compose bind mounts preserve host permissions and the PostgreSQL and Haku containers use different non-root UIDs. Docker mounts each file only into its designated services. If your host supports a shared GID or POSIX ACLs, you can use those to narrow file-level access further while keeping both services able to read the database password. Keep the directory out of version control and back up the encryption key with the database.

Edit `.env` to configure the deployment. The `DATABASE_URL`, `HAKU_HOST`, and `HAKU_PORT` entries in the template are for native development with `npm start`. The container uses its own database settings and file-mounted secrets.

| Setting | Value |
| --- | --- |
| `HAKU_IMAGE` | `ghcr.io/satorusaka/haku:v0.1.0-preview.1` for the published preview or `haku:local` for the source build. |
| `HAKU_ORIGIN` | The stable trusted HTTPS origin for Studio, display launch, and OIDC |
| `HAKU_BIND_ADDRESS` | Address on the Docker host for the published app port. Defaults to `127.0.0.1`. |
| `HAKU_HOST_PORT` | Published app port on the Docker host. Defaults to `3000`. |
| `HAKU_TRUSTED_PROXIES` | Optional proxy addresses or CIDRs as seen by Haku. Separate multiple entries with commas. Forwarded headers are untrusted by default. |

If you're using the published image, run `docker compose pull` after setting `HAKU_IMAGE`. Start the stack, then open `/studio/` at the configured origin. The app logs contain the one-time owner setup code. Protect access to those logs.

```sh
docker compose up -d --wait
docker compose logs haku
```

When moving an installation from the earlier `deploy/compose.yaml` draft, copy its deployment settings into the root `.env` and retain its Compose project name so it uses the existing data volume. Use `--project-name deploy` if the earlier installation used the default project name.

PostgreSQL provisions a nonsuperuser `haku_app` login on first initialization. The app role owns the Haku database and can apply its migrations. A changed secret file alone cannot rotate an existing role's password. The dedicated database volume uses the PostgreSQL 18 mount path, `/var/lib/postgresql`. Keep that volume separate from the repository's PostgreSQL-only development setup.

Haku reaches Home Assistant and the optional identity provider over the Compose-managed outbound network. Choose provider addresses reachable from the container.

## Proxy

For a proxy running directly on the Docker host, route the configured HTTPS origin to `http://127.0.0.1:3000`. Forward the entire origin, including WebSocket upgrades at `/api/v1/display/stream`. The proxy should set forwarding headers from the incoming request chain it trusts. For example, use this Caddy route.

```caddyfile
haku.example.com {
  reverse_proxy 127.0.0.1:3000
}
```

For a proxy on another host, set `HAKU_BIND_ADDRESS` to the Docker host's private address and use that address and `HAKU_HOST_PORT` as the upstream. Limit access to the published port to the proxy. If you trust forwarded headers, check the proxy's source address from the container because Docker may translate it.

A containerized proxy on the same Docker host can join the Compose project's `<project>_egress` network and route to `http://haku:8080`.

With NGINX or Nginx Proxy Manager, enable WebSocket forwarding and allow at least 75 seconds of upstream idle time. The [NGINX example](../../deploy/nginx.conf) shows the headers and timeout. Use HTTPS trusted by the kiosk browser for secure sessions and offline service-worker support.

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

Register `${HAKU_ORIGIN}/api/v1/studio/auth/oidc/callback` with the provider. Sign in locally once to link the identity in Studio.
