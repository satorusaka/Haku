# ADR-037 · Split the Studio and Display icon system

**Status** · Accepted by the project owner on 4 December 2026. Supersedes [ADR-034](ADR-034-phosphor-icons.md) and amends [ADR-031](ADR-031-widget-sdk-and-style-system.md) and [ADR-032](ADR-032-surface-controls-and-widget-finish.md).

## Decision

If it renders on the panel, it uses Material Symbols. If it is Studio's own interface, it uses Hugeicons. Never mix the two packs inside one component. Studio composes its controls around the same Display components the panel uses. The icon picker shows the renderer's artwork for each name.

- **Studio** uses [Hugeicons Free](https://github.com/hugeicons/hugeicons), MIT, in Stroke Rounded. Selected navigation and active tools use background, Jade foreground and a label. Keep Coss interactions and its semantic colour roles. Extensions use a puzzle piece, Spaces a house, and deprecated Context rules receive no icon work. The Hugeicons Pro redistribution terms rule out use in Haku.
- **Display** uses [Google Material Symbols Rounded](https://github.com/google/material-design-icons) via [Iconify's Apache 2.0 data](https://github.com/iconify/icon-sets/blob/master/collections.md#material-symbols). Generate the used subset from the pinned package. The browser renders inline paths on a 24-unit viewBox with no icon runtime package, font or network request. Retain the Apache 2.0 text and the upstream attribution on redistribution.
- **State** uses Fill 0 at rest and Fill 1 for on, selected, locked or detected, including in chips. Use weight 400 at optical size 24, with a 24 px reference glyph and 20 px glyph in a 40 px chip. Consider weight 300 only if a sub-20 px slot fails visual review. Media transport is always Fill. The renderer scales the artwork inside the existing icon box to match the previous transport’s visible height on bare playback buttons. Weather strips use outline and weather slots of 48 px or larger use Fill.
- **1×1 switches** use Fill where it changes the glyph. A line-only Material icon keeps its outline and takes its visual state from the surface or chip, and so does a named glyph an author holds to a fixed variant. Only bundled assets and the always-filled media transport glyphs keep the small on-state check. Every picker choice stays valid, including choices saved before this decision. Existing mixed, stale and unavailable cues continue to apply.
- **Native drawings** replace the provisional blinds, curtains and power-socket artwork. The renderer has open/closed cover drawings and both door drawings. A cover drawn in a position slider uses the closed glyph at a known zero position. `github` keeps its name and uses the Material `integration-instructions` glyph.
- **Contracts** keep `V2IconName`, `{ name }`, `{ setting }` and `{ asset }` pack-neutral. [ADR-033](ADR-033-generic-controls-and-basic-widgets.md) and [ADR-036](ADR-036-device-parts-and-option-icons.md) continue to govern settings and integration-reported option icons. Bundled SVGs retain their sanitised artwork and intrinsic viewBox.

## Verification

Run `npm run icons --workspace @haku/renderer-react -- --check` against the installed package. Review the representative Studio screens, Display and Studio preview parity, and the calibrated 800×480 Display fixture in light, dark and greyscale under the [visual approval gate](../design/validation.md). Sync the Sketch libraries after approval, preserving existing instances and overrides where possible.
