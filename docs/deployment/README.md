# MVP self-hosted deployment

**Status:** Proposed Compose deployment for review. This describes the release target and a reference configuration. The current repository does not ship this deployment yet.

[ADR-010](../decisions/ADR-010-mvp-platform.md) defines one Haku application service, a separate PostgreSQL service, and a stable HTTPS address through the owner's reverse proxy. Docker Compose is the preferred installation path. The primary reference uses an existing Docker reverse proxy on the same host.

```mermaid
flowchart LR
    Browser["Studio and display browsers"] -->|HTTPS and WSS| Proxy["Existing reverse proxy"]
    Proxy -->|"Shared proxy network"| Haku["Haku app"]
    Haku -->|"Private data network"| DB["PostgreSQL"]
    Migrator["One-shot migration job"] -->|"Private data network"| DB
    Haku --> HA["Home Assistant"]
    Haku --> OIDC["Optional OIDC provider"]
    DB --- Volume[("Named database volume")]
```

| Compose service | Responsibility |
| --- | --- |
| `haku` | The production image serves the built Studio and Display Runtime along with Fastify HTTP and WebSocket routes. The first Home Assistant adapter runs inside this service. |
| `db` | An official PostgreSQL image on a private network with a named data volume. Studio and displays never connect to it directly. |
| `migrate` | A one-shot job using the same Haku image and database connection as the app. It applies schema migrations and exits. Haku starts only after the job succeeds. |

The reverse proxy remains outside the Haku Compose project. It owns TLS and the public-facing address. Home Assistant and any OIDC provider remain external dependencies. The stack assumes a single Haku replica on one Docker host. A Haku container restart may disconnect live sockets. Displays recover from their cached pages and resynchronize when it returns.

## Deployment documents

- [Compose and proxy reference](compose.md) covers networks, image and secret inputs, and the reference topology.
- [Operations and recovery](operations.md) covers launch, health, upgrades, backup and restore, and acceptance checks.
- [MVP data and message contracts](../proposals/mvp-data-and-message-contracts.md) defines the launch, pairing, command, and offline behavior the deployment must preserve.

## Defaults to use for the first release

Use a versioned Haku image when one is published and a pinned, tested PostgreSQL 18 image for the reference. Build the same Haku image locally while the registry release is still being built. Keep ordinary application updates separate from PostgreSQL major upgrades. Treat ARM64 release support, automatic backup scheduling, support for an external database, and community adapter hosts as separate decisions. The reference configuration still needs a real deployment and restore test.
