# Visual validation and reference views

**Status:** Updated 25 November 2026. The Studio approval gate follows ADR-022. Display checks and concepts below keep their existing scope.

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

## Studio visual approval

After reconciliation and foundation work, the owner approves these four screens as the baseline for the remaining Studio workflows. The [visual approval issue](https://linear.app/haku-displays/issue/HAK-95/build-and-approve-representative-studio-screens) tracks screenshots and the decision.

| Screen | Evidence to review |
| --- | --- |
| Integrations list (I1) | Deep-black Haku shell, flush square Haku canvas, full-width table, Coss filters, empty and error states, and Haku status badges. |
| Display detail (F4 and N3) | Information hierarchy, Coss cards, paired and unpaired states, and accessible actions. |
| Display editor (E1–E5) | Haku canvas and grid, placement feedback, picker and inspector, Coss chrome, and matching widget appearance inside the preview. |
| Authentication (O2) | Haku page composition, Coss credentials form and feedback, and the dedicated Jade CTA in both themes. |

- Review light and dark themes, the supported desktop, tablet and phone layouts, and the editor’s 1024 px editing and phone preview states.
- Check Coss typography, surfaces, borders, focus and interaction states. Confirm the Haku shell shades and the Jade primary CTA. Check that tabs, selection, other controls, success and charts use their own roles.
- Exercise keyboard navigation, visible focus, focus restoration, contrast, reduced motion, validation, disabled, empty and error states. Review the composition and function against Haku Flows and the generic controls against Coss.
- Compare a widget in Studio preview and the Display Runtime at the same calibrated profile and Display theme. Changing the Studio theme must leave widget presentation stable. Check that Display Runtime and the shared renderer load without Studio dependencies or styles.
- Treat this review as the visual gate. The existing Server v1 and physical kiosk cutover requirements still apply. The owner lifted the [HAK-92 hold](https://linear.app/haku-displays/issue/HAK-92/verify-pending-studio-sign-in-and-pairing-cases-against-server-v1) on 25 November 2026. Run its Server v1 verification independently of this visual gate.

## Display and shared renderer checks

- Verify the same widget view in Studio preview and the display at the same calibrated profile. Check the 2×2 light in reported on and off, stale, unavailable, delayed Pending, and failure states. The tile should stay in place.
- Check compact and larger displays at their expected viewing distances. Test touch targets and gestures on the intended hardware. Keep a usable opaque fallback for glass and other expensive treatments.
- Test light and dark photos, contrast pairs, reduced motion, long localized names, time formats, and changes in digit count. Use appropriate backings and line limits.
- Verify with a keyboard or screen reader where applicable. Check both visible state labels and actionable focus.
- Check actual fixture and resource support before adding controls or presenting a recipe as shipped.

For the icon split, capture 800×480 dark, light and greyscale state pairs for lights, switches, a lock, climate, media and blinds. Review Studio’s Displays list, editor in a selected state, and pair dialog. Compare the picker and canvas against the same calibrated Display rendering. Update reviewed screenshot baselines after the owner approves the reference views (ADR-037).

## Choices for design review

Review the Display palette (Cyan default key), type (Geist and Geist Mono) and Material Symbols Rounded (including native blinds, curtains and outlet) against real states on real screens. Review the device settings entry, gesture rules, and surface treatments on the reference display. Full Page slots, template names, expansion of the widget catalog, and the wider public SDK can be refined after those core views.
