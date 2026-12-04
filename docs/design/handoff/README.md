# Design handoff · Studio and Display Runtime

**Status:** Updated 25 November 2026 for [ADR-022](../../decisions/ADR-022-studio-component-system.md) and the [Studio transition](https://linear.app/haku-displays/issue/HAK-93/adopt-the-revised-studio-design-direction).

Use the [design direction](../direction.md) with [Haku Flows](https://sketch.com/s/3ad934b8-360d-4bf5-86ac-77a68cd41526). Studio inherits its generic component styling from Coss UI. Sketch specifies layout, hierarchy, navigation, interactions, states and the Haku patterns in the [component map](component-map.md). The Display Kit and runtime frames remain high-fidelity references for the bespoke Display Runtime and widget renderer.

| Reference | Use |
| --- | --- |
| [`tokens.json`](tokens.json) and [`tokens.css`](tokens.css) | Haku Display theme and renderer values, plus separately scoped Studio shell and Jade CTA overrides. |
| [Component map](component-map.md) | Haku-specific Studio patterns and their behavior. |
| [Screens](screens/) | First flow, shell, page templates, narrow Studio, Display Runtime and design-system boards. Studio frames describe composition and states. Generic Sketch component boards are historical. |
| [Glass scrim rules](glass-scrim.md) | Proposed Display Runtime readability treatment to validate on the reference hardware. |

## Studio component adoption

- Use the [official Coss UI registry](https://coss.com/ui) on demand. Keep a single collection of adopted Studio components and preserve Coss styling, accessibility and interaction defaults. Compose Haku patterns from these components. Use a small development gallery to verify variants and interaction states.
- Use Haku DS for the brand, shell typography and separators, Shell and Surface/Canvas colours, compact status badges, and Jade primary CTA colour. Follow Haku Flows for the square canvas, navigation, page hierarchy, edge-to-edge tables, toolbar placement, and responsive workflow and state changes.
- Use Coss’s light and dark themes and registry styling for generic components. On Displays, use the Coss Button, Input, Select and Menu with their built-in sizing, radius, borders, shadows and states. Apply Jade through the dedicated primary CTA variant. Keep Coss focus and generic selection neutral. The current navigation item and active tools use a selected background and Jade foreground with a label. Keep success and data visualisation palettes independent of Jade.
- The Studio override declarations in the token references are scoped to the Studio application root. Use a separate Display theme boundary for rendered widgets inside the preview, palette and canvas. The renderer owns the widget’s theme and typography. Check that changing Studio’s theme or styling leaves the widget appearance governed by its selected Display theme.

## Display tokens and references

- Display tokens preserve the Haku Theme and Haku Key values for the bespoke Display Runtime and shared renderer. Apply them at each Display theme boundary, including Studio preview. Display key names are Cyan (default), Signal, Amber, Phosphor and Violet. Display focus uses its key colour.
- The stylesheet documents the separate boundaries using `data-haku-studio` and `data-haku-display-theme`. `data-theme="light"` selects the light values on the relevant boundary, and `data-key` selects the LED preset on the Display boundary. Keep the Display utilities in the Display styling path.
- Display uses Geist, Geist Mono, Material Symbols Rounded icons ([ADR-037](../../decisions/ADR-037-split-icon-system.md)). Studio chrome uses Hugeicons Free and its widget previews and icon picker use renderer artwork. Display uses a 4 px spacing base and themed tile and well radii. The Display timing and Glass readability proposals still need validation on hardware.

## Breakpoints and first flow

- Studio review widths are 1440, 768 and 390 px. The editor supports editing from 1024 px in tablet landscape, with a read-only preview on phones.
- Display geometry uses the contract profile: 12 px padding and 8 px gaps, with grids generated from the screen size and zoom ([ADR-028](../../decisions/ADR-028-display-zoom.md#generated-grids)). The older Sketch grid (68 px cells, 10 px gaps, origin 15, 11) is retired and the Display frames should be updated to match.
- Screen codes follow Haku Flows. O is onboarding, F fleet and pairing, E editor, R Runtime, I integrations, N narrow Studio, Z empty states and K Extensions.
- The [first flow](https://linear.app/haku-displays/issue/HAK-84/deliver-the-first-studio-to-display-flow) runs from sign-in (O2), Displays (F1), creation (F2) and pairing (F3, F7, F10) to detail (F4), editor and publication (E1–E5), and the live display (R1). The editor follows [ADR-021](../../decisions/ADR-021-editor-canvas.md). Generate a scannable QR code for the exact pairing link without a network dependency for generation. Preserve the recorded [Studio owner decisions](https://linear.app/haku-displays/document/studio-frontend-owner-decisions-6ebefad4169b) on the first flow.
- Use the Display’s existing dot-matrix bars, step lines, sparklines and dot rings for widget charts. Those are small SVG primitives in the shared renderer. Studio Overview charts use a dedicated data palette and follow the Coss-based Studio composition.

## Transition sequence

1. Review and merge the transition documentation linked from the [design adoption issue](https://linear.app/haku-displays/issue/HAK-93/adopt-the-revised-studio-design-direction).
2. [Reconcile the Studio PRs](https://linear.app/haku-displays/issue/HAK-94/reconcile-existing-studio-implementation-with-coss-ui). Review slices [#103](https://github.com/satorusaka/Haku/pull/103) through [#108](https://github.com/satorusaka/Haku/pull/108) and [Extensions #95](https://github.com/satorusaka/Haku/pull/95). Preserve functional work and decide how to integrate it before changing the stack.
3. Establish the [Coss-based Studio foundation](https://linear.app/haku-displays/issue/HAK-82/build-the-shared-haku-ui-foundation).
4. Get owner approval of the [four representative screens](../validation.md#studio-visual-approval). Use them as the baseline for the remaining Studio workflows, including Extensions, household management, Spaces and settings.
5. Continue the bespoke Display Runtime and shared renderer in parallel. Use the original [browser and physical kiosk cutover gates](../../decisions/ADR-017-production-frontend.md#delivery-and-cutover). Run the pending Server v1 sign-in and pairing verification in [HAK-92](https://linear.app/haku-displays/issue/HAK-92/verify-pending-studio-sign-in-and-pairing-cases-against-server-v1). The owner lifted its hold on 25 November 2026.

## Historical handoff

The [24 November handoff for HAK-23](https://github.com/satorusaka/Haku/tree/ad32eba9623bd6c89ef3cfffd17a8c101146110f/docs/design/handoff) preserves the full earlier component map, token exports, Sketch swatches, generator and screenshots. The `source/` files here reproduce that original export. They are useful for tracing values and should be run into a separate directory when revisiting the historical snapshot. The current references document the narrower scope agreed in ADR-022.
