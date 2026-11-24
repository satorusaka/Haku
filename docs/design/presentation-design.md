# Declarative presentation design

**Status:** Proposed beyond the accepted MVP scope. See the [design direction](direction.md) for the visual language.

A definition declares supported footprints, expected inputs, presentation, and actions. A widget instance binds the definition to configuration and resources. The grid or slot owns placement. The renderer owns layout, visual tokens, interaction feedback, and accessibility. Built-in MVP definitions already use a versioned composable format under [ADR-013](../decisions/ADR-013-mvp-widget-format-and-identity.md). Use the [MVP data contracts](../proposals/mvp-data-and-message-contracts.md#first-widget-definition) for exact first-slice field names. The wider public builder and third-party model remain proposed under [ADR-007](../decisions/ADR-007-presentation-runtime.md).

| Layer | MVP starting point | Candidate growth |
| --- | --- | --- |
| Layout | Stack and Haku grid placement | Row, spacer, bounded grid within a widget, safe regions |
| Identity and content | Text from declared settings | Semantic icon, identity header, value and unit, artwork |
| State | Light status and Haku-owned feedback | General Status, freshness, skeleton, and unavailable treatments |
| Controls | Power control emitting the declared on/off intent | Inline action, toggle, stepper, slider, bounded action group |
| Collections and charts | No collection or chart fields in the first light contract | MiniList, agenda row, progress bar, ring, sparkline, trend chart, poster grid |
| Full Page | Later exploration | Typed complication slot, safe area, and supported readability backing |

A **primitive** is a renderer-owned building block. A **template** is a common, named composition built from primitives. A **recipe** is a use case for one or more templates. A **footprint** is an allowed grid size. A complication can have an inline or compact presentation independently of its grid footprint. See the [widget catalog](widget-catalog.md).

Allow semantic roles for alignment, emphasis, surface, density, status tone, truncation, and required or optional content. Prefer declared variants over shrinking a large presentation. Keep reusable templates independent of provider names. Render one light definition in Studio and in the display using the same supported primitives.

Use validated declarative nodes and typed bindings. Action nodes emit an intent and use the existing [server authorization path](../sdk/actions-and-permissions.md). Widget JSON is independent of the frontend framework and component libraries. Theme roles give future extensions a way to fit Haku visually. Candidate template and primitive names carry no API stability promise. Arbitrary executable UI, raw styling, and the extension host remain outside this proposal's visual contract.
