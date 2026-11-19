# Docker Compose and reverse proxy

The [deployment Compose file](../../deploy/compose.yaml) assumes an existing reverse proxy on the same Docker host. It gives the Haku process access to the shared proxy network and gives PostgreSQL and the one-shot migration job access to the private data network. Haku and PostgreSQL publish no host ports in this topology.

## Build and configure

From the repository root, build a tagged image and copy the example configuration for a fresh installation. Keep all secrets in protected host storage.

```sh
docker build -t haku:local .
cp -n deploy/.env.example deploy/.env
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

Edit `deploy/.env` to configure the deployment.

| Setting | Value |
| --- | --- |
| `HAKU_IMAGE` | The image tag you built or pulled |
| `HAKU_ORIGIN` | The stable trusted HTTPS origin for Studio, display launch, and OIDC |
| `HAKU_PROXY_NETWORK` | The name of an existing Docker network shared with your reverse proxy |
| `HAKU_TRUSTED_PROXIES` | The proxy's IP, or a dedicated proxy network CIDR. Separate multiple trusted addresses with commas. |
| `HAKU_PROXY_ALIAS` | The upstream DNS name on that network. Defaults to `haku`. |

Run the reference stack, then open `/studio/` at the configured origin. The app logs contain the one-time owner setup code. Protect access to those logs.

```sh
docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --wait
docker compose --env-file deploy/.env -f deploy/compose.yaml logs haku
```

PostgreSQL provisions a nonsuperuser `haku_app` login on first initialization. The app role owns the Haku database and can apply its migrations. A changed secret file alone cannot rotate an existing role's password. The dedicated database volume uses the PostgreSQL 18 mount path, `/var/lib/postgresql`. Keep that volume separate from the repository's PostgreSQL-only development setup.

Haku needs network access to your Home Assistant installation and optional identity provider. Choose container-reachable addresses. If the proxy network has no egress, add a separate egress network for Haku through an override.

## Proxy

Route the Haku origin to `http://haku:8080`, or use the alias you configured. Forward the entire origin, including WebSocket upgrades at `/api/v1/display/stream`. The proxy should set forwarding headers from the incoming request chain it trusts. For example, an existing Caddy instance on the shared network can use this route.

```caddyfile
haku.example.com {
  reverse_proxy haku:8080
}
```

With NGINX or Nginx Proxy Manager, enable WebSocket forwarding and allow at least 75 seconds of upstream idle time. The repository's [NGINX example](../../deploy/nginx.conf) shows the headers and timeout. Point its upstream at the Docker alias for this deployment. Use HTTPS trusted by the kiosk browser for secure sessions and offline service-worker support.

## Optional OpenID Connect

Put the OIDC client secret into a single-line file at `deploy/secrets/oidc-client-secret` and give the Haku container read access using the same host file permissions described above. Put the issuer and client ID in `deploy/.env`. Add a separate Compose file such as `deploy/oidc.override.yaml` and include it after the base file with a second `-f` argument.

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
    file: ./secrets/oidc-client-secret
```

Register `${HAKU_ORIGIN}/api/v1/studio/auth/oidc/callback` with the provider. Sign in locally once to link the identity in Studio.
