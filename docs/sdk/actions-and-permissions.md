# Actions and permissions

See the [proposed v3 UI contract](v3/README.md) for the isolated SDK redesign.

**Preferred direction.** An interactive primitive references a declared action and typed arguments. For example, a power control can request an on or off state for its instance's light. Haku constructs a structured request based on the component instance, action identifier, and arguments. The resolved integration and target come from server-side configuration.

For an invocation, the server should:

1. Authenticate the display and resolve the component instance in its allowed scope.
2. Resolve the declared action, stored resource binding, and associated adapter.
3. Validate parameter types and bounds and authorize the display and target action.
4. Execute through the adapter and return the outcome for action state and data refresh.

The browser cannot select an arbitrary resource or pass through an arbitrary integration call. Displaying an enabled control is a UI decision and does not grant permission. Action pending and failure feedback can coexist with stale or unavailable data, as described in the [component framework](../architecture/component-framework.md).

## MVP light permission

[ADR-009](../decisions/ADR-009-mvp-display-lifecycle.md) requires the owner to explicitly enable control for a particular display, widget instance, and bound Home Assistant light. A matching instance can show live state without control permission. Copying the widget or binding the instance to another light requires an explicit grant for that new combination.

Under [ADR-012](../decisions/ADR-012-mvp-display-contract.md), a light command includes the widget instance, the displayed revision, and the desired on/off state. The server rejects a stale revision before dispatch, resolves the target from the active revision, and checks the grant against its current binding. A disconnected display or one waiting for fresh state keeps controls disabled. See the [security model](../architecture/security-model.md).

## MVP command feedback

Show the requested state immediately. Delay the Pending indicator long enough for quick confirmations to finish without flashing it. An HTTP acknowledgment confirms Haku accepted the request. The final displayed state comes from Home Assistant's report. If Home Assistant reports a different outcome, correct the control to the reported value. If confirmation times out, show that the result could not be confirmed and refresh the state. Retain only provider-reported values for offline display.

The [MVP implementation handoff](../proposals/mvp-data-and-message-contracts.md#5-light-command-from-tap-to-reported-result) specifies the first request and result shapes, deduplication, and proposed timing defaults. Verify the timing on the reference display. Permissions for later action types remain open.

## Server v1 published authority

In Server v1, **Allow device control** is set per integration and is on by default for new writable connections. Resources are server-wide, and the Owner can disable individual ones. Editors can publish, copy, or rebind declarative controls for any enabled resource in their assigned Spaces. Read-only integrations still report state.

The runtime snapshot and state frames expose `availableActions` for fresh inputs that can be controlled. A command identifies the active revision, widget instance, typed input and action. Server v1 resolves the bound resource and rechecks pairing, resource enablement, write policy, capability, provider generation and freshness before dispatch. Disabling writes does not require a new publication. Re-enabling writes or the resource cannot revive a previously accepted command. [ADR-025](../decisions/ADR-025-server-wide-resources.md) · [Server v1 realtime contract](../proposals/server-v1/realtime.md)

## Extension actions

An extension's capability declares its own actions and their typed arguments under [ADR-031](../decisions/ADR-031-widget-sdk-and-style-system.md). A widget's control names one of those actions, and [`defineCapability`](getting-started.md#define-a-capability) makes a wrong action or argument fail to compile. Haku checks the action and its arguments again at import, at publish and on every command, and refuses arguments that don't match with `INVALID_ARGUMENTS`.

Only a resource from an external adapter linked to the extension can be bound to such an input, and only that adapter receives its commands. Haku sends the adapter an `invoke` frame and settles the command on the adapter's answer. `accepted` confirms it, `declined` fails it, and no answer before the command expires leaves it unknown. The adapter should report the new state before it answers, so the display shows it as the action settles. Device control and resource enablement apply as for standard capabilities. [Adapter protocol](../proposals/server-v1/realtime.md#extension-capabilities) · [Contributions example](../../examples/extension-contributions/README.md)
