# ADR-039 · More drawer: system-drawn rows

**Status** · Accepted by the project owner on 5 December 2026. Supersedes the "More drawer (next slice)" section of [ADR-032](ADR-032-surface-controls-and-widget-finish.md#more-drawer-next-slice) and the `detail` row in its table. Design reference: Haku DS, page "More drawer · exploration" (rows "A refined", "Placement" and the four theme rows). Design: [More drawer](../superpowers/specs/2026-12-05-more-drawer-design.md). Work: [HAK-143](https://linear.app/haku-displays/issue/HAK-143). Amended on 6 December 2026, accepted by the project owner: [drawer refinements](#amendment-6-december-2026).

## Context

Some settings don't fit on a tile, such as Climate's mode, fan and swing. ADR-032 planned a widget-authored `detail` layout that the system would draw beside the widget or full screen. That gives every widget its own drawer to design, budget and theme, and the look drifts from widget to widget. The owner wants the drawer designed by the system, so widget and extension authors say what goes in it and never how it looks.

## Decision

### Rows as data

A package may declare a top-level `drawer`, shared by all its layouts: an optional `title` expression and up to 4 `sections`, each with an optional `label`, a `when` and its rows. A drawer holds at most 8 rows (a `pair` counts as 2), and labels are at most 24 characters. A row is one of:

- `choice`: one option from a list, with the option fields and validator rules of `segmented` (`options`, `where`, `labels`, `icons`, `iconSetting`), but not `limit`, `arrangement` or `show`, since the system decides how it draws;
- `pair`: two choices side by side, such as swing up/down and left/right;
- `stepper` and `toggle`, under the rules of the controls of the same name.

Every row and section may take `when`. A row hides when `when` is false, when its unit doesn't take its action, or (for a choice) when it has no options; a section with no visible rows hides; a pair left with one half draws that half as a full-width choice.

### The More button and long-press

A layout opens the drawer with a `more` node, a `more-horizontal` glyph button (24 px glyph, 44 px target) named "More settings for {title}". A layout has at most one, it may not sit inside a control's content, and a package with a `more` node must declare a drawer. The title is the drawer's `title`, else the tile's label.

Holding still for 500 ms anywhere on a tile whose widget has a drawer also opens it, in every layout, including layouts with no More button. A long-press cancels the tap of the control under the finger, so a held button sends nothing. On a slider, moving first (8 px) starts the drag and holding still opens the drawer. A stepper's − and + keep hold-to-repeat and never open the drawer. With no visible rows, the More button hides and takes no space, and long-press does nothing.

### The drawer

The Display Runtime draws it on Base UI's Dialog (focus trap, Escape, outside press, scroll lock), with Haku's own look and no coss:

- centred, 462 px wide at zoom 1, scaled with the page zoom and never closer than 15 px to the screen's sides, as tall as its content up to the screen height less 80 px;
- over a dim of black at 65%, closed by ✕ (amended 6 December: black at 32% over an 8 px blur), the dim, Escape, or the widget going away;
- a choice of up to 5 options draws as a recessed track with a raised thumb and LED labels (amended 6 December: icons, not LEDs); 6 or more, and each half of a pair, as a raised select row with a next-page keycap that opens a list page. The list page slides in, scrolls inside a recessed well with 44 px options, opens on the current option, and slides back 250 ms after a choice. A drawer whose only row is a long choice opens on its list and stays open after a choice. Reduced motion and Low power swap pages without the slide.

Every change is sent at once, on the tile's command path: no Done or Apply. Feedback is kept per input and action, so two quick changes each keep their own pending value and failure mark.

### Climate 1.3.0

Climate's More button replaces the placeholder gear on 4×4 and 4×2. The 2×2 is the 4×2's left half (power chip and More on top, the name and state below), laid out like the Icon Switch's 2×2; the 2×1 is laid out as the Icon Switch's 2×1, a power toggle whose chip shows the mode's glyph, and opens the drawer by long-press. Both take the name on up to two lines, as the Icon Switch does. The target stepper stays on the 4×2 and 4×4. The drawer holds Mode (every mode the unit offers except off, named and drawn as the Modes setting names them), Fan, and Swing as a pair of up/down and left/right, its values named as Home Assistant names them.

## Alternatives

- **A `detail` layout per widget (ADR-032's plan).** Fully flexible, but each widget designs, budgets and themes its own drawer. Rejected: the owner wants the drawer system-designed.
- **Anchored beside the tile.** Keeps the drawer near its widget, but its side and edge depend on where the tile sits, and it leaves less height for long lists. Compared with centred on an 800 × 480 page and parked.
- **coss Dialog for the shell.** Less to build, but coss stays out of the Display Runtime and shared renderer (AGENTS.md). Base UI is used directly.
- **For long choices:** a keycap grid, a row that expands in place and a dropdown over the drawer were drawn in Sketch. The list page was chosen: it takes any length and stays inside the drawer's frame.

## Consequences

- Authors get four row kinds and nothing else. A setting that needs another kind needs a new row kind in the format, the renderer and this ADR.
- Two widgets with the same rows draw the same drawer, in every theme, from one set of tokens (`--hd2-drawer-*`).
- Climate's 2×2 and 2×1 no longer set the target on the tile. Both reach the drawer (the 2×2 by its More button, the 2×1 by long-press), which holds the target from Climate 1.4.0.
- Anchored placement is parked, not rejected. If a large display makes a centred drawer read as detached from its tile, revisit it.
- The drawer isn't opened in Studio's editor canvas. Studio's settings panel is where the Owner configures the widget.

## Amendment, 6 December 2026

**Status** · Accepted by the project owner on 6 December 2026. From the owner's drawer refinements after HAK-143 shipped. Implemented in #258 and #259 (Climate 1.4.0 and 1.4.1).

- **Every setting the widget has.** A drawer lists all of its widget's settings, the ones on the tile included. Climate 1.4.0 (migration 0072) opens with Power and Target in an unlabelled first section, then Mode, Fan and Swing.
- **Icons, not LEDs.** A track draws each option as its icon over its label, the lit one in the Fill weight, as the Segmented Control widget does; an option with no icon is its label alone. A list page leads each option with its icon (Fill when lit); when any option in the list has an icon, the others keep an empty slot so labels line up, and a list with no icons has no slot. A `toggle` row draws its glyph in a recessed switch, `power` unless the row names an `icon`, outline and secondary when off, filled in the key colour when on. No LEDs are left in the drawer.
- **One icon setting per choice.** A drawer `choice` resolves icons as a `segmented` control does: the Owner's pick in its `iconSetting` (an `optionIcons` setting), then the icon the device reports, then the row's fixed `icons`. A widget with a segmented control and a drawer row over the same options points both at one setting, so the Owner picks each icon once. Settings belong to a widget, so two widgets never share one. Climate declares `modeIcons`, `fanIcons`, `swingIcons` and `swingHorizontalIcons`, defaulting to the glyphs the Home Assistant integration reports for those options (`climateOptionIcons` in `@haku/contracts`, shared with the integration's mode parts), so speeds read as `speed-low`/`speed-medium`/`speed-high`. An item icon may name an `optionIcons` setting (`{ "item": "icon", "setting": "modeIcons" }`): the Owner's pick for the item comes first, then the fixed choice's icon. Climate 1.4.1 (migration 0073) has its 4×4 mode chips read `modeIcons` this way, so a mode shows one icon on the tile and in the drawer. The 2×1's mode glyph stays fixed.
- **Select rows:** the next-page chevron is the bare glyph in the secondary colour, with no recessed well; the whole row is the target.
- **Dim:** black at 32% over an 8 px backdrop blur, as coss ui's modal backdrop, fading over 200 ms. A low-power display skips the blur and keeps the 65% dim; reduced motion skips the fade.
- **Back button:** bare like ✕ (a faint disc on hover and press), its chevron 32 px, its target 44 px; the title's left edge doesn't move.
- **Height:** when its rows are taller than the screen allows (Climate's six rows on a 480 px display), the root page scrolls, fading at the side that has more, as the list well does.

## Amendment, 7 December 2026: level and toggles rows

**Status** · Proposed and accepted by the project owner on 7 December 2026. For lights and groups ([ADR-033 amendment](ADR-033-generic-controls-and-basic-widgets.md#amendment--lights-and-groups)). Two row kinds join the four.

- **`level`** (`label`, `input`, `action`, `value`, `min`, `max`, optional `step`, `unit`, `limits`, `gradient`): a full-width groove under its label and value, set by a tap or a drag where the finger is, and by the arrow keys. It is checked like a slider. Light's Brightness and Warmth use it.
- **`toggles`** (`label`, `input`, `action`, `items`, `itemLabel`, `value`, optional `args`): one toggle row per item of a list, such as a group's members. `itemLabel`, `value` and `args` are evaluated with the item in scope. The action must have exactly one required boolean argument that `args` doesn't give; the toggle sends it. Up to 8 items show in place; with more, 7 show and a "Show all N" select row opens a list page of every item's toggle. It hides when the list is empty or the action isn't available.

## Amendment, 7 December 2026: the drawer switch

**Status** · Accepted by the project owner on 7 December 2026 (direction A of three mocked, then drawn in Haku DS as "Drawer switch · A" and the `Drawer / Switch` symbol on "Widget language v2 - reference").

- A `toggle` row, and each item of a `toggles` row, draws a 104×44 switch instead of the 64×44 glyph key: the segmented control's recessed track and its raised thumb, half the track wide, carrying the row's icon.
- Off, the thumb sits at the start and the icon is an outline in the secondary colour. On, the thumb sits at the end, the icon fills in the key colour, and the track takes a tint of 42% key colour over the well.
- The thumb slides in 240 ms and the tint fades in 200 ms. Reduced motion and Low power switch at once. The whole switch is the target; a tap toggles it.
- On/off settings that aren't power, such as a media player's Shuffle or a fan's Oscillate, use the same switch (project owner, 7 December 2026).

## v3 host-drawn drawer, 16 December 2026

**Status** · Accepted by the project owner on 16 December 2026 (Milestone 8 plan, doc 31 §4 "Control drawer": port the v2 More drawer to v3, host-drawn). Work: [HAK-290](https://linear.app/haku-displays/issue/HAK-290).

- A v3 package declares `drawer: { title?, sections: [{ label?, when?, rows }] }` with the same six row kinds and budgets as v2 (4 sections, 8 rows with a pair counting 2, labels of at most 24 characters). Rows bind v3 refs, name their action argument with `arg` and may request a `policy`, as v3 controls do. `when` is a v3 predicate list.
- Each row is checked and drawn as the v3 control of the same name: a toggle row as a `toggle`, a stepper row as a numeric `stepper`, a level row as a `range` and a choice as a list `stepper` over its `options`. A toggles row's action takes its item arguments plus the one boolean it switches. The host offers drawer rows as the widget's controls in every layout, so a command from the drawer passes the same server check as one from the tile.
- The v3 `more` node is the button and nothing else: `{ type: 'more' }`, no label or children. It is named "More settings for {title}" and hides when no row is visible. A layout has at most one, and a package with one must declare a drawer. Holding a tile still for 500 ms opens the drawer from any layout, cancelling the gesture of the control under the finger; a stepper's − and + never open it.
- The drawer's title is its own `title`, else the name of the device bound to the widget's first input, else the package title; the package title shows under it when they differ.
- v3 has no `optionIcons` setting yet, so a choice's icons come from its fixed `icons`. Owner-picked option icons wait for a v3 icon setting.
