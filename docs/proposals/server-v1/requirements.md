# Discovery and requirements

## Prototype baseline

Reviewed the repository at `c3a34db`, including the server, shared contracts and fixtures, Studio and Display Runtime API consumption, offline cache and renderer boundaries, SQL, Compose, image, smoke scripts, CI, decision records, and architecture and SDK documentation. The preview demonstrates the following reference workflows.

| Area | Existing behavior and evidence | Design consequences |
| --- | --- | --- |
| Identity | Console setup code, one local owner, optional OIDC linked by issuer and subject, local fallback. [Server auth](../../../apps/server/src/auth.ts) | Replace the singleton row and unowned session records with household accounts and revocable actor-bound sessions. The host-side recovery path must survive OIDC outages. |
| Authoring | Display-owned Grid pages and orientation layouts, independent copies, page order and Home, optimistic draft checks, atomic whole-display publication. [Studio server](../../../apps/server/src/studio.ts) · [Reference editor](../../../apps/studio/src/DisplayEditor.ts) | Preserve behavior. Extract module operations for validation, binding checks and writes from HTTP handlers. Extend publication to check Space resource access. |
| Pairing and offline | Stable launch URL, expiring redeemable link, replacement keeps published pages, explicit revocation clears cache, reconnect catches up atomically. [Pairing](../../../apps/server/src/pairing.ts) · [Browser sync](../../../apps/display/src/revisionSync.ts) | Preserve user-visible behavior and device identity separation. Replace broad socket refresh and in-memory-only outcomes with scoped projections and bounded queues. |
| Integrations and actions | One Home Assistant connection and light capability, provider reports and explicit power state, exact published control grant, simulated provider coverage. [Adapter](../../../apps/server/src/home-assistant.ts) · [Command route](../../../apps/server/src/display.ts) | Split provider transport from catalog and authorization. Support multiple instances, documented external adapters, durable outcome tracking and bounded ambiguity after disconnects. |
| Persistence | One migration with JSONB snapshots, a singleton connection, and advisory-locked migrations. [Initial schema](../../../apps/server/migrations/001_core.sql) | Keep transactional publication and immutable documents. Use relational keys for membership, resource shares, references, and command authority. Separate schema migration authority from routine app writes. |
| Operations | One Compose stack, reverse proxy, external secret files, database readiness, migrations, migrations-failure gate, and recovery rehearsal. [Compose](../../../compose.yaml) · [Smoke](../../../deploy/check-compose.sh) | Reuse deployment shape. Specify operator diagnostics, fixed release inputs, restore reconciliation, resource budgets and upgrade from v1 onward. |
| Verification | Contract, renderer and browser-logic tests, two PostgreSQL scenarios and Compose HTTPS/WSS smoke. PR #32 ran 14 tests with zero skips. [CI run](https://github.com/satorusaka/Haku/actions/runs/44638448350) | Add authorization matrices, races and recovery injection, real-browser compatibility, extension isolation checks and measured workload evidence. |

The main structural issue is shared authorization and SQL being embedded in routes and provider code. For example, the integration owns HTTP endpoints, credentials, catalog writes, connection and subscriptions. Command dispatch starts inside the display transaction and uses process-local deduplication. A crash leaves the result indeterminate. The reassessment proposes an explicit dispatch boundary. The existing proxy origin checks, data validation, offline recovery and Owner-controlled device authority are useful requirements and design inputs.

## Product requirements

| ID | Requirement for release |
| --- | --- |
| R1 | One household installation. A local Owner bootstraps and can recover from the host. Editors join via invitation, hold one or more Space memberships, and publish in those Spaces. OIDC is optional and linked to a local account. |
| R2 | One Space per display. Spaces group displays and decide which Editors can edit them. Every enabled resource is available server-wide, and disabling a resource withdraws its live state and control everywhere. User permissions and paired device credentials have separate lifecycles. |
| R3 | Preserve stable launch URLs, expiring one-time pairing, explicit redemption, replacement and revocation. Support editable versioned drafts, atomic publication, deterministic conflicts, and revision-aware offline recovery. |
| R4 | Support multiple instances of built-in Home Assistant and independently run adapters with a documented protocol. Expose normalized typed value and action capabilities. Provider updates are authoritative. |
| R5 | The Owner installs declarative custom widgets, can disable individual resources, and sets write permission per integration, on by default for writable connections. Editors can use installed widgets and publish controls for any enabled resource in their assigned Spaces. Definition updates are compatible with all affected publications or blocked with diagnostics. |
| R6 | Smart rotate ([ADR-026](../../decisions/ADR-026-smart-rotate.md)) shows the page holding a Media or Calendar widget while its player plays or an event starts, on displays with the setting on. It uses enabled resources only, respects manual navigation and returns afterwards. |
| R7 | Support Compose, pinned releases, v1-forward upgrade, host-side recovery, backups, restore, redacted diagnostics, and an operator guide. |
| R8 | Keep Studio and Display Runtime usable as reference clients through a coordinated contract cutover. Preserve preview data with an explicit reset strategy and an independently restorable preview backup. |

The runtime language, SQL driver, queue format, repository layout, JSON schemas, API major, and event transport are engineering choices. A server rewrite can change them subject to review. Frontend redesign, widget UI implementation, MCP, public anonymous dashboards, enterprise permission hierarchies, horizontal scaling, and a marketplace are outside this release.

## Supported environment and proposed targets

Targets are review inputs and release gates. Record image digest, host hardware, OS, deployment config, test fixture, raw measurements and any departures. The reference workload is one Linux Docker host with 2 vCPU, 4 GiB system memory and SSD storage, with 10 connected displays, 5 integrations, 500 catalog resources, 100 active widget bindings, and a mix of 10 provider updates/s plus short reconnect bursts. Provider and remote WAN latency are simulated separately.

| Area | Proposed gate |
| --- | --- |
| HTTP | Over a 30-minute settled LAN run at 10 mixed requests/s, p95 ≤ 200 ms for reads and ≤ 350 ms for saves. With a 100-widget display, publication p95 ≤ 750 ms. Provider acknowledgments are measured separately from command intake. |
| Realtime | p95 ≤ 500 ms from accepted provider update to the eligible display projection. After a healthy upstream and DB return, p95 ≤ 5 s for ten reconnecting displays to load an authoritative snapshot. A two-hour provider outage keeps other displays usable. |
| Recovery | Offline reopen works after browser restart. No control becomes enabled without current revision and fresh authorized data. An isolated restore of a reference backup ≤ 1 GiB takes ≤ 30 minutes on the reference host. Recovery point is the last completed backup. Recommend a daily operator-managed backup schedule. |
| Bounded operation | During an eight-hour reference run, Haku remains below 512 MiB RSS, PostgreSQL below 1 GiB RSS, and application connections stay within 16. Verify bounded buffers, retries, cleanup and queues under a deliberately slow client and a failed adapter. |
| Security | Every HTTP operation and realtime subscription maps to an actor and negative-access cases. Zero known unmitigated high or critical release findings. No secrets in response schemas, logs, socket frames, widget exports or diagnostics. Verify cross-Space, revocation, concurrent updates and recovery cases on real PostgreSQL. |
| Maintainability | Shared schema compatibility and authorization checks run in CI. Module dependency checks guard ownership. Every release proves clean install and supported upgrade, plus both reference clients on at least one supported Chromium kiosk. Record the additional browser and architecture matrix in release notes. |

## Decisions and release gates

- **Approved product rules.** Owner and Editor only, editor publication, Owner-only integration write policy, resource enablement, and integration and widget installation, fresh preview cutover, no MCP in v1.
- **Approved defaults.** Keep Space assignments flat. Defer moving an active display across Spaces to a future operation that can invalidate and reconcile its runtime privileges. Keep local Owner recovery even with OIDC. Use one adapter connection per integration and v1 document upload for widgets.
- **Approved runtime policy.** Smart rotate navigates each display on its own. Manual navigation suppresses the current signals. Fresh state establishes a baseline after an outage. Keep these semantics deliberately small until household use shapes the policy.
- **Approved reference platform.** Chromium is the mandatory kiosk baseline, with Compose on Linux amd64/arm64. The reference workload and proposed numeric targets still require measurement before release.
