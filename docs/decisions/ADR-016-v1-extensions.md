# ADR-016 · External adapter and custom widget contracts

**Status** · Accepted on 20 November 2026. For widget format 3, widget artifact validation is amended by [ADR-042](ADR-042-widget-sdk-v3.md). The external adapter protocol was removed on 21 December 2026 ([HAK-522](https://linear.app/haku-displays/issue/HAK-522)): see the last amendment.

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

[Extension adapter settings](../sdk/extensions.md#settings-and-the-household-location)

## Amendment · External adapters removed (21 December 2026)

**Status** · Accepted by the project owner on 21 December 2026

Haku no longer dials external WebSocket adapters. The `haku.adapter.v1` protocol, its connection form in Studio, `HAKU_V1_PRIVATE_ADAPTER_HOSTS` and the sample adapters are gone. Migration 0118 retires existing adapter connections and deletes their credentials; displays that used them show the widget as unavailable until it is bound to another resource.

- [Sandboxed runtime modules](ADR-041-sandboxed-extension-code.md) cover what the protocol was for, without a container per integration, and no known extension still needs it.
- Two ways to do the same job meant two sign-in, settings and consent paths to keep right.
- For hardware or a service with no network API, run a small agent that serves HTTP, WebSocket or MQTT on the LAN and read it from a module ([integration system](../architecture/integration-system.md#hardware-and-services-without-an-api)).

The manifest key for an extension's settings is still `adapter`, because published extensions use it.
