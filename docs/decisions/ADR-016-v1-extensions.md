# ADR-016 · External adapter and custom widget contracts

**Status** · Accepted on 20 November 2026. For widget format 3, widget artifact validation is amended by [ADR-042](ADR-042-widget-sdk-v3.md).

Expose a versioned external adapter protocol for resource catalogs, reported values, events and typed actions. Ship Home Assistant with the same application-facing interface and a small independently runnable adapter example. The Owner registers and revokes external connections. The Owner imports bounded declarative widget packages against supported capabilities. Stage, validate, activate or roll back widget versions across published uses atomically. Preserve the shared definition semantics described in ADR-008. MCP is deferred beyond v1.

Importing arbitrary code into the server couples updates and gives the code broad process authority. A separate operator-managed service provides an explicit boundary while keeping the default install small. Generic widget-authored HTTP calls would bypass the typed catalog and grant model. Keep provider calls inside adapters. File-based widget distribution provides a supported first step while a marketplace and authoring workbench remain separate work.

[Adapter protocol](../proposals/server-v1/realtime.md) · [Server architecture](../proposals/server-v1/architecture.md)

## Amendment · Adapter settings, household location and catalog order (14 December 2026)

**Status** · Proposed

An extension's adapter often needs a per-household secret (a transit API key) or where the household is (to list nearby bus stops). Keeping those only in the adapter's environment means each operator configures them twice and can't change them from Studio.

- The extension manifest may declare `adapter.settings` (up to 8 fields: key, label, secret, required, maxLength) and `adapter.household`. Studio shows the settings on the external adapter form when the Owner links the extension. Haku seals the values with the connection-credential cipher under a separate associated-data scope, returns only whether a secret is set, and keeps stored values only for the same endpoint, as with the token.
- Haku sends `settings` and `household` (latitude, longitude, time zone, or null) in `hello`, only to adapters linked to an extension that asks. It reconnects them when the location or time zone changes.
- A catalog resource may carry `order` (0 to 1999); Studio's pickers sort by it, then by label.
- `format: minutes` takes `round: "down"` for countdowns that must not overstate the wait.

These are adapter-protocol and Studio changes only: widget package format 2 is unchanged apart from the optional `round`, and the planned widget SDK v3 keeps the adapter protocol.

[Extension adapter settings](../sdk/extensions.md#adapter-settings-and-the-household-location) · [Adapter protocol](../proposals/server-v1/realtime.md#external-adapters)
