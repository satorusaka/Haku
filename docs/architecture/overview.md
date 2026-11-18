# Platform architecture

**Confirmed scope.** Haku is self-hosted. Dedicated browser displays are independently configurable. Code and project documentation live in one [monorepo](../decisions/ADR-006-monorepo.md).

**Preferred direction.** Start with a modular monolith. Separate logical responsibilities inside the installation and isolate executable extensions where their trust level requires it. Deploying separate core services is unnecessary for the initial design.

| Part | Responsibility |
| --- | --- |
| Admin Studio | Manage displays, pages, placements, themes, backgrounds, integrations, and rules in a browser. |
| [MCP server](mcp-authoring.md) | Expose page, layout, and custom component authoring to agents. Use the same application services and presentation contract as Studio. |
| Server Core | Persist configuration, authenticate actors, resolve integration bindings, authorize actions, and coordinate device updates. |
| Display Runtime | Render the configured page in its calibrated viewport and handle navigation and interactions. |
| Extension System | Register definitions, adapter capabilities, and background providers. Provide a distinct execution boundary for community adapter code. |

The studio configures displays through the server. The server supplies page configuration and bound data to each display runtime. Adapters exchange data with external services and expose typed values, events, and actions. The trusted renderer interprets validated presentations. A control interaction returns through the server action path. See the [domain model](domain-model.md), [integration system](integration-system.md), and [security model](security-model.md).

## Technical candidates

Vue 3, TypeScript, Vite, shadcn-vue or a similar UI system, Node.js with Fastify, PostgreSQL, WebSockets, and pnpm workspaces are candidates. The persistence model, update transport, deployment details, and package boundaries still need validation.

A possible repository map is `apps/` for the server, Admin Studio, and runtime, `packages/` for shared contracts and engines, `extensions/` for first-party extensions, and `examples/` for independently usable samples. Add packages when their responsibilities warrant it. Release boundaries can differ from workspace boundaries.

## MVP scope

The [MVP checkpoint](../decisions/ADR-009-mvp-display-lifecycle.md) starts with Studio and a dedicated browser display. The owner pairs the display, publishes its pages, and uses it to see live Home Assistant information and control one real light. The display can reopen its last published pages offline. This workflow can be developed independently of MCP and extension distribution.

## Proposed validation order

Start with one reference display and the minimum presentation and action contract needed by the light widget. Verify pairing, whole-display publication, state updates, and offline recovery through the [MVP development checks](../proposals/implementation-readiness.md). Use the [reference components](../sdk/developer-tooling.md) to refine broader SDK contracts before committing to a public schema.
