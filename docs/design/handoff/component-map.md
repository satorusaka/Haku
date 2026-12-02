# Haku Studio patterns

Use [Coss UI](https://coss.com/ui) for generic Studio controls and compose the Haku patterns below from the adopted components. [Haku Flows](https://sketch.com/s/3ad934b8-360d-4bf5-86ac-77a68cd41526) supplies each pattern's purpose, hierarchy, placement and behavior. The [design direction](../direction.md#studio) defines the visual exceptions.

| Haku pattern | Composition and behavior |
| --- | --- |
| Application shell and canvas | Keep the top bar, breadcrumb, status badge and grouped navigation. Keep Owner and Editor visibility rules and a narrow-screen navigation drawer. Match the flush canvas shape, Haku Shell and Surface/Canvas colours, Geist typography and separators in Haku Flows. |
| Icons | Use `StudioIcon` with a Phosphor component: Regular, with Fill for what is selected ([ADR-034](../../decisions/ADR-034-phosphor-icons.md)). Haku DS names its symbols `Icon / name / Regular` and `Icon / name / Fill` after Studio concepts, which can differ from the display's `v2IconNames` (Haku DS `light` is `bulb` in code). For the display, `packages/renderer-react/src/v2/icon-sources.ts` is the source of truth. |
| Primary CTA | Use a dedicated Jade variant of the Coss Button for the screen or form’s main action. Keep Coss focus and accessible states. Use the [Studio overrides](tokens.json) for the Haku colours. |
| Compact status badge | Keep the thin 2 px semantic colour bar and short uppercase mono label. Use the text or an icon to communicate the status. Keep small status text readable on the composited surface. The Display tag is styled by the Display system. |
| Edge-to-edge table and responsive list | Use a Coss table and controls with the Haku full-width composition where specified. Align first and last cells with the padded page controls. Preserve sorting, named row actions, loading, empty, no-results and error states. Use the narrow list composition where the flow calls for it. |
| Displays toolbar | Keep the Space filter, search, refresh and primary action in the placement and responsive flow shown in Haku Flows. Use Coss Button, Input, Select and Menu defaults, with the Jade Button variant for New display. |
| Page and detail layouts | Keep the breadcrumb, title, summary and action placement. Compose tabs, cards and key-value groups with Coss. Use the Haku empty-state structure with a clear recovery action. |
| Display editor | Keep the dotted React Flow workspace, page bezels and labels, fixed grids, widget picker, inspector, parked widgets and publish workflow. Compose the toolbar and control chrome with Coss Buttons, Toolbar, menus and segmented controls. Render widgets at display scale through the shared renderer inside their own theme boundary. |
| Authentication | Keep the Haku framing, primary action hierarchy, preview mark and phone layouts in the flow. Compose fields, validation and notices with Coss and preserve the recorded sign-in and invitation behaviors. |
| Pairing link and QR | Compose the read-only copy field and feedback with Coss. Use a genuinely scannable QR for the exact link and preserve the copy, share, expiry and replacement behavior. |

For the previous generic component specifications, see the [historical HAK-23 component map](https://github.com/satorusaka/Haku/blob/ad32eba9623bd6c89ef3cfffd17a8c101146110f/docs/design/handoff/component-map.md).
