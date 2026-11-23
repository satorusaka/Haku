# ADR-020 · Extensions catalog and declarative integrations

**Status** · Proposed for repository review.

## Context

[ADR-016](ADR-016-v1-extensions.md) provides declarative widgets and operator-deployed adapters. Add one Studio catalog that can distribute widgets, integrations, or both and lets Owners configure a read-only HTTP integration without deploying a separate service.

## Decision

Use a curated GitHub index with compatible public repositories as optional Owner-added sources. Install versioned, digest-pinned releases containing declarative documents. Haku runs a bounded read-only JSON polling connector and publishes observations through the existing integration catalog and Space-sharing model. Widgets continue to bind to typed capabilities. Share and command authority follows [ADR-018](ADR-018-integration-write-policy.md).

Keep the existing external adapter protocol for operator-deployed executable integrations. Defer installing executable code through Studio and choosing a managed runtime. Evaluate the runtime only when a useful integration needs custom code and operator deployment is a material obstacle.

## Consequences

Owners get a catalog and a no-container setup for supported HTTP integrations. Publishers build against a versioned manifest and widget and connector schemas. The connector supports a deliberately small read-only contract while advanced provider behavior can use the external adapter protocol.

See the [implementation and design plan](../proposals/extension-system.md) for deliverables and acceptance criteria.
