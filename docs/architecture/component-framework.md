# Component framework

See the [proposed v3 UI contract](../sdk/v3/README.md) for the isolated SDK redesign.

**Preferred direction.** Complications, widgets, and Full Page components share configuration, data binding, actions, state, themes, and trusted rendering. A component definition declares the reusable contract. Each component instance owns its settings and resource bindings. See the [domain model](domain-model.md).

| Category | Typical use |
| --- | --- |
| Complication | Compact information or a simple action, with presentations suitable for named slots where compatible. |
| Widget | General information, controls, or visualizations across one or more grid footprints. |
| Full Page component | The primary content of a Full Page layout, optionally with named complication slots. |

XS describes size. A small action tile can be an XS widget, and a complication can expose multiple compact shapes. A Page is a navigable screen. Full Page describes a layout family and its primary component, and Face can describe certain clock or ambient components.

[MCP authoring](mcp-authoring.md) can reuse installed definitions or compose a custom definition from the same presentation primitives. Custom definitions created by users or agents are reusable. Instances hold their own settings and bind to authorized resources. Publishing a shared definition update automatically updates all published pages that use it. Instance settings, bindings, and placements remain instance-specific. An incompatible update is blocked for all published uses and Haku reports the pages that need changes. Restoring the previous published definition restores the shared presentation across affected pages in one action.

## MVP rendering

[ADR-011](../decisions/ADR-011-mvp-frontend-display-authoring.md) uses a small, versioned declarative format for built-in widgets. Studio preview and the display runtime render the same definition with Haku's shared renderer. The renderer takes instance configuration and live or preview data, then emits a declared action intent when a control is used. The display runtime sends live commands through the [server action path](../sdk/actions-and-permissions.md). Studio can use a simulated action handler in preview.

## Presentation selection and fitting

Definitions declare compatible footprints and presentations. A media control might expose only play/pause at 1×1 and include artwork, progress, and other controls at 4×2. The editor rejects incompatible sizes and slots. Rounding differences within a footprint should preserve the selected size class. The exact selection and fallback rules remain open.

Ambient and Interactive are preferred optional presentation variants. A media component might show metadata and artwork in Ambient and expose controls in Interactive. A temperature component can have one variant. These variants are scoped to the component.

A Full Page component may declare stable slot IDs, accepted semantic content, size or shape, requirement status, and readability constraints. An inline slot might accept a single-line temperature presentation. Its compatibility depends on that presentation's capabilities. The original grid footprint is a separate concern.

## State and lifecycle

**Confirmed.** Unavailable belongs to a broader model of component state. An unavailable integration should leave the component in its configured placement.

| Dimension | Candidate states |
| --- | --- |
| Lifecycle | Initializing, active, suspended |
| Data | Loading, ready, refreshing, stale, unavailable, error |
| Configuration | Valid, required, invalid |
| Action | Idle, pending, failed, with completion behavior open |

These dimensions can coexist. For example, stale data can remain visible with a freshness marker while an action shows a failure. Shared treatment for placeholders, errors, and loading is preferred. State transitions, precedence, cache freshness, time-based updates, and retry behavior remain open.

The [MVP display contract](../decisions/ADR-012-mvp-display-contract.md) keeps reported values separate from optimistic command feedback. After an offline restart, the runtime marks saved reported values as stale. Pending appears only if a command takes longer than a short delay.

See the [SDK presentation specification](../sdk/presentation.md) for authoring and validation.
