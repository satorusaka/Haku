# ADR-008 · MCP authoring for Haku displays

**Status:** Accepted

## Context

Users want agents to build useful displays from a goal such as “make a server monitoring page.” An agent needs to reuse existing widgets where they fit and compose a custom presentation where they do not.

## Decision

Expose Haku page, layout, and custom component authoring through the Model Context Protocol (MCP). Custom components use Haku's shared presentation layer. Integrations continue to provide data and actions, and extensions continue to package and distribute capabilities and components.

## Alternatives and consequences

A catalog-only interface would cover assembly but leave gaps whenever an installed widget lacks the desired presentation. An MCP-specific rendering or adapter system would duplicate Haku's contracts. Agent authoring makes the shared presentation format a programmatic authoring surface. It needs discoverable capabilities, structured validation, and results that help an agent correct invalid drafts.

This ADR records product scope. The authoring lifecycle, component reuse scope, authorization, transport, and release timing remain open. See the [MCP authoring design](../architecture/mcp-authoring.md).
