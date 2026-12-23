# Install and settings

The [root Compose file](../../compose.yaml) publishes Haku at `127.0.0.1:3000` for an existing HTTPS reverse proxy. Docker Compose creates the app's outbound network and the private database network. PostgreSQL and the migration, backup and restore jobs use the private network only.

## Install

Download `compose.yaml` and `example.env` from the [newest release](https://github.com/satorusaka/Haku/releases/latest) into an empty folder. Rename `example.env` to `.env` and set `HAKU_ORIGIN` in it. The other settings are optional.

```sh
docker compose up -d --wait
docker compose logs haku
```

Open the setup link from the logs. It carries the one-time Owner setup code, which works for ten minutes, and Studio takes you from the account to a published first page. If the code has expired, **Print a new code** on the setup page writes a new one to the logs. Protect access to those logs.

Put changes of your own in a `compose.override.yaml`, which Docker Compose reads too. Then you can replace `compose.yaml` when you update.

## Update

Haku never updates itself. Studio’s About page says when a new version is out and what’s new in it.

### Get fixes

The released `compose.yaml` runs the newest fixes of its minor version. The one from 0.1.0 runs `ghcr.io/satorusaka/haku:0.1`, which moves to 0.1.1, 0.1.2 and so on. These have no migrations.

```sh
docker compose pull
docker compose up -d --wait
```

`pull` downloads the new version, and `up` switches to it.

### Move to a new minor version

A version such as 0.2.0 can have breaking changes and migrations. Read the top of its [release notes](../../CHANGELOG.md) first, then back up and replace `compose.yaml`.

```sh
docker compose run --rm backup
curl -fLO https://github.com/satorusaka/Haku/releases/latest/download/compose.yaml
docker compose pull
docker compose up -d --wait
```

Your `.env`, `secrets` and `compose.override.yaml` stay. [Undo an upgrade](operations.md#undo-an-upgrade) covers going back.

### Choose another version

Set `HAKU_IMAGE` in `.env` to use another tag, then pull and start as above.

| Tag | A pull brings |
| --- | --- |
| `ghcr.io/satorusaka/haku:0.1` | Fixes only. This is the default. |
| `ghcr.io/satorusaka/haku:0.1.0` | Nothing. It stays on that exact version. |
| `ghcr.io/satorusaka/haku:latest` | Every stable release, with its breaking changes and migrations. Read the notes and back up before each pull. |

With any of them, `compose.yaml` itself doesn’t change. The release notes say when a new version needs the new file.

## Build from source

From a checkout, build the image and use the repository’s `compose.yaml`, which runs `haku:local`.

```sh
docker build -t haku:local \
  --build-arg HAKU_BUILD_COMMIT="$(git rev-parse HEAD)" \
  --build-arg HAKU_BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)" .
cp -n example.env .env
```

The two build arguments are optional. Studio’s About page shows them.

To try main without building it, set `HAKU_IMAGE=ghcr.io/satorusaka/haku:edge` and run `docker compose pull` before each start. Its database can be ahead of every release, so use a separate installation or keep a backup.

## Settings

| Setting | Value |
| --- | --- |
| `HAKU_ORIGIN` | Required. The stable trusted HTTPS origin for Studio, display launch, and OIDC |
| `HAKU_IMAGE` | The Haku image. Defaults to the release’s minor version, such as `ghcr.io/satorusaka/haku:0.1`, or `haku:local` in a checkout. [Choose another version](#choose-another-version) |
| `HAKU_EXTENSION_CATALOG` | Optional public GitHub repository URL for the curated extension catalog |
| `HAKU_GITHUB_CLIENT_ID` | Optional client id of a GitHub OAuth app with device flow enabled. Studio then offers "Connect GitHub", which raises extension reads from 60 GitHub API calls an hour for the network to the account's limit. No client secret is needed. |
| `HAKU_EXTENSION_AUTO_UPDATES` | Optional. `off` stops extensions updating on their own, whatever the Owner's update rule says. Haku still checks for updates every day and lists them in Studio's notifications. |
| `HAKU_HOME_ASSISTANT_EXTENSION` | Optional. Home Assistant runs as an extension that comes with Haku. `off` moves its connections back to the one built into the server when Haku next starts, and removing it moves them to the extension again. Connections keep their widgets, settings and sign-in both ways. |
| `HAKU_BIND_ADDRESS` | Address on the Docker host for the published app port. Defaults to `127.0.0.1`. |
| `HAKU_HOST_PORT` | Published app port on the Docker host. Defaults to `3000`. |
| `HAKU_TRUSTED_PROXIES` | Optional proxy addresses or CIDRs as seen by Haku. Separate multiple entries with commas. Forwarded headers are untrusted by default. |

## Secrets

On first start, the `setup` job makes three database passwords and the encryption key in `secrets`, beside `compose.yaml`. It keeps the files it finds, and stops the start if only some of them are missing.

| File | Read by |
| --- | --- |
| `secrets/encryption/key` | `haku` |
| `secrets/db-app/password` | `haku`, `migrate` |
| `secrets/db-migration/password` | `migrate` |
| `secrets/db-admin/password` | `db`, `migrate`, `backup`, `restore` |

**Keep a copy of `secrets/encryption/key` away from this server, and apart from the backups.** Without it, Haku can't read the saved sign-ins to your services. On Linux, Docker makes the folder as root, so copy the key with `sudo`.

Only the owner of `secrets` can open it. The files inside are readable by all, because PostgreSQL and Haku run as different users, and each container gets only the folders in the table.

### Move an installation made before `secrets`

Earlier checkouts kept these files in `deploy/secrets` and built their own PostgreSQL image. The database volume carries over. Copy the files before the first start with the new `compose.yaml`.

```sh
docker compose stop haku
sudo install -d -m 0700 secrets
sudo install -D -m 0444 deploy/secrets/haku-encryption-key secrets/encryption/key
sudo install -D -m 0444 deploy/secrets/db-app-password secrets/db-app/password
sudo install -D -m 0444 deploy/secrets/db-migration-password secrets/db-migration/password
sudo install -D -m 0444 deploy/secrets/db-bootstrap-password secrets/db-admin/password
```

If Haku started without them, it made new ones and `migrate` reports that the database refused its password. Replace the new files with your copies and start again. The database is unchanged.

## Data

A fresh v1 install uses the project-scoped `v1_pg_data` volume at the PostgreSQL 18 storage path, `/var/lib/postgresql`.

The `v1_cache` volume holds photos from connected photo services, at `HAKU_CACHE_DIR` in the container. Haku keeps it under 2 GiB, dropping the photos used least recently, and fetches them again when it is empty. Uploaded background images live in the database, not here.

The `migrate` job creates the `haku_migrator` and `haku_app` logins on a new database. The migrator owns the database and schema. The app login is restricted to the operations required to serve v1. PostgreSQL is the official image, pinned by digest. Changing a secret file for an existing volume also requires changing that PostgreSQL role's password. Keep the role names when rotating passwords.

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

Put the OIDC client secret into a single-line file at `secrets/oidc-client-secret`, readable by all like the other secrets. Put the issuer and client ID in `.env`. Save the settings below as `oidc.override.yaml` and start the stack with `docker compose -f compose.yaml -f oidc.override.yaml up -d --wait`.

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

Register `${HAKU_ORIGIN}/api/v1/auth/oidc/callback` with the provider. Sign in locally once to link the identity in Studio.
