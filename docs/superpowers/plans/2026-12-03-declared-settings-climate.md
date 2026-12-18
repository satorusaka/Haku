# Declared Settings, Display Additions and Climate 1.2.0 Implementation Plan

**Status:** Implemented. Kept as a record; don't execute it again.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Widgets declare typed settings (including ordered lists), the display gains the pieces Climate's new design needs, and Climate 1.2.0 and Mode 1.1.0 ship on them.

**Architecture:** Three stacked PRs. PR 1 replaces `settingDefaults` with `settings` declarations across contracts, server, renderer, SDK, built-ins (migration 0056), examples and the Studio inspector. PR 2 adds display-only features (includes, repeat `where`/expression items, item label and icon, capitalise format, list stepper, split stepper look, nested regions, two icons). PR 3 rebuilds Climate and Mode on those and seeds them in migration 0057.

**Tech Stack:** TypeScript on Node 26 (run natively), zod, React, Tailwind, dnd-kit, Phosphor (`@phosphor-icons/core` for the renderer, `@phosphor-icons/react` for Studio), PostgreSQL migrations, `node --test`, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-declared-settings-climate-design.md`

## Global Constraints

- Branches: PR 1 `satorusaka/settings-a-declared` (from `origin/main`), PR 2 `satorusaka/settings-b-display` on PR 1, PR 3 `satorusaka/settings-c-climate` on PR 2. Build from `main` only; never reference other agents' PRs.
- Widget package `formatVersion` stays `2`.
- `settings`: ≤ 32 declarations; `label` ≤ 64 characters; `text.maxLength` ≤ 512; fixed choices 1–24 entries, values unique, ≤ 64 characters; `list.max` 1–16; list values distinct.
- Stored setting value: `string | number | boolean | null | string[]` (list ≤ 16 strings, each ≤ 64 characters).
- `nullable` only on `text`, `number`, `choice`. A list from an input may default to `null` ("follow the device"); a fixed list defaults to an array of its values.
- The split stepper look applies to Climate only; the Stepper widget and the default stepper look are unchanged.
- Climate modes never include `off`; at most 4 on the tile. Mode widget at most 5.
- Icons: `climate-auto` = Phosphor `thermometer-simple`, `heat-cool` = `arrows-down-up`. Chips stay Regular (outline) when lit (ADR-034).
- The gear is a non-focusable, `aria-hidden` icon node named `settings`.
- Migrations: PR 1 → `0056_declared_settings.sql`; PR 3 → `0057_climate_mode_lists.sql`. Patch releases in 0056 (Climate 1.1.1, Mode 1.0.1, each other built-in +0.0.1); Climate 1.2.0 and Mode 1.1.0 in 0057.
- Keep code and docs together: ADR-035 and `docs/sdk/presentation.md` in PR 1; the ADR-032 amendment and presentation docs in PR 2.
- Don't refresh visual baselines unless a test fails beyond tolerance (the owner said "not now" to a full refresh); new Climate 4×4 snapshots are new baselines, which is fine.
- Port 8443 and the `haku-fixes` worktree belong to another session; don't touch them. Previews use `.claude/launch.json` in `haku-working-dir` (display 5184, studio 5185 configs exist).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; PR bodies end with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

## Review Focus

1. **A saved list setting names a mode the unit no longer offers.** The tile must skip it (the `where` filter), and Studio must show "No longer offered" with a remove action, never a dead chip. Tests: Task 8 (Studio), Task 14 (renderer).
2. **A display settings payload for an old widget instance carries a value of the wrong kind** (a string for a `toggle`, a list longer than `max`, a duplicate item, a value outside fixed choices). The server must answer `INVALID_WIDGET_SETTING`, not store it. Test: Task 3.
3. **A list-from-input setting at `null` while the device reports more options than `max`** (Mode with 7 modes). The tile shows the first 5 in device order; Studio shows the first `max` ticked under "Following the device". Tests: Task 8, Task 15.
4. **A device with no `fanModes` or without `setFanMode`.** The 4×4 bottom-left quadrant must not render a stepper that does nothing; the target quadrant still owns its box. Test: Task 14.
5. **Migration 0056 against a database that holds extension packages in the old form.** It must raise with the reset message before changing anything. Test: Task 6.

---

## File Structure

**PR 1**
- Create `packages/contracts/src/v2-settings.ts`: the declaration schemas, `v2SettingDefaults`, `v2SettingValueIssue`, `v2ListChoices` helpers. Keeps v2-widgets.ts from growing further.
- Modify `packages/contracts/src/v2-widgets.ts`: `settingDefaults` → `settings` (line 269), validator checks for declarations and `{ setting }` icon refs.
- Modify `packages/contracts/src/v1-publication.ts:12`, `v1-display-settings.ts:13`: list in the `setting` union.
- Modify `apps/server/src/v1/modules/displays/revision-bindings.ts:91-95`.
- Modify `packages/renderer-react/src/v2/widget.tsx:335`, `primitives.tsx:56`, `fixture.tsx`.
- Modify `packages/sdk/src/index.ts` (WidgetSpec, defineWidget, helpers), all 15 files in `packages/sdk/builtins/`, `seed-sql.ts`.
- Create `apps/server/migrations/v1/0056_declared_settings.sql`.
- Modify examples' `*.widget.json` (5 files) and recompute digests where a manifest records them.
- Modify Studio: `features/editor/catalog.tsx:80`, `sample.ts:17`, `widget-inspector.tsx`; create `features/editor/settings/setting-field.tsx` (one control per kind) and `features/editor/settings/list-setting.tsx` (ordered checklist).
- Modify `apps/display/src/home-fixture.tsx`, `templates-fixture.tsx`, tests that build manifests (`settingDefaults` in tests listed by `grep -rln settingDefaults apps packages`).
- Create `docs/decisions/ADR-035-declared-settings.md`; modify `docs/sdk/presentation.md`, `docs/proposals/server-v1/openapi.json`.

**PR 2**
- Modify `packages/contracts/src/v2-widgets.ts` (expression `includes`, format style, repeat `where`/items, item refs, stepper `options`/`presentation`, region rule), `v2-icons.ts`.
- Modify `packages/renderer-react/src/v2/expressions.ts`, `widget.tsx`, `surface-control.tsx`, `icon-sources.ts`, regenerate `icons.generated.ts`.
- Create `packages/renderer-react/src/v2/split-stepper.tsx` (the Climate look, kept out of the default stepper).
- Modify `packages/sdk/src/index.ts` (`includes`, `Repeat` options, `Stepper` options).
- Modify `docs/decisions/ADR-032-*.md` (amendment), `docs/sdk/presentation.md`.

**PR 3**
- Modify `packages/sdk/builtins/climate.ts`, `templates.ts` (Climate section, line ~276), `mode.ts`.
- Create `apps/server/migrations/v1/0057_climate_mode_lists.sql`.
- Modify display/Studio fixtures and visual specs for Climate 4×4.

---

# PR 1 · Declared settings

### Task 1: Setting declaration schemas

**Files:**
- Create: `packages/contracts/src/v2-settings.ts`
- Modify: `packages/contracts/src/v2-widgets.ts:269` and the package's export index
- Test: `packages/contracts/test/widget-v2.test.mjs`

**Interfaces:**
- Produces:
  - `v2SettingDeclaration` (zod discriminated union on `kind`) and `type V2SettingDeclaration`.
  - `type V2Choices = V2FixedChoice[] | { from: { input: string; field: string } }`, `type V2FixedChoice = { value: string; label: string; icon?: V2IconName }`.
  - `list` declaration: `{ kind: 'list', label, of: { choices: V2Choices }, max: number, min?: number, default: string[] | null, offeredBy?: { input: string; field: string } }`. `offeredBy` is allowed only with fixed choices (it names the live field Studio uses to grey out choices; spec's open choice, decided here).
  - `type V2SettingValue = string | number | boolean | null | string[]`.
  - `v2SettingDefaults(settings: Record<string, V2SettingDeclaration>): Record<string, V2SettingValue>`.
  - `v2SettingValueIssue(declaration: V2SettingDeclaration, value: unknown): string | null` — null when valid; checks kind, `nullable`, `maxLength`, number range, fixed-choice membership, list distinctness, `max`/`min`, 64-character items. Values for choices from an input are checked for shape only.
  - Manifest field `settings: z.record(key, v2SettingDeclaration)` with ≤ 32 keys, replacing `settingDefaults`.

- [ ] **Step 1: Write the failing tests** in `widget-v2.test.mjs`:
  - `a widget declares typed settings`: a manifest with `settings: { label: { kind: 'text', label: 'Name', default: 'Climate' }, modes: { kind: 'list', label: 'Modes', of: { choices: [{ value: 'auto', label: 'Auto', icon: 'climate-auto' … }] }, max: 4, default: ['auto'] } }` parses. (Use an icon already in `v2IconNames`, e.g. `fire`, until PR 2 adds `climate-auto`.)
  - `settingDefaults is no longer accepted`: a manifest with `settingDefaults` fails with an unrecognized-key issue.
  - `declarations are checked`: each rejects — 33 settings; label of 65 characters; duplicate choice values; 25 fixed choices; `list.max` 17; list default longer than `max`; list default with a value outside fixed choices; `hourCycle` default `'h24'`; icon default not a Haku name; `nullable` on `toggle`; `from.input` not declared in `inputs`; `from.field` whose capability schema isn't an array of strings (e.g. `climate.control.v1` field `target`); `offeredBy` with `from` choices; fixed list default `null`.
  - `setting values are checked against declarations`: `v2SettingValueIssue` returns null for `['heat','cool']` on a fixed list max 4, and a message for `['heat','heat']`, five items, `'heat'` (not a list), `['steam']`, a 65-character text on `maxLength` 64, `7` on `number` max 5, `null` on a non-nullable text; returns null for any distinct string list ≤ max on a `from` list.
  - `v2SettingDefaults` maps declarations to their defaults.
  - `an icon reference to a setting needs a declared icon setting`: `{ setting: 'glyph' }` with `glyph` declared as `text` fails; as `icon` passes.

- [ ] **Step 2: Run to verify failure**

Run: `node --test packages/contracts/test/widget-v2.test.mjs`
Expected: FAIL (`settings` unrecognized / `v2SettingValueIssue` not exported).

- [ ] **Step 3: Implement `v2-settings.ts` and wire `settings` into the manifest schema.** Cross-field checks (input names, capability field types, icon refs) go in the existing manifest `superRefine`/validator next to `checkBind` (line ~428), using the capability registry the validator already uses for binds. Keep `setting.<name>` bind checking as today but key it on `settings`.

- [ ] **Step 4: Run to verify pass**

Run: `node --test packages/contracts/test/widget-v2.test.mjs`
Expected: PASS. Other contract tests that build manifests (`light-level`, `capabilities`) still fail; Task 2 fixes them.

- [ ] **Step 5: Commit** `feat(contracts): declare widget settings by kind (ADR-035)`

### Task 2: List values in publications and display settings; contract test fixtures

**Files:**
- Modify: `packages/contracts/src/v1-publication.ts:12`, `packages/contracts/src/v1-display-settings.ts:13`, `docs/proposals/server-v1/openapi.json` (the `settingDefaults` schema near line 8559 and the settings value schema)
- Modify: `packages/contracts/test/light-level.test.mjs`, `capabilities.test.mjs`, `packages/browser/test/extensions-v1.test.mjs` (move fixtures to `settings`)
- Test: `packages/contracts/test/v1-publication.test.mjs`

**Interfaces:**
- Consumes: `V2SettingValue` (Task 1).
- Produces: the `setting` union in both contracts accepts `z.array(z.string().max(64)).max(16)`.

- [ ] **Step 1: Failing test** `a publication carries a list setting`: a publication widget with `settings: { modes: ['heat', 'cool'] }` parses; 17 items and a 65-character item fail.
- [ ] **Step 2: Run** `node --test packages/contracts/test/` — Expected: FAIL on the new test.
- [ ] **Step 3: Implement** the union change in both files and the OpenAPI schema; convert contract and browser test fixtures from `settingDefaults: { label: 'X' }` to `settings: { label: { kind: 'text', label: 'Name', default: 'X' } }`.
- [ ] **Step 4: Run** `node --test packages/contracts/test/ packages/browser/test/` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(contracts): list values in publications and display settings`

### Task 3: Server validates saved settings against declarations

**Files:**
- Modify: `apps/server/src/v1/modules/displays/revision-bindings.ts:91-95`
- Modify: `apps/server/test/v1-extension-capabilities.test.mjs`, `v1-extension-actions.test.mjs`, `v1-local-identity.test.mjs` (fixtures to `settings`)
- Test: `apps/server/test/v1-display-settings.test.mjs`

**Interfaces:**
- Consumes: `v2SettingValueIssue` (Task 1).

- [ ] **Step 1: Failing test** `saved settings must fit their declaration`: publishing a built-in Mode/Climate-like test manifest with `modes` (fixed list, max 4) answers `INVALID_WIDGET_SETTING` at `/…/settings/modes` for `['heat','heat']`, five items, `['steam']`, and `'heat'`; accepts `['heat','cool']`; an undeclared key still fails; a `toggle` given `'yes'` fails.
- [ ] **Step 2: Run** `node --test apps/server/test/v1-display-settings.test.mjs` — Expected: FAIL (old `typeof` check lets duplicates through).
- [ ] **Step 3: Implement:** look up `manifest.settings[key]`; unknown key or `v2SettingValueIssue(...) !== null` → the existing `issue(...)` with the same code and message.
- [ ] **Step 4: Run** `node --test apps/server/test/` — Expected: PASS once Task 5's built-ins land; until then run the one file. (If the server tests import built-ins, do Task 5 before this step and note it.)
- [ ] **Step 5: Commit** `feat(server): check widget settings against their declarations`

### Task 4: Renderer reads defaults from declarations

**Files:**
- Modify: `packages/renderer-react/src/v2/widget.tsx:335`, `primitives.tsx:56`, `fixture.tsx`
- Modify: `apps/display/src/home-fixture.tsx`, `templates-fixture.tsx`, `apps/display/test/v1-view.test.mjs`
- Test: `packages/renderer-react/test/style-v2.test.mjs`

**Interfaces:**
- Consumes: `v2SettingDefaults` (Task 1).

- [ ] **Step 1: Failing test** `settings fall back to their declared defaults`: rendering a manifest whose `label` is declared with default `'Desk'` and an instance with no `label` shows "Desk"; an `icon` setting declared with default `'fan'` and no instance value draws the fan path.
- [ ] **Step 2: Run** `node --test packages/renderer-react/test/style-v2.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement:** scope `settings: { ...v2SettingDefaults(manifest.settings), ...widget.settings }`; same in primitives' icon fallback; move fixtures.
- [ ] **Step 4: Run** `node --test packages/renderer-react/test/ apps/display/test/` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(renderer): settings default from their declarations`

### Task 5: SDK helpers and the 15 built-ins

**Files:**
- Modify: `packages/sdk/src/index.ts` (WidgetSpec lines ~134/144, defineWidget line ~165)
- Modify: every file in `packages/sdk/builtins/` that passes `settings:` (button, calendar, climate, clock, controls, date, icon-switch, light, media, mode, readout, slider, stepper, switch, text, weather, templates if it carries settings)
- Test: `packages/sdk/test/sdk.test.mjs`

**Interfaces:**
- Produces (SDK exports):
  - `text(label: string, fallback: string | null, options?: { maxLength?: number; multiline?: boolean; nullable?: boolean })`
  - `number(label: string, fallback: number | null, options?: { min?: number; max?: number; step?: number; nullable?: boolean })`
  - `toggle(label: string, fallback: boolean)`
  - `choice(label: string, choices: V2Choices, fallback: string | null, options?: { nullable?: boolean })`
  - `icon(label: string, fallback: V2IconName)`
  - `hourCycle(label: string, fallback: 'h23' | 'h12')`
  - `list(label: string, of: V2Choices, options: { max: number; min?: number; default: string[] | null; offeredBy?: { input: string; field: string } })`
  - `fromInput(input: string, field: string): { from: { input; field } }`
  - `WidgetSpec.settings?: Record<string, V2SettingDeclaration>`; `preview.settings?: Record<string, V2SettingValue>`; `defineWidget` emits `settings: spec.settings ?? {}`.
  - Name the `icon` helper so it doesn't clash with an existing SDK export: if `icon` is taken, use `iconSetting` and record that in the docs.

- [ ] **Step 1: Failing tests** in `sdk.test.mjs`: `defineWidget turns setting helpers into declarations` (each helper → its exact declaration object); `every built-in declares its settings` (for each built-in, `Object.keys(pkg.settings)` equals the keys of its old defaults and `v2SettingDefaults(pkg.settings)` equals the old defaults — capture the old defaults in the test as a literal map from the current `main` built-ins before converting).
- [ ] **Step 2: Run** `node --test packages/sdk/test/sdk.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** the helpers and convert each built-in with the same defaults and labels as the Studio inspector shows today (`label` → `text('Name', …)`, hour cycle → `hourCycle('Clock', …)`, text bodies → `text(…, { multiline: true, maxLength: 512 })`, icon settings → icon helper). Bump each built-in's release by a patch (Climate 1.1.1, Mode 1.0.1, …).
- [ ] **Step 4: Run** `node --test packages/sdk/test/sdk.test.mjs` — Expected: PASS (`builtins-migration` still fails until Task 6).
- [ ] **Step 5: Commit** `feat(sdk): setting helpers; built-ins declare their settings`

### Task 6: Migration 0056 and examples

**Files:**
- Modify: `packages/sdk/builtins/seed-sql.ts` (add a mode that prints the 0056 re-seed: guard, INSERT release + version per built-in with new UUIDs, `UPDATE widget_definitions SET active_version_id = …, previous_version_id = NULL`, `UPDATE display_revision_widgets SET version_id = … WHERE definition_id = …`, then `DELETE FROM haku_v1.widget_versions WHERE artifact ? 'settingDefaults'`)
- Create: `apps/server/migrations/v1/0056_declared_settings.sql` (generated)
- Modify: the 5 example `*.widget.json` files and any digests recorded next to them (`haku-extension.json`)
- Test: `packages/sdk/test/builtins-migration.test.mjs` (existing), plus a server migration test in `apps/server/test/v1-extensions.test.mjs`

- [ ] **Step 1: Failing test** `migration 0056 refuses old-form extension packages`: in a test database migrated to 0055 with an extension widget version whose artifact has `settingDefaults`, applying 0056 raises the message `This database holds imported or extension widgets with settingDefaults. Reset it before upgrading to declared settings.`; on a clean 0055 database it applies and `SELECT count(*) FROM haku_v1.widget_versions WHERE artifact ? 'settingDefaults'` is 0. Follow how existing server tests start a database.
- [ ] **Step 2: Run** `node --test packages/sdk/test/builtins-migration.test.mjs apps/server/test/v1-extensions.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Generate** the migration (`node packages/sdk/builtins/seed-sql.ts --declared-settings > apps/server/migrations/v1/0056_declared_settings.sql`); guard: `IF EXISTS (SELECT 1 FROM haku_v1.widget_versions v JOIN haku_v1.widget_definitions d ON d.id = v.definition_id WHERE d.key NOT LIKE 'haku.%' AND v.artifact ? 'settingDefaults')`. Convert the examples by hand and recompute digests with `widgetPackageDigest`.
- [ ] **Step 4: Run** `node --test` (root) — Expected: PASS.
- [ ] **Step 5: Commit** `feat(server): migration 0056 re-seeds built-ins with declared settings`

### Task 7: Studio inspector draws settings from declarations

**Files:**
- Create: `apps/studio-web/src/features/editor/settings/setting-field.tsx`
- Modify: `apps/studio-web/src/features/editor/widget-inspector.tsx` (remove `hourCycles`, `bodies`, `iconSettings` sets; lines ~77 and ~203 use `v2SettingDefaults`), `catalog.tsx:80` (`newWidget`), `sample.ts:17`
- Modify: `apps/studio-web/src/features/editor/bind-resource.spec.ts`, `vitest/surface-controls.spec.tsx`, `vitest/optimistic.spec.tsx`, `visual/extensions.visual.ts` (fixtures)
- Test: create `apps/studio-web/src/features/editor/settings/setting-field.spec.tsx`

**Interfaces:**
- Consumes: `V2SettingDeclaration`, `v2SettingDefaults`.
- Produces: `SettingField({ name, declaration, value, onChange, context }: { name: string; declaration: V2SettingDeclaration; value: V2SettingValue; onChange(value: V2SettingValue): void; context: SettingContext })` and `type SettingContext = { boundValues: Record<string, unknown> | null }` (the bound resources' live reports per input key, null when unbound). `bindResource`'s `iconSettings` argument is derived from declarations of kind `icon`.

- [ ] **Step 1: Failing tests:** `text renders an input, multiline a textarea`; `number clamps to its range`; `toggle renders a checkbox`; `choice with 3 choices renders a segmented control, with 4 a select`; `icon renders the icon picker`; `hourCycle renders the 24/12-hour control`. Each asserts the accessible role and that `onChange` gets the right value type.
- [ ] **Step 2: Run** `npm run test --workspace @haku/studio-web -- setting-field` — Expected: FAIL.
- [ ] **Step 3: Implement** `SettingField` reusing the existing inspector controls (IconPicker, the hour-cycle segmented control, coss inputs); replace the guessing branches in `widget-inspector.tsx` with `SettingField`; `list` delegates to `ListSetting` (Task 8). No built-in declares a list before PR 3, so between Tasks 7 and 8 a list rendering nothing is harmless.
- [ ] **Step 4: Run** `npm run test --workspace @haku/studio-web && npm run typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(studio): inspector draws each setting from its declaration`

### Task 8: List setting: ordered checklist

**Files:**
- Create: `apps/studio-web/src/features/editor/settings/list-setting.tsx`
- Modify: `apps/studio-web/src/features/editor/widget-inspector.tsx` (pass live values into `SettingContext` from `api.spaceResourceValues`, the same query the live preview uses)
- Test: create `apps/studio-web/src/features/editor/settings/list-setting.spec.tsx`

**Interfaces:**
- Consumes: `SettingField` contract (Task 7), dnd-kit (already a dependency).
- Produces: `ListSetting({ declaration, value, onChange, context })`, same props as `SettingField`.

Copy (exact): "n of max" renders as `{ticked} of {max}`; "Not offered by this unit"; "Choose a resource first"; "No longer offered"; remove action label "Remove"; "Following the device".

- [ ] **Step 1: Failing tests:**
  - `ticked items come first in their order, then the rest`: fixed choices auto/heat/cool/dry/fan_only, value `['cool','auto']` → rows in order Cool, Auto, Heat, Dry, Fan; Cool and Auto checked.
  - `unticked items are disabled at max`: max 2, value `['cool','auto']` → Heat checkbox disabled; count reads "2 of 2".
  - `move up and down reorder ticked items`: the handle's "Move down" on Cool → `onChange(['auto','cool'])`.
  - `drag reorders` (dnd-kit keyboard sensor: Space, ArrowDown, Space on Cool's handle) → `['auto','cool']`.
  - `fixed choices the unit doesn't offer can't be ticked`: `offeredBy: { input: 'climate', field: 'modes' }`, live `modes: ['cool','heat','off']` → Dry shows "Not offered by this unit" and is disabled.
  - `choices from an input`: unbound → "Choose a resource first"; live `modes: ['eco','comfort','away']` and value `['away','sleep']` → Sleep shows "No longer offered" with "Remove", which sends `['away']`.
  - `null follows the device`: value `null`, live 7 modes, max 5 → the first 5 ticked in device order, "Following the device" shown; ticking/unticking sends an explicit array.
- [ ] **Step 2: Run** `npm run test --workspace @haku/studio-web -- list-setting` — Expected: FAIL.
- [ ] **Step 3: Implement** with dnd-kit `SortableContext` (vertical list strategy), `KeyboardSensor` with `sortableKeyboardCoordinates`; move up/down as menu or buttons on the handle; icons via `StudioIcon` mapped from Haku icon names using the Studio icon map.
- [ ] **Step 4: Run** `npm run test --workspace @haku/studio-web && npm run typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(studio): orderable list settings`

### Task 9: ADR-035, docs, PR 1

**Files:**
- Create: `docs/decisions/ADR-035-declared-settings.md` (decision-log format of ADR-034: context, decision, the kinds table, migration and reset rule, consequences)
- Modify: `docs/sdk/presentation.md` (settings section: helpers, kinds, list semantics, "follow the device")

- [ ] **Step 1:** Write the ADR and docs.
- [ ] **Step 2: Verify the whole PR:** `node --test && npm run typecheck && npm run test --workspace @haku/studio-web && npm run icons --workspace @haku/renderer-react -- --check`; then `cd apps/studio-web && npx playwright test` — Expected: all PASS (visual within tolerance).
- [ ] **Step 3: Check in the browser:** start `studio-phosphor`, open a Clock, Text and Switch widget's inspector; screenshot that each control matches its kind.
- [ ] **Step 4: Commit** `docs: ADR-035 declared settings`, push, open PR 1 against `main`.

---

# PR 2 · Display additions

### Task 10: `includes` expression and capitalise format

**Files:**
- Modify: `packages/contracts/src/v2-widgets.ts` (expression union near line 70), `packages/renderer-react/src/v2/expressions.ts:75`, `packages/sdk/src/index.ts`
- Test: `packages/contracts/test/widget-v2.test.mjs`, `packages/renderer-react/test/style-v2.test.mjs`

**Interfaces:**
- Produces: `{ op: 'includes', list: Expression, value: Expression }` (boolean); format style `'capitalize'`; SDK `includes(list, value)` and `format.capitalize(value)` following the existing `format.*` pattern.

- [ ] **Step 1: Failing tests:** `includes is true when the list holds the value` (`['heat','cool']`, `'cool'` → true; `'dry'` → false; list `null` → false; non-list → false); `capitalize upper-cases the first letter` (`'quiet'` → `'Quiet'`, `''` → `''`, `null` → `''` or the existing null rule for format); validator types `includes` as boolean and rejects a non-list `list` bind (e.g. `climate.target`).
- [ ] **Step 2: Run** `node --test packages/contracts/test/widget-v2.test.mjs packages/renderer-react/test/style-v2.test.mjs` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(format): includes expression and capitalize style`

### Task 11: Repeat `where`, expression items, item label and icon

**Files:**
- Modify: `packages/contracts/src/v2-widgets.ts` (repeat and gridRepeat schemas; validator ctx gains `itemSource?: { setting: string } | null`; `checkBind` accepts `item.label` only when `itemSource` is a list setting; icon ref `{ item: 'icon' }` only when it has fixed choices), `packages/renderer-react/src/v2/widget.tsx` (repeat rendering), `packages/sdk/src/index.ts` (`Repeat(items: string | Expression, limit, template, options?: { where?: Expression })`)
- Test: same two test files

**Interfaces:**
- Produces: repeat `items: Expression` (a bare `{ bind }` still valid), optional `where: Expression` evaluated with `item` in scope, applied before `limit`. The item source is a list setting when `items` is `{ bind: 'setting.X' }`, or `default(setting.X, …)` whose first branch is `setting.X`. `item.label` = the fixed choice's label, or the item string for `from` lists; `{ item: 'icon' }` = the fixed choice's icon.

- [ ] **Step 1: Failing tests:**
  - `where filters before limit`: items `['a','b','c','d']`, where `item != 'b'`, limit 2 → renders a, c.
  - `items from default(...)`: `default(setting.options, control.modes)` with `options` null → device modes; with `['x']` → x.
  - validator: `default` branches of different element types rejected; `item.label` outside a list-setting repeat rejected; `{ item: 'icon' }` on a `from` list rejected.
  - renderer: over fixed list `modes: ['cool','heat']` with choices Cool/snow, Heat/fire → labels "Cool","Heat" and snow/fire paths.
  - `a button sends the item`: a repeat chip with `args: { mode: { bind: 'item' } }` dispatches `setMode` with `{ mode: 'heat' }`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(format): repeat filters, expression items, item label and icon`

### Task 12: List stepper and split presentation

**Files:**
- Modify: `packages/contracts/src/v2-widgets.ts:146,224` (stepper: either `min/max/step` or `options: { bind }`; `presentation?: 'split'`; `caption?: Expression` allowed with split)
- Create: `packages/renderer-react/src/v2/split-stepper.tsx`
- Modify: `packages/renderer-react/src/v2/widget.tsx`, `surface-control.tsx`, `packages/sdk/src/index.ts` (`Stepper` options: `options`, `presentation`, `caption`)
- Test: `packages/renderer-react/test/style-v2.test.mjs`, `apps/studio-web/vitest/surface-controls.spec.tsx`

**Interfaces:**
- Produces: list stepper — up = next option, down = previous, no wrap (button disabled at the ends), sends the stepper's action with the option as its argument, chevron-up/chevron-down glyphs. `SplitStepper` renders the caption over the value centred on a horizontal divider that breaks around the value, controls at the tile edge (+ above −, or chevrons). Pixel values from the Sketch "Climate 4×2" and "Media 4×4" groups, scaled by the cell pitch.

- [ ] **Step 1: Failing tests:**
  - `a list stepper moves through its options`: options `['auto','low','high']`, value `'low'`, up → action with `'high'`; at `'high'` up is disabled; at `'auto'` down is disabled.
  - `a value outside the options` (`'turbo'`): shows "Turbo" capitalised only if the layout formats it; both arrows step to the first option (up → `'auto'`) and down is disabled. (Decided here: an unknown value treats position as before the first option.)
  - `the default stepper look is unchanged`: snapshot/structure of an existing numeric stepper without `presentation` matches today's markup.
  - `split stepper draws caption, value and edge controls` (structure test: caption text, value text, divider segments on both sides, two controls).
  - validator: `options` with `min` rejected; `presentation: 'split'` accepted only on steppers.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Read pixel values with the Sketch MCP (`run_code` on the Haku DS document, "Catalog · Climate" artboard) before styling.
- [ ] **Step 4: Run** `node --test packages/renderer-react/test/ && npm run test --workspace @haku/studio-web` — PASS.
- [ ] **Step 5: Commit** `feat(renderer): list stepper and split stepper look`

### Task 13: Nested regions and icons

**Files:**
- Modify: `packages/contracts/src/v2-widgets.ts:538-540,596-597` (region rule and message), `packages/renderer-react/src/v2/widget.tsx:205`, `surface-control.tsx`
- Modify: `packages/contracts/src/v2-icons.ts`, `packages/renderer-react/src/v2/icon-sources.ts`, regenerate `icons.generated.ts`; map the two names in Studio's icon picker map
- Modify: `docs/decisions/ADR-032-*.md` (amendment section dated 2026-12-03), `docs/sdk/presentation.md`
- Test: `packages/contracts/test/widget-v2.test.mjs`, `apps/studio-web/vitest/surface-controls.spec.tsx`, `packages/renderer-react/test/icons.test.mjs`

**Interfaces:**
- Produces: a node may be a region when it is a child of the root horizontal stack, or a child of a horizontal stack that is a direct child of a vertical root. A region owns its whole box; a vertical stepper region steps up in its upper half and down in its lower half. New validator message: `Only children of the root horizontal stack, or of a horizontal stack directly inside a vertical root, can be regions.`

- [ ] **Step 1: Failing tests:** validator accepts a region at `vstack > hstack > stepper`, rejects `vstack > hstack > vstack > stepper` and `hstack > hstack > stepper` with the new message; surface test: a tap at 25% height of a nested stepper region sends +step, at 75% −step, and the sibling quadrant's tap goes to its own control; `icons.test.mjs`: `climate-auto` and `heat-cool` have regular and fill paths.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement**; `npm run icons --workspace @haku/renderer-react`.
- [ ] **Step 4: Verify PR 2:** `node --test && npm run typecheck && npm run test --workspace @haku/studio-web && (cd apps/studio-web && npx playwright test)` — PASS.
- [ ] **Step 5: Commit** `feat(format): nested regions and climate icons (ADR-032 amendment)`, push, open PR 2 based on PR 1's branch.

---

# PR 3 · Climate 1.2.0 and Mode 1.1.0

### Task 14: Climate 1.2.0

**Files:**
- Modify: `packages/sdk/builtins/climate.ts`, `packages/sdk/builtins/templates.ts` (Climate, line ~276)
- Test: `packages/sdk/test/sdk.test.mjs`, `packages/renderer-react/test/style-v2.test.mjs`

**Interfaces:**
- Consumes: `list`, `includes`, `Repeat` with `where`, item label/icon, `Stepper` `options`/`presentation: 'split'`/`caption`, `format.capitalize`, nested regions, icons `climate-auto`, `heat-cool`, `settings`.
- Produces: setting `modes: list('Modes', [auto Auto climate-auto, heat Heat fire, cool Cool snow, heat_cool Heat/Cool heat-cool, dry Dry droplet, fan_only Fan fan], { max: 4, default: ['auto','heat','fan_only','cool'], offeredBy: { input: 'climate', field: 'modes' } })`; release `1.2.0`; layouts 4x4 (new), 4x2 (updated), 2x2 and 2x1 unchanged; preview actions add `setMode`, `setFanMode`; preview `modes` include the four defaults and `fanModes`.

- [ ] **Step 1: Failing tests:**
  - `climate declares modes without off` (no choice value `off`; max 4; default as above).
  - `climate 4×4 mode row`: preview modes `['off','cool','heat','fan_only','auto']`, setting default → chips auto, heat, fan_only, cool (setting order); with setting `['dry','cool']` and device without `dry` → only cool.
  - `the current mode sits on the dark disc only while on`: mode `cool`, isOn true → cool chip has the selected disc (#18191c on Solid Dark), glyph Regular; isOn false → no chip selected.
  - `a mode chip sends setMode with its mode` and is labelled "Cool" for screen readers.
  - `the fan quadrant needs fanModes and setFanMode`: without `fanModes` (or without the action) the bottom-left renders no stepper; the target quadrant still steps.
  - `fan stepper shows the capitalised fan mode` ("quiet" → "Quiet", caption "Fan mode"); target caption "Target".
  - `the gear is decorative`: `settings` icon present, `aria-hidden="true"`, not focusable, in 4×4 and 4×2.
  - `2×2 and 2×1 are unchanged` (deep-equal against the 1.1.1 layouts captured in the test).
- [ ] **Step 2: Run** `node --test packages/sdk/test/ packages/renderer-react/test/` — FAIL.
- [ ] **Step 3: Implement** the layouts from the spec's PR 3 section and the Sketch board; derive the selected-disc colour for other themes from the chip-off token family.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(builtins): Climate 1.2.0 with a 4×4, mode row and split steppers`

### Task 15: Mode 1.1.0

**Files:**
- Modify: `packages/sdk/builtins/mode.ts`
- Test: `packages/sdk/test/sdk.test.mjs`, `packages/renderer-react/test/style-v2.test.mjs`

**Interfaces:**
- Produces: settings `label` and `options: list('Options', fromInput('control', 'modes'), { max: 5, default: null })`; 4×1 tile repeats over `default(setting.options, control.modes)` where `includes(control.modes, item)`, limit 5; labels stay text; release `1.1.0`.

- [ ] **Step 1: Failing tests:** `null follows the device` (7 device modes → first 5 in device order); `a chosen order is kept` (`['away','eco']` → away, eco); `a mode the device dropped is skipped`; the current option lit as today; a chip sends `setMode` with its mode.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(builtins): Mode 1.1.0 with an orderable options list`

### Task 16: Migration 0057, fixtures, visuals, PR 3

**Files:**
- Create: `apps/server/migrations/v1/0057_climate_mode_lists.sql` (INSERT releases and versions for Climate 1.2.0 and Mode 1.1.0 in the 0055 style; published revisions keep their versions)
- Modify: `apps/display/src/templates-fixture.tsx`, `home-fixture.tsx`, Studio visual specs (add Climate 4×4 and the Climate modes list inspector)

- [ ] **Step 1:** Generate the two seeds (same seed-sql mode as 0055/0056 single-widget seeds) and write the header comment.
- [ ] **Step 2: Run** `node --test` — `builtins-migration` PASS.
- [ ] **Step 3: Check in the browser:** display preview (`display-phosphor`) templates page: Climate 4×4 and 4×2 against the Sketch board screenshot (`get_screenshot` of the Climate artboard); tap each quadrant; Studio (`studio-phosphor`): Climate's Modes list (greyed "Not offered by this unit" against a bound unit) and Mode's Options ("Following the device"). Screenshot both.
- [ ] **Step 4: Verify** `node --test && npm run typecheck && npm run test --workspace @haku/studio-web && (cd apps/studio-web && npx playwright test)` — PASS (new Climate 4×4 snapshots written with `--update-snapshots` for those tests only).
- [ ] **Step 5: Commit** `feat(server): migration 0057 seeds Climate 1.2.0 and Mode 1.1.0`, push, open PR 3 based on PR 2's branch.
