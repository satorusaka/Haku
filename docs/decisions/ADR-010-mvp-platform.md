# ADR-010 · MVP backend, deployment, and display transport

**Status:** Accepted. [ADR-043](ADR-043-home-network-mode.md) (proposed) adds plain HTTP on a home network when no address is set.

## Context

Haku needs a backend that serves Studio and paired browser displays, persists whole-display publication, and relays live Home Assistant state. A display must also be able to reopen its last published pages after an offline restart.

## Decision

- Run one Haku application service with Fastify on Node.js and TypeScript.
- Run PostgreSQL as a separate service from the first release.
- Serve Studio and the display runtime at one stable, trusted HTTPS address through the owner's reverse proxy. Document a reference setup.
- Use WebSockets from Haku to paired displays for live widget state and publication notices. Use HTTP requests for device commands.

## Alternatives and consequences

An embedded database would remove a deployment dependency. PostgreSQL is the chosen persistence service and needs its own durable storage and backup plan. Using Fastify directly lets Haku keep pairing, publication, display updates, and integrations in separate modules inside one application. The reference proxy must forward both HTTPS requests and WebSocket connections.

The display transport governs the connection between Haku and the browser. An integration adapter uses the external provider's protocol behind its adapter contract.

See the [architecture overview](../architecture/overview.md), [display system](../architecture/display-system.md), and [development checks](../proposals/implementation-readiness.md). [ADR-011](ADR-011-mvp-frontend-display-authoring.md) records the browser stack. [ADR-012](ADR-012-mvp-display-contract.md) records the sync behavior. Exact message fields and community adapter hosting remain open.
