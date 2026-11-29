# ADR-025 · Server-wide resources and device control on by default

**Status** · Accepted by the project owner on 28 November 2026. Implementation in [HAK-103](https://linear.app/haku-displays/issue/HAK-103) and [HAK-104](https://linear.app/haku-displays/issue/HAK-104). Supersedes [ADR-018](ADR-018-integration-write-policy.md) and the resource-sharing parts of [ADR-015](ADR-015-v1-household-authority.md).

## Context

Before an Editor can bind a widget, the Owner has to share each resource with a Space ([HAK-45](https://linear.app/haku-displays/issue/HAK-45)). Before a control works, the Owner also has to turn on **Allow device control** for its integration, which [ADR-018](ADR-018-integration-write-policy.md) starts off. In a single household this costs several steps per widget and protects little: the Owner and the Editors are the same family, and paired displays already sit in shared rooms. Publishing, runtime state, commands and Context rules all join on the share, so the extra step also adds complexity to every path.

## Decision

### Device control on by default

- New Home Assistant and external adapter connections are created with **Allow device control** on. The add-integration form shows the switch already on, with a short note that anyone using a paired display can operate published controls, and the Owner can turn it off before saving. The create API takes an optional `allowDeviceControl` that defaults to true for kinds that can write.
- Declarative HTTP connections stay read-only. The default does not apply to them.
- Creating a connection with writes on records the same `integration.write.enable` audit entry as turning it on later.
- Upgrades never change an existing connection's setting. Restoring from backup still starts every connection disabled with writes off, because its credentials must be re-entered.
- Turning writes back on later still previews the published controls that would become active.

### Resources are server-wide

- Every active resource from an enabled integration is available to the Owner and to any Editor, for any display in the Spaces they can edit. There is no share step.
- Spaces group displays and decide which Editors can edit them. They no longer restrict which resources are available.
- The Owner can **disable an individual resource** on the integration page. A disabled resource is hidden from widget pickers, cannot be newly bound at publish, shows as unavailable on displays that already bind it, and rejects commands. Re-enabling it restores published widgets without republishing. Resources are enabled when first discovered.
- Access is controlled per integration and per resource. Disabling an integration or a resource removes its state and controls everywhere. Turning off device control stops commands.
- A queued command still has to match the integration's current write policy ID and the resource's current enablement. The share ID check goes away. Turning writes or a resource off and back on cannot revive a command accepted earlier.
- Studio drops the Space's Shared resources page and the share dialogs. The widget inspector lists every matching resource, with search and grouping by integration.
- A forward migration drops `resource_shares` and every `share_id` column, and keeps existing bindings working.

## Alternatives

- **Keep shares and add a "share with all Spaces" shortcut.** This reduces the clicks but keeps every share join and the revocation edge cases, for a boundary a household rarely needs.
- **Hide resources per Space instead of per server.** This brings shares back in another form. Disabling a resource for the whole server covers the real need of keeping noisy entities, or a device that should never appear on a display, out of the picker.

## Consequences

- This is a deliberate change from ADR-015. Publishing a layout now gives any Editor working state and, on a write-enabled integration, working controls for every enabled resource. Studio states this when an Owner invites an Editor and on the integration page. A household that needs a stricter boundary can turn off device control or disable resources.
- Context rules depend on shares today. Their replacement is decided separately ([HAK-101](https://linear.app/haku-displays/issue/HAK-101)), and the share foreign key is removed with that work.
- Update the server security and realtime specifications, requirements R2, R5 and R6, OpenAPI, SDK action documentation, the operations guide and the reference clients during implementation. Verify Editor publishing across Spaces, disabled resources (picker, publish, runtime and commands), read-only connections, the default on create, restore with writes off, queued-command revocation, and forward upgrade with existing shares and bindings.
