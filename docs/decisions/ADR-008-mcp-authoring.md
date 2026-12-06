# ADR-008 · MCP authoring for Haku displays

**Status:** Accepted. Not yet implemented: the first workflow is in the backlog as [HAK-26](https://linear.app/haku-displays/issue/HAK-26).

## Context

Users want agents to build useful displays from a goal such as “make a server monitoring page.” An agent needs to reuse existing widgets where they fit and compose a custom presentation where they do not.

## Decision

Expose Haku page, layout, and custom component authoring through the Model Context Protocol (MCP). Custom components created by users or agents use Haku's shared presentation layer and are reusable across pages and displays. Each component instance retains its own settings and resource bindings. When a shared custom definition is published, every published page using it picks up the update automatically. If a shared update would break any published page, block publication for all pages, keep the current definition active, and report the pages that need fixes. Haku can restore the immediately previous published definition across all affected pages in one action.

In the initial release, an agent needs an explicit user grant for one reviewed revision and its affected displays. A change to either requires a fresh grant. This applies to page publication and shared definition updates that affect live pages. Integrations continue to provide data and actions, and extensions continue to package and distribute capabilities and components.

## Alternatives and consequences

A catalog-only interface would cover assembly but leave gaps whenever an installed widget lacks the desired presentation. An MCP-specific rendering or adapter system would duplicate Haku's contracts. Agent authoring makes the shared presentation format a programmatic authoring surface. It needs discoverable capabilities, structured validation, and results that help an agent correct invalid drafts.

Keeping custom definitions local to a page would make reuse depend on copying or promoting them. Published instances follow a stable definition reference. Updating the shared definition avoids page-by-page upgrades and affects every published use. Compatibility checks must cover all published uses before activation. Supporting rollback requires retaining the previous published definition. A grant tied to the reviewed revision lets agents prepare drafts while the user controls the exact change that goes live. The approval interface, grant expiry and revocation, rollback handling when current uses differ, transport, and release timing remain open. See the [MCP authoring design](../architecture/mcp-authoring.md).
