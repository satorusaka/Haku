# Architecture review and first development slice

**Status:** Proposed review agenda. Each item identifies a decision that affects development. Record agreed outcomes in the linked specification or an ADR.

## Decisions for the first end-to-end slice

| Gap | Suggested first decision | How to check it |
| --- | --- | --- |
| Scope and deployment | Start with one Haku installation, one calibrated landscape display, and one Grid page. Decide how a developer runs and persists it locally before choosing release deployment. Track the first stack choice in the [architecture overview](../architecture/overview.md). | Run the server, Studio, and display locally. Reload the server and recover the saved page. |
| Authoring and publication | Decide how pages belong to displays, how definitions and instances are referenced, and what a saved edit changes. Use a revision check for writes and define the active configuration the runtime loads. The [domain model](../architecture/domain-model.md) and [MCP workflow](../architecture/mcp-authoring.md) depend on this. | Save a page with two components, reuse a custom definition on a second page with a different binding, and publish a compatible definition change once to update both pages. Reject a stale edit without overwriting a newer revision. |
| Grid and display contract | Define coordinates, footprint and bounds checks, and validation diagnostics for the reference 10×6 grid. Specify boot and last-known layout behavior for a disconnect. Start with one orientation before implementing the accepted variant design. See the [display system](../architecture/display-system.md). | Render at 800×480. Reject overlap and out-of-bounds placements. Preserve gaps and layout on reload or data loss. |
| Presentation and data contract | Choose a minimal versioned document, its first primitives, typed input bindings, and fitting rules. Use one existing widget and one custom summary in the monitoring example. See the [presentation specification](../sdk/presentation.md). | Render both through the same validator and renderer, and show invalid bindings as targeted errors. |
| State and transport | Define resource identifiers, type and unit metadata, first snapshot and refresh behavior, and transitions between ready, stale, and unavailable. A fixture-backed monitoring adapter can test the shape before committing to a real provider or live transport. See the [integration system](../architecture/integration-system.md). | Change fixture values, interrupt the feed, and recover updates with the same component placement. |

## Decisions before exposing MCP to users

- **Publish grant.** Explicit user grants are required for agent publication. Decide whether the first grant is scoped to one reviewed revision, a page or display, or a standing permission. Define how it expires and can be revoked. Check that a draft-only agent cannot change a live display and that a granted agent can publish within scope.
- **Custom definition lifecycle.** User and agent authored definitions must be reusable across pages. Decide how authorized authors discover, share, edit, and retire them. Published uses update automatically. Decide how the server checks affected pages, handles incompatible changes, and rolls back a shared update.
- **Security and connection.** Choose a first transport and client target. Define actor and display grants, discoverable resource metadata, revocation, audit behavior, and how preview avoids exposing data beyond the recipient's access.
- **Authoring contract.** Settle the smallest discovery, validation, and save surface. Confirm schema discovery and error paths against an agent creating the [monitoring page](../architecture/mcp-authoring.md). Keep MCP and Studio on the same operations.

A suggested first proof of concept is to build the monitoring page directly in Studio against fixture data, then use an MCP client to construct an equivalent draft through the same services. A read-only monitoring slice can start while device action permissions, extension packaging, additional layout families, and the Context Engine are being designed. Before enabling real controls, separately validate the [action authorization contract](../sdk/actions-and-permissions.md).
