# Declared widget settings, list settings, Climate 1.2.0 and Mode 1.1.0

Design, 3 December 2026. Agreed with the project owner in conversation; ships as three stacked PRs from `main`.

## Intent

The project owner wants Climate to match the updated Haku DS boards, with a mode row the Owner can choose and order, and wants that choice built on groundwork that other widgets and extensions can use later, not a Climate-only trick. Today a widget's settings are just default values: nothing says what a setting is, Studio guesses its control from the default's type or from how a node uses it, and there is no way to offer choices, ranges or a list.

## Goals

1. **Declared settings.** Every widget setting declares its kind, label and default. This replaces `settingDefaults` outright.
2. **List settings.** A list of choices, ordered by the Owner, with a maximum length. Choices are either fixed in the widget (with a label and icon each) or come from a list the bound device reports.
3. **Display additions** that let a widget draw from a list setting: a list-contains check, the current repeat item's declared label or icon, and a stepper that steps through a list.
4. **Climate 1.2.0:** a new 4×4, an updated 4×2, a placeholder settings gear, and a mode row of up to four Owner-chosen modes.
5. **Mode 1.1.0:** the Owner orders the options and can untick some, up to five.

## Non-goals

- The Climate detail pane (the gear's destination). The gear is a placeholder.
- Changing the existing Stepper widget or the default stepper look.
- Swing controls or presets on Climate. The list stepper makes them possible later.
- Updating the Haku DS Sketch board (it still draws Auto as "A").

## Anti-goals

- Two ways to declare a setting. `settingDefaults` is removed, not kept beside.
- An Off mode chip. Power belongs to the power chip.
- A mode chip for a mode the unit doesn't offer, or a chip that looks tappable but does nothing (the gear excepted, by decision, until the detail pane lands).

## Constraints

- There are no deployed Haku installs, so the widget format can break cleanly. `formatVersion` stays `2`.
- Built-in widgets are seeded by SQL migrations generated with `node packages/sdk/builtins/seed-sql.ts`, and `packages/sdk/test/builtins-migration.test.mjs` fails if a changed built-in isn't seeded in a new migration with a new release. The next migration number is 0056.
- Example extensions under `examples/` ship published widget JSON (`*.widget.json`) next to a `haku-extension.json` manifest. They move to the new form. If a manifest carries artifact digests, recompute them; the Studio rehearsal's curated catalog and `apps/studio-web/visual/extensions.visual.ts` read these files.
- Settings travel in publications and display settings as scalars today (`packages/contracts/src/v1-publication.ts` and `v1-display-settings.ts`, `setting` union). Those schemas must accept a list of strings.
- The display renderer must keep loading no extra libraries. Studio may use dnd-kit, which it already depends on.
- Keep code and docs together when a contract changes (repo CLAUDE.md). The format change gets ADR-035, and `docs/sdk/presentation.md` is updated in the same PR.

## Approaches considered

1. **Three stacked PRs, groundwork first. Chosen.** (1) declared settings; (2) display additions; (3) Climate and Mode. Each is reviewable on its own terms and the groundwork lands proven by real use in the third.
2. **One PR through Climate.** You see the finished tile soonest, but it is one large review mixing a format change with a widget redesign.
3. **Climate first on today's settings.** Dropped: it builds the mode picker twice and goes against the reason for the work.

Within the chosen approach, declared settings **replace** `settingDefaults` (the owner's decision) rather than sitting beside them.

## Design

### PR 1 · Declared settings (ADR-035)

**Package format.** `settingDefaults` becomes `settings`: a record of up to 32 declarations, keyed as today. Each declaration has a `kind`, a `label` (up to 64 characters) and a `default`. `label` the setting key keeps its meaning as the widget's name.

| Kind | Fields | Value |
| --- | --- | --- |
| `text` | `default`, optional `maxLength` (≤ 512), optional `multiline` | string |
| `number` | `default`, optional `min`, `max`, `step` | number |
| `toggle` | `default` | boolean |
| `choice` | `choices`, `default` | one choice's value |
| `icon` | `default` (a Haku icon name) | a Haku icon name |
| `hourCycle` | `default` (`h23` or `h12`) | `h23` or `h12` |
| `list` | `of`, `max` (1–16), `default`, optional `min` | an ordered list of distinct values |

**Choices** are one of:

- **fixed:** `choices: [{ value, label, icon? }]`, 1 to 24 entries, values unique strings up to 64 characters, icons from the Haku icon set; or
- **from an input:** `choices: { from: { input: 'control', field: 'modes' } }`, naming a declared input and a field whose capability schema is an array of strings. The value is one of the strings the device reports; there are no declared labels or icons, and the item's own text is its label.

A `list` has `of: { choices }` with either source. A list from an input may default to `null`, meaning "follow the device": the device's options in its order, up to `max`. A fixed list defaults to a list of its values. `nullable` is allowed on `text`, `number` and `choice`, as today's defaults allow `null`.

The validator checks declarations (defaults fit their kind, choice values unique, `max` respected, `from` names a declared input and an array-of-strings field, icon defaults are Haku names) and every `setting.<name>` bind as today. The ADR-033 rule moves: an `{ setting }` icon reference needs a declared `icon` setting.

**Values in publications and display settings.** The `setting` union adds a list of up to 16 strings (each up to 64 characters). The server's `revision-bindings.ts` check validates each saved value against its declaration (kind, choices for fixed choices, `max`, distinct items) instead of comparing `typeof` with the default. Values for choices from an input are checked for shape only, because the device's list can change.

**Stored packages.** Follow migration 0035's precedent (ADR-031 cutover). The PR 1 migration inserts the re-seeded built-in versions, repoints `display_revision_widgets` at them, and deletes the old built-in versions whose artifact still has `settingDefaults`. It refuses to run, with a message to reset, when the database holds imported or extension widget versions in the old form (`artifact ? 'settingDefaults'`). Nothing is deployed and dev databases may be reset (owner, 29 November), and the rehearsal reinstalls its extensions from `examples/`. No reader keeps `settingDefaults` alive.

**SDK.** `defineWidget({ settings })` takes helpers: `text()`, `number()`, `toggle()`, `choice()`, `icon()`, `hourCycle()`, `list()`, plus `fromInput(input, field)`. `setting(name)` is unchanged. All 15 built-ins move to the helpers with the same defaults and are re-seeded in migration 0056 with a patch release each (Climate 1.1.1, Mode 1.0.1 and so on), leaving 1.2.0 and 1.1.0 for PR 3. The examples move to the new JSON form.

**Studio.** The inspector draws each setting from its declaration and drops the guessing (the `hourCycles`, `bodies` and `iconSettings` sets in `widget-inspector.tsx`):

- `text` → input, or textarea when `multiline`; `number` → number field with range; `toggle` → checkbox; `choice` → select (segmented control when 2–3 choices); `icon` → the existing icon picker; `hourCycle` → the existing 24/12-hour segmented control.
- `list` → an ordered checklist: ticked items first in their order, each with a drag handle (dnd-kit) and keyboard reordering (move up and down actions on the handle); unticked items below, greyed out once `max` are ticked; a "n of max" count.
  - Fixed choices show each choice's icon and label. If the bound resource's live report has a field listing what the unit offers (Climate's `modes`), choices it doesn't offer are shown as "Not offered by this unit" and can't be ticked. How a fixed list names that field is an open choice for the builder (see below).
  - Choices from an input read the bound resource's current report through `api.spaceResourceValues` (the editor's live-preview data). Unbound: "Choose a resource first." A saved item the device no longer reports shows as "No longer offered" with a remove action. A setting still at `null` shows the device's options ticked in device order with a "Following the device" note, and editing it saves an explicit list.
- `bindResource` keeps suggesting `label` and an `icon` setting's value from the resource.

### PR 2 · Display additions

- **List contains.** A new expression `{ op: 'includes', list, value }`, true when `list` evaluates to an array containing `value`.
- **Repeat filter.** `repeat` (and `gridRepeat`) take an optional `where` expression evaluated per item; items where it is false are skipped before `limit` applies. Climate uses `includes(climate.modes, item)`.
- **Repeat items from an expression.** `repeat.items` (and `gridRepeat.items`) accept an expression that evaluates to a list, not only `{ bind }`. This keeps "follow the device" explicit in the layout: Mode writes `items: default(setting.options, control.modes)`. The validator resolves the item type when every branch is a list of the same element type. There is no implicit rule that a `null` list setting reads its `from` field.
- **Capitalised text.** `format` gains a style that capitalises the first letter, for device strings such as `fanMode` ("quiet" → "Quiet").
- **Item label and icon.** Inside a repeat over a list setting with fixed choices, `{ bind: 'item.label' }` and an icon reference `{ item: 'icon' }` resolve to the current item's declared label and icon. Over choices from an input, `item.label` is the item itself and `{ item: 'icon' }` is not allowed. The validator knows the repeat's item comes from a list setting and rejects other uses.
- **Button commands with the item.** Already possible (`args: { mode: { bind: 'item' } }`); covered by a test.
- **List stepper.** A stepper takes `options: { bind }`, a list of strings, in place of `min`/`max`/`step`. Up and down move to the previous and next option (no wrap), and the value shows the current option. It sends its action with the option as the argument. Its arrows are chevrons. `value` binds the current option.
- **Climate stepper look.** A stepper takes `presentation: 'split'`: the value centred on the tile's horizontal divider, which breaks around it, with the controls at the tile's edge (+ above −, or chevron up above chevron down), and a caption over the value. The default look is unchanged, so the Stepper widget and every other use look the same.
- **Nested regions.** Today only children of the root horizontal stack may be surface-control regions (ADR-032, HAK-144). Allow one more level: the children of a horizontal stack that is itself a direct child of a vertical root may be regions too, so each bottom quadrant of the Climate 4×4 owns its touches. A region owns its whole box: for a vertical stepper, a tap in its upper part steps up and in its lower part steps down, as the 4×2 target does today. Amend ADR-032 (and the validator message) in this PR.
- **Icon names.** `climate-auto` (Phosphor `thermometer-simple`) and `heat-cool` (`arrows-down-up`) join `v2IconNames` and `icon-sources.ts`; regenerate with `npm run icons --workspace @haku/renderer-react`.

### PR 3 · Climate 1.2.0 and Mode 1.1.0

**Climate settings.** `label` (text), and `modes`: a list of fixed choices, max 4, default `['auto', 'heat', 'fan_only', 'cool']`:

| Value | Label | Icon |
| --- | --- | --- |
| `auto` | Auto | `climate-auto` |
| `heat` | Heat | `fire` |
| `cool` | Cool | `snow` |
| `heat_cool` | Heat/Cool | `heat-cool` |
| `dry` | Dry | `droplet` |
| `fan_only` | Fan | `fan` |

`off` is never a choice. Studio greys out modes the bound unit doesn't list in `modes`.

**Layouts** (Haku DS, Widget catalog v2, "Catalog · Climate"):

- **4×4 (new).** Top half: the power chip (glyph outline on the lit chip, ADR-034), the name and state line ("Cooling"), and the gear at the top right. Middle: "Current" over the room temperature, a short vertical divider, then the mode row. Bottom half, split by a vertical divider: the fan-mode list stepper on the left (caption "Fan mode", chevrons, value is `fanMode` capitalised for display) and the target stepper on the right (caption "Target", + and −), both in the split look. Each quadrant is a region that owns its whole box (upper part up or +, lower part down or −), like the 4×2's target. The fan stepper only shows when the unit reports `fanModes` and the `setFanMode` action is available.
- **4×2 (updated).** As today (power chip, name and state on the left, target on the right), plus the gear beside the power chip, and the target stepper in the split look.
- **2×2 and 2×1.** Unchanged.

**Mode row.** A repeat over `setting.modes` with `where: includes(climate.modes, item)` and `limit: 4`. Each item is a round chip button sending `setMode` with `mode: item`, labelled for screen readers with the item's label. The chip for the current mode (`climate.mode == item` and the unit is on) sits on the dark disc from the board (`#18191c` on Solid Dark; derive the other themes from the chip-off token family) with its glyph outline. The others are bare glyphs. When the unit is off no chip is selected; tapping a chip sends `setMode`, which Home Assistant treats as turning the unit on in that mode.

**Gear.** An icon node (`settings`), not a button: not focusable, hidden from screen readers, no pressed state. It is replaced by a real control when the detail pane exists.

**Preview data.** Add `setMode` and `setFanMode` to the preview's actions, and give the preview `modes` that include the four defaults.

**Mode 1.1.0.** `label` and `options`: a list from `control.modes`, max 5, default `null` (follow the device). The 4×1 tile draws a repeat over `default(setting.options, control.modes)`, filtered by `includes(control.modes, item)`, limit 5, the current option lit as today. Labels stay as text.

**Migration 0057** seeds Climate 1.2.0 and Mode 1.1.0 (PR 1 uses 0056).

## Decided in conversation

- Declared settings replace `settingDefaults`; three stacked PRs.
- List settings can take choices from the bound device as well as fixed choices.
- Up to 4 Climate modes, never Off, chosen and ordered by the Owner.
- Mode: same reorder and untick, alongside Climate.
- The split stepper look applies to Climate only; the Stepper widget is unchanged.
- The gear is a placeholder until the detail pane exists.
- Auto uses an icon, not the letter "A".
- On the 4×4, each bottom quadrant owns its touches, like the 4×2's target (needs nested regions and an ADR-032 amendment).

## Calls made by Claude (correct if wrong)

- Mode's limit stays 5, matching today's 4×1 tile.
- Auto → `thermometer-simple`, Heat/Cool → `arrows-down-up`, Dry → `droplet`.
- A device-sourced list defaults to following the device until the Owner edits it.
- The format version stays 2.
- The fan stepper doesn't wrap at either end.
- Stored old-form packages are replaced as in migration 0035, with a reset required for imported or extension widgets.
- "Follow the device" is written in the layout as `default(setting.options, control.modes)`, so `repeat.items` takes an expression.
- PR 1's re-seed uses patch releases; a capitalise format style handles fan mode names.

## Left to the builder

- How a fixed-choice list names the live field Studio uses to grey out unsupported choices (for example an optional `offeredBy: { input, field }` on the list), as long as it is declared, not guessed.
- Exact pixel values for the split stepper and the mode row, taken from the Sketch board ("Catalog · Climate", group "Media 4×4" (misnamed, it is the Climate 4×4) and "Climate 4×2") and scaled with the cell pitch like the rest of the renderer.
- Test layout and names, fixture updates (`/display/fixture?templates`, `?home`), and visual baselines for the changed Studio inspector.
- ADR-035's wording, following the decision-log format.
