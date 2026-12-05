# Display paging: before and after

The same display, browser, viewports and gestures (`apps/studio-web/e2e/display-paging.e2e.ts`): a swipe from Home
(a playing Media 4×4) to Photo (its own image background) and Glow (a shader), then back. Before is `main` at
`48e679e`; after is this branch. Why the widgets flashed is in [findings.md](findings.md).

| Viewport | Before | After | With parallax |
|---|---|---|---|
| 800 × 480 | ![before](before-800x480.webp) | ![after](after-800x480.webp) | ![parallax](parallax-800x480.webp) |
| 480 × 800 | ![before](before-480x800.webp) | ![after](after-480x800.webp) | ![parallax](parallax-480x800.webp) |
| 1440 × 900 | ![before](before-1440x900.webp) | ![after](after-1440x900.webp) | ![parallax](parallax-1440x900.webp) |

With parallax (the second change), Photo's and Glow's own backgrounds stay behind the sliding widgets, moving a
quarter as far (24 px at most) and crossfading, while Home's display background stays put.

| Check, at each viewport | Before | After |
|---|---|---|
| The cover is the same element after a swipe to Photo and back | no | yes |
| The cover is loaded after the return | yes | yes |
| Snapshot requests during that swipe and return | 0 | 0 |

The browser regression `apps/studio-web/visual/display-paging.visual.ts` checks the same at the three sizes without
a server, and the cover's tint on every frame of the swipe, flicks, reversals, successive swipes, trackpad swipes,
sliders and switches, keys, Smart rotate mid-drag, a resize mid-slide and reduced motion.
