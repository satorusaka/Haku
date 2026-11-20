# ADR-016 · External adapter and custom widget contracts

**Status** · Accepted on 20 November 2026

Expose a versioned external adapter protocol for resource catalogs, reported values, events and typed actions. Ship Home Assistant with the same application-facing interface and a small independently runnable adapter example. The Owner registers and revokes external connections. The Owner imports bounded declarative widget packages against supported capabilities. Stage, validate, activate or roll back widget versions across published uses atomically. Preserve the shared definition semantics described in ADR-008. MCP is deferred beyond v1.

Importing arbitrary code into the server couples updates and gives the code broad process authority. A separate operator-managed service provides an explicit boundary while keeping the default install small. Generic widget-authored HTTP calls would bypass the typed catalog and grant model. Keep provider calls inside adapters. File-based widget distribution provides a supported first step while a marketplace and authoring workbench remain separate work.

[Adapter protocol](../proposals/server-v1/realtime.md) · [Server architecture](../proposals/server-v1/architecture.md)
