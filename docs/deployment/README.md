# Haku v1 self-hosted deployment

Build the v1 reference deployment from this checkout. It includes the v1 API and its matching Studio and Display Runtime. The [Compose reference](compose.md) covers a fresh install behind your HTTPS reverse proxy.

[ADR-010](../decisions/ADR-010-mvp-platform.md) defines one Haku application service, a separate PostgreSQL service, and a stable HTTPS address through the owner's reverse proxy. The Compose reference publishes Haku's HTTP upstream on the Docker host. The default binding is loopback, and an off-host proxy can use a private host address.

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
| `db` | Pinned PostgreSQL 18 on a private network with a dedicated `v1_pg_data` volume. |
| `migrate` | A one-shot job using the same Haku image with its own database login. It applies schema migrations and exits. Haku starts only after the job succeeds. |

The reverse proxy remains outside the Haku Compose project. It owns TLS and the public-facing address. Home Assistant and any OIDC provider remain external dependencies. The stack assumes a single Haku replica on one Docker host. A Haku container restart may disconnect live sockets. Displays recover from their cached pages and resynchronize when it returns.

## Deployment documents

- [Compose and proxy reference](compose.md) covers networks, image and secret inputs, and the reference topology.
- [Weather and calendars](weather-and-calendars.md) covers what to use for each calendar service, how links and passwords are kept, and the hosts Haku contacts.
- [Releasing](releasing.md) covers versions, image tags, release notes and the release workflow.
- [Operations and recovery](operations.md) covers launch, health, upgrades, backup and restore, and acceptance checks.
- [Server v1 delivery and operations](../proposals/server-v1/delivery.md) describes the API, recovery guarantees, and release gates.

## Preview installations

The [v0.1.0-preview.1 prerelease](https://github.com/satorusaka/Haku/releases/tag/v0.1.0-preview.1) remains available to repository collaborators. Use its tagged source, matching image and [published setup guide](https://github.com/satorusaka/Haku/releases/download/v0.1.0-preview.1/haku-preview-setup.md) to run or recover the preview. Start v1 in a new Compose project with its own configuration and volume. Recreate setup, displays and pairings in v1.
