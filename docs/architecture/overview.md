# Platform architecture

**Confirmed scope.** Haku is self-hosted. Dedicated browser displays are independently configurable. Code and project documentation live in one [monorepo](../decisions/ADR-006-monorepo.md).

**Preferred direction.** Organize the Haku application as a modular monolith. Keep pairing, publication, display sync, and integrations separate inside the application. Isolate executable extensions where their trust level requires it.

| Part | Responsibility |
| --- | --- |
| Admin Studio | Manage displays, pages, placements, themes, backgrounds, integrations, and rules in a browser. |
| [MCP server](mcp-authoring.md) | Expose page, layout, and custom component authoring to agents. Use the same application services and presentation contract as Studio. |
| Server Core | Persist configuration, authenticate actors, resolve integration bindings, authorize actions, and coordinate device updates. |
| Display Runtime | Render published pages in the calibrated viewport. Handle navigation, device settings, offline recovery, and command delivery. |
| Extension System | Register definitions, adapter capabilities, and background providers. Provide a distinct execution boundary for community adapter code. |

The studio configures displays through the server. The server supplies page configuration and bound data to each display runtime. Adapters exchange data with external services and expose typed values, events, and actions. The trusted renderer interprets validated presentations. A control interaction returns through the server action path. See the [domain model](domain-model.md), [integration system](integration-system.md), and [security model](security-model.md).

## MVP platform

[ADR-010](../decisions/ADR-010-mvp-platform.md) selects one Haku application service using Node.js, TypeScript, and Fastify, with PostgreSQL running separately. An owner's reverse proxy serves Studio and the display runtime at a stable HTTPS address. Displays receive live state and publication notices over WebSockets and submit commands over HTTP. Studio keeps one WebSocket per tab too ([Studio channel](../proposals/server-v1/realtime.md#studio-channel)): the server says what changed and Studio reads the REST routes again, and it pushes resource values only for the Spaces a tab shows. One in-process change bus feeds both streams; Studio falls back to a 60-second poll while its connection is down. The MVP should include a reference proxy setup that exercises both paths.

The [reference Compose deployment](../deployment/README.md) packages the MVP workspaces and clients into one application image, uses a separate PostgreSQL service, and runs migrations before application startup.

A possible repository map is `apps/` for the server, Admin Studio, and runtime, `packages/` for shared contracts and engines, `extensions/` for first-party extensions, and `examples/` for independently usable samples. Add packages when their responsibilities warrant it. Release boundaries can differ from workspace boundaries.

## Frontend architecture

The Server v1 deployment packages React Studio and the React Display Runtime. [ADR-017](../decisions/ADR-017-production-frontend.md) records the cutover from the Vue reference clients of [ADR-011](../decisions/ADR-011-mvp-frontend-display-authoring.md).

[ADR-017](../decisions/ADR-017-production-frontend.md) selects React, TypeScript, Vite, and Tailwind CSS for both production clients. [ADR-022](../decisions/ADR-022-studio-component-system.md) selects Coss UI with Base UI for Studio. Display Runtime uses bespoke Haku styles and Base UI directly where needed. Studio previews and Display Runtime share the Haku React renderer and its Display tokens for versioned widget presentations. Studio's theme is scoped to its application UI.

Studio owns draft authoring and publication. The display owns its session, device settings, and live operation. The proposed preview flow uses the same renderer with a test action handler so it can show interactions without controlling a real device.

## MVP scope

The [MVP checkpoint](../decisions/ADR-009-mvp-display-lifecycle.md) starts with Studio and a dedicated browser display. The owner sets up a local account and can link OpenID Connect under [ADR-013](../decisions/ADR-013-mvp-widget-format-and-identity.md). The owner then pairs the display, publishes its pages, and uses it to see live Home Assistant information and control one real light. The display can reopen its last published pages offline. This workflow can be developed independently of MCP and extension distribution.

## Proposed validation order

Start with one reference display and the minimum presentation and action contract needed by the light widget. Verify pairing, whole-display publication, state updates, and offline recovery through the [MVP development checks](../proposals/implementation-readiness.md). Use the [reference components](../sdk/developer-tooling.md) to refine broader SDK contracts before committing to a public schema.
