# Haku server v1 architecture

**Status** · Architecture and product defaults approved on 20 November 2026. Prototype baseline `c3a34db`. The server v1 candidate implements the API and protocol described here.

| Document | Scope |
| --- | --- |
| [Discovery and requirements](requirements.md) | Prototype capabilities, findings, deployment envelope, measurable release targets and product decisions |
| [Architecture and data](architecture.md) | Module, deployment and sequence diagrams, data ownership and concurrency |
| [HTTP contract](openapi.json) | OpenAPI 3.1 specification and endpoint inventory. Each operation identifies its actor in `x-authorization`. |
| [Realtime and adapters](realtime.md) | Display WebSocket and third-party adapter protocols, recovery, ordering and examples |
| [Authorization and security](security.md) | Authorization matrix, trust boundaries, threat model and residual risks |
| [Operations and delivery](delivery.md) | Fresh-start cutover, coordinated client changes, bounded work and release evidence |
| [Release readiness](release-readiness.md) | Exact candidate, verification results and outstanding qualification gates |

The accepted decision records cover the [server and deployment](../../decisions/ADR-014-v1-server-architecture.md), [household authority](../../decisions/ADR-015-v1-household-authority.md), and [adapter and widget extension contracts](../../decisions/ADR-016-v1-extensions.md). The [existing decision log](../../decisions/README.md) remains authoritative for the prototype.

The proposed product is one self-hosted household installation with Owner and Editor roles, Spaces, paired displays, third-party integrations, owner-installed declarative widgets, and navigation rules. MCP is scheduled beyond v1. The architecture review approved the household compatibility and policy defaults in the requirements. Implementation builds modules in dependency order. Verification produces measured evidence and a release decision.

## API review

| Route group | Responsibility |
| --- | --- |
| `/health`, `/api/v1/owner` | Public process and database readiness. Privileged diagnostics and audit remain Owner-only. |
| `/api/v1/auth`, `/accounts`, `/invitations` | Bootstrap, local and OIDC sessions, password change, invitations and deactivation. |
| `/api/v1/spaces`, `/displays`, `/pairings` | Memberships, available resources, displays, pairing, drafts, and whole-display publications. |
| `/api/v1/integrations`, `/widgets`, `/context-rules` | Owner lifecycle and integration write-policy operations, the installed widget catalog and Context run history. |
| `/api/v1/extensions` | Owner catalog discovery, package lifecycle, and read-only JSON connector configuration. |
| `/api/v1/runtime` | Pairing session, revision snapshot, WebSocket, command intake and outcomes, and manual navigation. |

Use `application/problem+json` with a stable application code and request ID. `409` indicates stale expected state or a lifecycle conflict. `422` provides field or dependency diagnostics for a structurally valid command. Machine consumers use codes and fields rather than message text. Ship the ADR-018 change to `availableActions` together with the bundled reference clients during the v1 prerelease. After the stable release, apply additive compatible changes within the first API major. A breaking change needs a new major and explicit client coordination. [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html) · [OpenAPI 3.1](https://spec.openapis.org/oas/v3.1.1.html)
