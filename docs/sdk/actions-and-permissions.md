# Actions and permissions

**Preferred direction.** An interactive primitive references a declared action and typed arguments. For example, a power control can request its instance's `light.toggle` action. Haku constructs a structured request based on the component instance, action identifier, and arguments. The resolved integration and target come from server-side configuration.

For an invocation, the server should:

1. Authenticate the display and resolve the component instance in its allowed scope.
2. Resolve the declared action, stored resource binding, and associated adapter.
3. Validate parameter types and bounds and authorize the display and target action.
4. Execute through the adapter and return the outcome for action state and data refresh.

The browser cannot select an arbitrary resource or pass through an arbitrary integration call. Displaying an enabled control is a UI decision and does not grant permission. Action pending and failure feedback can coexist with stale or unavailable data, as described in the [component framework](../architecture/component-framework.md).

## MVP light permission

[ADR-009](../decisions/ADR-009-mvp-display-lifecycle.md) requires the owner to explicitly enable control for a particular display, widget instance, and bound Home Assistant light. A matching instance can show live state without control permission. Copying the widget or binding the instance to another light requires an explicit grant for that new combination.

The server resolves the target from the published configuration and checks the grant against the current binding. The runtime should disable controls while it is disconnected or waiting for fresh state after reconnecting. The command request format, failure feedback, deduplication, and permissions for later action types still need design. See the [security model](../architecture/security-model.md).
