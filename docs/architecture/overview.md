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

## Proposed validation order

Start with a presentation proof of concept and [reference components](../sdk/developer-tooling.md). Use those examples to refine the SDK before committing to a public schema. Then validate calibration, placement, and navigation on real displays, followed by integration management and extension installation. The [architecture review agenda](../proposals/implementation-readiness.md) proposes a first slice that also exercises the shared authoring path. Release scope remains open.
