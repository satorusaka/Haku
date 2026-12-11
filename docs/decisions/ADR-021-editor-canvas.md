# ADR-021 · Studio editor canvas on React Flow

**Status** · Accepted on 24 November 2026, after a spike the project owner judged successful.

## Context

[ADR-017](ADR-017-production-frontend.md) sets the production stack but leaves the display editor's canvas library open. The designed editor (Haku Flows E1–E5 and X6, [design direction](../design/direction.md#display-editor)) shows every page of a display side by side on a pannable, zoomable canvas. Widgets snap to each page's fixed grid, move between pages, and resize only through supported footprints. A Landscape / Portrait toggle switches the whole canvas ([ADR-019](ADR-019-display-level-orientation.md)). Unplaced widgets float on the canvas outside the pages and block publishing.

A throwaway spike built this editor on React Flow 13.0.3 with Zustand and the 800 × 480 Kitchen panel sample (three pages, both orientations). It covered snapping, refusals with reasons, moves between pages, group moves, resizing through allowed footprints, the orientation toggle, parking, publish gating, keyboard moves and shortcuts, the Add palette, undo and redo, a list panel and inspector kept in sync, and a faked version conflict. The project owner used it by hand and judged it successful.

## Decision

- Build the Studio display editor's canvas on **React Flow** (`@xyflow/react`, MIT), pinned to an exact version.
- **Haku owns the model.** The draft (pages, widget instances, per-orientation placements and parked positions) lives in the editor store. React Flow nodes are derived from it on every render, and only transient drag positions are kept locally. Nodes are controlled and carry explicit sizes from the grid model.
- **Grid rules are pure, tested functions** in a shared package, so the server and the MCP authoring path can apply the same checks: cell geometry, point-to-cell, fit, overlap, single and group placement checks, allowed footprints, first free cell (including after a given cell), unplaced widgets per orientation, publishability, layout generation for a newly enabled orientation, and auto arrange (unplaced widgets fill free cells on their own page, then other pages, then new pages, never moving or shrinking a placed widget). Grid geometry comes from the display profile contract.
- **Widgets render through the shared renderer** inside canvas nodes, at true display pixels. [Studio’s Coss UI components](ADR-022-studio-component-system.md) serve the editor chrome (toolbar, inspector, palette, menus). The renderer uses the Haku Display design system inside each node.
- **The editor is a lazy-loaded Studio route.** React Flow adds about 85 KB gzipped, so only the editor loads it.
- **Hide React Flow's attribution** on the canvas (project owner's decision). React Flow asks projects that hide it to subscribe to React Flow Pro; its MIT licence doesn't require the attribution.
- **Fallback:** if React Flow blocks a required behaviour, use dnd-kit with react-zoom-pan-pinch. The model, store and grid rules don't depend on React Flow and carry over unchanged.

## Alternatives and consequences

A hand-built canvas (dnd-kit plus a pan and zoom library) avoids the dependency but needs pan and zoom, hit-testing, box selection, node toolbars and drag plumbing built and maintained in house: roughly two to three times the spike's code. tldraw needs a licence key, Konva renders to a canvas rather than DOM, which would bypass the shared DOM renderer, and grid-layout libraries reflow neighbours, which ADR-002 rules out.

React Flow's own model is a graph of nodes and edges. Haku uses it as a canvas shell only: no edges, handles or connections, and selection, drag targets, refusals and undo come from Haku's store. The spike found several React Flow 13 behaviours to code for:

- `onNodesChange` receives a `NodeChangeset`.
- Controlled nodes need measured sizes before they can be dragged.
- Click selection must be handled explicitly with a controlled model.
- Fit padding numbers are pixels, so use percentage strings.
- Selected nodes are lifted in z-order, so overlays such as target footprints need a higher z-index.
- The background pattern scales with zoom, so constant-spacing canvas dots are drawn separately.

Text in widgets is unreadable at low zoom (labels at about 7 px at 55%), as in any design tool. The editor offers a 100% "zoom to display" view where one display pixel is one CSS pixel. Drag smoothness and text crispness should be rechecked on 1× screens during implementation.
