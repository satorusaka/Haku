# ADR-012 · MVP display revision, recovery, and control feedback

**Status:** Accepted. For widget format 3, revision support checks and widget artifact validation are amended by [ADR-042](ADR-042-widget-sdk-v3.md).

## Context

A paired display can miss a publication while offline. Its layout, last known widget values, and the progress of a light command need separate lifecycles. For example, a widget can point to a different light by the time a cached display reconnects.

## Decision

- **Publication and sync.** Activate one validated, complete display revision at a time. The WebSocket announces the active revision and sends widget state tagged with that revision. Fetch a new layout over HTTP and switch once the complete revision is ready. Retain the current page if it still exists. Otherwise, open the new Home page.
- **Offline recovery.** Retain the last complete published pages and last provider-reported widget values across a browser restart. Mark cached values as stale. Enable controls only when the active configuration and fresh state for the widget are in sync. An outage alone preserves the cache.
- **Light commands.** Send the widget instance, the displayed revision, and the desired on/off state. The server rejects a stale revision and checks the instance's current binding and control grant before calling the adapter. Show the requested state immediately and show Pending only after a short delay. Use Home Assistant's reported state as the final value. Correct the control if the report differs. If confirmation times out, show that the outcome could not be confirmed and refresh the state.
- **Revocation.** After Haku confirms the display pairing was revoked, clear cached pages and widget values and return to pairing.

## Consequences

A publication can replace the configuration without mixing it with values from an older revision. Provider-reported values and optimistic command feedback need separate state so the offline cache carries only reported values. Rejecting out-of-date commands prevents a cached control from operating a resource that was rebound while the display was away.

See the [display system](../architecture/display-system.md), [action contract](../sdk/actions-and-permissions.md), and [security model](../architecture/security-model.md). Exact message fields, cache storage choices, command deduplication, and timing thresholds remain implementation details.
