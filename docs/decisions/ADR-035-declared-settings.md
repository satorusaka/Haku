# ADR-035 · Declared widget settings

**Status** · Accepted by the project owner on 5 December 2026 (proposed 3 December with the declared settings and Climate design). Amends [ADR-031](ADR-031-widget-sdk-and-style-system.md) (the `settingDefaults` field) and [ADR-033](ADR-033-generic-controls-and-basic-widgets.md) (the rule for icon settings). Amended on 6 December 2026, accepted by the project owner: Studio draws a list as Shown and Hidden cards, and list and option-icon settings collapse. For widget format 3, wire references are amended by [ADR-042](ADR-042-widget-sdk-v3.md).

## Context

A version 2 widget package listed `settingDefaults`: a name and a default value. Nothing said what a setting was. Studio guessed the control from the default's type or from how a node used the setting (hard-coded `hourCycles`, `bodies` and `iconSettings` sets in the inspector), the server checked a saved value only by comparing its `typeof` with the default's, and a widget could not offer choices, a range or an ordered list. Climate needs a mode row that the Owner chooses and orders, and other widgets and extensions will want the same.

## Decision

A package declares `settings`, a record of up to 32 typed declarations keyed by setting name. It replaces `settingDefaults` outright; no reader keeps the old field. `formatVersion` stays `2`, because no installs are deployed. The schema is `v2SettingDeclaration` in `packages/contracts/src/v2-settings.ts`.

Every declaration has a `kind`, a `label` of up to 64 characters and a `default`:

| Kind | Other fields | Value |
| --- | --- | --- |
| `text` | `maxLength` (up to 512), `multiline`, `nullable` | string, or null when nullable |
| `number` | `min`, `max`, `step`, `nullable` | finite number, or null when nullable |
| `toggle` | none | boolean |
| `choice` | `choices`, `nullable` | one choice's value |
| `icon` | none | a Material Symbols name ([ADR-037](ADR-037-split-icon-system.md)) |
| `hourCycle` | none | `h23` or `h12` |
| `list` | `of: { choices }`, `max` (1 to 16), `min`, `offeredBy` | ordered, distinct strings |

**Choices** come from one of two places:

- **Fixed:** `[{ value, label, icon? }]`, 1 to 24 entries with unique values of up to 64 characters. Icons are Material Symbols names.
- **From an input:** `{ from: { input, field } }`. The field must belong to a declared input and its capability must report it as an array of strings, such as Climate's `modes`. The value is one of the strings the device reports and the string is its own label. The set can change under a saved value, so the server checks only its shape.

**Lists.** A fixed list defaults to a list of its values. A list from an input may default to `null`, meaning follow the device: the device's options in its own order, up to `max`. This is a statement about the setting's value, not an implicit read: a layout that wants that behaviour says so with `default(setting.x, input.field)`. A fixed list may carry `offeredBy: { input, field }`, naming an array-of-strings field of a declared input. Studio uses it to mark choices the unit does not report, such as a mode Climate's unit lacks. `offeredBy` is not allowed on a list whose choices already come from an input.

**Validation.** `v2SettingValueIssue(declaration, value)` is the single check for a value, and the declaration check applies it to the default. The server's `revision-bindings.ts` applies it to every saved widget setting. A setting that is undeclared or does not fit is rejected as `INVALID_WIDGET_SETTING`. The package validator checks each `from` and `offeredBy` source against the declared input's capability, and requires an `{ setting }` icon reference to name a declared `icon` setting. That replaces ADR-033's rule that the setting be a string with an icon-name default.

**Values in transit.** A publication's or display's setting value may be a list of up to 16 strings of up to 64 characters, alongside the scalars. The screen saver settings accept lists too.

**Renderer.** Setting values are the declared defaults overridden by the instance's values (`v2SettingDefaults`). A rendered `{ bind: 'setting.x' }` can now be a list. Rendering a list is for layouts to do, which PR 2 adds.

**SDK.** `defineWidget({ settings })` takes helpers: `text`, `number`, `toggle`, `choice`, `icon`, `hourCycle` and `list`, plus `fromInput(input, field)` for choices from an input. All 15 built-in widgets declare their settings with them, keep their defaults, and are re-seeded with a patch release each. The examples under `examples/` moved to the new JSON form.

**Studio.** The inspector draws each setting from its declaration and no longer guesses:

- `text` is an input, or a textarea when `multiline`. `number` is a number field with its range.
- `toggle` is a checkbox. `choice` is a select, or a segmented control for two or three choices.
- `icon` is the icon picker. `hourCycle` is the 24 or 12-hour segmented control.
- `list` is drawn as two cards (amended 6 December 2026). **Shown** holds the chosen items in order, headed by a "n of max" count. Each has a drag handle on the left, ordered with dnd-kit by pointer or with the up and down arrow keys on the focused handle, and a Hide action on the right. **Hidden**, headed by its count, holds the rest in the choices' order, with choices the unit does not offer settled at the bottom, each with a handle and a Show action. Items can be dragged between the cards. Once `max` items are shown, Show is disabled and a drop into Shown is refused; at `min`, Hide is disabled.
- Choices that `offeredBy` reports the unit lacks show a "Not offered by this unit" mark in place of the action, have no handle, and cannot be shown. A saved item that a from-input list no longer offers shows "No longer offered" with a remove action. A `null` list shows the device's options ticked, with "Following the device", and the first edit saves an explicit list. With no resource bound, a from-input list asks to choose a resource first.
- `list` and `optionIcons` settings sit in collapsible sections whose header carries a short summary ("n of max"; "k of n set" or "Defaults"). Lists start open and option icons start closed; Studio remembers each section's state for the session only.
- Changing or clearing the resource bound to an input returns the `list` and `optionIcons` settings whose choices come from that input to their defaults, so a from-input list follows the new device again and picks keyed by the old device's options are dropped (amended 6 December 2026). Fixed lists, including ones checked with `offeredBy`, keep their value.

**Migration 0056** follows migration 0035's precedent. It inserts each built-in's patch release in the new form, repoints published displays at it, and deletes the old built-in versions. A guard refuses to run, telling the operator to reset, when the database holds a non-built-in widget version whose artifact still has `settingDefaults`. Nothing is deployed and development databases may be reset (project owner, 29 November 2026). The rehearsal reinstalls its extensions from `examples/`. `node packages/sdk/builtins/seed-sql.ts --declared-settings` generates the seed, and `packages/sdk/test/builtins-migration.test.mjs` checks it.

## Alternatives

- **Keep `settingDefaults` and add `settings` beside it.** Two ways to declare a setting, and Studio would still guess for the old one. Rejected.
- **A Climate-only mode picker.** It would be built again for Mode and for extensions. Rejected for the reason the work exists.
- **Infer the control from the default's type.** This is what Studio did, and it cannot express choices, ranges or order.
- **Convert stored old-form packages.** Nothing is deployed, so a reset guard is cheaper than a converter nobody would run.

## Consequences

- A widget's settings are data that Studio, the server and the renderer all read from one declaration.
- Imported or extension widgets in the old form are rejected, and a database that holds them must be reset before migration 0056.
- Built-in widgets move to a new patch release each. Climate's and Mode's next feature releases (1.2.0 and 1.1.0) come with later work.
- A list setting is stored and edited now, but no layout draws one yet. Expression-driven repeats and the item label and icon arrive in the display additions that follow.
- A fixed list's `offeredBy` is an addition to the design: without it the inspector could not know which fixed choices a unit supports.

## Amendment, 4 December 2026: icons picked per option

[HAK-151](https://linear.app/haku-displays/issue/HAK-151) adds an eighth kind, `optionIcons`: `{ kind: "optionIcons", label, of: { choices: { from: { input, field } } }, default }`. Its value maps an option the input reports to a Haku icon name: up to 16 options, each 1 to 64 characters. It exists because Mode's options come from a Home Assistant `select` or `input_select`, whose options are free text, so no icon map in a package can match them; Climate's `hvac_modes` are a closed set and need no setting. Only choices from an input are allowed: fixed choices already carry icons.

- **Values in transit.** A publication's or display's setting value may now also be a map of up to 16 keys (1 to 64 characters) to strings of up to 64 characters. `v2SettingValueIssue` checks that each value is a Haku icon name, as for the `icon` kind.
- **Layouts** read it only through a segmented control's `iconSetting` (ADR-032, 4 December amendment); `{ bind: "setting.x" }` to it is rejected, so no expression has to handle a map.
- **Studio** draws one icon picker per option the bound device reports, labelled by the option. An option with no pick shows the layout's own icon for it, dimmed, as the default ("Default", with the icon's name as the field's description), or "No icon". Clearing a pick returns to the default. A save keeps only picks for options the device reports now, so picks for options it dropped do not pile up toward the limit. Unbound, it asks for a resource first.
- **SDK.** `optionIcons(label, fromInput(input, field))`. Mode 1.3.0 declares `icons: optionIcons("Icons", fromInput("control", "modes"))`, seeded by migration 0061.


## Amendment, 11 December 2026: removable background

**Status** · Proposed on 11 December 2026 and accepted by the project owner on 12 December 2026.

Adds a kind, `background`: `{ kind: "background", label, default }`, where `default` and the value are booleans. Declaring it lets an Owner remove the tile's background ([ADR-032 amendment, bare tiles](ADR-032-surface-controls-and-widget-finish.md#amendment-11-december-2026-bare-tiles)); `v2ShowsBackground(manifest, settings)` says whether the tile draws its surface. It is a kind of its own, not a `toggle` read by an expression, so the system owns where the switch goes and what it does, and no author can tie a tile's surface to live data.

- **Rules.** At most one per package, and only on a read-only face: the validator rejects it beside `container.lit`, `attention`, `litTint`, a non-system container or layout background, a surface control, or a drawer.
- **Values.** Stored with the instance's other settings, so publications, the server's publish check and older revisions need no change. A layout may read it as `setting.<name>` (a boolean), though none needs to.
- **Studio** draws it as a Switch, label on the left, directly under Size rather than among Settings, because it describes the tile as Size does.
- **SDK.** `background(label, default)`. Clock 3.2.0 and Date 3.2.0 declare `background: background("Background", true)`, seeded by migration 0086.
