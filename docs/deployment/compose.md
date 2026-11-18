# Compose and reverse proxy reference

**Status:** Proposed configuration sketch. The Haku image, entrypoint commands, database role initialization script, and configuration variable names below define an implementation target. They are not shipped files or a working installation today. See the [deployment overview](README.md).

## Networks and origin

- Use an existing user-defined Docker network shared by the reverse proxy and Haku. For the reference, prefer a network dedicated to this upstream and the proxy. If reusing a network with other services, restrict which peers Haku trusts as proxies. Use a unique upstream alias for each Haku installation.
- Attach `db` and `migrate` only to the project-owned internal `data` network. Attach `haku` to both networks. Publish neither port in the same-host Docker proxy setup. Refer to PostgreSQL as `db:5432` from Haku.
- Give `haku` network reachability to Home Assistant and, if enabled, the OIDC provider. Use addresses resolvable from the container and test the upstream URLs there. If the shared proxy network has no egress, add an app-only egress network. Keep the database on the private network.
- Pick one stable, trusted HTTPS origin, for example `https://haku.example.com`. Use it for Studio, display launch and pairing links, API requests, WebSocket connections, and the OIDC callback. Trusted HTTPS enables the browser's offline app shell. Use a certificate the target kiosk trusts, whether the hostname is LAN-only or reachable externally. [Docker network reference](https://docs.docker.com/compose/how-tos/networking/) · [Service worker secure contexts](https://w3c.github.io/ServiceWorker/#secure-context)

## Compose shape

Use a local `.env` or the operator's environment for image names, network names, and origin. Keep secret values in protected files. The example PostgreSQL 18 image uses the version-specific official image layout. If testing a different major, follow that image's volume requirements. [Official PostgreSQL image](https://hub.docker.com/_/postgres)

```yaml
x-haku-db-env: &haku-db-env
  HAKU_DB_HOST: db
  HAKU_DB_PORT: "5432"
  HAKU_DB_NAME: haku
  HAKU_DB_USER: haku_app
  HAKU_DB_PASSWORD_FILE: /run/secrets/db_app_password

services:
  db:
    image: postgres:18.7-bookworm
    restart: unless-stopped
    environment:
      POSTGRES_DB: haku
      POSTGRES_USER: haku_bootstrap
      POSTGRES_PASSWORD_FILE: /run/secrets/db_bootstrap_password
    secrets: [db_bootstrap_password, db_app_password]
    volumes:
      - pg_data:/var/lib/postgresql
      - ./postgres-init:/docker-entrypoint-initdb.d:ro
    networks: [data]
    healthcheck:
      test: ["CMD", "pg_isready", "-h", "127.0.0.1", "-U", "haku_bootstrap", "-d", "haku"]
      interval: 5s
      timeout: 3s
      retries: 12

  migrate:
    image: ${HAKU_IMAGE:?Set a versioned Haku image or local build tag}
    command: ["migrate"]
    restart: "no"
    depends_on:
      db:
        condition: service_healthy
    environment: *haku-db-env
    secrets: [db_app_password]
    networks: [data]

  haku:
    image: ${HAKU_IMAGE:?Set a versioned Haku image or local build tag}
    command: ["serve"]
    restart: unless-stopped
    depends_on:
      db:
        condition: service_healthy
      migrate:
        condition: service_completed_successfully
    environment:
      <<: *haku-db-env
      HAKU_PUBLIC_ORIGIN: ${HAKU_PUBLIC_ORIGIN:?Set the canonical HTTPS origin}
      HAKU_TRUSTED_PROXIES: ${HAKU_TRUSTED_PROXIES:?Set the trusted proxy address or CIDR}
      HAKU_HTTP_PORT: "8080"
      HAKU_ENCRYPTION_KEY_FILE: /run/secrets/haku_encryption_key
    secrets: [db_app_password, haku_encryption_key]
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:8080/health/ready', {signal: AbortSignal.timeout(2000)}).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
      interval: 10s
      timeout: 3s
      retries: 6
      start_period: 15s
    networks:
      data: {}
      proxy:
        aliases:
          - ${HAKU_PROXY_ALIAS:-haku}

networks:
  data:
    internal: true
  proxy:
    external: true
    name: ${HAKU_PROXY_NETWORK:?Set the existing reverse proxy network name}

volumes:
  pg_data: {}

secrets:
  db_bootstrap_password:
    file: ./secrets/db-bootstrap-password
  db_app_password:
    file: ./secrets/db-app-password
  haku_encryption_key:
    file: ./secrets/haku-encryption-key
```

The proposed `postgres-init` assets provision a non-superuser `haku_app` login for the Haku database and its schema. Only the database container receives the bootstrap password. The app and migration job share the schema-owning login in this baseline. Revisit separate migration and runtime roles if the schema or deployment needs them. The official image's init scripts only run when the data directory is empty. Changing a secret file alone does not change an existing database user's password. Coordinate change of the role password and its secret file. [Image initialization](https://hub.docker.com/_/postgres#initialization-scripts)

File-backed Compose secrets provide per-service mounts. Protect the host files and ensure the chosen non-root app user can read the mounted files. File mounts don't encrypt host storage. Keep database passwords, provider tokens, and keys out of source control, build arguments, and ordinary logs. Proposed Haku storage encrypts persisted integration credentials and OIDC client secrets with a key mounted from outside PostgreSQL. Keep that key stable across restarts and include it in the recovery plan. [Docker Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/)

## Proxy upstream

Point the existing proxy at `http://haku:8080` on the shared network, or use your selected alias. The app listens on the container interface. Proxy the entire origin, including `/display/:displayId`, `/api/v1/`, the OIDC callback, and the WebSocket upgrade to `/api/v1/display/stream`. Keep the configured origin as the source of truth for links and origin validation. Only accept forwarding headers from trusted proxy addresses. [Fastify proxy trust](https://fastify.dev/docs/latest/Reference/Server/#trustproxy)

A reference Caddy route, assuming the existing proxy already manages the domain's trusted certificate:

```caddyfile
haku.example.com {
  reverse_proxy haku:8080
}
```

Caddy's reverse proxy supports WebSocket upgrades. For NGINX-based proxies, verify upgrade forwarding and a connection timeout that accommodates the display heartbeat. If the reverse proxy is a native service on the same host, a deployment override can publish only Haku's HTTP port to host loopback and direct the proxy to it. Keep the same HTTPS origin and provide Haku egress. Document a separate network and firewall setup before using a proxy on another host. [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#streaming) · [NGINX WebSocket proxying](https://nginx.org/en/docs/http/websocket.html)
