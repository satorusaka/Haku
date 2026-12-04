# ADR-034 · Phosphor icons for Studio and the display

**Status** · Superseded by [ADR-037](ADR-037-split-icon-system.md). Originally accepted by the project owner on 3 December 2026 (icon-system review, then the Haku DS swap in Sketch). Amends [ADR-031](ADR-031-widget-sdk-and-style-system.md) (the named icon set) and [ADR-032](ADR-032-surface-controls-and-widget-finish.md) (filled glyphs for state).

## Context

Haku drew every icon with the free Hugeicons Stroke Rounded set. The free set has no filled style. ADR-032 asks a 1×1 switch to change its glyph as well as its fill, so state never rests on colour alone, and the media transport glyphs had to be drawn by hand. Hugeicons Pro has filled styles, but its licence keeps its source files out of open-source and downloadable products, and that rules it out for Haku's public repository and self-hosted bundles.

The review compared Phosphor, Material Symbols, Fluent UI System Icons, Tabler and Hugeicons. Material Symbols covers smart-home concepts best, but its Fill axis leaves 21 of the 81 Haku names unchanged. Tabler fills only about a quarter of its icons. Fluent reads as Windows.

## Decision

Use [Phosphor](https://phosphoricons.com) (MIT, © Phosphor Icons) for both surfaces, behind Haku's own icon names.

- **Names stay Haku's.** `v2IconNames` and the icon references in widget packages are unchanged, so packages keep working. `packages/renderer-react/src/v2/icon-sources.ts` maps each name to a Phosphor icon. `door-open` is added.
- **Display Runtime and renderer.** `scripts/build-icons.ts` inlines Regular and Fill paths from `@phosphor-icons/core` at build time, so the display still loads no icon library.
- **Studio.** Studio uses `@phosphor-icons/react` through `StudioIcon`.
- **Weights.** Use Regular at rest. Avoid Bold, because it overpowers Geist at 14 px.
  - **Studio:** Fill marks what is selected. That means the current sidebar item and the selected widget-picker category, and the active editor tool once the editor has tools.
  - **Display:** Fill marks a state the glyph alone shows. A lit switch or slider surface fills its glyph. An icon node's `fill` expression fills it for states such as locked or detected. In the toolbar, Home fills on the first page and Settings fills on its page.
  - **Chips:** a glyph in a chip stays Regular. That covers the icon switch and chip toggles such as Climate's power, because the lit chip already shows the state. This narrows ADR-032's "filled glyph when on" for chips.
  - **Media transport:** play, pause, next and previous are always Fill.
- **Haku's own glyphs.** Phosphor has no blinds, curtains or wall socket. Haku draws them on Phosphor's 256 grid, with a 16-unit stroke and round caps, in Regular and Fill (`custom-icons/`). They stay provisional until reviewed on the reference display. Haku doesn't mix in glyphs from another set.
- **Metaphors.** Extensions use the puzzle piece. Spaces keep the house, which the display toolbar's Home also uses. Context rules were retired by [ADR-026](ADR-026-smart-rotate.md), so their icon stays only in the Haku DS library until its last use is gone.
- **Haku DS.** Haku DS holds `Icon / name / Regular` and `Icon / name / Fill` symbols from the same release.

## Alternatives

- **Material Symbols Rounded.** It has the best coverage and optical sizes, but Fill doesn't change line glyphs such as wifi, add and thermostat. It also has no official React package.
- **Hugeicons Pro.** It has filled styles, but its licence excludes Haku's open repository.
- **Keep Hugeicons Free and hand-draw fills.** This would mean drawing and maintaining a second set.

## Consequences

- Every icon changes shape. The Studio visual suite still passes within its 1% pixel tolerance, so its baselines still show the old icons until they are next regenerated.
- `THIRD_PARTY_NOTICES.md` carries Phosphor's MIT notice.
- After a change to `icon-sources.ts` or `custom-icons/`, run `npm run icons --workspace @haku/renderer-react`. A test fails when the generated file is stale.
- Studio icon sizes keep the surrounding Coss component's sizing, today 16 px. The review suggested 20 px in the sidebar and toolbars; that is a separate visual change.
