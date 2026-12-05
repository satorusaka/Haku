# Why widgets flash when the Display changes page

Traced on `main` at `48e679e` with `apps/studio-web/e2e/display-paging.e2e.ts`:
- one published display at 800 × 480, 480 × 800 and 1440 × 900, with three pages:
  - Home: a playing Media 4×4 with its cover;
  - Photo: its own image background;
  - Glow: its own shader background.
- Smart rotate is off.
- Mounts and unmounts of widgets and images were logged against the gesture phase (drag, release, settle).

Recordings: `before-800x480.webp`, `before-480x800.webp`, `before-1440x900.webp` (animated WebP, 24 fps).

## Result on `main`

| Check | 800 × 480 | 480 × 800 | 1440 × 900 |
|---|---|---|---|
| The cover is the same element after a swipe to Photo and back | no | no | no |
| The cover is loaded after the return | yes | yes | yes |
| Snapshot requests during that plain swipe and return | 0 | 0 | 0 |

## Causes

1. **Confirmed: the page tree changes shape on release and on settle.**
   - The trace shows `widget Now playing` and its cover image removed and added at `release`, and again at `settle`.
   - At rest, the current page renders straight inside the pager.
   - A page change moves it into a new slide element (keyed by `Date.now()`), and then back out when the slide ends.
   - The current page is also the only one not wrapped in its own `DisplaySurface`.
   - Each move makes React mount every widget on the page again.
2. **Confirmed: a remount loses the cover and its tint.**
   - A new `ArtworkImage` is hidden until its `load` event.
   - The tile's sampled colour starts empty, so the tile shows the plain system surface until the cover is sampled again.
   - That is the visible flash. A real track change goes through the same reset.
3. **Not seen in this trace (Smart rotate off), confirmed by reading the code: leaving a Smart Rotate page reloads the snapshot.**
   - A manual page change ends the rotation on the server, which sends a `sync` frame.
   - `v1Sync` responds by calling `loading()`, which marks every widget stale, and then fetches the snapshot again.
   - A plain page change fetches nothing (0 requests above).
4. **New: neighbouring pages are drawn in Low Power style.**
   - `viewContent` styles every page that isn't current with `displayStyle(…, true)`, and the last argument turns Low Power on.
   - Their image background therefore loads the 640 px version (`renditions/640` in the trace).
   - When the page becomes current it switches to the 1280 px version, and any Low Power differences in its widgets switch at the same moment.
   - The Photo background reloads on every arrival.

## Consequences for the fix

- The pager keeps current, previous, next and Home mounted, keyed by page, inside one track that never changes shape.
- Every page gets its own `DisplaySurface`, with that page's style and the real Low Power setting.
- Shaders on pages that aren't current are held through a `paused` prop instead of the Low Power style. That work moves ahead of the pager change into PR A, since the pager needs it.
- Covers and tints hold until the next cover decodes.
- A sync for the same revision reloads without marking widgets stale.
