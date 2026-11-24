# Visual validation and reference views

**Status:** Proposed review checks, updated 24 November 2026.

Use these briefs to review actual screens and shared components. The first light fixture is the first milestone in the broader [MVP development path](../proposals/mvp-data-and-message-contracts.md#6-first-development-slice-and-acceptance-checks). The visual references can grow alongside on-device pairing, publication, offline recovery, Studio editing, and the real Home Assistant integration.

| Reference | What to review |
| --- | --- |
| Admin Overview | Grouped sidebar, meaningful health summary, display list, one clear setup or navigation action |
| Displays list and detail | Table density, active filters, last seen, paired and unpaired states, page order and Home |
| Page Editor | Fixed-ratio canvas, selected footprint, valid and invalid placement, widget picker, and inspector |
| Integrations and setup | Connection list, credential entry and masking, test outcome, resource selection, and authorization messaging |
| 800×480 Grid | Legibility at calibrated size, light states and touch, mixed tile sizes, stable geometry, and deliberate gaps |
| 800×480 Full Page clock | Time and date hierarchy, contrast over imagery, safe areas, and proposed named slots |

For a multi-widget Grid concept, use zero-based columns and rows from the handoff. The Sketch sample "Sample · Validation grid" on Haku DS page 06 shows this layout. Try weather at `(0,0)` at 4×4, agenda at `(4,0)` at 4×2, the light at `(8,0)` at 2×2, and two 2×2 status tiles at `(4,2)` and `(6,2)`. Leave the other cells open. Weather, agenda, and the status tiles here are visual samples. A Media Composed layout and an information-dense Homelab grid are additional exploration targets. The [Full Page clock](full-page.md) is a concept rather than a first-slice requirement.

## Review checks

- Use consistent headers, typography, row spacing, feedback, and action hierarchy across Studio. Check focus, keyboard use, and a narrow viewport.
- Verify the same widget view in Studio preview and the display at the same calibrated profile. Check the 2×2 light in reported on and off, stale, unavailable, delayed Pending, and failure states. The tile should stay in place.
- Check compact and larger displays at their expected viewing distances. Test touch targets and gestures on the intended hardware. Keep a usable opaque fallback for glass and other expensive treatments.
- Test light and dark photos, contrast pairs, reduced motion, long localized names, time formats, and changes in digit count. Use appropriate backings and line limits.
- Verify with a keyboard or screen reader where applicable. Check both visible state labels and actionable focus.
- Check actual fixture and resource support before adding controls or presenting a recipe as shipped.

## Choices for design review

The palette (Jade accent, Cyan default key), type (Geist, Geist Mono) and icons (Hugeicons) are decided in the [design direction](direction.md). Review them against real states on real screens, along with Studio navigation groups, placement feedback and dense table behavior. Review the device settings entry, gesture rules, and which surface treatments work well on the reference display. Full Page slots, template names, expansion of the widget catalog, and the wider public SDK can be refined after those core views.
