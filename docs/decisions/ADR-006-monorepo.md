# ADR-006 · Monorepo with documentation

**Status:** Accepted

## Context

Haku's apps, shared contracts, reference extensions, and architectural decisions evolve together. An authoritative project history is needed beyond any chat.

## Decision

Start in the personal `satorusaka/Haku` repository as a monorepo. Keep canonical documentation alongside code.

## Alternatives and consequences

Separate code or documentation repositories would add coordination overhead at this stage. A monorepo lets changes to contracts, examples, and documentation be reviewed together. Community extension repositories and independent SDK or extension releases remain possible. Workspace tooling and package boundaries are open.

See the [architecture overview](../architecture/overview.md) and [documentation policy](../index.md).
