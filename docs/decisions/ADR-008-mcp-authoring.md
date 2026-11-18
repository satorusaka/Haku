# ADR-008 · MCP authoring for Haku displays

**Status:** Accepted

## Context

Users want agents to build useful displays from a goal such as “make a server monitoring page.” An agent needs to reuse existing widgets where they fit and compose a custom presentation where they do not.

## Decision

Expose Haku page, layout, and custom component authoring through the Model Context Protocol (MCP). Custom components created by users or agents use Haku's shared presentation layer and are reusable across pages and displays. Each component instance retains its own settings and resource bindings. When a shared custom definition is published, every published page using it picks up the update automatically. In the initial release, an agent must have an explicit user grant to publish to a display, including through a shared definition update that affects live pages. Integrations continue to provide data and actions, and extensions continue to package and distribute capabilities and components.

## Alternatives and consequences

A catalog-only interface would cover assembly but leave gaps whenever an installed widget lacks the desired presentation. An MCP-specific rendering or adapter system would duplicate Haku's contracts. Agent authoring makes the shared presentation format a programmatic authoring surface. It needs discoverable capabilities, structured validation, and results that help an agent correct invalid drafts.

Keeping custom definitions local to a page would make reuse depend on copying or promoting them. Published instances follow a stable definition reference. Updating the shared definition avoids page-by-page upgrades and affects every published use. Compatibility checks and recovery from a bad update need design. Requiring a separate publish grant lets agents prepare drafts without automatically gaining control of live displays. The definition lifecycle, grant scope and duration, transport, and release timing remain open. See the [MCP authoring design](../architecture/mcp-authoring.md).
