# Climate and Media proofs

[Climate](../../../examples/widget-v3/climate.ts) covers 2×1, 2×2, 4×2 and 4×4. It uses power discs and mode chips in the large layout. Its More drawer holds power, target, mode, fan and swing. The target uses report-backed bounds and increments. Its split stepper puts controls on the trailing side. The optional fan-mode stepper puts controls on the leading side. [Storage](../../../examples/widget-v3/capacity.ts) reuses the numeric composition with its own capability and unit. Author-selectable mode ordering and glyph settings remain part of the full widget migration.

[Media](../../../examples/widget-v3/media.ts) pairs square artwork or its slate fallback with a title, artist, previous, play or pause, next and playback progress. More opens a drawer with position, shuffle and repeat. Progress uses report position, duration, the position timestamp and the host clock during playback. Delayed timing keeps the track empty. A provider that lacks seek still reports position and hides the Position row from the drawer. The renderer accepts an opaque handle through the host resolver. The development hosts resolve a bundled raster asset and show the same fallback for unknown or absent handles.

An independent browser fixture reserves a full-width row for five 44 CSS-pixel hit areas at 75% zoom. The Media reference uses the v2 three-button transport hierarchy beside the artwork.

## Public bindings

- `button(undefined, action, { label, args, style })` accepts a registered fixed-argument or no-argument action. Validation checks the literal object against the action contract. The renderer handles pending and dispatch through the existing per-control intent stream.
- `when(node, ...conditions)` gates a node by typed report comparisons, array membership, or presence. The server checks ancestor and node conditions again before accepting an intent.
- `range(position, action, { limits: { max: duration }, ... })` binds the working range inside declared outer bounds. Both pointer and server checks use the same bounds. Missing or invalid bounds disable the range.
- `stepper(current, action, { axis: 'vertical', controls: 'trailing', ... })` puts increment above decrement beside the composed value. A split stepper supports either side. The trusted control retains focus, sizing, cancellation, delivery policy and repeat.
- `more()` places the button that opens the widget's host-drawn drawer (ADR-039). The widget declares `drawer` rows as data (choice, pair, stepper, toggle, level, toggles); the host draws them, owns focus, motion and commands, and restores focus on close. Validation checks each row as the control of the same name, enforces the drawer budget (4 sections, 8 rows, a pair counts as 2) and rejects a `more` without a drawer, a second one in a layout, or one inside a control style or repeated content.
- `disc(icon(...))` adds a circular visual around decorative content. `rule()` adds a divider. The decorative content of a disc cannot emit commands.
- `progress(position, duration, options)` shows read-only progress from typed fields, with optional timestamp and running state for projection against the host clock. Use a range for seek.
