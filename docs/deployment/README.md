# Haku v1 self-hosted deployment

Each [release](https://github.com/satorusaka/Haku/releases) is one image with the server and its matching Studio and Display Runtime, and a `compose.yaml` that runs it. [Install and settings](compose.md) covers a fresh install behind your HTTPS reverse proxy.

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
| `setup` | A one-shot job that makes the database passwords and encryption key on first start. |
| `db` | The official PostgreSQL 18 image, pinned by digest, on a private network with a dedicated `v1_pg_data` volume. |
| `migrate` | A one-shot job using the same Haku image that creates the database logins, applies schema migrations and exits. Haku starts only after the job succeeds. |
| `backup`, `restore` | Run by you: `docker compose run --rm backup`. |

The reverse proxy remains outside the Haku Compose project. It owns TLS and the public-facing address. Home Assistant and any OIDC provider remain external dependencies. The stack assumes a single Haku replica on one Docker host. A Haku container restart may disconnect live sockets. Displays recover from their cached pages and resynchronize when it returns.

## Deployment documents

- [Install and settings](compose.md) covers the image, settings, secrets, proxy and OpenID Connect.
- [Weather and calendars](weather-and-calendars.md) covers what to use for each calendar service, how links and passwords are kept, and the hosts Haku contacts.
- [Releasing](releasing.md) covers versions, image tags, release notes and the release workflow.
- [Operations and recovery](operations.md) covers launch, health, upgrades, backup and restore, and acceptance checks.
- [Server v1 delivery and operations](../proposals/server-v1/delivery.md) describes the API, recovery guarantees, and release gates.
