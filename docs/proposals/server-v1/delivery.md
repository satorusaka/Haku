# Delivery, client cutover, and operations

## Compatibility and reset

Keep the preview release and Compose instructions as a functional reference until the replacement passes all release gates. Develop on isolated branches and fresh named database volumes. Preserve observable first-use, page, publication, pairing, light-control and offline workflows described in [requirements](requirements.md). The preview has no production users. The supported v1 install starts with a fresh database. Document that preview databases are rejected by v1 initialization. Before any authorized reset, retain the old image, database backup, Compose settings and matching key in a separate location. Recreate owner, Spaces, bindings, layouts and pairings on v1. Existing preview clients stay with the preview server. Never run v1 migrations against the preview volume.

The new contract keeps `/api/v1` for the first supported API and makes the preview's private API explicitly legacy. Serve matching bundled clients and contracts in each image. Preserve `/display/:id` URLs for v1 records. Assign a new client cache namespace and clean up only known legacy caches during a coordinated browser update. An upgrade resets outdated session state where required and handles `426` or protocol incompatibility with a clear reload path.

| Reference client | Focused compatibility work |
| --- | --- |
| Shared browser code | Use the new route and response schemas, cursor, Problem Details and revision conflicts. Keep same-origin requests. |
| Studio | Map login/current actor, Space selection or default Space for the reference flow, display/draft/publication, resource list, pairing and exact grants. New management UX and redesign remain in the UI project. CLI or HTTP fixtures can exercise management flows. |
| Display Runtime | Adapt pairing/session routes, snapshot and WebSocket envelope, command intake/outcome and manual navigation acknowledgment. Keep renderer behavior, revision-scoped stale cache, and existing widget UI. Use contract fixtures for additional v1 widgets and rule behavior. |
| Release tooling | Update smoke flow, release docs and versioned client compatibility notes together. Keep preview published artifacts untouched. |

## Bounded implementation work

Activate tickets in Linear after architecture approval. The roadmap defines ticket acceptance and evidence. Split a slice if it cannot be reviewed independently.

| Slice and objective | Modules, approach and dependency | Acceptance, required tests and evidence | Main risk |
| --- | --- | --- | --- |
| **B1. Server shell and fresh database** · R7/R8 | Move composition into `app`, isolate platform, add startup singleton, transactional migrator, schema marker, common HTTP error format and health endpoints. | Clean Compose boot and restart, two processes contend safely, old schema rejects, interrupted migration leaves prior schema usable. Attach fresh-install and migration job logs. | Lock loss and preview-volume confusion. |
| **B2. Identity and household policy** · R1/R2 | Identity and Spaces over B1. Add bootstrap, invites, sessions, owner recovery, resource scope and application-level policy. | Parallel bootstrap/invite races, OIDC simulator, takeover prevention, revocation and complete HTTP auth matrix on real PG. Attach redacted scenario results. | Privilege escalation and owner lockout. |
| **B3. Display, pairing and publication** · R2/R3 | Displays, publications and shared contract schemas over B2. Add constraints, version conflicts and normalized bindings. Use typed fake capabilities to exercise the seam. | Concurrent save/publish and rollback behavior, one active pairing, authorization through place/publish/revoke, page copy and stable launch URL evidence. | Scope race or partial activation. |
| **B4. Integrations and external protocol** · R4 | Integrations, catalog and credential envelopes over B2 and B3 interfaces. Ship Home Assistant and a separate sample adapter. | Simulated HA plus external Compose adapter, duplicate/reordered observations, removal/reconnect, credential rotation, malformed messages and isolation. Attach protocol interoperability logs. | Provider quirks or unbounded ingress. |
| **B5. Widget packages and exact controls** · R5 | Catalog and validated atomic updates over B3/B4. Add declarative import, rollback, retirement and action contract checks. | Compatible update republished atomically across displays, incompatible version reports each affected instance, rollback works, changed permissions invalidate grants. Include malformed package coverage. | Existing publications accidentally gain capabilities. |
| **B6. Runtime, commands and Context** · R3/R4/R6 | Scoped projections, WebSocket, command state machine and durable navigation evaluation over B3–B5. Break into runtime and Context PRs if needed. | Socket and real-browser reconnect, revision swaps, share revocation, replay/race/timeout/crash semantics, manual navigation and scoped rule activation. Attach disposable workload traces and browser captures. | In-flight side effects and stale navigation. |
| **B7. Reference release and recovery** · R7/R8 | Pin image and DB inputs, add operator commands, backup/restore and safe client cutover. Depends on B1–B6. | Linux amd64 and arm64 boot, fresh install, synthetic v1-forward upgrade, backup restore with secrets, compatibility for both clients, actual authorized HA and a reference kiosk. Attach artifact digests and rehearsal results. | Broken key recovery or missing runtime assets. |
| **B8. Production readiness review** · all | Immutable candidate, threat model review, benchmark and operational runbooks after B7. | Link security, load, CI and operator evidence below. Record limitations, accepted residual risk and explicit release approval. | Readiness inferred from partial evidence. |

## Evidence required for release

- **Per PR.** Run locked install, type check, build, unit and validation suites, real PostgreSQL integration, authorization and concurrency, HTTP/OpenAPI compatibility and WebSocket fixtures. Make required integration scenarios fail visibly if their dependencies are absent. Add contract tests before cutover of each reference client.
- **Candidate CI.** Run disposable Compose clean install, adapter fixtures, browser runtime and Studio, failed migration, forward migration, backup and restore, and shutdown/reconnect faults. Exercise negative scope, origin checks, token replay, untrusted payload validation and secret redaction. Record the actual reference kiosk and real Home Assistant acceptance separately. Live testing requires explicit owner authorization.
- **Performance.** Use the workload in [requirements](requirements.md) with fixed fixture seeds, image digests and architecture. Capture p50/p95/p99 latency, throughput, failed requests, reconnect time, CPU/RSS and queue depth. Run sustained and fault-injection tracks. Report passing and failing targets. A passing build is one check in the release report.

## Operator runbook design

### Server shell during implementation

The bundled CLI currently has `migrate-v1` and `serve-v1` commands for the separate v1 shell. The existing application and Compose defaults continue to serve the preview reference during the staged cutover. Use a fresh, dedicated PostgreSQL database and two logins. The migration login owns the database and v1 schema. The serving login receives schema usage and table or column grants for the operations each slice adds.

Run `node apps/server/src/main.ts migrate-v1` with the migration database credentials and `HAKU_V1_SERVING_ROLE` set to the restricted login name. Run `node apps/server/src/main.ts serve-v1` with the restricted login, a configured HTTPS `HAKU_ORIGIN` and a valid `HAKU_SECRET`. Database credentials can use `DATABASE_URL` or the existing `HAKU_DB_*` settings. The shell exposes `/health/live` and `/health/ready`. Use `bash deploy/check-compose.sh` for a disposable container rehearsal. The database integration test takes an optional `HAKU_V1_TEST_DATABASE_URL` with permission to create test databases and roles. Use it only with disposable PostgreSQL.

### Target operations

The household migration binds a v1 database to its provisioned PostgreSQL serving role. Use that login for serving and keep its database role name when changing its password. The v1 serving path requires Node.js 24.7 or later for Argon2id. On a new installation it prints a one-time setup code to the host console. The code expires after ten minutes. Use the configured HTTPS origin for setup and local sign-in. Browser sessions expire after twelve hours of inactivity or seven days total. The preview entry points still use the preview’s separate identity model during cutover.

The Owner can issue and revoke Editor invitations for selected active Spaces. The invitation response returns the code once. Share it privately with the intended Editor. Redemption consumes the code and creates the account, memberships and local session together. Invitations expire after 24 hours and cannot be redeemed if any assigned Space is archived.

The Owner creates, renames and archives Spaces, manages Editor memberships and can disable an Editor. Disabling an Editor revokes that account’s sessions in the same transaction. The Home Space created at installation remains active, and its visible name can be changed.

The Owner registers displays in a Space and can rename or retire them. Registration creates the initial Home draft in the same transaction. Renaming preserves the display ID. Editors can read displays and their drafts within assigned Spaces. A Space cannot be archived while it has active displays.

For local password recovery, stop the v1 server and run `node apps/server/src/main.ts recover-owner-v1` with the v1 serving database credentials. Supply the new password on standard input from a protected source. The command takes the same database lock as the server, changes the Owner password and revokes every Owner session. Then restart the server and sign in locally. Routine password changes use the current session and password and also revoke the account’s sessions.

To enable OIDC, configure `HAKU_OIDC_ISSUER`, `HAKU_OIDC_CLIENT_ID` and `HAKU_OIDC_CLIENT_SECRET` for a trusted HTTPS issuer. Register the configured Haku origin plus `/api/v1/auth/oidc/callback` as the redirect URI. Sign in locally and use the current password to link an existing account. The callback uses a one-time challenge and checks issuer, subject, state, nonce, PKCE and the ID-token signature. Local credentials and host recovery remain available when the provider is offline.

The image runs as a nonroot user. Provide a migration-only database principal and a restricted serving principal. Keep DB and adapter networks separate, bind the app as configured behind trusted HTTPS, and expose generic liveness/readiness. Ready means the server owns its singleton lock and can use the current DB schema. Provider outages show in owner diagnostics and leave unrelated clients operational. Use structured bounded fields with correlation IDs, owner-only summaries for recent adapter health, display presence, command/rule failures, and local metrics for queue depth, socket count, timing and errors. Default logs go to stdout. Metrics export is optional and private.

After a compatible backup, stop the old app, run the one-shot migration using the new pinned image, and start it only after success. Keep migration history append-only and verify checksums. For a failed incompatible version, restore the old matching image and database to a separate target. Record version, archive digest, key identifier, config and any adapter-specific backup material. Keep key and database archive protected separately. Initial package uploads are bounded JSON in PostgreSQL so the database export covers them. Reinitialize sessions, pairings, invitations, adapter tokens, pending commands and navigation intents on restore. Keep rules disabled and controls suspended until an Owner confirms resources and credentials. [Existing Haku recovery](../../deployment/operations.md) · [PostgreSQL backup](https://www.postgresql.org/docs/18/app-pgdump.html)
