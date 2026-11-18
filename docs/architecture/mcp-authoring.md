# MCP authoring

[ADR-008](../decisions/ADR-008-mcp-authoring.md) establishes agent authoring as part of Haku. Agents can create and edit pages, configure layouts, reuse installed widgets, and author custom components through the shared [presentation layer](../sdk/presentation.md). The workflow below is proposed.

## Shared authoring services

The MCP server is an entry point to the Haku installation alongside Admin Studio. Both should use the same application operations, authorization, layout checks, and presentation validator. Haku stores the resulting page and components, and its display runtime renders them after the agent disconnects. The MCP client needs no role in the live data path.

A custom component is declarative data authored inside an installation. It can use templates, primitives, and typed bindings to authorized resources. The agent submits a presentation document or a supported template configuration. The server checks it against the same contract used by SDK-built components. Installed integrations supply the data. Distributable extension packages and executable adapters retain their own installation and trust lifecycle.

## Candidate workflow

| Operation | Result |
| --- | --- |
| Discover | List permitted displays and profiles, supported layouts, existing component definitions and footprints, supported presentation primitives and versions, and bindable resources with their types and units. |
| Compose and validate | Submit proposed placements, widget instances, bindings, and any custom definitions. Return structured diagnostics with a code and a path to the affected field or placement. |
| Save and preview | Save a structurally valid page draft with its custom definitions and bindings as one change. Report any unresolved dependencies that block publication. Return the draft ID and revision plus a route to preview it in Studio using the trusted renderer. |
| Publish | Recheck the target display, dependencies, permissions, and page revision. Make the reviewed revision active together with its placements and definitions. |

**Recommended first policy.** Give agents a draft write grant and let the user publish in Studio. The user can review the whole page and its target display at once. An explicit publish grant for trusted agents is an option for later review. Saving an edit to a live page leaves the published revision in use. Revision checks should catch concurrent Studio edits and retries should avoid creating duplicate pages. Exact operation names and schemas remain open.

**Recommended first scope for custom components.** Keep a custom definition with its page and let that page's instances and orientation variants reference it. A shared installation library could come later with explicit promotion and revision pinning. This keeps a local edit from changing other pages unexpectedly.

## Walkthrough · Server monitoring page

1. The agent discovers an authorized desk display with a 10×6 landscape grid and a configured monitoring integration. It finds host health, CPU history, memory use, and disk usage as typed capabilities.
2. It reuses a 4×2 CPU chart at column 1, row 1 and a 2×2 disk widget at column 5, row 1. For a compact summary, it authors a 4×2 declarative component at column 1, row 3 using the public text and
   value primitives to combine health and memory. These illustrative placements use one-based coordinates and leave some cells deliberately empty.
3. Haku validates placement and footprint, presentation nodes, binding types, and access to the selected host resources. If no monitoring source exists, the agent can save an unbound draft with clear diagnostics for required bindings. The draft uses placeholders for those dependencies, and unresolved required bindings block publication in this proposal. A live source becoming unavailable follows the ordinary [component state model](component-framework.md).
4. The agent returns the draft for Studio preview. After publication, the display renders it using the same path as a page assembled by hand. An adapter continues to supply monitoring data after the MCP session ends.

## Authorization and limits

Authorize discovery, draft writes, and publication independently. Verify both the authoring actor's access to a data binding and the target display's ability to receive it. Audit who requested and applied each change. Use typed capabilities for data, and keep integration credentials and adapter execution outside the authoring interface. The proposed first MCP tools do not invoke device actions. If authoring a presentation with a declared action is supported later, configuration and execution still require their respective grants.

MCP tools declare request schemas. Haku's own validators still govern the submitted content and application operations. If Haku chooses protected HTTP transport, its connection design should follow the [MCP authorization specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) as well as Haku's [security model](security-model.md). See the [MCP tools specification](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) for the protocol boundary. Supported transports, client compatibility, credential setup, and the protocol version to implement need review.
