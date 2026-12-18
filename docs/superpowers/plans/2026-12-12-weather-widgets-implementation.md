# Weather widgets (Now, Hourly, Daily, Forecast) Implementation Plan

**Status:** Implemented. Kept as a record; don't execute it again.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace today's Weather (2×2, 4×2 with a rain-dot well) and Forecast (4×2 well, 4×4) with the four widget groups Jimmy approved in mock rounds 1–16: Now, Hourly, Daily and Forecast.

**Architecture:** There are four built-in packages, all bound to `weather.forecast.v1`. `haku.weather` becomes **Now** and `haku.forecast` becomes the combined **Forecast**. They keep their keys and definition ids, so placed widgets don't move. Two new packages are added: `haku.hourly` and `haku.daily`. Their layouts are shared helpers in `packages/sdk/src/weather-layouts.ts`, ported from the scratch fixture. Five small contract and renderer additions make the mocks expressible without scratch hacks. The HA adapter sends up to 10 days so the 8-day lists fill.

**Tech Stack:** TypeScript, zod (contracts), React (renderer-react v2), node:test, Playwright visual tests, PostgreSQL migrations.

**Spec:** `/mnt/project-files/plans/2026-12-12-weather-forecast-rework.md`, rounds 1–16, read together with the final mocks in `/mnt/project-files/mocks/weather-rework/round16/*.jpg`. Scratch reference code is on branch `claude/project-thread-j7w5y2`:
- `apps/display/src/weather-rework-fixture.tsx`
- `/mnt/project-files/mocks/weather-rework/renderer-scratch.patch`

## Global Constraints

- **Glyphs:**
  - The header glyph is filled at the regular size (`--hd2-icon`, 24 px).
  - Every list glyph, vertical or horizontal, is the new `medium` size: 0.75 × `--hd2-icon`.
- **Tint:** tiles are always condition-tinted (`templates.weatherContainer`). The text is white with secondary and tertiary tones.
- **Day lists:** upcoming days only, never Today. The filter is `where: gte(format.dayOffset(item('time')), 1)`.
- **Hour labels:**
  - Vertical hour lists show `08:00` on 24-hour clocks and `8 AM` on 12-hour clocks. The label is right-aligned inside a left-aligned slot, the glyph sits right after the label, and the temperature is right-aligned.
  - Horizontal hour rows show bare two-digit hours (`08`, `09` …) on both clocks.
- **"Rain at":** shows `1 PM` on 12-hour clocks and `13:00` on 24-hour clocks.
- **Numbers:** every number in these widgets uses tabular digits. One-digit values are padded to two digits with a pad that is as wide as a digit. Geist has no U+2007, so the renderer draws each pad as a hidden `0`.
- **Spacing:**
  - Horizontal lists sit flush with the content edges. Columns don't grow, and the repeat uses `justify: 'between'`.
  - Bottom padding equals side padding. Content keeps clear of the rules.
- **Sizes** (footprints are columns × rows):

| Widget | Key | Sizes |
|---|---|---|
| Now | `haku.weather` | 2×1 (B), 4×1 (A), 2×2 (A) |
| Hourly | `haku.hourly` (new) | 2×2 (D, 4 hours), 4×2 (A, header + 6 hours), 2×4 (B, now + rule + 6 hours) |
| Daily | `haku.daily` (new) | 2×2 (C, 4 days), 4×2 (B, now line + 5 day columns), 2×4 (A, Hourly 2×4 header + rule + 6 days), 6×3 (D, header + rule + 8 day columns with rain %) |
| Forecast | `haku.forecast` | 4×4 (A, header, rule, 6 hours with rain %, rule, 4 day rows with bars), 4×6 (D, same with 8 day rows spread) |

## Decisions for Jimmy (defaults used below)

1. **Titles in the widget picker.** The default is "Weather" (Now), "Hourly forecast", "Daily forecast" and "Forecast". All four sit in the picker's existing Weather category.
2. **Existing placements.**
   - Weather 4×2 has no Now 4×2, so the migration moves it to Hourly 4×2 A, which is the closest match: a header plus hours.
   - Forecast 4×2 moves to Daily 4×2 B.
   - Weather 2×2 and Forecast 4×4 stay where they are and only get the new layout.
   - Jimmy said there are no running installs yet, so this only matters for dev databases and the e2e seed.
3. **Day count.** `daily` maxItems goes from 7 to 10 (today plus 9). The HA adapter keeps up to 10 days. The 8-day lists need 9 entries, because Today is skipped.

## Review Focus

1. **Provider sends fewer days than the list shows** (for example 5 upcoming days on a 6×3 that shows 8). The columns that exist must stay flush and evenly spread, with no placeholder columns. Test this in Task 4 with a 5-day fixture.
2. **`daily` missing entirely** (an HA integration without daily forecasts). Daily and Forecast must show the header and hours with no empty day section. Test the `when` guard in Task 4.
3. **Three-digit °F and negative temperatures** (`104°`, `-12°`) in padded columns. No clipping, and the last digit stays aligned. Covered by the London (−1°) and Phoenix (°F) data in the visual fixture in Task 5.
4. **Fewer than 6 hours left in `hourly`** (late evening, or a provider giving 3 hours). The row stays flush with fewer columns. Test this in Task 4.
5. **12-hour locale on a 24-hour display, and the reverse.** The labels follow the display's locale, not the browser's. Test in Task 2 that `hourOfDay` uses the scope locale.

---

### Task 1: Contract additions

**Files:**
- Modify: `packages/contracts/src/v2-widgets.ts`
- Modify: `packages/sdk/src/index.ts` (option types and `format.*` helpers)
- Modify: `docs/sdk/presentation.md`
- Test: `packages/contracts/test/widget-v2.test.mjs`

**Interfaces (produces):**
- `repeat` gains `justify?: 'start' | 'center' | 'end' | 'between'`. It is valid on both axes.
- `icon.size` changes to `'small' | 'medium'`.
- `text` gains `tabular?: boolean`.
- `format` gains:
  - the style `'hourOfDay'`;
  - `pad?: 2`, allowed only with styles `number` and `hourOfDay`. It means: left-pad one-digit output with U+2007.
- SDK additions:
  - `format.hourOfDay(value: Expr, options?: { pad?: 2 }): Expr`
  - `format.number(value, { digits, unit, pad })`

- [ ] **Step 1: Write failing tests** in `widget-v2.test.mjs`:
  - `test('repeat takes justify')`: a package with `{ type:'repeat', axis:'horizontal', justify:'between', … }` parses. `justify:'around'` is rejected.
  - `test('icon size medium')`: `size:'medium'` parses. `size:'large'` is rejected.
  - `test('text tabular')`: parses.
  - `test('format hourOfDay and pad')`: `{op:'format', style:'hourOfDay', pad:2}` parses. `{style:'percent', pad:2}` is rejected with a message naming `pad`.
- [ ] **Step 2:** Run `node --test packages/contracts/test/widget-v2.test.mjs`. Expect the 4 new tests to fail.
- [ ] **Step 3:** Add the fields to the type union (around line 167–192), to the zod schemas (around line 291–327) and to the `format` enum (line 111). Do the pad/style cross-check in the existing validator pass, next to the other `format` checks.
- [ ] **Step 4:** Re-run the tests. Expect them to pass. Then run `npm run typecheck`.
- [ ] **Step 5:** Document the 5 additions in `docs/sdk/presentation.md`, then commit with the message "Contract: repeat justify, medium icons, tabular text, hourOfDay and pad".

### Task 2: Renderer support

**Files:**
- Modify: `packages/renderer-react/src/v2/primitives.tsx` (repeat `data-justify`)
- Modify: `packages/renderer-react/src/v2/widget.tsx` (text `data-tabular`, pad rendering)
- Modify: `packages/renderer-react/src/v2/expressions.ts` (`hourOfDay`, `pad`)
- Modify: `packages/renderer-react/src/style.css`
- Test: `packages/renderer-react/test/style-v2.test.mjs`, plus a new `packages/renderer-react/test/expressions-weather.test.mjs`

**Interfaces (consumes):** Task 1's node fields.

- [ ] **Step 1: Write failing tests:**
  - `hourOfDay`:
    - At 08:00 local time, `en-GB` gives `'08:00'` and `en-US` gives `'8 AM'`.
    - At 13:00, `en-GB` gives `'13:00'` and `en-US` gives `'1 PM'`.
    - With `pad:2`, `en-US` at 08:00 gives `' 8 AM'`.
    - The display's locale and time zone come from scope, not the host (Review Focus 5).
  - `number` with `pad:2`: `7` gives `' 7'`, `-1` gives `'-1'`, `12` gives `'12'`, `104` gives `'104'`.
  - In `style-v2.test.mjs`:
    - CSS has a `.hd2-icon[data-size="medium"]` rule at `calc(var(--hd2-icon) * 0.75)`.
    - Repeat `[data-justify="between"]` uses `justify-content: space-between`, and so do `center` and `end`.
    - `.hd2-text[data-tabular="true"]` uses `tabular-nums`.
    - `.hd2-pad` has `visibility: hidden`.
- [ ] **Step 2:** Run `node --test packages/renderer-react/test/`. Expect the new tests to fail.
- [ ] **Step 3:** Implement:
  - `hourOfDay`: 12-hour clocks use `Intl.DateTimeFormat(locale, { hour: 'numeric', timeZone })`. 24-hour clocks give `HH:00`. Detect the clock from `resolvedOptions().hour12`, the same way `hour` does today.
  - Text rendering: each leading U+2007 renders as `<span class="hd2-pad" aria-hidden>0</span>`. Keep `title`/`aria` text without the pad. Leave the Transition and marquee paths unchanged for text without a pad.
- [ ] **Step 4:** Re-run the tests. Expect them to pass.
- [ ] **Step 5:** Commit with the message "Renderer: justify on repeats, medium icons, tabular text, hourOfDay and digit pads".

### Task 3: Daily forecast up to 10 days

**Files:**
- Modify: `packages/contracts/src/v2-capabilities.ts` (`daily.maxItems` 7 → 10; update the comment to say "today and up to 9 days after")
- Modify: `apps/server/src/v1/modules/integrations/home-assistant-session.ts` (`weatherReport`: `.slice(0, 7)` → `.slice(0, 10)`; update the doc comment)
- Test: `apps/server/test/v1-home-assistant-weather.test.mjs`, `packages/contracts/test/capabilities.test.mjs`

- [ ] **Step 1: Write failing tests:**
  - A 12-day `dailyResult` gives `daily.length === 10`, earliest first, today included.
  - A report with 10 daily entries passes `v2ReportValidator`, and one with 11 fails.
- [ ] **Step 2:** Run the tests and expect them to fail. The server tests need Postgres and node@24. See `ha-roundout-build.md` in memory for the `lo:1` alias.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Re-run the tests and expect them to pass. Then run the publication worst-case size test (`PUBLICATION_TOO_LARGE` sizing). It must stay under 2 MiB with 3 more daily entries.
- [ ] **Step 5:** Commit with the message "Daily forecast: up to 10 days".

### Task 4: Weather layouts and the four packages

**Files:**
- Create: `packages/sdk/src/weather-layouts.ts`. It holds the shared pieces ported from the scratch fixture:
  - `header`, `header42`, `nowTall`, `nowLine`, `small3`
  - `hourList(clock-free)`, `hourRow({ chance })`
  - `dayList`, `dayColumns({ chance })`, `dayRows({ count, spread })`
- Modify: `packages/sdk/src/templates.ts`. Remove `Weather()`. Keep `weatherIcon`, `weatherColors`, `weatherWords`, `weatherPalette` and `weatherContainer`.
- Modify: `packages/sdk/builtins/weather.ts` (Now 2.0.0) and `packages/sdk/builtins/forecast.ts` (Forecast 2.0.0)
- Create: `packages/sdk/builtins/hourly.ts` (`haku.hourly` 1.0.0) and `packages/sdk/builtins/daily.ts` (`haku.daily` 1.0.0)
- Modify: `packages/sdk/builtins/index.ts`
- Modify: `packages/sdk/builtins/seed-sql.ts` (new definition ids, from `randomUUID` once)
- Test: `packages/sdk/test/sdk.test.mjs`

**Interfaces:**
- Consumes: Task 1's SDK options.
- Produces: the four packages, each with `inputs: { weather: 'weather.forecast.v1' }`, `settings: { label: text('Name', <title>) }`, `palette: templates.weatherPalette`, `container: templates.weatherContainer('weather')`, and a `preview` with 10 daily entries.
- Each layout matches the round16 mock with the same letter (see the table under Global Constraints). The fixture's helpers are the reference. Drop the scratch-only `as never` casts and replace the `FS`/`oneDigit` two-label trick with `pad: 2`.
- Every text node that shows a number sets `tabular: true`.

- [ ] **Step 1: Write failing tests** in `sdk.test.mjs`:
  - Update the builtins key list to add `'haku.hourly', 'haku.daily'` after `'haku.forecast'`.
  - Add `test('weather widgets have the approved sizes')`, asserting `v2Footprints` per key against the size table.
  - Add `test('day lists skip today')`: every repeat over `weather.daily` has a `where` that contains `dayOffset` and `gte … 1`.
  - Add `test('list glyphs are medium')`: every icon inside a repeat over `weather.hourly` or `weather.daily` has `size: 'medium'`.
  - Add `test('day sections hide without daily')` (Review Focus 2): the day section of Daily and Forecast carries `when: weather.daily`.
  - Each package parses with `schemaFor(standardCapabilities)`.
- [ ] **Step 2:** Run `node --test packages/sdk/test/sdk.test.mjs` and expect it to fail.
- [ ] **Step 3:** Implement the layouts and packages.
- [ ] **Step 4:** Re-run the tests and expect them to pass. Then run `npm run typecheck`.
- [ ] **Step 5:** Commit with the message "Weather widgets: Now, Hourly, Daily and Forecast".

### Task 5: Seed migration, placement moves, Studio and visual test

**Files:**
- Create: `apps/server/migrations/v1/0087_weather_widgets.sql`. Use 0086 if PR #286 hasn't merged first; renumber at merge time either way.
- Modify: `apps/studio-web/src/features/editor/widget-picker.tsx`. Import `hourly`, `daily` and add them to `sampled`. All four go under the "weather" category.
- Modify: `apps/display/src/fixture.tsx` and create `apps/display/src/weather-fixture.tsx`. This replaces `forecast-fixture.tsx` with route `?weather` and carries Singapore, Phoenix °F and London data plus a short-data case (Review Focus 1 and 4).
- Create: `apps/studio-web/visual/display-weather.visual.ts`, replacing `display-forecast.visual.ts`, with new baselines.
- Modify: `docs/decisions/ADR-033-generic-controls-and-basic-widgets.md` (amendment, status Proposed) and `docs/decisions/README.md`.
- Test: `packages/sdk/test/builtins-migration.test.mjs` (existing), plus a new `apps/server/test/v1-weather-widgets-migration.test.mjs`.

- [ ] **Step 1: Write failing tests:**
  - The existing `builtins-migration` test already fails after Task 4. Confirm that.
  - The new server test seeds the following before the migration:
    - a draft and a published revision holding Weather 4×2, Weather 2×2, Forecast 4×2 and Forecast 4×4;
    - their `display_revision_widgets` rows.
  - After the migration it asserts:
    - Weather 4×2 has `definitionId` = haku.hourly in the draft and the revision document, and its revision_widgets row has the hourly 1.0.0 version.
    - Forecast 4×2 → haku.daily.
    - Weather 2×2 and Forecast 4×4 keep their definition and point at release 2.0.0.
    - Bindings (input key `weather`) are unchanged.
- [ ] **Step 2:** Run both tests and expect them to fail.
- [ ] **Step 3:** Write the migration:
  - Generate the seeds with `node packages/sdk/builtins/seed-sql.ts --seed haku.weather,haku.forecast,haku.hourly,haku.daily --new haku.hourly,haku.daily`, under a header comment.
  - Then move placements. Use a `pg_temp` function over `document -> pages -> widgets` in the same shape as 0085, matching a widget by `definitionId` and its placement's `cols`/`rows`, in drafts (bump `version`) and revisions.
  - Update `display_revision_widgets` (`definition_id`, `version_id`) for the moved instances.
- [ ] **Step 4:** Re-run the tests and expect them to pass. Then run the Studio unit tests (`npm run test --workspace @haku/studio-web`) and the visual test with `HAKU_CHROMIUM=/opt/pw-browsers/chromium`. Compare the new baselines against the round16 mocks by eye and attach them to the PR.
- [ ] **Step 5:** Commit with the message "Seed the weather widgets, move old placements, Studio and visual test". Open a PR from `claude/project-thread-j7w5y2`, reset to main first, because the branch's scratch commits are not for merge.

---

**Self-review notes:**
- Every round's decision maps to a task:
  - Filled and medium glyphs: Tasks 2 and 4.
  - Even padding and flush lists: Tasks 2 and 4 (`justify`).
  - No Today: Task 4.
  - Tabular digits and pads: Tasks 1, 2 and 4.
  - Time formats: Tasks 1 and 2.
  - 8-day lists: Task 3.
  - Four groups: Task 4.
  - The dropped full-page layout stays out of scope.
- Not in scope: the scratch `hourPeriod` style. It is renamed `hourOfDay`, and the scratch renderer patch is discarded.
