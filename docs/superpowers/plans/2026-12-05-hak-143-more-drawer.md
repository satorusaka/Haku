# More drawer (HAK-143) Implementation Plan

**Status:** Implemented. Kept as a record; don't execute it again.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Widgets declare drawer rows as data. The Display Runtime draws one system-designed More drawer: centred, on a Base UI Dialog, with a list page for long choices. Climate is the first widget to use it.

**Architecture:**
- **Contracts:** gain a top-level `drawer` and a `more` node, both validated with the existing control rules.
- **Renderer:** `@haku/renderer-react` owns the drawer. `WidgetV2` holds its open state, renders the `more` node, and wires long-press. The drawer is a Base UI Dialog whose popup re-enters `StyledSurface`, so theme variables reach it.
- **Command feedback:** goes from one intent per widget to one per action. Two drawer changes in a row then keep their own optimistic values and failure marks.

**Tech Stack:** TypeScript, zod 4, React 19, `@base-ui/react` 1.9.0, vitest + Testing Library (Studio workspace), `node --test`, Playwright visual tests.

**Spec:** `docs/superpowers/specs/2026-12-05-more-drawer-design.md`

## Global Constraints

**Format and dependencies**
- `formatVersion` stays `2`. A widget-format change ships with its ADR and `docs/sdk/presentation.md` in the same PR.
- `@base-ui/react` is pinned at `1.9.0`, the version `apps/display` and `apps/studio-web` already use. Add no other new dependency.
- No coss components or coss theme CSS in `packages/renderer-react` or `apps/display` widget code (AGENTS.md).

**Drawer size and placement**
- Width is 462 px × (`style.cellPitch / referenceCellPitch`), capped at `100vw - 30px`.
- Centred both ways. Height fits the content, capped at `100vh - 80px`.
- The dim is `#000` at 65%.

**Targets, motion and timing**
- Rows and targets are at least 44 px, and rows at least 44 px apart centre to centre.
- The list page slides in about 250 ms and slides back on its own about 250 ms after a choice.
- Reduced motion (`prefers-reduced-motion: reduce` or the style's low-power flag) means no slide: the pages swap at once.
- Long-press is 500 ms. Pointer movement over 8 px cancels it. A stepper's − / + never opens the drawer; hold-to-repeat stays at 400 ms, then every 120 ms.

**Choice rows and the list page**
- A choice with ≤5 visible options draws a segmented track; 6 or more draws a select row with a chevron-right keycap (icon `chevron-right`).
- The list page's back keycap uses `chevron-left`. The LED is `#54d8f4` in Solid dark; other themes use their LED token.

**Limits**
- At most 4 sections. At most 8 rows per drawer, where a `pair` counts as 2. Row labels and section labels are at most 24 characters.

**Climate and migrations**
- Climate goes to `1.3.0` with seed migration `0070`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A choice whose options drop to zero while the list page is open** (the device stops reporting swing): the page returns to the root, and the row disappears with no crash.
2. **A long-press that begins on a slider** that changes the value on pointer-down: the drawer opens, the value already sent stands, and nothing is sent on release.
3. **A drawer change made while another command for the same widget is in flight but has a different action** (fan, then swing within 1 s): both are sent; before this change the second was dropped.
4. **The device goes unavailable while the drawer is open:** every row disables at once, and the drawer stays open.
5. **A list setting whose current value isn't among the options** (the device reports `fanMode: "turbo"` but not in `fanModes`): no option is lit, the select row shows the raw value, and the list opens at the top.

Each line has a test in the task that owns it (Tasks 3, 4, 5, 6).

---

### Task 1: Contracts: `drawer` declaration and `more` node

**Files:**
- Modify: `packages/contracts/src/v2-widgets.ts`
- Test: `packages/contracts/test/widget-v2.test.mjs`

**Interfaces:**
- Produces:
  - `V2DrawerChoice`, `V2DrawerRow`, `V2Drawer` types, exported from `@haku/contracts`;
  - `V2WidgetPackage['drawer']?: V2Drawer`;
  - the node `{ type: 'more' }` in `V2WidgetNode`;
  - `v2DrawerBudgets = { maxSections: 4, maxRows: 8, maxLabel: 24 }`.

  ```ts
  type V2DrawerChoice = { kind: 'choice'; label: string; input: string; action: string; value: V2Expression; options: V2Expression;
    where?: V2Expression; labels?: Record<string, string>; icons?: Record<string, V2IconName>; iconSetting?: string; when?: V2Expression }
  type V2DrawerRow = V2DrawerChoice
    | { kind: 'pair'; rows: [V2DrawerChoice, V2DrawerChoice]; when?: V2Expression }
    | { kind: 'stepper'; label: string; input: string; action: string; value: V2Expression; min: number; max: number; step: number; unit?: string; limits?: {...same as stepper}; when?: V2Expression }
    | { kind: 'toggle'; label: string; input: string; action: string; value: V2Expression; when?: V2Expression }
  type V2Drawer = { title?: V2Expression; sections: { label?: string; when?: V2Expression; rows: V2DrawerRow[] }[] }
  ```

- [ ] **Step 1: Write the failing tests** in `widget-v2.test.mjs`. Build on the `light` fixture pattern, with a `climate.control.v1` package:

```js
test('a drawer of choice, pair, stepper and toggle rows validates', () => { /* sections Mode/Fan/Swing + a toggle on setPower */ assert.equal(v2WidgetPackageSchema.safeParse(pkg).success, true) })
test('a drawer choice follows the segmented enum rule', () => { /* options bind climate.modes, action setFanMode → still fine; options ['off','turbo'] literal setting with action setMode */ assert.deepEqual(messages(r), ['setting.x offers turbo, which setMode doesn\'t take.']) })
test('a drawer holds at most 4 sections and 8 rows, a pair counting 2', () => { /* 5 sections; 5 pairs */ })
test('drawer labels are at most 24 characters', () => {})
test('a more node needs a drawer', () => { assert.deepEqual(messages(r), ['Declare a drawer for the More button to open.']) })
test('a layout holds at most one more node', () => { assert.deepEqual(messages(r), ['A layout has at most one More button.']) })
test('a more node may not sit in surface content', () => { assert.deepEqual(messages(r), ['A surface control draws its content on the surface; content may not hold controls.']) })
test('a pair holds two choices', () => { /* rows: [choice, toggle] fails schema */ })
```

- [ ] **Step 2: Run them**

Run: `node --test packages/contracts/test/widget-v2.test.mjs`
Expected: the new tests FAIL (`drawer` is an unrecognized key, and `more` is an invalid node type).

- [ ] **Step 3: Implement**
  - **Schema:** add `drawer` to `structure`, using `boundedText(24)` labels and the limits above. Add `{ ...common, type: z.literal('more') }` to the node union.
  - **Validator:** in `checkPackage`, add `checkDrawer`, which walks each row with a fresh `Ctx` `{ inRepeat: false }`:
    - `choice` reuses the `segmented` branch's checks (items, `where` with the item scope, `value`, `iconSetting`, `checkControl(row, at, offerings(row.options))`);
    - `stepper` and `toggle` call `checkControl` as their nodes do;
    - `when` and `title` go through `checkExpression`.
  - **`more` node in `visit`:**
    - Error if `!manifest.drawer`, with the message above.
    - Error if `ctx.inContent`, reusing the surface message.
    - Count `more` nodes per layout; a second one errors with the message above.
    - Nodes count toward the layout budget as normal. The drawer has its own budget (the limits), not the layout's.

- [ ] **Step 4: Run them**

Run: `node --test packages/contracts/test/*.test.mjs && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit** with `feat(contracts): drawer rows and the more node (HAK-143)`.

---

### Task 2: SDK helpers

**Files:**
- Modify: `packages/sdk/src/index.ts`
- Test: `packages/sdk/test/sdk.test.mjs`

**Interfaces:**
- Consumes: the Task 1 types.
- Produces:
  - `More(options?: Common): V2WidgetNode`
  - `Choice(label, input, action, value, items: string | Expr, options?: { where?, labels?, icons?, iconSetting?, when? }): V2DrawerChoice`
    - A string `items` means `bind(items)`, as in `Segmented`.
  - `Pair(a: V2DrawerChoice, b: V2DrawerChoice, options?: { when? }): V2DrawerRow`
  - `DrawerStepper(label, input, action, value, range: { min, max, step? }, options?: { unit?, limits?, when? }): V2DrawerRow`
  - `DrawerToggle(label, input, action, value, options?: { when? }): V2DrawerRow`
  - `Section(label: string | undefined, rows: V2DrawerRow[], options?: { when? })`
  - `WidgetSpec.drawer?: V2Drawer`, which `defineWidget` copies into the package (only when given).

- [ ] **Step 1: Write the failing test** `defineWidget carries a drawer built from the helpers`. It builds the Climate-shaped drawer and asserts:
  - `pkg.drawer.sections[2].rows[0].kind === 'pair'`;
  - `validate(pkg)` returns `[]`;
  - `More()` deep-equals `{ type: 'more' }`.
- [ ] **Step 2: Run it**

Run: `node --test packages/sdk/test/sdk.test.mjs`
Expected: FAIL, because `More` isn't exported.

- [ ] **Step 3: Implement** the helpers and the `defineWidget` passthrough in `index.ts`.
- [ ] **Step 4: Run it**

Run: `node --test packages/sdk/test/sdk.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit** with `feat(sdk): drawer helpers (HAK-143)`.

---

### Task 3: Feedback per action

**Files:**
- Create: `apps/display/src/command-feedback.ts`
- Modify:
  - `apps/display/src/v1-controller.ts`
  - `packages/renderer-react/src/index.tsx` (`LightFeedback`, `feedbackKey`)
  - `packages/renderer-react/src/v2/widget.tsx` (`asked`)
  - `packages/renderer-react/src/v2/range-gesture.ts:30`
- Test:
  - `apps/display/test/command-feedback.test.mjs`
  - `apps/studio-web/vitest/optimistic.spec.tsx` (update)

**Interfaces:**
- Produces, in `@haku/renderer-react`:
  - `feedbackKey(inputKey: string, action: string): string`, which returns `${inputKey}/${action}`. That's the same format as `actionKey` in `apps/display/src/v1View.ts`, which now re-exports it.
  - `LightFeedback` becomes:

    ```ts
    type LightFeedback = { requested?: boolean; pending?: boolean; message?: string; tone?: StatusTone
      intents?: Record<string, { inputKey: string; action: string; args: Record<string, unknown> }>   // by feedbackKey
      failures?: Record<string, { message: string; tone?: StatusTone }> }                               // by feedbackKey
    ```

  - The old `intent` field goes.
  - `message` and `tone` keep meaning "the latest outcome", which the tile's state line shows.
- Produces, in `command-feedback.ts` (pure, no `window`; timers stay in the controller):
  - `asking(prev: LightFeedback | undefined, intent): LightFeedback` adds the intent under its key and clears that key's failure.
  - `settled(prev, key: string, result: { message?: string; tone?: StatusTone }): LightFeedback | undefined`
    - It drops the intent.
    - With a message, it records the failure under the key and sets the latest message and tone.
    - With no intents and no failures left, it returns `undefined`.
  - `class CommandLanes<T>` holds the controller's in-flight bookkeeping, keyed by `${instanceId} ${actionKey}`:
    - `start(instanceId, key, intent): 'send' | 'queue' | 'drop'`: `'send'` for a free lane; `'queue'` for the same action with scalar args while one is in flight; `'drop'` for the same action otherwise.
    - `finish(instanceId, key): T | undefined` returns the queued intent to send next.
    - `clear()`.

- [ ] **Step 1: Write the failing tests** in `command-feedback.test.mjs`:

```js
test('two actions in flight keep both intents', () => { let f = asking(undefined, fan); f = asking(f, swing); assert.deepEqual(Object.keys(f.intents), ['climate/setFanMode', 'climate/setSwing']) })
test('settling one action keeps the other', () => { /* settled(f, 'climate/setFanMode', {}) → intents only setSwing */ })
test('a failure is kept under its action and as the latest message', () => { /* settled(f, k, { message: 'Rejected', tone: 'danger' }) */ })
test('asking again clears that action\'s failure', () => {})
test('nothing left returns undefined', () => {})
test('a different action on the same widget is sent while another is in flight', () => { const lanes = new CommandLanes(); lanes.start('w', 'climate/setFanMode', fan); assert.equal(lanes.start('w', 'climate/setSwing', swing), 'send') }) // Review Focus 3
test('the same action with a value queues and the latest is sent next', () => {})
```

  In `optimistic.spec.tsx`:
  - Switch the two existing feedback literals to `intents: { 'x/setTarget': ... }`.
  - Add `two intents on one input overlay both fields`. With `{ fanMode: 'low' }` and `{ swing: 'vertical' }`, both show.

- [ ] **Step 2: Run them**

Run: `node --test apps/display/test/command-feedback.test.mjs; npm run test --workspace @haku/studio-web -- vitest/optimistic.spec.tsx`
Expected: FAIL, because the module is missing and `intents` is ignored.

- [ ] **Step 3: Implement**
  - **Renderer:** `asked()` lays every intent in `feedback.intents` whose `inputKey` matches over the report, in insertion order. `range-gesture.ts` takes `busy` to mean "an intent exists for this control's `feedbackKey`".
  - **Controller:** replace `commands` and `nextCommands` with a `CommandLanes`.
    - Coalescing stays as it is now, for the same action.
    - A different action is no longer dropped: it gets its own command.
    - `finish` calls `settled`; `command` calls `asking`.
    - The `pending` timer sets `pending: true` on the instance's feedback while any of its commands is past `sendingAfterMs`.

- [ ] **Step 4: Run them**

Run: `node --test apps/display/test/*.test.mjs && npm run typecheck && npm run test --workspace @haku/studio-web`
Expected: PASS, the full Studio suite included (the surface, segmented and range specs read feedback).

- [ ] **Step 5: Commit** with `feat(display): command feedback per action (HAK-143)`.

---

### Task 4: The drawer shell, the `more` node and the root rows

**Files:**
- Create:
  - `packages/renderer-react/src/v2/drawer.tsx` (shell, open state, list-page router);
  - `packages/renderer-react/src/v2/drawer-rows.tsx` (row components).
- Modify:
  - `packages/renderer-react/package.json` (add `"@base-ui/react": "1.9.0"`);
  - `packages/renderer-react/src/v2/widget.tsx` (`more` case in `renderNode`, drawer mount in `WidgetV2` and `SurfaceArticle`);
  - `packages/renderer-react/src/style.css` (drawer styles, `hd2-drawer-*`).
- Test: `apps/studio-web/vitest/drawer.spec.tsx`

**Interfaces:**
- Consumes:
  - from Task 1: `V2Drawer` and its row types;
  - from Task 3: `feedbackKey`, `LightFeedback.failures`.
- Produces:
  - `MoreDrawer({ drawer, context, open, onOpenChange }: { drawer: V2Drawer; context: Context; open: boolean; onOpenChange(open: boolean): void })`
  - `visibleDrawer(drawer: V2Drawer, context: Context): VisibleSection[]`. It drops sections and rows hidden by `when` and choices with no options. A pair with one hidden half becomes that half as a full-width choice.
  - In `WidgetV2`, `const [drawerOpen, setDrawerOpen] = useState(false)` is passed on `context.openDrawer?: () => void`. It's undefined when the drawer has no visible rows or `onIntent` is undefined (inert Studio canvas).

**Decisions for this task:**
- **Default title:** the tile's own label (`scope.settings.label ?? manifest.title`), the same text as the tile's `aria-label`. The renderer has no resource name, so this stands in for the spec's "resource name, else widget title". Ledger it as a ruling.
- **More button:**
  - It's a `<button aria-label="More settings for {title}">` with the `more-horizontal` glyph, using the glyph-button target rule (24 px visible, 44 px target via negative margin).
  - When `context.openDrawer` is undefined it renders nothing: no space, no focus stop. The exception is an inert widget with rows: there it draws the glyph `aria-hidden` and disabled, so the Studio canvas looks right.
- **Dialog:**
  - Base UI `Dialog.Root` / `Dialog.Portal` / `Dialog.Backdrop` / `Dialog.Popup` / `Dialog.Title` / `Dialog.Close`.
  - The popup content is wrapped in `<StyledSurface style={context.style}>` so the theme variables apply.
  - The ✕ is `Dialog.Close` with `aria-label="Close"`.
- **Row looks:**
  - **Choice, ≤5 options:** a `role="radiogroup"` track. Reuse the option resolution in `segmented.tsx` (export `segmentedOptions`, or factor out a shared `choiceOptions(row, context)`); don't copy it.
  - **Choice, ≥6 options, and each pair half:** a `<button>` select row showing caption, value and chevron-right.
  - **Stepper:** − / + keycaps with the existing hold-to-repeat. Factor the repeat out of `surface-control.tsx` as `useRepeatStep` if the drawer stepper uses it.
  - **Toggle:** `role="switch"`.
- **Failure marks:** a row whose `feedbackKey` has a failure shows the existing status mark (warning or danger icon, words in `hd2-sr`) at its trailing edge.
- **Unavailable:** when the widget's state is Stale or No data, every row is `disabled`.

- [ ] **Step 1: Write the failing tests** in `drawer.spec.tsx`. Mount a Climate-shaped package with a `more` node at 4×2, using the `segmented.spec.tsx` mount pattern.

```tsx
it('the More button opens a dialog titled with the tile label', () => { click(getByRole('button', { name: 'More settings for Living Room' })); expect(getByRole('dialog', { name: 'Living Room' })).toBeVisible() })
it('closes with the close button and with Escape', () => {})
it('draws ≤5 options as a radio group and sends a choice at once', () => { /* click radio Dry → intents [{ inputKey:'climate', action:'setMode', args:{ mode:'dry' } }] */ })
it('draws 6 or more options as a select row with a next-page arrow', () => { expect(getByRole('button', { name: /Up\/down.*Auto/ })).toBeVisible() })
it('hides a row whose options are empty and a section left with no rows', () => {})
it('draws the remaining half of a pair full width', () => {})
it('hides the More button when no rows are visible', () => {})
it('does not open from an inert widget', () => {})
it('marks a failed row and keeps the others clear', () => { /* feedback.failures['climate/setSwing'] */ })
it('disables every row while the device is unavailable, and stays open', () => {})   // Review Focus 4
it('shows the raw value and lights nothing when the current value is not offered', () => {}) // Review Focus 5 (root row half)
```

- [ ] **Step 2: Run them**

Run: `npm run test --workspace @haku/studio-web -- vitest/drawer.spec.tsx`
Expected: FAIL, because `more` renders nothing.

- [ ] **Step 3: Implement** as decided above. Run `npm install` after the package.json change.
- [ ] **Step 4: Run them**

Run: `npm run test --workspace @haku/studio-web && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit** with `feat(renderer): More drawer shell and rows (HAK-143)`.

---

### Task 5: The list page

**Files:**
- Modify: `packages/renderer-react/src/v2/drawer.tsx`, `packages/renderer-react/src/style.css`
- Test: `apps/studio-web/vitest/drawer.spec.tsx`

**Interfaces:**
- Consumes: `MoreDrawer` and the select row from Task 4.
- Produces: `page` state in `MoreDrawer`, either `{ kind: 'root' }` or `{ kind: 'list'; row: path }`.

**Decisions for this task:**
- **Header on the list page:**
  - The back keycap is `aria-label="Back"` with `chevron-left`.
  - The title is two lines: an eyebrow `{drawer title} · {section label}` (CSS uppercase, small caps), then the row label. `Dialog.Title` stays on the drawer title (the eyebrow's first part) so the dialog's name doesn't change.
  - The ✕ and the divider don't move.
- **Options:**
  - They're a `role="radiogroup"` in a recessed well, 44 px rows.
  - The current option is a raised thumb with the LED.
  - Choosing sends the intent at once, then returns to the root after 250 ms (a `setTimeout`, cleared on unmount).
- **Opening position:** the list opens with `scrollTop` set so the current option is centred where possible, clamped to `[0, scrollHeight - clientHeight]`.
- **Overflow cues:**
  - The fade (`data-fade-top`, `data-fade-bottom`) follows the scroll position.
  - A thin scroll bar shows while there's overflow.
- **One-row drawer:** when the only visible row is a choice with ≥6 options, the drawer opens on its list with no back keycap, and choosing keeps it open.
- **Losing the row:** if the row's options become empty or the row is hidden while its page is open, go back to the root (Review Focus 1).
- **Motion:**
  - The slide uses `transform` 250 ms.
  - With reduced motion (`matchMedia('(prefers-reduced-motion: reduce)')` or `style.lowPower`) there's no transition, set via a `data-motion="none"` attribute that the tests can read.

- [ ] **Step 1: Write the failing tests:**

```tsx
it('a select row opens its list, with a back keycap and the eyebrow', () => { expect(getByText('Living Room · Swing')).toBeVisible(); expect(getByRole('button', { name: 'Back' })).toBeVisible() })
it('choosing on the list sends at once and returns after 250 ms', () => { /* intents length 1 immediately; advanceTimersByTime(250) → select row visible */ })
it('Back returns without sending', () => {})
it('a one-row drawer opens on its list and stays open after a choice', () => {})
it('the list opens scrolled to the current option, clamped', () => { /* jsdom: stub scrollHeight/clientHeight on the well; expect scrollTop */ })
it('returns to the root when the open row loses its options', () => {}) // Review Focus 1
it('swaps pages without motion when reduced motion is set', () => { expect(dialog).toHaveAttribute('data-motion', 'none') })
it('opens at the top and lights nothing when the current value is not offered', () => {}) // Review Focus 5 (list)
```

- [ ] **Step 2: Run them**

Run: `npm run test --workspace @haku/studio-web -- vitest/drawer.spec.tsx`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement** as decided above.
- [ ] **Step 4: Run them**

Run: `npm run test --workspace @haku/studio-web`
Expected: PASS.

- [ ] **Step 5: Commit** with `feat(renderer): drawer list page (HAK-143)`.

---

### Task 6: Long-press

**Files:**
- Create: `packages/renderer-react/src/v2/long-press.ts`
- Modify:
  - `packages/renderer-react/src/v2/widget.tsx` (both tile roots);
  - `packages/renderer-react/src/v2/surface-control.tsx` (mark the − / + keycaps `data-long-press="off"`).
- Test: `apps/studio-web/vitest/long-press.spec.tsx`

**Interfaces:**
- Consumes: `context.openDrawer` from Task 4.
- Produces: `useLongPress(onLongPress: (() => void) | undefined): { onPointerDown; onPointerMove; onPointerUp; onPointerCancel; onClickCapture }`, with constants `longPressMs = 500` and `longPressSlop = 8`.

**Decisions for this task:**
- **Where it listens:** handlers go on the tile root, in the bubble phase for pointer events.
- **Exclusions:** a press whose target is inside `[data-long-press="off"]` is ignored.
- **When it fires:**
  - It calls `onLongPress`.
  - It marks the press as consumed, so `onClickCapture` stops the click that follows. A button's or toggle's tap doesn't fire.
  - It sets `pointer capture` release on the tile, so a slider's drag doesn't continue.
- **Sliders:** a press that already sent a value on pointer-down keeps it (Review Focus 2).
- **No drawer:** with `onLongPress` undefined (no drawer, or inert), the hook returns no handlers.

- [ ] **Step 1: Write the failing tests:**

```tsx
it('holding the tile for 500 ms opens the drawer', () => {})
it('a tap shorter than 500 ms on a button sends and does not open', () => {})
it('a long-press on a button opens the drawer and does not send', () => {})
it('moving more than 8 px cancels the long-press', () => {})
it('holding a stepper + repeats and never opens the drawer', () => { /* advance 1000 ms: several setTarget intents, no dialog */ })
it('a slider held still opens the drawer and sends nothing more on release', () => {}) // Review Focus 2
it('a widget without a drawer ignores long-press', () => {})
it('long-press opens the drawer on a layout with no More button', () => { /* 2x1 */ })
```

- [ ] **Step 2: Run them**

Run: `npm run test --workspace @haku/studio-web -- vitest/long-press.spec.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement** as decided above.
- [ ] **Step 4: Run them**

Run: `npm run test --workspace @haku/studio-web`
Expected: PASS (the range and surface-control specs included).

- [ ] **Step 5: Commit** with `feat(renderer): long-press opens the More drawer (HAK-143)`.

---

### Task 7: Climate 1.3.0

**Files:**
- Modify:
  - `packages/sdk/src/templates.ts` (`Climate`: replace `gear` with `More()` on 4×2 and 4×4);
  - `packages/sdk/builtins/climate.ts`;
  - `apps/display/src/home-fixture.tsx` (if it embeds the Climate package);
  - Studio fixtures that embed Climate JSON (grep for `haku.climate`).
- Create: `apps/server/migrations/v1/0070_climate_drawer.sql` (generated)
- Test: `packages/sdk/test/sdk.test.mjs`, `packages/sdk/test/builtins-migration.test.mjs`

**Decisions for this task:**
- **Release:** `release: '1.3.0'`. Actions become `['setPower', 'setTarget', 'setMode', 'setFanMode', 'setSwing', 'setSwingHorizontal']`. Add preview data for the swing lists so the preview shows a pair.
- **Mode section:** `Choice('Mode', 'climate', 'setMode', bind('climate.mode'), 'climate.modes', { where: ne(item(), 'off'), labels, icons })`.
  - `labels` and `icons` are built from the existing `modes` constant in `climate.ts` (value → label, value → icon), so the names match the Modes setting.
- **Fan section:** `Choice('Fan', 'climate', 'setFanMode', bind('climate.fanMode'), 'climate.fanModes', { labels: { medium: 'Mid' } })`.
- **Swing section:** `Pair(Choice('Up/down', …'setSwing'…'climate.swingModes'), Choice('Left/right', …'setSwingHorizontal'…'climate.swingHorizontalModes'))`.
- **Drawer title:** left as the default.

- [ ] **Step 1: Write the failing test** `Climate 1.3.0 opens mode, fan and swing in its drawer`. It asserts:
  - the section labels are `['Mode', 'Fan', 'Swing']`;
  - the 4×2 and 4×4 trees each contain exactly one `{ type: 'more' }` and no `settings` icon;
  - 2×2 and 2×1 contain none;
  - `validate(pkg)` returns `[]`.
- [ ] **Step 2: Run it**

Run: `node --test packages/sdk/test/*.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement** as decided above, then generate the seed with `node packages/sdk/builtins/seed-sql.ts`. Name the migration as above.
- [ ] **Step 4: Run them**

Run: `node --test packages/sdk/test/*.test.mjs && npm test && npm run typecheck`
Expected: PASS, with `builtins-migration` happy.

- [ ] **Step 5: Commit** with `feat(climate): 1.3.0 with the More drawer (HAK-143)`.

---

### Task 8: Haku DS: the drawer in four themes (Sketch, no code)

**Files:** none in the repo. Work in Sketch, Haku DS doc `37F354C1-4185-4599-A07C-7E8EA390EB53`, page "More drawer · exploration".

- [ ] **Step 1:** Duplicate "A refined" 1–4 into Solid light, Glass dark and Glass light rows, using the Haku DS theme colours for surface, well, thumb, LED and dim.
- [ ] **Step 2:** Screenshot the page with `get_screenshot`. Send it to the owner, and record the per-theme token values (surface, well, thumb, LED, divider) in a `docs/design/display-runtime.md` table (Task 10).
- [ ] **Step 3:** Get the owner's sign-off before Task 9 takes baselines.

---

### Task 9: Fixture and visual baselines

**Files:**
- Create:
  - `packages/renderer-react/src/v2/drawer-fixture.tsx`, exported from `./fixture` as `DrawerFixture`;
  - `apps/studio-web/visual/display-drawer.visual.ts`.
- Modify:
  - `apps/display/src/fixture.tsx` (add the `?drawer` route and a comment line in its header list);
  - `packages/renderer-react/src/style.css` (the token values from Task 8).

**Decisions for this task:**
- **What the fixture shows:** `/display/fixture?drawer&theme=solid-dark|solid-light|glass-dark|glass-light` renders an 800×480 page with a Climate 4×2 and the drawer open. A `&page=root|list|long|one` query parameter picks which drawer state is open.
- **Visual tests:** one screenshot per theme × page (16). The 44 px row spacing is checked with `boundingBox` on the rows of `root` and `list`.

- [ ] **Step 1: Write the visual test** with the 16 screenshots and the spacing assertion.
- [ ] **Step 2: Run it**

Run: `npm run test:visual --workspace @haku/studio-web -- display-drawer.visual.ts`
Expected: FAIL, because there are no baselines yet.

- [ ] **Step 3: Implement the fixture.** Compare it by eye with the Task 8 boards, then create the baselines with `--update-snapshots=all -g "drawer"`.
- [ ] **Step 4: Run the whole visual suite**

Run: `npm run test:visual --workspace @haku/studio-web`
Expected: PASS. Climate's existing baselines change, because the gear became …. Refresh only those with `-g`, and restore any unrelated baselines.

- [ ] **Step 5: Commit** with `test(visual): More drawer in four themes (HAK-143)`.

---

### Task 10: Docs

**Files:**
- Create: `docs/decisions/ADR-039-more-drawer-system-drawn-rows.md`
- Modify:
  - `docs/decisions/README.md` (index row);
  - `docs/decisions/ADR-032-surface-controls-and-widget-finish.md` (a pointer at "More drawer (next slice)" and on the `detail` table row);
  - `docs/sdk/presentation.md` (`drawer`, its row kinds, limits, the `more` node, long-press);
  - `docs/design/display-runtime.md` (shell, list page, dim, motion, theme token table).

- [ ] **Step 1: Write ADR-039.**
  - Status: Accepted (the owner approved the design 2026-12-05).
  - Content: context (ADR-032's plan); the decision (rows as data, centred, Base UI Dialog, long-press rules, feedback per action); the alternatives (detail layout, anchored placement, coss); and consequences (anchored placement parked for large displays).
- [ ] **Step 2: Update the other docs** listed above.
- [ ] **Step 3: Run**

Run: `npm test && npm run typecheck`
Expected: PASS. Docs links are checked by the docs test, if there is one; check that every relative link resolves.

- [ ] **Step 4: Commit** with `docs: ADR-039 More drawer (HAK-143)`.
