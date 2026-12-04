# HAK-149 · List Settings Browser Check Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove in a real browser that the Studio list setting (ADR-035) works for pointer, keyboard and screen-reader users. Fix what fails, and leave a Playwright test that keeps it working.

**Architecture:** Add a `?lists` flag to the existing `__editor` fixture route. It places a Climate tile (fixed list with `offeredBy`) and a Mode tile (list from an input), each bound to a sample resource with known reports. A new Playwright spec, `apps/studio-web/visual/editor-list-settings.visual.ts`, drives the inspector through every ADR-035 list behaviour and checks computed styles. Failures found by the spec are fixed in `list-setting.tsx`, one task per defect.

**Tech Stack:** React 19, Base UI Menu (via `@/components/ui/menu`), dnd-kit 6.3.1 (core) and 10.0.0 (sortable), Playwright (`npm run test:visual -w @haku/studio-web`), vitest.

**Spec:** ADR-035 §Studio (`docs/decisions/ADR-035-declared-settings.md`, "list is an ordered checklist…" through "…asks to choose a resource first") and Linear HAK-149.

## Global Constraints

- Branch `satorusaka/hak-149-list-settings-check` from `origin/main`. Build from `main` only. Never reference other agents' PRs.
- Don't touch port 8443 or the `haku-fixes` worktree.
- The editor starts at 1024 CSS px. Skip the `phone-390` project and set 1024×768 on `tablet-768`, as `editor-inspector.visual.ts` does.
- Don't refresh existing baselines. New screenshots are allowed only in the new spec, and only if a check can't be written without one.
- Copy is fixed by ADR-035: "n of max", "Following the device", "Follow the device", "Not offered by this unit", "No longer offered", "Remove", "Choose a resource first", "Waiting for the device's options", "Move up", "Move down", "Reorder {label}".
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. The PR body ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

## Decision This Plan Makes (confirm at review)

The reorder handle is currently both the Menu trigger and the dnd-kit keyboard activator, and both listen for Space and Enter. The intended split is:
- **Space** on the handle picks the item up. Arrow keys move it, Space drops it, and Escape cancels.
- **Enter** or a click opens the Move up / Move down menu.

No key does both. If Task 2 shows the conflict exists, Task 3 enforces this split.

## Review Focus

1. **Keyboard drag on a handle that also opens a menu.** Pressing Space must not open the menu, and the item must land where the arrows put it. Test: Task 2, `keyboard drag`.
2. **A screen reader hears the move.** After a keyboard drop or a Move down, the `role=status` region reads "{label} moved to position n of m." Test: Task 2, `announces moves`.
3. **The focus ring after a drop or a menu move** stays on the moved row's handle, not on `<body>`. Test: Task 2, `focus follows the moved row`.
4. **Ticking past max with the keyboard.** Space on a greyed-out checkbox does nothing and doesn't call `onChange`. Test: Task 2, `max holds with keyboard`.
5. **A long label next to a note** ("Not offered by this unit") truncates with an ellipsis. Neither the label nor the note pushes the inspector into horizontal overflow. Test: Task 2, `long rows fit`.

---

## File Structure

- Modify `apps/studio-web/src/routes/editor-fixture.tsx`: a `?lists` branch builds the list scenario. It stays fixture-only.
- Modify `apps/studio-web/src/features/editor/sample.ts`: export `sampleClimateId`, `sampleModeId` and their resources with reports. The fixture reads them, and nothing else changes.
- Create `apps/studio-web/visual/editor-list-settings.visual.ts`: the browser checks.
- Modify `apps/studio-web/src/features/editor/settings/list-setting.tsx` and `list-setting.spec.tsx`: only for defects the browser check finds.

### Task 1: List settings fixture

**Files:**
- Modify: `apps/studio-web/src/features/editor/sample.ts`
- Modify: `apps/studio-web/src/routes/editor-fixture.tsx`

**Interfaces:**
- Produces: route `__editor?lists`. On it, the Home page holds two placed widgets, named "Living room aircon" (Climate) and "Fan speed" (Mode), each selectable in the Page inspector by that name.
  - The Climate resource reports `modes: ["off","auto","heat","cool","fan_only"]`, so `dry` is not offered. Its saved `modes` setting is `["cool","auto"]`.
  - The Mode resource reports `modes: ["Auto","Low","Medium","High","Turbo","Silent"]`. Its saved `options` setting is `["Low","Boost"]`; "Boost" is no longer offered.
  - `__editor?lists&unbound` keeps the Mode widget with no resource bound.
  - `__editor?lists&following` saves Mode's `options` as `null`.

- [ ] **Step 1:** In `sample.ts`, export a Climate resource (`capabilities: ["climate.control.v1"]`) and a Mode resource (`capabilities: ["control.mode.v1"]`) with the reports above. Add `climate` and `mode` to the built-ins `catalogOf` includes. Match the shape of the existing light entry; check how the light resource's report reaches `boundValues` at `widget-inspector.tsx:66` and supply the same.
- [ ] **Step 2:** In `editor-fixture.tsx`, add the `lists` branch described in Interfaces. `long-labels` behaviour is unchanged.
- [ ] **Step 3:** Run `npm run typecheck` (root and Studio). Expected: no errors.
- [ ] **Step 4:** Open `/__editor?lists` with the `studio-phosphor` preview (port 5185), select each widget, and check that both list settings draw. Expected: Climate shows "2 of 4" and Mode shows "2 of 5".
- [ ] **Step 5:** Commit: `test(studio): editor fixture for list settings (HAK-149)`.

### Task 2: Browser checks for list settings

**Files:**
- Create: `apps/studio-web/visual/editor-list-settings.visual.ts`

**Interfaces:**
- Consumes: the `__editor?lists` route from Task 1.

- [ ] **Step 1: Write the tests.** Each one opens `__editor?lists` (or the flagged variant), selects the widget, and scopes to `page.getByRole("group", { name: "Modes" | "Options" })` inside the Widget inspector.
  - `order and count`: Climate rows read `Cool, Auto, Heat, Fan, Dry`, then `2 of 4`. Dry shows "Not offered by this unit" and its checkbox has `aria-disabled="true"`.
  - `tick and untick`: clicking Heat makes the order `Cool, Auto, Heat` with "3 of 4". Unticking Cool gives `Auto, Heat`.
  - `max holds with keyboard`: tick until "4 of 4", focus an unticked checkbox and press Space. The count stays "4 of 4".
  - `pointer drag`: drag the "Reorder Auto" handle above "Reorder Cool" with `page.mouse` (down, move in 4 px steps, up). The order becomes `Auto, Cool`.
  - `keyboard drag`: focus "Reorder Cool", press Space, ArrowDown, Space. The order becomes `Auto, Cool`, and `page.getByRole("menu")` has count 0 throughout.
  - `keyboard drag cancels`: press Space, ArrowDown, Escape. The order is unchanged.
  - `menu moves`: focus "Reorder Cool" and press Enter. A menu opens with "Move up" disabled. Press ArrowDown to "Move down", then Enter. The order becomes `Auto, Cool`.
  - `announces moves`: after `menu moves`, the `role=status` text is "Cool moved to position 2 of 2."
  - `focus follows the moved row`: after `keyboard drag` and after `menu moves`, `document.activeElement` has the accessible name "Reorder Cool".
  - `focus is visible`: for a focused handle and a focused checkbox, the computed `outline-style` isn't `none`, or `box-shadow` isn't `none`.
  - `no longer offered`: on Mode, the "Boost" row shows "No longer offered" and a "Remove" button. Clicking Remove leaves `Low` with "1 of 5".
  - `following`: on `?lists&following`, Mode shows "Following the device", and the first five reported options are ticked in device order. Ticking off "Auto" removes "Following the device", and "Follow the device" appears. Clicking it brings "Following the device" back.
  - `unbound`: on `?lists&unbound`, Mode shows "Choose a resource first".
  - `long rows fit`: give a Climate choice a 120-character label in the fixture via a `&long` flag. The label has `text-overflow: ellipsis`, and the inspector's `scrollWidth - clientWidth` is ≤ 1, as in `editor-inspector.visual.ts`.
- [ ] **Step 2: Run** `npx playwright test visual/editor-list-settings.visual.ts --project=desktop-1440` (check the project name in `playwright.config.ts`) from `apps/studio-web`. Record each failure and its cause in the PR description. Expected: some failures; each one becomes its own Task 3 item.
- [ ] **Step 3:** Commit the spec with only the passing tests enabled. Mark failing ones `test.fixme` with a one-line cause: `test(studio): browser checks for list settings (HAK-149)`.

### Task 3: Fix each defect found (one commit each)

**Files:**
- Modify: `apps/studio-web/src/features/editor/settings/list-setting.tsx`
- Test: `apps/studio-web/src/features/editor/settings/list-setting.spec.tsx` (a jsdom test where jsdom can show it) and the matching `test.fixme` in the visual spec

For each `test.fixme` from Task 2:
- [ ] **Step 1:** Add a failing vitest case to `list-setting.spec.tsx` when the defect doesn't depend on layout or cascade. Otherwise the un-fixme'd Playwright test is the failing test.
- [ ] **Step 2:** Run it. Expected: FAIL for the recorded cause.
- [ ] **Step 3:** Fix it in `list-setting.tsx`. Known likely fix, for the Space/Enter conflict: pass the `KeyboardSensor` `keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] }`, and stop Base UI's Menu from opening on Space. Base UI opens on Space and Enter, so either `preventDefault` Space in an `onKeyDown` on the trigger before Base UI sees it, or split the trigger so the menu opens from Enter or a click only. For focus after a drop, restore focus to the moved row's activator via `setActivatorNodeRef` once `onDragEnd` re-renders.
- [ ] **Step 4:** Run `npm test -w @haku/studio-web -- list-setting` and the visual spec. Expected: PASS, with no other test in `editor-inspector.visual.ts` changing.
- [ ] **Step 5:** Commit: `fix(studio): <what the Owner saw> (HAK-149)`.

### Task 4: Wrap up

- [ ] **Step 1:** Run `npm run typecheck`, `npm test -w @haku/studio-web`, and the full `npm run test:visual -w @haku/studio-web`. Expected: green apart from the known existing failures listed in the PR, if any.
- [ ] **Step 2:** Open the PR "Check list settings in the browser (HAK-149)". List what was checked, what failed and how it was fixed, and attach a screenshot of the inspector with Climate selected.
