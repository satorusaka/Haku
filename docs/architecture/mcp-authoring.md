# MCP authoring

See the [proposed v3 UI contract](../sdk/v3/README.md) for the isolated SDK redesign.

[ADR-008](../decisions/ADR-008-mcp-authoring.md) establishes agent authoring as part of Haku. Agents can create and edit pages, configure layouts, reuse installed widgets, and author custom components through the shared [presentation layer](../sdk/presentation.md). Agent publication requires an explicit grant from the user in the initial release. Custom components authored by users or agents are reusable definitions. Publishing an update to a shared definition automatically updates every published page that uses it. The rest of the workflow below is proposed.

## Shared authoring services

The MCP server is an entry point to the Haku installation alongside Admin Studio. Both should use the same application operations, authorization, layout checks, and presentation validator. Haku stores the resulting page and components, and its display runtime renders them after the agent disconnects. The MCP client needs no role in the live data path.

A custom component is a reusable declarative definition authored inside an installation. Authorized users or agents can add new instances of it to other pages and displays. Each instance supplies its own settings and resource bindings. Each page stores its own placements. Creating a definition for the first use makes it reusable by design, so a separate promotion step is unnecessary. It can use templates, primitives, and typed bindings to authorized resources. The agent submits a presentation document or a supported template configuration. The server checks it against the same contract used by SDK-built components. Installed integrations supply the data. Distributable extension packages and executable adapters retain their own installation and trust lifecycle.

## Candidate workflow

| Operation | Result |
| --- | --- |
| Discover | List permitted displays and profiles, supported layouts, existing component definitions and footprints, supported presentation primitives and versions, and bindable resources with their types and units. |
| Compose and validate | Submit proposed placements, widget instances, bindings, and any custom definitions. Return structured diagnostics with a code and a path to the affected field or placement. |
| Save and preview | Save a structurally valid page draft with its custom definitions and bindings as one change. Report any unresolved dependencies that block publication. Return the draft ID and revision plus a route to preview it in Studio using the trusted renderer. |
| Publish | Allow the user or an agent with an explicit user grant to publish. Recheck the revision, full set of affected displays, dependencies, and permissions. Publish page and navigation changes together as a [display configuration](display-system.md#mvp-setup-and-publication). For a shared definition, activate the update only if it is compatible with every published use. |

**Confirmed publish policy.** An agent's draft write permission does not grant publication. The user can publish in Studio or explicitly grant an agent permission for one reviewed revision and its affected displays. At publication, the server checks the revision and the current affected display set against the grant. A change to either requires a fresh grant. This applies to page publication and shared definition updates. The approval interface, grant expiry, and revocation remain open.

**Confirmed update behavior.** Published instances follow their shared definition. Activating an update changes all published uses without republishing each page. The update does not rewrite instance settings, resource bindings, or placements. If a candidate would break any published page, block activation, keep the current definition active on all pages, and identify the pages that need fixes. For example, report the pages with instances missing a new required binding.

**Confirmed rollback policy.** Haku can restore the immediately previous published shared definition across all affected pages in one action. Published instances follow the restored definition through the same shared reference.

**Proposed revision behavior.** Save in-progress edits as drafts while the currently published page or definition stays active. Revision checks should catch concurrent Studio edits and retries should avoid creating duplicates. Check published placements, bindings, and settings against the candidate definition before activation. Return diagnostics that identify the failing page, instance, and reason. The detailed compatibility rules, rollback handling when a new published instance cannot use the previous definition, and delivery to offline displays remain open.

## Walkthrough · Server monitoring page

1. The agent discovers an authorized desk display with a 10×6 landscape grid and a configured monitoring integration. It finds host health, CPU history, memory use, and disk usage as typed capabilities.
2. It reuses a 4×2 CPU chart at column 1, row 1 and a 2×2 disk widget at column 5, row 1. It creates a reusable Host Summary definition with typed health and memory inputs using the public text and value primitives. It places a 4×2 instance at column 1, row 3 and binds that instance to the selected host. A second page can use the same definition for a different host. These illustrative placements use one-based coordinates and leave some cells deliberately empty.
3. Haku validates placement and footprint, presentation nodes, binding types, and access to the selected host resources. If no monitoring source exists, the agent can save an unbound draft with clear diagnostics for required bindings. The draft uses placeholders for those dependencies, and unresolved required bindings block publication in this proposal. A live source becoming unavailable follows the ordinary [component state model](component-framework.md).
4. The agent returns the draft for Studio preview. The user can publish it or let the agent publish under an explicit grant. After publication, the display renders it using the same path as a page assembled by hand. An adapter continues to supply monitoring data after the MCP session ends.
5. If the user publishes a change to the shared Host Summary presentation, both published pages pick it up automatically. Each page keeps its own host binding and grid position. If the update looks wrong on the displays, restoring the previous published Host Summary definition restores both pages through the same reference.

## Authorization and limits

Authorize discovery, draft writes, and publication independently. Verify both the authoring actor's access to a data binding and the target display's ability to receive it. Audit who requested and applied each change. Use typed capabilities for data, and keep integration credentials and adapter execution outside the authoring interface. The proposed first MCP tools do not invoke device actions. If authoring a presentation with a declared action is supported later, configuration and execution still require their respective grants.

MCP tools declare request schemas. Haku's own validators still govern the submitted content and application operations. If Haku chooses protected HTTP transport, its connection design should follow the [MCP authorization specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) as well as Haku's [security model](security-model.md). See the [MCP tools specification](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) for the protocol boundary. Supported transports, client compatibility, credential setup, and the protocol version to implement need review.
