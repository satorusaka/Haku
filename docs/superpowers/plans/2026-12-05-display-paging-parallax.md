# Display Paging Fix and Background Parallax Implementation Plan

**Status:** Implemented. Kept as a record; don't execute it again.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Swiping between Display pages keeps every visible and adjacent widget mounted, so Media covers and widget state never flash. A second, separate change adds a quarter-speed, 24 px-capped parallax to page-specific image and shader backgrounds.

**Architecture:**
- **Pager.** The pager moves out of `react-entry.tsx` into its own component. It keeps the current, previous and next pages (plus an outgoing page while it slides) as siblings keyed by page id, inside one track, so React never remounts them.
- **Gestures.** A small pure module decides what a release does (flick, snap back, reversal).
- **Renderer.** The renderer holds the last decoded cover and its tint until a new cover decodes.
- **Parallax.** Parallax lifts page backgrounds out of the panes into a stack behind the track. Each layer gets a transform and opacity computed from the swipe.

**Tech Stack:** React 19, TypeScript, Vite, `node --test` for Display units, Vitest + jsdom for renderer units, Playwright for the visual and rehearsal e2e suites.

**Spec:** `docs/superpowers/specs/2026-12-05-display-paging-parallax-design.md` (Jimmy's brief as given).

## What the trace is expected to show (to be confirmed in Task 1)

Reading `apps/display/src/react-entry.tsx` and `packages/renderer-react` on `48e679e` suggests three causes:

- **H1: the tree reshapes on release and on settle.**
  - At rest, the current page renders as a direct child of `.react-display-pager`, and the peeked neighbour sits beside it.
  - On release it moves into a new `.react-display-slide` (keyed by `Date.now()`) and becomes a `.react-display-slide-pane`.
  - On settle it moves back out again.
  - `viewContent` also wraps a non-current page in its own `DisplaySurface` but not the current one.
  - So every page change remounts every widget twice.
- **H2: a remount loses the cover and the tint.**
  - `ArtworkImage` starts as `pending`, and CSS hides `img:not([data-loaded])` until `onLoad`.
  - `useImageColor` starts `undefined`, so the tile drops to the system surface until it samples the cover again.
  - The same reset happens on a real track change, which is the "keep the old cover until the new one decodes" requirement.
- **H3: leaving a Smart Rotate page reloads the snapshot.**
  - A manual page change ends a rotation on the server (`smartRotate.manual`).
  - The stream then sends a `sync` frame (`cleared`).
  - `v1Sync` responds by calling `loading()`, which sets `ready = false`, clears commands and marks widgets stale, and then fetches the snapshot again.
  - A swipe off the Music page while music plays therefore looks like a refresh.
  - A plain page change with no rotation fetches nothing today, and must keep fetching nothing.

## Global Constraints

- Start from current `main` (`48e679e`) in this worktree: `/Users/jimmylye/GitHub/haku-working-dir/haku-paging`.
- "Keep the changes within Display and the shared renderer": touch only `apps/display/**`, `packages/renderer-react/**` and tests and docs. No server or contract changes.
- "A normal page change should not fetch a new widget snapshot."
- Parallax: "roughly one quarter of the foreground speed, capped at 24 CSS pixels", "blend as the swipe progresses".
  - "Keep the shared Display background fixed."
  - "Preserve the existing crop, focal point, dimming, and widget styling."
  - "Hold shader frames during the swipe and resume them when the page settles."
  - "Disable parallax in Low Power and use immediate page changes with reduced motion."
- Preserve: slider gestures, widget taps, keyboard navigation (←, →, Home, S), the Home and Settings buttons, Smart Rotate, idle return, and the click-swallow after a drag.
- The current feel is the reference:
  - commit at `min(120 px, 18% of width)`;
  - 25% resistance past the ends;
  - a 280 ms slide on `cubic-bezier(0.2, 0.8, 0.2, 1)`;
  - a 220 ms snap back.
- Test viewports:
  - 800 × 480 (the reference);
  - 480 × 800 (compact portrait);
  - 1440 × 900 (a wider browser window).
- Two independently reviewable PRs:
  - **A:** the paging fix, branch `satorusaka/display-paging`, Tasks 1–6 (with 3b).
  - **B:** parallax, branch `satorusaka/display-parallax`, cut from A and stacked on it, Tasks 7–9.
- Two-finger trackpad swipes (horizontal `wheel` events) page the Display. This is new: Jimmy asked for it on 2026-12-05.
- Fast flicks must work however few pointer events the browser delivers. That includes a pointerdown followed straight by a pointerup, with no pointermove between.
- Built from main only. Don't read, follow or copy the uncommitted work in `haku-segmented-control`.
- Never push or merge without Jimmy's go-ahead. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never use bare `git stash`.

## Review Focus

1. **Smart Rotate moves the page in the middle of a drag.** The drag should cancel and the rotated page should show without a slide. Test in Task 3.
2. **A republish removes or reorders pages while neighbours are mounted.** The window should drop the missing ids and never render an empty pane. Test in Task 2 (`paneWindow` with an unknown id).
3. **The window is resized or rotated in the middle of a slide.** It should settle on the right page at the new width, with no leftover pixel offset. Test in Task 3.
4. **A new track's cover fails after an earlier cover loaded.** The music-note fallback should show, not the stale previous cover. Test in Task 4.
5. **Neighbouring pages with shader backgrounds on a weak device.** Only the settled current page animates, and adjacent pages hold one frame. Test in Task 7.

---

### Task 1: Same-display harness, trace and "before" recording

**Files:**
- Create: `apps/studio-web/e2e/display-paging.e2e.ts`
- Create: `docs/design/reviews/display-paging/findings.md`

**Interfaces:**
- Produces: the published display used for every before-and-after comparison.
  - Pages, in order: Home (Media 4×4 bound to the media fixture, as in `smart-rotate.e2e.ts`), Photo (image background with focus `{x:0.3,y:0.4}` and `dim: 30`) and Glow (`meshGradient` shader background).
  - The display default background is a solid colour.
- Produces: one gesture script, `runGestures(page)`, for every viewport:
  - a slow drag 60 px and release;
  - a flick of 40 px in 80 ms;
  - a 200 ms drag past the threshold, then a reversal;
  - two swipes back to back with no settle between them;
  - keyboard → then ←;
  - the Home button.

- [ ] **Step 1: Write the regression**

  The test is "the Media cover stays the same loaded element and no snapshot is fetched through a swipe and return". It runs at each of the three viewports.
  - Tag the cover: `await cover.evaluate(img => (img as any).__probe = 1)`, using `.hd2-artwork-backdrop img` or `.hd2-image[data-artwork] img`.
  - Count requests to `/api/v1/runtime/snapshot`.
  - Swipe to Photo and back with `page.mouse`.
  - Assert:
    ```ts
    expect(await cover.evaluate(img => (img as any).__probe)).toBe(1)
    await expect(cover).toHaveAttribute('data-loaded', '')
    expect(snapshotRequests).toBe(0)
    ```
  - Record video with `use: { video: 'on' }` for this file.

- [ ] **Step 2: Run it on `main` to capture "before"**

  Run: `npm run rehearse --workspace @haku/studio-web -- display-paging.e2e.ts`

  Expected: FAIL on `__probe` (the cover was remounted).

  Copy the videos to `docs/design/reviews/display-paging/before-<viewport>.webm`.

- [ ] **Step 3: Trace and write `findings.md`**

  Install a `MutationObserver` that logs mounts and unmounts of `.hd2` and `img` during drag, release and settle, and run with Smart Rotate active (fixture playing) and inactive.

  For each of H1–H3, record "confirmed" or "refuted", with the log lines as evidence. Any refuted hypothesis becomes a ledger `Ruling:` that changes Tasks 2–5 before they start.

- [ ] **Step 4: Commit** the harness (marked expected-to-fail until Task 6), the findings and the before videos.

  `git commit -m "test(display): same-display paging harness and before trace"`

### Task 2: A pager that keeps its panes mounted

**Files:**
- Create: `apps/display/src/pager-layout.ts`, `apps/display/src/pager.tsx`
- Modify: `apps/display/src/react-entry.tsx`. Replace the `drag`/`settling`/`slide`/`peek` state and the pager JSX with `<Pager>`. `goTo`, `move` and `goHome` call into it.
- Modify: `apps/display/src/react-runtime.css`. Replace the `.react-display-slide*` rules with `.react-display-track` / `.react-display-pane`.
- Modify: `apps/display/src/fixture.tsx`. Add a `?paging` mode with three fake pages (Media with a local artwork asset, an image background and a shader background) rendered through `<Pager>`.
- Test: `apps/display/test/pager-layout.test.mjs`, `apps/studio-web/visual/display-paging.visual.ts`

**Interfaces:**
- Produces:
  ```ts
  type PaneSlot = { view: string; slot: number }
  /** The panes to keep mounted: current at slot 0, its neighbours at ±1, and an outgoing view at -step while it slides. */
  function paneWindow(input: { order: string[]; position: number; outgoing?: { view: string; step: 1 | -1 } }): PaneSlot[]
  ```
  `order` includes `'#settings'` last.
- Produces:
  ```ts
  <Pager views={PaneSlot[]} offsetPx={number} animate={'slide' | 'snap' | false} onSettled={() => void} render={(view, current: boolean) => ReactNode} />
  ```
  - Panes are keyed by `view`.
  - Each pane is wrapped in its own `DisplaySurface` with that page's style, including the current page, so becoming current never changes the tree.
  - The track's transform is `translateX(calc(${-slot} * 100% + ${offsetPx}px))`.

- [ ] **Step 1: Write the failing unit tests**

  ```js
  paneWindow({ order: ['a','b','c','#settings'], position: 1 })
  // → [{view:'a',slot:-1},{view:'b',slot:0},{view:'c',slot:1}]

  // At the ends: no slot -1 at position 0, and Settings at +1 from the last page.

  paneWindow({ order: ['a','b','c'], position: 0, outgoing: { view: 'c', step: -1 } })
  // Home from c: c at slot 1 while it slides, a at 0, b dropped (outgoing takes its side)

  // Review Focus 2: an outgoing view not in order is dropped
  paneWindow({ order: ['a','b'], position: 0, outgoing: { view: 'gone', step: 1 } })
  // → no 'gone'
  ```

- [ ] **Step 2: Run them.** Run `node --test apps/display/test/pager-layout.test.mjs`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `paneWindow`, `<Pager>`, the CSS and the `react-entry.tsx` wiring.

  A page change that doesn't come from `goTo` (Smart Rotate, idle return, a republish) sets `animate: false`, so it's instant, as today. Reduced motion always sets `animate: false`.
- [ ] **Step 4: Write the browser regression** in `display-paging.visual.ts`, against `/display/fixture?paging` at 800 × 480.
  - Tag the cover element, swipe to page 2 and back with `page.mouse`, and assert it's the same element with `data-loaded`.
  - Assert the count of artwork-URL requests is unchanged.
  - Assert the cover's tile keeps `--hd2-custom` (the tint) on every frame of the swipe: sample it in a `requestAnimationFrame` loop and require no frame without it.
- [ ] **Step 5: Run the suites.**
  - `node --test apps/display/test`
  - `npx playwright test visual/display-paging.visual.ts --project=desktop-1440` (from `apps/studio-web`)

  Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "fix(display): keep visible and adjacent pages mounted while paging"`

### Task 3: Flicks, snap-back, reversals and successive swipes

**Files:**
- Create: `apps/display/src/pager-gesture.ts`
- Modify: `apps/display/src/pager.tsx` / `react-entry.tsx` (pointer handlers)
- Test: `apps/display/test/pager-gesture.test.mjs`, `apps/studio-web/visual/display-paging.visual.ts`

**Interfaces:**
- Produces:
  ```ts
  /** Pointer samples from the last 100 ms give the release velocity in px/ms. */
  function releaseVelocity(samples: { x: number; t: number }[]): number
  /** +1 next, -1 previous, 0 snap back. */
  function releaseStep(input: { dx: number; velocity: number; width: number }): -1 | 0 | 1
  ```
- Produces: `Pager` reads the track's live `translateX` on `pointerdown` during a slide or snap. It drops the transition and carries on from that offset, so a second swipe starts where the page is.

Fast flicks (Jimmy: a flick must never be lost):
- The release point is a sample, and the direction lock is decided at release if no move decided it.
- Samples come from `getCoalescedEvents()` when the browser offers it.
- The velocity of a gesture that lasts 0 ms is taken over 8 ms, never `Infinity` or `NaN`.

Thresholds:
- **Distance:** `|dx| ≥ min(120, 0.18·width)`, as today.
- **Flick:** `|velocity| ≥ 0.35` and `|dx| ≥ 16`, in the same direction.
- **Reversal:** a velocity of `≥ 0.35` against `dx` snaps back, however far the drag went.

- [ ] **Step 1: Write the failing tests**

  ```js
  releaseStep({ dx: -40, velocity: -0.6, width: 800 })   // → 1 (flick)
  releaseStep({ dx: -60, velocity: -0.05, width: 800 })  // → 0 (slow, short)
  releaseStep({ dx: -130, velocity: -0.1, width: 800 })  // → 1 (distance)
  releaseStep({ dx: -200, velocity: 0.5, width: 800 })   // → 0 (reversal)
  releaseStep({ dx: 10, velocity: 0.9, width: 800 })     // → 0 (under 16 px: a tap that wobbled)
  releaseVelocity([{x:0,t:0},{x:-40,t:80}])              // → -0.5
  releaseVelocity([{x:0,t:0},{x:-40,t:0}])               // → -5 (0 ms is taken as 8 ms, finite)
  releaseVelocity([{x:0,t:0}])                           // → 0
  ```

- [ ] **Step 2: Run them.** Run `node --test apps/display/test/pager-gesture.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** the two functions and wire them into the pointer handlers. Keep the 10 px direction lock, the 1.2 horizontal bias, pointer capture, the resistance at the ends and the click-swallow.
- [ ] **Step 4: Add browser tests** to `display-paging.visual.ts`:
  - A flick of 40 px in 80 ms advances. A 60 px drag over 600 ms snaps back.
  - **Fast flicks:**
    - `mouse.down` then `mouse.move(-80, steps: 1)` then `mouse.up`, with no waits, advances.
    - A pointerdown dispatched straight before a pointerup 60 px away (no move) advances.
    - Five fast flicks in a row advance five times (to Settings at most). Run this at all three viewports.
  - A second swipe 100 ms after the first lands two pages over. The covers' `__probe` survives.
  - Dragging a slider widget's track 200 px sideways changes its value and doesn't page.
  - A tap on a switch toggles it. A drag that starts on the switch pages and doesn't toggle it.
  - Touch: dispatch pointer events with `pointerType: 'touch'` via `locator.dispatchEvent`. The flick advances.
  - ← → and Home work. With `reducedMotion: 'reduce'` the page changes with no transition: the track's computed `transition-duration` is `0s`.
  - **Review Focus 1:** a Smart Rotate page change while the pointer is down. The fixture exposes `window.__rotate(pageId)` in `?paging` mode. The drag cancels, the new page shows at offset 0, and the next pointermove doesn't move the track.
  - **Review Focus 3:** resize from 800 × 480 to 480 × 800 in the middle of a slide. After settling, the track's transform is `translateX(calc(0 * 100% + 0px))` and the page is the target.
- [ ] **Step 5: Run.** `node --test apps/display/test`, then the visual file. Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(display): flick, reversal and successive swipes"`

### Task 3b: Two-finger trackpad swipes

**Files:**
- Create: `apps/display/src/wheel-paging.ts`
- Modify: `apps/display/src/react-entry.tsx` (a `wheel` listener on `main`, passive: false)
- Test: `apps/display/test/wheel-paging.test.mjs`, `apps/studio-web/visual/display-paging.visual.ts`

**Interfaces:**
- Produces:
  ```ts
  createWheelPaging(options: {
    width: () => number
    onDrag(px: number): void
    onRelease(step: -1 | 0 | 1): void
  }): { wheel(event: { deltaX: number; deltaY: number; deltaMode: number; timeStamp: number }): boolean }
  ```
  `wheel()` returns true when it took the event, and the caller then calls `preventDefault`.
- **Behaviour:**
  - Takes only events where `|deltaX| > |deltaY|`, and `deltaMode` 0 (pixels), so mouse wheels and vertical scrolls are left alone.
  - Accumulates `-deltaX` into a drag offset that follows the fingers, with the same resistance at the ends.
  - A gesture ends after 120 ms without events. It then releases through `releaseStep` with the velocity of the last 100 ms.
  - Momentum events that arrive after a release are ignored until 200 ms of quiet, so one swipe never pages twice.
  - Swipes over a slider or the More drawer are left alone (`closest('.hd2-range, [role="dialog"]')`).

- [ ] **Step 1: Write the failing tests**, with fake timers:
  - Ten events of `deltaX: 12` over 100 ms, then quiet: `onRelease(1)`.
  - Events of `deltaX: 2` over 600 ms (40 px, slow): `onRelease(0)`.
  - `deltaY`-dominant events: `wheel()` returns false.
  - A momentum tail of 20 events after a release: no second `onRelease`.
  - `deltaMode: 1` (lines): returns false.
- [ ] **Step 2: Run them.** `node --test apps/display/test/wheel-paging.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** and wire it to the same drag and release path as the pointer.
- [ ] **Step 4: Add a browser test.** `page.mouse.wheel(30, 0)` ten times, 10 ms apart, advances one page and the cover's `__probe` survives. A vertical wheel over a scrollable Settings page still scrolls it.
- [ ] **Step 5: Run.** Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(display): page with two-finger trackpad swipes"`

### Task 4: Keep the cover and tint until the new cover decodes

**Files:**
- Modify: `packages/renderer-react/src/v2/artwork.tsx`, `packages/renderer-react/src/v2/widget.tsx` (`useImageColor`, the artwork backdrop), `packages/renderer-react/src/v2/primitives.tsx` (the `image` case for Media artwork)
- Test: `apps/studio-web/vitest/artwork.spec.tsx`

**Interfaces:**
- Produces:
  ```tsx
  <ArtworkImage src={string} lazy?={boolean} />
  ```
  It is no longer keyed by `src` at the call sites.
  - It keeps showing the last decoded `src` (`data-loaded`) while it preloads the new one with `new Image()` + `decode()`, then swaps.
  - If the new `src` fails, or is empty, it renders nothing, so the existing music-note fallback shows.
  - A module-level `Set` of decoded URLs lets a remount show `data-loaded` on its first render.
- Produces: `useImageColor(url)` returns the last sampled colour until the new URL's colour is sampled. A module-level `Map<url, hex>` answers instantly on a remount.

- [ ] **Step 1: Write the failing tests**, with jsdom `Image` stubbed so `decode()` resolves or rejects under test control:
  - 'keeps the previous cover, loaded, until the next one decodes': render `a.jpg`, decode it, rerender `b.jpg`. The `img` src is still `a.jpg` with `data-loaded`. Resolve b. The src becomes `b.jpg`.
  - 'a new cover that fails shows the fallback, not the old cover' (**Review Focus 4**): reject b. No `img`, and the music icon is visible (no `img[data-loaded]` sibling).
  - 'a remount of a decoded cover is loaded on its first render': unmount, then mount `a.jpg`. `data-loaded` is present synchronously.
  - 'the tint holds across a track change': `useImageColor` returns `#112233` for a; with url b pending it still returns `#112233`.
- [ ] **Step 2: Run them.** Run `npx vitest run vitest/artwork.spec.tsx` (from `apps/studio-web`). Expected: FAIL.
- [ ] **Step 3: Implement.** Drop `key={src}` / `key={bg.artwork.src}` around `ArtworkImage`. The crossfade `Transition` stays keyed on the shown src, so it runs only when the swap happens.
- [ ] **Step 4: Run** the vitest file and `npx playwright test visual/widget-language.visual.ts --project=desktop-1440` (Media baselines). Expected: PASS, with no baseline changes.
- [ ] **Step 5: Commit.** `git commit -m "fix(renderer): hold the cover and tint until the next cover decodes"`

### Task 5: A same-revision sync doesn't blank the widgets

Only if Task 1 confirmed H3. Otherwise ledger a ruling and skip it.

**Files:**
- Modify: `apps/display/src/v1Sync.ts`
- Test: `apps/display/test/v1-sync.test.mjs`

**Interfaces:**
- Produces: `v1Sync` calls `options.loading()` only when the `sync` frame's `revisionId` differs from the current snapshot's, or there is none. For the same revision it fetches quietly and applies the result when it arrives. Readiness and widget state stay as they are.

- [ ] **Step 1: Write the failing tests**
  - 'a sync for the revision on screen reloads without marking the display loading': apply rev r1 v3, then receive `syncFrame('r1', 3)`. `loading` was called 0 times, and after `resolve(snapshot('r1', 3))` the view is applied once.
  - 'a sync for a new revision still marks loading': receive `syncFrame('r2', 0)`. `loading` was called once.
- [ ] **Step 2: Run them.** `node --test apps/display/test/v1-sync.test.mjs`. Expected: the first test FAILS.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node --test apps/display/test`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "fix(display): a same-revision sync reloads quietly"`

### Task 6: Verify paging, "after" recording, PR A

- [ ] **Step 1:** Run `npm run typecheck`, `npm run build --workspace @haku/display`, `npm test`, and from `apps/studio-web`, `npx playwright test visual/display-*.visual.ts visual/widget-language.visual.ts --project=desktop-1440`. Expected: all PASS.
- [ ] **Step 2:** Run the Display regression suite:
  ```bash
  npm run rehearse --workspace @haku/studio-web -- react-display.e2e.ts smart-rotate.e2e.ts display-paging.e2e.ts
  ```
  Expected: PASS at all three viewports, with no snapshot requests on a plain swipe.
- [ ] **Step 3:** Copy the videos to `docs/design/reviews/display-paging/after-<viewport>.webm`. Add `docs/design/reviews/display-paging/README.md`, a before/after table linking them.
- [ ] **Step 4:** Update `docs/design/display-runtime.md` (paging: what stays mounted, the flick and reversal rules). Commit.
- [ ] **Step 5:** Final whole-branch review (subagent). Then ask Jimmy before pushing. On his go-ahead, push and open PR A with the before/after table.

### Task 7: Hold the shader frame while a page moves

Branch `satorusaka/display-parallax`, cut from `satorusaka/display-paging`.

**Files:**
- Modify: `packages/renderer-react/src/v2/shader-canvas.tsx`, `packages/renderer-react/src/v2/background.tsx`, `packages/renderer-react/src/index.tsx` (`DisplayGrid` passes it through)
- Test: `apps/studio-web/vitest/shader-frame.spec.tsx`

**Interfaces:**
- Produces: `useShaderFrame(background, animates, paused: boolean)`, exported for tests.
  - While `paused`, it stops requesting frames and keeps `elapsed`.
  - Unpausing resumes from the same `elapsed`. It never resets to frame 0. Only `animates: false` does that.
- Produces: `<DisplayBackground paused?>` and `<DisplayGrid backgroundPaused?>`.

- [ ] **Step 1: Write the failing tests**, with a fake `requestAnimationFrame` clock:
  - Advance 1000 ms animating, pause, advance 1000 ms: the frame is unchanged.
  - Unpause and advance 100 ms: the frame is just past the paused value, not 100 ms.
  - **Review Focus 5:** a `DisplayGrid` with `backgroundPaused` requests no animation frames.
- [ ] **Step 2: Run them.** `npx vitest run vitest/shader-frame.spec.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** The pager passes `paused` for any pane that isn't the settled current page, and for the current page while a drag or slide runs.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(renderer): hold shader frames while a page moves"`

### Task 8: Parallax for page-specific backgrounds

**Files:**
- Create: `apps/display/src/parallax.ts`
- Modify: `apps/display/src/pager.tsx`, `apps/display/src/react-entry.tsx`, `apps/display/src/react-runtime.css`
- Test: `apps/display/test/parallax.test.mjs`, `apps/studio-web/visual/display-paging.visual.ts`

**Interfaces:**
- Produces:
  ```ts
  /** A page background's place while its pane is offsetPx from centre (negative: to the left). Null means no parallax. */
  function parallax(input: { offsetPx: number; width: number; lowPower: boolean }): { x: number; opacity: number } | null
  ```
  - `x = clamp(offsetPx * 0.25, -24, 24)`
  - `opacity = 1 - min(1, |offsetPx| / width)`
  - Low Power returns `null`.
- Produces: in the pager, each mounted page with its own image or shader background draws it in a `.react-display-page-backgrounds` stack behind the track. Its `DisplayGrid` gets `transparent`.
  - Each layer uses the same `DisplayBackground`, at the same size, crop, focus and dim.
  - Its `transform` and `opacity` come from `parallax` on every pointermove and animate with the track's transition.
  - Pages on the display default background draw nothing in the stack. The shared `.react-display-fixed-background` layer stays where it is, untransformed.
- When `parallax` returns `null` (Low Power), page backgrounds stay inside their panes, as after Task 2.

Edges: at rest every layer sits at `x = 0` and `opacity` 1 or 0, so the crop is unchanged. During a swipe the layer can shift by up to 24 px. The strip it uncovers shows the other page's layer fading in beneath it, or the shared background. Nothing is scaled, so the crop and focal point never change.

- [ ] **Step 1: Write the failing tests**

  ```js
  parallax({ offsetPx: -40, width: 800, lowPower: false })   // → { x: -10, opacity: 0.95 }
  parallax({ offsetPx: -400, width: 800, lowPower: false })  // → { x: -24, opacity: 0.5 }
  parallax({ offsetPx: 0, width: 800, lowPower: false })     // → { x: 0, opacity: 1 }
  parallax({ offsetPx: -400, width: 800, lowPower: true })   // → null
  ```

- [ ] **Step 2: Run them.** `node --test apps/display/test/parallax.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Add browser tests** to `display-paging.visual.ts`:
  - Mid-drag (−200 px at 800 × 480), the Photo page's background layer has `transform: translateX(-24px)`-equivalent matrix and opacity 0.75. The fixed background's transform is `none`.
  - At rest the Photo background's `img` has the same `object-position` (`30% 40%`) and dim opacity (`0.3`) as on `main`.
  - Low Power (`?paging&lowPower`): no `.react-display-page-backgrounds` layer moves; the backgrounds travel with their panes.
  - Reduced motion: no transition, and no layer is ever mid-opacity.
  - Settled screenshots of each page at 800 × 480 match the Task 2 baselines, so nothing changed at rest.
- [ ] **Step 5: Run.** `node --test apps/display/test` and the visual file. Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(display): swipe-driven parallax for page backgrounds"`

### Task 9: Verify parallax, recording, PR B, preview

- [ ] **Step 1:** Run the same commands as Task 6, Steps 1–2. Expected: all PASS.
- [ ] **Step 2:** Record `display-paging.e2e.ts` again and save it as `docs/design/reviews/display-paging/parallax-<viewport>.webm`. Extend the README table.
- [ ] **Step 3:** Update `docs/design/display-runtime.md` with the parallax rules. Commit.
- [ ] **Step 4:** Final whole-branch review. Ask Jimmy before pushing. On his go-ahead, push and open PR B against PR A's branch.
- [ ] **Step 5:** Preview: run `npm run serve:disposable --workspace @haku/studio-web` from this worktree, publish the Task 1 display, and give Jimmy the printed `https://` loopback origin, the paired display URL and the Owner credentials it prints.
