# Haku v1 self-hosted deployment

Each [release](https://github.com/satorusaka/Haku/releases) is one image with the server and its matching Studio and Display Runtime, and a `compose.yaml` that runs it. The pages for people who run Haku are on the [documentation site](https://docs.hakudisplay.dev): [install](../../apps/docs/content/use/install.md), [settings](../../apps/docs/content/use/settings.md), [update](../../apps/docs/content/use/update.md) and [back up](../../apps/docs/content/use/back-up.md). This page is for people who work on Haku.

[ADR-010](../decisions/ADR-010-mvp-platform.md) defines one Haku application service, a separate PostgreSQL service, and a stable HTTPS address through the owner's reverse proxy. The Compose reference publishes Haku's HTTP upstream on the Docker host. With `HAKU_ORIGIN` set, the default binding is loopback, and an off-host proxy can use a private host address. Without it, Haku runs in [home network mode](../decisions/ADR-043-home-network-mode.md): plain HTTP, with the port open to the network.

```mermaid
flowchart LR
    Browser["Studio and display browsers"] -->|HTTPS and WSS| Proxy["Existing reverse proxy"]
    Proxy -->|"Published host port"| Haku["Haku app"]
    Haku -->|"Private data network"| DB["PostgreSQL"]
    Migrator["One-shot migration job"] -->|"Private data network"| DB
    Haku --> HA["Home Assistant"]
    Haku --> OIDC["Optional OIDC provider"]
    DB --- Volume[("Named database volume")]
```

| Compose service | Responsibility |
| --- | --- |
| `haku` | The production image serves the built Studio and Display Runtime along with Fastify HTTP and WebSocket routes. Extensions, Home Assistant's included, run in a sandbox inside this service. |
| `setup` | A one-shot job that makes the database passwords and encryption key on first start. |
| `db` | The official PostgreSQL 18 image, pinned by digest, on a private network with a dedicated `v1_pg_data` volume. |
| `migrate` | A one-shot job using the same Haku image that creates the database logins, backs up a database it is about to change, applies schema migrations and exits. Haku starts only after the job succeeds. |
| `backup`, `restore` | Run by you, at any time: `docker compose run --rm backup`. |

The reverse proxy remains outside the Haku Compose project. It owns TLS and the public-facing address. Home Assistant and any OIDC provider remain external dependencies. The stack assumes a single Haku replica on one Docker host. A Haku container restart may disconnect live sockets. Displays recover from their cached pages and resynchronize when it returns.

## How it behaves

- Compose waits for PostgreSQL, runs `migrate` to completion, and then starts Haku. A migration runs as one transaction, so a failed one changes nothing. Before migrations change an existing database, `migrate` saves it with `pg_dump` as `backups/haku-<time>-before-update.dump`. If that fails, it stops there. After a successful update it keeps the newest three of these files and never touches others. With a `compose.yaml` from before 0.4, which gives it no backups folder, it updates without a backup and says so in its log. An image refuses to serve a migration history it doesn't know.
- `/health/live` says whether Haku answers. `/health/ready` also checks that it can reach PostgreSQL and that the migrations match the image.
- If Haku loses its PostgreSQL ownership connection, it stops serving and exits, and Compose restarts it. On shutdown it closes the display WebSockets, so browsers reconnect.
- `migrate` creates the `haku_migrator` and `haku_app` logins on a new database. The migrator owns the database and schema. The app login can only do what serving needs.
- A restore loads the backup beside the current database and swaps the two at the end. `invalidate-restored-access-v1` revokes sessions, waiting display requests and invitations, clears provider credentials, and disables integrations. It keeps display IDs, published revisions and resource identities.
- `recover-owner-v1` takes the same database lock as the app, so the app has to be stopped.
- The history task keeps the newest 20 display revisions, and up to 200 from the last 30 days per display. It keeps the newest 10 widget versions, and up to 128 from the last 90 days per widget, plus the active and previous ones. History that commands, navigation or bindings refer to stays.
- The services log through Docker's local driver, with five 20 MB files per container.
- Plan PostgreSQL major upgrades separately.

## Build from source

From a checkout, build the image and use the repository’s `compose.yaml`, which runs `haku:local`.

```sh
docker build -t haku:local \
  --build-arg HAKU_BUILD_COMMIT="$(git rev-parse HEAD)" \
  --build-arg HAKU_BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)" .
```

The two build arguments are optional. Studio’s About page shows them.

To try main without building it, set `HAKU_IMAGE=ghcr.io/satorusaka/haku:edge` and run `docker compose pull` before each start. Its database can be ahead of every release, so use a separate installation or keep a backup.

## Deployment acceptance

Use Docker Compose, Node.js 24 and OpenSSL. The Compose check builds the reference image and tests fresh setup, the published HTTPS port, database restrictions, failed and successful migration, a stand-in Home Assistant reconnecting, Owner password recovery, backup and restore, and an install over plain HTTP with no settings that then gets an HTTPS address. The client check uses an installed Chromium browser to verify Studio and the kiosk against disposable services, and `rehearse:http` takes a new Owner through setup, publishing, pairing and a control over plain HTTP.

```sh
npm ci
bash deploy/check-compose.sh
bash deploy/check-v1-clients.sh
npm run rehearse:http --workspace @haku/studio-web
```

Record live Home Assistant and optional identity provider checks separately when authorized.

## More

- [Releasing](releasing.md) covers versions, image tags, release notes and the release workflow.
- [Workload](workload.md) covers the load Haku is tested with.
- [Server v1 delivery and operations](../proposals/server-v1/delivery.md) describes the API, recovery guarantees, and release gates.
