# Server architecture and data model

## Deployment and service boundaries

```mermaid
flowchart LR
    Studio[Studio browser] --> Proxy[Trusted HTTPS reverse proxy]
    Kiosk[Paired display browser] --> Proxy
    Proxy --> Server[Haku Fastify server]
    Server --> DB[(Private PostgreSQL)]
    Server --> HA[Home Assistant]
    Server --> Runner[Sandboxed extension modules]
    Server --> Upstream[Services those extensions may reach]
    Migrator[One-shot migration and maintenance commands] --> DB
```

Run a single Node.js LTS/TypeScript process with Fastify and `pg`, a separate PostgreSQL 18 service, and one published Haku HTTP port behind the operator's trusted HTTPS reverse proxy. Use the existing Compose model as a starting point. Allow an optional OIDC provider. No Redis or separate worker service is required in the reference install. A lifetime advisory lock on a dedicated DB connection fences the active process. On lost lock connectivity, stop admissions and dispatch, close realtime sessions, and exit. For migrations and restore, stop serving, acquire the same lock, verify its ownership and the schema version, and run the maintenance operation before restarting. [Node.js LTS](https://nodejs.org/en/about/previous-releases) · [PostgreSQL locks](https://www.postgresql.org/docs/18/explicit-locking.html)

```text
apps/server/src/
  main.ts                      Process lifecycle and CLI
  app.ts                       Composition and transport registration
  modules/
    identity/                  Account, bootstrap, invite, sessions, OIDC
    spaces/                    Space membership and server-wide resource lists
    displays/                  Display, profile, pairing and device credentials
    publications/              Drafts, activation, immutable revisions
    integrations/
      providers/haku/          Haku's report on itself
      runtime/                 Sandboxed extension modules and their broker
    widgets/                   Catalog, artifact validation and revision history
    runtime/                   Authorized projections, sockets and commands
    context/                   Navigation rules and bounded execution
    audit/                     Consequential change records
  platform/                    Config, database, HTTP, secrets and diagnostics
apps/server/migrations/         One ordered migration history
packages/contracts/            Shared HTTP, display and provider schemas
```

Fastify validates transport inputs and emits consistent HTTP responses. Use trusted application schemas, strict body objects and bounded recursive validation. Keep package-defined documents as data validated by the server. Domain operations accept an actor, enforce rules and own their SQL. The app wires dependencies through narrow typed functions. Cross-module writes happen through those operations in a shared transaction. Integrations never update publications, attach display sockets, or handle human sessions. Keep direct SQL for explicit constraints and contention. Use PostgreSQL row-level locks for short contested operations, uniqueness constraints as backstops, and a general transaction helper with explicit lock ordering. Prefer generated contract artifacts or a CI comparison to maintain parity with runtime validation. [Fastify validation](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/)

## Records and invariants

```mermaid
erDiagram
    USER ||--o{ SESSION : has
    USER ||--o{ MEMBERSHIP : assigned
    SPACE ||--o{ MEMBERSHIP : contains
    SPACE ||--o{ DISPLAY : owns
    DISPLAY ||--|| DRAFT : edits
    DISPLAY ||--o{ REVISION : publishes
    DISPLAY ||--o{ PAIRING : pairs
    DISPLAY ||--o{ CONTEXT_RULE : targets
    INTEGRATION ||--o{ RESOURCE : exposes
    SPACE ||--o{ RESOURCE_SHARE : receives
    RESOURCE ||--o{ RESOURCE_SHARE : shared
    REVISION ||--o{ REVISION_BINDING : references
    RESOURCE ||--o{ REVISION_BINDING : used
    WIDGET_DEFINITION ||--o{ WIDGET_VERSION : versions
    WIDGET_VERSION ||--o{ REVISION_BINDING : pinned
    PAIRING ||--o{ COMMAND : submits
```

| Owner | Records and constraints |
| --- | --- |
| Identity | Singleton installation state and Owner pointer, users with normalized unique usernames, local password secrets, linked identities unique by issuer and subject, token-digest rows for sessions and invitations, bounded OIDC challenges. Bootstrap and invitation redemption are transactional. Accounts are deactivated before any supported archival. |
| Spaces | `spaces` and `memberships(space_id,user_id)` with composite unique keys. Resources are server-wide; `resources.enablement_id` is null while the Owner has a resource disabled. Initial Space exists after bootstrap. Archiving a Space requires its active displays to be retired first. |
| Displays | `displays(id,space_id,active_revision_id)` with a same-display composite revision reference. Pairing history remains scoped to the display. A partial unique index permits one live pairing. Pairing code and device credential rows store digests with expiry and revocation fields. |
| Publications | `display_drafts(display_id,version,document)` and immutable `revisions(display_id,id,format_version,document)`. Relational revision references identify widget versions and bound resources, including a row for each bound input and widget version use. Document and projections are written together. |
| Integrations | `integrations(id,kind,config,secret_envelope,connection_generation,status)` and `resources(id,integration_id,external_key,capabilities,retired_at)`. Unique provider keys per integration, and stable Haku IDs: a key that returns to its integration keeps its ID and stays disabled if the Owner disabled it. IDs are never shared between integrations. |
| Widgets | `widget_definitions(id,key,active_version_id)` and immutable `widget_versions(definition_id,id,digest,format_version,artifact)`. A version's digest and definition are fixed. Activation and rollback validate every affected active revision and republish all compatible revisions together. Retention protects live references. |
| Runtime | Pinned revision bindings identify typed controls. A nullable integration write policy ID captures one period of write permission. `runtime_commands` has one row per pairing and client command ID and retains the accepted share ID, write policy ID and connection generation. Result payloads and diagnostic metadata have fixed bounds. |
| Context and audit | Versioned rule records tied to a display and source resource. Durable jobs and results have unique effect keys. Navigation intent stores display, revision, generation and expiry. Audit stores actor, action, targets, result, time and correlation ID without provider payloads or credentials. |

Use UUIDs for server-created entities and stable IDs inside documents. Keep settings, portable widget definitions and revision documents in JSONB. Put security-sensitive relationships in relational constraints where possible and validate cross-record rules in the owning transaction. Retain a previous widget version and recent revision history. Keep retired catalog entries while any durable reference needs them. Display history keeps the newest 20 revisions and up to 200 revisions from the last 30 days. Widget history keeps the newest 10 versions and up to 128 versions from the last 90 days. Haku retains active publications, active and previous widget versions, and rows referenced by retained commands, navigation or publications beyond those limits. A pruned widget release label remains reserved so a different manifest cannot reuse it. Set initial retention at 24 hours for command outcomes, 7 days for rule runs and 30 days for audit, pending storage tests. The janitor removes expired sessions, jobs and unreferenced history in bounded batches. Batches skip locked rows and run under the single-server lifecycle.

## Consistency and failure handling

- **Publication.** A draft save supplies its expected version. Publish supplies expected draft version and currently active revision. Acquire the Space guard then display row, recheck editor access, resource enablement, current definitions and references, insert the complete revision and typed binding index, commit, then wake targeted subscribers. Widget activation locks the candidate definition first, then affected Spaces and displays in sorted order. Publication takes shared locks on the definitions it uses before the Space lock. Recheck affected bindings in the transaction. Pairing revocation uses the same Space guard. Integration policy and resource enablement updates serialize on the integration row. Atomic changes and immutable reads preserve a coherent runtime.
- **External side effects.** A command transaction validates pairing, active revision, published binding, resource enablement, write policy, provider generation, typed capability and fresh availability before durable acceptance. The dispatcher takes the same policy locks, rechecks, commits a transition to dispatching, and sends under a bounded per-resource slot. Dispatch authorization is linearized at that committed transition. A revocation blocks later dispatch transitions. An already admitted provider operation can still finish. Never hold a DB transaction open waiting for a remote provider. If a crash or timeout leaves the outcome uncertain, return `unknown` and wait for a fresh report. Restart does not replay an uncertain command.
- **Realtime and jobs.** State projections are coalesced in memory and published only to affected displays. A complete authenticated snapshot is the recovery source. Durable Context work is bounded and claimed in short transactions, with a unique rule/version/event effect key, source connection generation and deadline. Retry only idempotent database effects. Use the database queue for local business work and wake the same process after commit. Startup reconciles incomplete work and records invalid or expired navigation work as skipped. An obsolete generation cannot generate a new navigation effect. [PostgreSQL queue locking](https://www.postgresql.org/docs/18/sql-select.html)
- **Lifecycle.** Disable readiness before draining. Reject new commands and jobs, allow bounded completion, then close sockets, stop provider sessions, and release the DB pool and singleton lock. Restart marks provider state stale until refreshed, expires undeliverable navigation intents, and reconciles orphaned dispatches as unknown. A provider failure stays local to that integration.

[Rationale and rejected alternatives](../../decisions/ADR-014-v1-server-architecture.md) · [Realtime protocol](realtime.md) · [Security model](security.md)
