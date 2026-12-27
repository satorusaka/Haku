# ADR-028 · Display zoom changes the grid

**Status** · Accepted by the project owner on 29 November 2026 ([HAK-108](https://linear.app/haku-displays/issue/HAK-108)). Amended on 30 November 2026: grids are generated from any screen size, and the contract's spacing is kept ([HAK-117](https://linear.app/haku-displays/issue/HAK-117)). Amended on 2 December 2026: a page may set its own zoom ([Page zoom](#page-zoom)). Amended on 27 December 2026: a display may set its own gutters ([Gutters](#gutters)).

## Context

Displays range from small panels viewed across a room to large monitors seen up close. The 800 × 480 reference has a 10 × 6 grid, and one fixed cell size suits neither extreme.

## Decision

- Each display profile has a **zoom** of 75%, 100% (default), 125%, 150% or 200%.
- Zoom scales the cell pitch, which changes the grid. On the 800 × 480 reference the grids are 13 × 8, 10 × 6, 8 × 5, 7 × 4 and 5 × 3. The display profile contract fixes the exact grids, rounded so that cells stay close to square, with even margins (amended 30 November 2026; see [Generated grids](#generated-grids)).
- The renderer sizes type roles, icons, spacing, corner radius and touch targets from the cell pitch. A widget looks the same at every zoom, only physically larger or smaller. Authors design in cells and roles and never see zoom.
- Zoom is set in Studio as part of the display profile and takes effect when the display is published. Studio shows which widgets no longer fit and keeps them on the work board until they're moved. The device shows the zoom but can't change it.
- Touch targets stay at least 44 × 44 CSS px at 75%. Studio doesn't offer a widget at a footprint where its controls would fall below that size.

## Calibration goes live

Amended on 27 December 2026 (HAK-731), at the project owner's request. Calibrating used to change only the draft, so the display showed its old layout scaled until someone published. It now also publishes the active revision again on the new grid, with the widget versions it pins. The draft is refitted on its own, so unpublished edits stay unpublished. A size or zoom changed in Studio is still part of the draft and waits for a publish.

## Generated grids

Added on 30 November 2026. A profile is a screen size in CSS px plus a zoom, and the grid is derived from them by `generateGrid` in `@haku/contracts`, which the server, Studio and the display share.

- Padding is 12 px and gaps are 8 px on every profile (a display's [Gutters](#gutters) setting changes them only as pages draw). The designs' 15/11 px padding and 10 px gap are retired.
- The target pitch is 78.4 px at 100% (the reference, (800 − 24 + 8) / 10) multiplied by the zoom.
- Each axis is its usable length divided by the target pitch, rounded. One more and one fewer are also tried on each axis, and the pair with the squarest cells nearest the target pitch wins. Cells stretch slightly to fill the screen.
- A grid has 2 to 40 cells per axis. A zoom step outside that is unavailable for the screen.
- The profile stores the screen size, zoom and the derived grid. Publishing fails with `GRID_MISMATCH` if the stored grid isn't the generated one. Revisions published before this keep running unchanged.
- The renderer takes the cell pitch from the profile (the geometric mean of the horizontal and vertical steps).

| Screen | 75% | 100% | 125% | 150% | 200% |
| --- | --- | --- | --- | --- | --- |
| 800 × 480 | 13 × 8 | 10 × 6 | 8 × 5 | 7 × 4 | 5 × 3 |
| 1024 × 600 | 17 × 10 | 12 × 7 | 10 × 6 | 9 × 5 | 7 × 4 |
| 1280 × 800 | 21 × 13 | 16 × 10 | 13 × 8 | 11 × 7 | 8 × 5 |
| 1920 × 1080 | 32 × 18 | 25 × 14 | 20 × 11 | 16 × 9 | 12 × 7 |
| 2560 × 1440 | Unavailable | 32 × 18 | 25 × 14 | 22 × 12 | 16 × 9 |

Portrait screens use the same grids transposed.

## Page zoom

Added on 2 December 2026, at the project owner's request: a page of large controls and a page of small readouts can share one display.

- A page may set its own zoom, one of the same steps. Without one, the page follows the display's zoom, as before. For a Full Page, zoom is the only thing that scales its type (HAK-729), and Studio leaves out the zooms over 100% that leave less room than 590 × 384.
- The page's grid in each orientation is generated from that orientation's profile screen at the page's zoom (`pageProfile` in `@haku/contracts`). The page's placements are laid out and checked against that grid, and the renderer takes the cell pitch from it. Every page stays the display's screen size, except that a Full Page or cover fills the screen it is on (27 December 2026, HAK-758).
- Studio sets it in the Page inspector. Choosing the display's zoom clears it. A change moves the page's placements onto the new grid like a display zoom change does, and asks first when widgets would go to the work board.
- A screen change keeps a page's zoom, on the grid it generates for the new screen. A zoom the new screen has no grid for is dropped, and the page follows the display. Publishing fails with `PAGE_ZOOM_UNAVAILABLE` if a page's zoom has no grid for a profile's screen.
- Revisions without page zooms run unchanged.

## Gutters

Added on 27 December 2026, at the project owner's request: a display can have more or less space between its widgets.

- **Gutters** is a live display setting ([ADR-030](ADR-030-display-settings.md)), set in Studio or on the display: 4, 8 (standard, the default), 12, 16, 20 or 24 px. It applies to every grid page of the display. Full Pages and covers have no gutters.
- It never changes the grid. Stored profiles and published revisions keep 12 px padding and 8 px gaps, and `withGutter` in `@haku/contracts` swaps the spacing as a page draws, on the display and in Studio's previews. Columns, rows and placements stay, so no widget moves and nothing needs publishing.
- The screen's edge keeps its 4 px over the gutter, so the two grow and shrink together.
- A wider gutter comes out of the tiles. `gridPitch` takes the extra off the pitch that type, spacing and corners scale from, so a tile has at least the room its layout was checked with at that scale. A narrower gutter gives the tiles the room and leaves the type as it is.
- A gutter that would take a one-cell tile under 44 px draws narrower, down to the standard 8 px at the least. This happens on small screens at 75% zoom.

## Alternatives

- **Pure magnification** of the 100% layout. This is simpler, but it blurs, overflows small screens and wastes space on large ones.
- **A free cell size.** This creates too many layouts to validate and design for.

## Consequences

- Layouts belong to a profile, so changing zoom can force a re-layout before publishing.
- Footprint sizes (1×1 to 6×4) keep their meaning, so packages don't change.
- The display profile contract, the Studio editor, the OpenAPI and the renderer gain the zoom field.
- Pages gain an optional zoom (2 December 2026). Anything that lays out or draws a page uses its page grid rather than the display profile.
