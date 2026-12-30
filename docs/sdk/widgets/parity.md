# Milestone 1 reference inventory

[Document 20](https://linear.app/haku-displays/document/20-widget-visual-baselines-v2-parity-calendar-round-3-and-widget-tint-65287a89068b) establishes the source of truth. This audit inventories 24 v2 non-calendar packages and all 80 tile layouts at 67e7c3f. The public SDK proofs cover Readout, Light, Climate and one Media layout. Remaining migrations belong to HAK-183. The inventory does not count a comparable primitive as a migrated widget.

| Package suffix | Footprints | Gap and disposition |
| --- | --- | --- |
| readout | 1×1, 2×1, 2×2 | Public value/unit hierarchy, mono caption, light numerals and named icon. Reuse numeric types in Climate. Compare all sizes. |
| light | 1×1, 2×1, 1×2, 2×2, 4×1, 4×2 | Vertical level and drag for tall and square ranges, horizontal for wide. Reuse orientation with Dimmer. Retain authorised power-only fallback. |
| climate | 4×4, 4×2, 2×2, 2×1 | Power discs, temperature formatting, split adjustment, mode chips, the More drawer, choices and limits. Storage shares the numeric stepper. |
| media | 2×2, 4×1, 4×2, 4×4, 6×3, 4×6 | M1 covers 4×2 artwork or slate, metadata, three transport controls, and elapsed progress. The More drawer holds position, shuffle and repeat. Defer remaining footprints and live playback integration. |
| text | 2×2, 4×2, 2×1 | Reusable named icons, roles, constrained stacks, optional groups and fallback text. Provider status mappings must remain explicit in author content. |
| status | 1×1, 2×1, 2×2 | Reusable named icons, roles, constrained stacks, optional groups and fallback text. Provider status mappings must remain explicit in author content. |
| weather | 2×1, 4×1, 2×2 | Built (HAK-313): the tile takes the condition's colour (`weatherTint`), the temperature, high and low, and "Rain at" before the condition when rain is next likely. Compared side by side with v2 in `visual/widget-weather-parity.mjs`; the newer glyphs are an accepted difference. |
| switch | 1×1, 2×1, 2×2 | Built (HAK-291): v2's lit tile declared with `lit`, the Owner's icon as an icon setting, a group half lit with its count and its members in the drawer. |
| icon-switch | 1×1, 2×1, 2×2 | Built (HAK-291): the surface stays, the icon chip is lit (`disc(content, lit)`); groups as Switch. |
| lamp | 1×1, 2×1, 2×2, 4×1, 4×2 | Built (HAK-291): lit in the light's warmth (`lit` with `tint`), brightness slider with tap for power at 2×2, 4×1 and 4×2, the v2 drawer (power, brightness, warmth, effect, a group's lights). |
| slider | 1×2, 2×1, 2×2, 4×1, 4×2 | Built (HAK-292): the whole tile is a relative range on control.level.v1 with a raised, lit level (HAK-832), a tap switches power, 0 reads Off, and a group's members are in the drawer. Compared side by side with v2 in `visual/widget-tile-parity.mjs`. |
| warmth | 4×1, 2×1 | Built (HAK-292): a range with `gradient: 'warmth'` paints the tile warm to cool across the light's own limits, with a dot in the selected colour at its value; it reads the kelvin, Colour or Off. |
| stepper | 2×1, 2×2 | Built (HAK-293): a `plain` stepper bled to the tile is v2's surface stepper: − value + across the 2×1 pill; at 2×2 + over − on the trailing side, split by a hairline, keeping to the number's own range and step. |
| button | 1×1, 2×1, 2×2 | Built (HAK-293): a plain button on control.press.v1 with the Owner's name and icon; 1×1 and 2×1 are capsules. |
| cover | 2×2, 4×1 | Reuse trusted boolean and numeric controls, chip shapes, labels and action arguments. Verify each grant and value domain before migration. Specialised warmth colour ramps and full drawer parity remain separate. |
| segmented-control | 4×1, 4×2, 2×2, 2×1, 1×1 | Built on the `choice` control (HAK-294): flush segments with v2's limits and arrangements per footprint, device names and icons, a Show setting, v2's Options (the Owner's order and hidden options, or following the device) and Icons settings (HAK-352), and every option the Owner shows in the drawer. |
| clock | 2×2, 4×2, 2×1 | Host time, civil calendar formatting and measured text can share types. Defer ticking and decorative geometry to the time and Graphics specifications. |
| date | 2×2, 2×1 | Host time, civil calendar formatting and measured text can share types. Defer ticking and decorative geometry to the time and Graphics specifications. |
| blind | 2×2, 2×4 | Slat drawing, progress arcs and motion need shared paths and lifecycle support. Reuse numeric or boolean input semantics. Leave drawing and spin outside M1. |
| garage | 2×2, 4×1 | Slat drawing, progress arcs and motion need shared paths and lifecycle support. Reuse numeric or boolean input semantics. Leave drawing and spin outside M1. |
| fan | 1×1, 2×1, 2×2, 4×1 | Slat drawing, progress arcs and motion need shared paths and lifecycle support. Reuse numeric or boolean input semantics. Leave drawing and spin outside M1. |
| forecast | 4×4, 4×6 | Built (HAK-313): six hour columns with the chance of rain, then the days ahead (`repeatList` with `ahead`), each with a `span` bar from its low to its high on the scale of the days shown. |
| hourly | 2×2, 4×2, 2×4 | Built (HAK-313): hour rows or six columns spread edge to edge (`repeatList`), hours in `hourOfDay` and `hour` formats. |
| daily | 2×2, 4×2, 2×4, 6×3 | Built (HAK-313): the days ahead as rows or columns, low padded without a degree sign, `weekday` names. |

## Calendar exception

Use Round 3 Up Next at 2×2, 4×2, 4×4 and 4×6. Preserve a local-day header, compact relative times, wide start and end columns, inset colour strips, title priority and complete-only exact remainders. Reuse cards on Tasks. Check empty, long-title and 12-hour fixtures independently. Synthetic coverage cannot establish live provider completeness. Month, Two Months, Up Next + Month, 3 Days and Week require the range and lane rules in document 14. Do not infer a free day from a missing report.

## Comparison rules

Use equal pitch, clock, settings, simulated reports, locale and DPR for design comparisons. The development measurement lab also tests a separate 80 px square pitch. Compare each host to the reference and to its peer. Treat tinted satin and semantic key substitutions as the approved exception across all families. Retain host-owned focus, denial, reduced motion and accurate fallback states. No policy or layout dispatch by package key. A synthetic report adapter may model a device contract but cannot supply rendering logic. Physical performance remains HAK-106.

The offline review records the v2 and v3 Climate and Media tiles from the same screenshot at 75% and 100% in dark, light and tinted modes. Compact sheets show the paired crops at the captured scale. The report includes mean absolute RGB channel error, changed-pixel fraction and tile-relative geometry for landmarks such as artwork, title, readouts, transport icons and progress. Interpret pixel differences alongside the geometry and the approved tint treatment. The five-target touch stress case runs independently at 75% zoom.
