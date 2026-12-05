# More drawer (HAK-143)

Design, 5 December 2026. Agreed with the project owner in conversation. The look was settled in Haku DS (Sketch), page "More drawer · exploration", rows "A refined" and "Placement".

## Intent

Some widget settings don't fit on the tile, such as Climate's mode, fan and swing. The More drawer gives them a place: a panel the system draws over the dimmed page, opened from a More button on the tile or by a long-press.

The project owner wants the drawer **system-designed**, so future developers (and extension authors) don't have to design one. A widget says *what* goes in the drawer: rows, as data. The system owns layout, look, motion and placement. This changes [ADR-032](../../decisions/ADR-032-surface-controls-and-widget-finish.md#more-drawer-next-slice), which planned a widget-authored `detail` layout drawn beside the tile.

## Goals

1. **A `drawer` declaration** in the widget format: sections of typed rows (`choice`, `pair`, `stepper`, `toggle`). Each row is bound to an input and action just as on-tile controls are.
2. **A `more` node** that the widget places in its own layout and that opens the drawer. The widget chooses where it goes.
3. **Long-press** opens the drawer from anywhere on the tile. On a slider, holding still for about 500 ms opens it, and moving starts the drag.
4. **The drawer itself**, drawn by the Display Runtime on a Base UI Dialog: centred, dims the page, a list page for long choices, and changes sent the moment they're made.
5. **Climate as the acceptance example:** a More button in the name row, with mode, fan and swing in the drawer.
6. **Haku DS** has the drawer in all four themes (Solid and Glass, each light and dark) before visual baselines are taken. Claude draws them in Sketch alongside the build; token values come from Sketch. Code can start before they're done. *(Settled in review.)*

## Non-goals

- **Anchored placement** (beside the tile). It's parked until displays get large enough that a centred drawer reads as disconnected from its tile.
- **Media's `more-horizontal` glyph.** It stays a plain glyph until Media has something to put in a drawer.
- Opening the drawer in Studio's editor canvas. Studio's settings panel is where the Owner configures the widget, and the drawer is for the person at the display.
- Free-form drawer content: text, images, charts or nested layouts.
- Anything the Owner configures about the drawer itself in Studio.

## Anti-goals

- Done, Cancel or Apply buttons. Every change is sent as it's made, as on the tile.
- A drawer that looks different from widget to widget. Two widgets with the same rows draw the same drawer.
- A More button that opens an empty drawer.
- coss components or theme CSS in the drawer. [AGENTS.md](../../../AGENTS.md) keeps coss out of the Display Runtime and shared renderer.

## Constraints

- The modal mechanics come from **Base UI Dialog** (`@base-ui/react`, already a Display dependency at 1.9.0): focus trap, Escape, outside press, scroll lock, `aria-modal`. The content is our own design.
- The display renderer loads no new libraries beyond that.
- A widget-format change needs an ADR and `docs/sdk/presentation.md` updates in the same PR (repo CLAUDE.md). `formatVersion` stays `2`; there are no deployed installs.
- Built-in widgets are seeded by migrations made with `node packages/sdk/builtins/seed-sql.ts`. The next free migration is **0070**.
- Commands go through the existing path: the Display Runtime's command deadline (8 s), the optimistic overlay and status marks (`widget.tsx`, `feedback`).
- Targets are at least 44 px, rows at least 44 px apart centre to centre (the target rule in `docs/design/display-runtime.md`).
- Reduced motion: no content animation (as elsewhere in the runtime).

## Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| **Rows as data, system draws** | The widget can only use the row kinds the system offers. Every drawer looks the same and costs one renderer to maintain. Extension authors write a list instead of a layout. | **Chosen** |
| Widget-authored `detail` layout (ADR-032's plan) | Fully flexible, but every widget designs its own drawer. That means its own budget, layout bugs and theme gaps, and the look drifts. | Rejected: works against "system-designed" |
| coss Dialog for the shell | Less to build, but coss isn't allowed in the Display Runtime. | Rejected: Base UI directly |

For choices with many options, four ideas were drawn in Sketch:

- **A:** the list slides in.
- **B:** a grid of keycaps.
- **C:** the row expands in place.
- **D:** a dropdown over the drawer.

**A was chosen.** It handles any length, stays in the drawer's frame, and reads well at arm's length. B runs out of room past about 9 options, C past about 6, and D can be clipped at the edge of the screen.

For placement, the owner compared **anchored** (beside the tile, with the side and edge depending on the tile's position) and **centred** on a real 800×480 page. **Centred was chosen:** one layout to build and test, the most height for long lists, and Base UI's default. Anchored is parked (see Non-goals).

## Decisions

### Widget format

A widget package gains an optional top-level `drawer`, shared by all its layouts:

```ts
drawer?: {
  title?: V2Expression                        // default: the bound resource's name, else the widget title
  sections: { label?: string; rows: DrawerRow[]; when?: V2Expression }[]
}

type DrawerRow = { when?: V2Expression } & (
  | { kind: 'choice'; label: string; input; action; value; options; where?; labels?; icons?; iconSetting? }
  | { kind: 'pair'; rows: [Choice, Choice] }   // two choices side by side, e.g. Swing up/down + left/right
  | { kind: 'stepper'; label: string; input; action; value; min; max; step; unit?; limits? }
  | { kind: 'toggle'; label: string; input; action; value }
)
```

- A `pair` with one half hidden draws the remaining half as a full-width `choice` under its own label (track or select row by option count). This is a general rule, not something Climate builds with `when`. *(Settled in review.)*
- `choice` takes the same option fields and the same validator rules as the `segmented` node (enum check against the action, `where`, `labels`, `icons`, `iconSetting`). It drops `limit`, `arrangement` and `show`, because the system decides how it's drawn.
- `stepper` and `toggle` follow the existing `stepper` and `toggle` control rules.
- **A row is hidden when** its `when` is false, or (for `choice`) when it has no options. The capability already says an empty list hides that control.
- A **section is hidden** when it has no visible rows.

### The `more` node

- **Node:** `{ type: 'more' }`. It draws as a glyph button (`more-horizontal`, secondary colour) with the glyph-button target rule: visible 24 px, 44 px target overflowing. Its accessible name is "More settings for <title>".
- **Validation:** a layout holding a `more` node must belong to a widget with a `drawer`, and a layout has at most one `more` node. A `more` node may not sit inside a control's content. *(Settled in review.)*
- **No visible rows:** the More button is hidden, takes no space, and long-press does nothing.

### Long-press

- **Anywhere on the tile:** holding for 500 ms opens the drawer. That includes buttons, toggles and segmented controls (but not a stepper's − / +, below), and a long-press cancels the control's tap.
- **On a slider:** holding still for 500 ms opens the drawer; moving first starts the drag.
- **On a stepper's − / +:** hold-to-repeat wins (400 ms, then every 120 ms, as today); those keycaps never open the drawer. *(Owner's decision.)*
- **Widgets without a drawer** don't use long-press.
- **Every layout** of a widget with a drawer takes long-press, including layouts with no `more` node (such as a 2×1). *(Settled in review.)*

### Drawer shell

- **Size and position:**
  - Fixed width **462 px** at zoom 1 (800×480: x 169).
  - Centred both ways.
  - Height fits the content, capped at the screen height minus 40 px top and bottom (400 px at 480).
  - Width scales with page zoom and is capped at the screen width minus 2 × 15 px.
- **Dim:** black at 65%. The page behind doesn't swipe or scroll.
- **Header:** title on the left, ✕ keycap on the right, a hairline divider below. There are no footer buttons.
- **Closing:** ✕, tapping the dim, Escape, or the page or widget going away.
- **Order:** sections run top to bottom, each with an optional small caps label. Rows have 44 px targets.

### Row looks

These are the SPEC-01 treatments, as drawn in Sketch "A refined · 1":

- **`choice`, up to 5 options:** a recessed segmented track with a raised thumb and LED labels below.
- **`choice`, 6 or more options, and each half of a `pair`:** a raised select row with a caption (the row label), the current value, and a recessed **chevron-right** keycap. It reads "next page", not "dropdown". Tapping it opens the list page.
- **`stepper`:** label, value, and − / + keycaps.
- **`toggle`:** label and a lit switch.

### List page (option A)

- **Transition:** the content slides left in about 250 ms. The header's ✕ and divider stay put, and the title swaps.
- **Header:**
  - a back keycap with chevron-left;
  - a two-line title: eyebrow `<DRAWER TITLE> · <SECTION LABEL>` in small caps, then the row's label (for example "LIVING ROOM · SWING" / "Up/down").
- **Options:** 44 px rows in a recessed well. The current option is a raised thumb with a cyan LED (`#54d8f4` in Solid dark; the other themes take their LED token).
- **Choosing:** sends the value at once, lights it, and slides back on its own about 250 ms later. Back returns without changing anything.
- **Long lists:**
  - The list scrolls inside the well.
  - It opens scrolled so the current option is in view, clamped to the end.
  - An edge fade shows on any side with more content, and a thin scroll bar shows while there's overflow.
- **One-row drawer:** a drawer whose only visible row is a `choice` with 6 or more options opens straight on the list. It has no back keycap; the title is the drawer title and the eyebrow is the section label. Choosing keeps the drawer open.
- **Reduced motion:** no slide. Pages swap at once.

### Sending

- **A change is sent at once,** through the same command path as tile controls.
- **While in flight:** the new value shows straight away (segment lit, LED on, value updated) using the existing optimistic overlay.
- **Not confirmed within the deadline:** the value reverts and the existing status mark shows on that row.
- **Feedback is tracked per action,** not per widget, so two quick changes (fan, then swing) each keep their own optimistic value and mark; the tile's state line shows the latest. Today `widget.tsx` keeps one `feedback` per widget. *(Settled in review.)*
- **Device unavailable:** every row is disabled, as on the tile.

### Climate

- **Release and seed:** Climate goes to the next minor release, seeded in migration 0070.
- **More button:** replaces the placeholder gear on 4×2 and 4×4, in the same spot, drawn as the `more` node's `…` glyph. 2×2 and 2×1 have no button and open the drawer by long-press. *(Owner's decision.)*
- **Drawer sections:**
  - **Mode:** a `choice` over every mode the unit reports (`modes`) except `off`, not just the Owner's tile chips, so the drawer reaches modes the tile doesn't show. Labels and icons come from the Climate `modes` list setting's fixed choices ("Fan", "Heat/Cool"), because `climate.control.v1` reports no option icons or labels (only `control.mode.v1` does, per ADR-036). Power stays the power chip. *(Owner's decision.)*
  - **Fan:** a `choice` over `fanModes`.
  - **Swing:** a `pair` of `swingModes` (Up/down) and `swingHorizontalModes` (Left/right). When only one of the two is offered, the pair rule above draws it full width.
- **Actions:** the widget's actions grow to include `setSwing` and `setSwingHorizontal`.

### Docs

- **New ADR-039, "More drawer: system-drawn rows":**
  - records rows as data, the centred placement and long-press;
  - supersedes ADR-032's "More drawer (next slice)" section and the `detail` row in its table (both get a pointer).
- **`docs/sdk/presentation.md`:** the `drawer` declaration and the `more` node.
- **`docs/design/display-runtime.md`:** the drawer shell, the list page, the dim and motion.

## Left to the builder

- Where the drawer component lives (`packages/renderer-react` so fixtures and Studio previews can render it, or `apps/display`). Note that Base UI isn't yet a renderer dependency.
- SDK helper names (for example `Drawer`, `Choice`, `Pair`, `More`) and how they read in `climate.ts`.
- Exact limits, provided they're enforced and documented: sections, rows per drawer, and label lengths. Suggested: 4 sections, 8 rows, labels 24 characters.
- How long-press shares pointer handling with `useRangeGesture` and with page swipes.
- Fixture routes and visual test names. A `/display/fixture?drawer` showing every row kind, the list page, the long list and the one-row drawer in all four themes is the expected shape.
- Token names for the drawer surface, well, thumb and LED in each theme.
