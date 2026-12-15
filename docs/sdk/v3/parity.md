# Milestone 1 reference inventory

[Document 20](https://linear.app/haku-displays/document/20-widget-visual-baselines-v2-parity-calendar-round-3-and-v3-tint-65287a89068b) establishes the source of truth. This audit inventories 24 v2 non-calendar packages and all 80 tile layouts at 67e7c3f. The public SDK proofs cover Readout, Light, Climate and one Media layout. Remaining migrations belong to HAK-183. The inventory does not count a comparable primitive as a migrated widget.

| Package suffix | Footprints | Gap and disposition |
| --- | --- | --- |
| readout | 1×1, 2×1, 2×2 | Public value/unit hierarchy, mono caption, light numerals and named icon. Reuse numeric types in Climate. Compare all sizes. |
| light | 1×1, 2×1, 1×2, 2×2, 4×1, 4×2 | Vertical level and drag for tall and square ranges, horizontal for wide. Reuse orientation with Dimmer. Retain authorised power-only fallback. |
| climate | 4×4, 4×2, 2×2, 2×1 | Power discs, temperature formatting, split adjustment, mode chips, the More drawer, choices and limits. Storage shares the numeric stepper. |
| media | 2×2, 4×1, 4×2, 4×4, 6×3, 4×6 | M1 covers 4×2 artwork or slate, metadata, three transport controls, and elapsed progress. The More drawer holds position, shuffle and repeat. Defer remaining footprints and live playback integration. |
| text | 2×2, 4×2, 2×1 | Reusable named icons, roles, constrained stacks, optional groups and fallback text. Provider status mappings must remain explicit in author content. |
| status | 1×1, 2×1, 2×2 | Reusable named icons, roles, constrained stacks, optional groups and fallback text. Provider status mappings must remain explicit in author content. |
| weather | 2×1, 4×1, 2×2 | Reusable named icons, roles, constrained stacks, optional groups and fallback text. Provider status mappings must remain explicit in author content. |
| switch | 1×1, 2×1, 2×2 | Reuse trusted boolean and numeric controls, chip shapes, labels and action arguments. Verify each grant and value domain before migration. Specialised warmth colour ramps and full drawer parity remain separate. |
| icon-switch | 1×1, 2×1, 2×2 | Reuse trusted boolean and numeric controls, chip shapes, labels and action arguments. Verify each grant and value domain before migration. Specialised warmth colour ramps and full drawer parity remain separate. |
| lamp | 1×1, 2×1, 2×2, 4×1, 4×2 | Reuse trusted boolean and numeric controls, chip shapes, labels and action arguments. Verify each grant and value domain before migration. Specialised warmth colour ramps and full drawer parity remain separate. |
| slider | 1×2, 2×1, 2×2, 4×1, 4×2 | Reuse trusted boolean and numeric controls, chip shapes, labels and action arguments. Verify each grant and value domain before migration. Specialised warmth colour ramps and full drawer parity remain separate. |
| warmth | 4×1, 2×1 | Reuse trusted boolean and numeric controls, chip shapes, labels and action arguments. Verify each grant and value domain before migration. Specialised warmth colour ramps and full drawer parity remain separate. |
| stepper | 2×1, 2×2 | Reuse trusted boolean and numeric controls, chip shapes, labels and action arguments. Verify each grant and value domain before migration. Specialised warmth colour ramps and full drawer parity remain separate. |
| button | 1×1, 2×1, 2×2 | Reuse trusted boolean and numeric controls, chip shapes, labels and action arguments. Verify each grant and value domain before migration. Specialised warmth colour ramps and full drawer parity remain separate. |
| cover | 2×2, 4×1 | Reuse trusted boolean and numeric controls, chip shapes, labels and action arguments. Verify each grant and value domain before migration. Specialised warmth colour ramps and full drawer parity remain separate. |
| segmented-control | 4×1, 4×2, 2×2, 2×1, 1×1 | Built on the `choice` control (HAK-294): flush segments with v2's limits and arrangements per footprint, device names and icons, a Show setting, and every option in the drawer. v2's per-Owner option order and icon picks wait for v3 list and icon settings. |
| clock | 2×2, 4×2, 2×1 | Host time, civil calendar formatting and measured text can share types. Defer ticking and decorative geometry to the time and Graphics specifications. |
| date | 2×2, 2×1 | Host time, civil calendar formatting and measured text can share types. Defer ticking and decorative geometry to the time and Graphics specifications. |
| blind | 2×2, 2×4 | Slat drawing, progress arcs and motion need shared paths and lifecycle support. Reuse numeric or boolean input semantics. Leave drawing and spin outside M1. |
| garage | 2×2, 4×1 | Slat drawing, progress arcs and motion need shared paths and lifecycle support. Reuse numeric or boolean input semantics. Leave drawing and spin outside M1. |
| fan | 1×1, 2×1, 2×2, 4×1 | Slat drawing, progress arcs and motion need shared paths and lifecycle support. Reuse numeric or boolean input semantics. Leave drawing and spin outside M1. |
| forecast | 4×4, 4×6 | Reuse bounded rows, formatting, icons and strips. Temperature bars, repeated shapes and trend graphics need subsequent geometry work. |
| hourly | 2×2, 4×2, 2×4 | Reuse bounded rows, formatting, icons and strips. Temperature bars, repeated shapes and trend graphics need subsequent geometry work. |
| daily | 2×2, 4×2, 2×4, 6×3 | Reuse bounded rows, formatting, icons and strips. Temperature bars, repeated shapes and trend graphics need subsequent geometry work. |

## Calendar exception

Use Round 3 Up Next at 2×2, 4×2, 4×4 and 4×6. Preserve a local-day header, compact relative times, wide start and end columns, inset colour strips, title priority and complete-only exact remainders. Reuse cards on Tasks. Check empty, long-title and 12-hour fixtures independently. Synthetic coverage cannot establish live provider completeness. Month, Two Months, Up Next + Month, 3 Days and Week require the range and lane rules in document 14. Do not infer a free day from a missing report.

## Comparison rules

Use equal pitch, clock, settings, simulated reports, locale and DPR for design comparisons. The development measurement lab also tests a separate 80 px square pitch. Compare each host to the reference and to its peer. Treat v3 tinted satin and semantic key substitutions as the approved exception across all families. Retain host-owned focus, denial, reduced motion and accurate fallback states. No policy or layout dispatch by package key. A synthetic report adapter may model a device contract but cannot supply rendering logic. Physical performance remains HAK-106.

The offline review records the v2 and v3 Climate and Media tiles from the same screenshot at 75% and 100% in dark, light and tinted modes. Compact sheets show the paired crops at the captured scale. The report includes mean absolute RGB channel error, changed-pixel fraction and tile-relative geometry for landmarks such as artwork, title, readouts, transport icons and progress. Interpret pixel differences alongside the geometry and the approved tint treatment. The five-target touch stress case runs independently at 75% zoom.
