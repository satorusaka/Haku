# Presentation specification

**Preferred direction.** A definition declares its configuration schema, data dependencies, supported presentations, actions, and compatibility. An instance selects its definition, configuration, and resource bindings. A presentation is a serializable tree with explicit structure. Data changes feed validated bindings, conditions, and bounded repeaters. Haku's renderer owns actual UI, accessibility, and theming.

SDK builders and [MCP authoring](../architecture/mcp-authoring.md) target the same presentation contract. Keep the document schema discoverable without requiring consumers to run builder code. Programmatic authoring needs structured validation errors for invalid nodes, bindings, and declared footprints.

## Built-in MVP widgets

[ADR-011](../decisions/ADR-011-mvp-frontend-display-authoring.md) adopts a small, versioned declarative format from the first built-in widgets. Studio preview and the display use the same renderer. The format describes Haku primitives and typed bindings independently of Vue and UI SDK.

For the first light control, the proposed minimum is a label, reported state, and an on/off control that emits a declared action intent. The definition describes supported footprints and required input types. An instance carries its resource binding and settings. The widget's live data and action progress can change independently of its definition. Exact fields, validation rules, and the wider SDK authoring contract still need design.

## Authoring and primitives

1. Standard templates let authors supply data and actions while Haku handles composition. Action, Value, Status, Text, Control Tile, Information Tile, List, and Metrics Grid are illustrative.
2. Declarative composition lets authors combine platform primitives and specify semantic alignment, emphasis, density, line limits, or overflow.
3. Isolated custom UI is a separate future proposal. The initial direction covers templates and declarative composition.

| Category | Candidate primitives |
| --- | --- |
| Layout and structure | VStack, HStack, Grid, Spacer, Divider, limited ZStack, Slot |
| Content and collections | Text, Icon, Value, Image, List, Repeat, PageGroup |
| Controls and visualization | Button, Toggle, Slider, Stepper, Progress, Gauge, Chart |
| Logic and Full Page | Conditional, Switch, Format, SafeArea, ReadabilityRegion |

Layering should be constrained to supported compositions such as text over artwork. Required, preferred, and optional content priorities are proposed. Size-specific compositions, slot compatibility, optional Ambient and Interactive variants, and lifecycle state are defined in the [component framework](../architecture/component-framework.md).

## Bindings and expressions

Bind expressions to typed inputs declared by the component and resolved for its instance. Candidate operators include field lookup, typed comparisons, boolean operations, null/default handling, conditional selection, number and date formatting, and bounded collection transforms. The runtime interprets an expression tree without evaluating JavaScript. More complex transformations belong upstream in the integration layer.

## Validation and compatibility

The preferred flow validates schema version, allowed node types and properties, binding and action references, footprint and slot compatibility, media references, and execution limits. Document size, depth, repeat counts, expression complexity, and chart data need explicit bounds. The numeric limits, null and error semantics, version and migration policy, author diagnostics, time updates, and selection rules are open.

See the [runtime proposal](../proposals/presentation-runtime.md) for a concrete illustrative tree.
