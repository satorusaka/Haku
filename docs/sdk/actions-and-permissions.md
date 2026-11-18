# Actions and permissions

**Preferred direction.** An interactive primitive references a declared action and typed arguments. For example, a power control can request its instance's `light.toggle` action. Haku constructs a structured request based on the component instance, action identifier, and arguments. The resolved integration and target come from server-side configuration.

For an invocation, the server should:

1. Authenticate the display and resolve the component instance in its allowed scope.
2. Resolve the declared action, stored resource binding, and associated adapter.
3. Validate parameter types and bounds and authorize the display and target action.
4. Execute through the adapter and return the outcome for action state and data refresh.

The browser cannot select an arbitrary resource or pass through an arbitrary integration call. Displaying an enabled control is a UI decision and does not grant permission. Action pending and failure feedback can coexist with stale or unavailable data, as described in the [component framework](../architecture/component-framework.md).

The request format, error model, retry or idempotency policy, action-specific grants, and default display privileges need design. See the [security model](../architecture/security-model.md).
