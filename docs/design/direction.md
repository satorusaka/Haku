# Haku design direction

**Status:** Current design direction, agreed in planning from 21 November 2026 and last updated on 24 November 2026. It replaces the Design Language v0.1 look (charcoal and apricot). The design is built in Sketch: the **Haku DS** library and the **Haku Flows** file in the Haku Sketch workspace. Code uses the [implementation handoff](handoff/README.md). The dated record of how the Sketch files were built is in the [Sketch build log](sketch-log.md).

Accepted ADRs stay authoritative. Where this page and an ADR disagree, the ADR wins and this page needs fixing.

## Summary

Haku is one system with two expressions, connected by the dot and the tick.

- **Studio** is a precise instrument for the owner: flat, dense and quiet.
- **Display** is an instrument in the room. Each widget has a tactile body with a high-contrast readout, so it reads at a glance.
- **Shared:** Geist and Geist Mono, semantic colour tokens (dark and light), Hugeicons Stroke Rounded, a 4 px spacing base, and a calibration motif of dots for data and state and ticks for measurement and editing.

## Studio

References: NetBird, Cloudflare dashboard, Linear, Vercel. Borrow their structure, never their identity. No orange accent.

- **Accent:** Jade (dark `#4cd2ab`, light `#008668`), used only for actions, selection and focus. Text and borders use an opacity-based hierarchy.
- **Shell:** top bar (logo, breadcrumb, server status, notifications, avatar) and a grouped, collapsible sidebar (Workspace, Connect, Administration). Editor screens use the top bar without a sidebar, with the title next to the logo.
- **Page header:** breadcrumb → title → one-line description with "Learn more" → toolbar (search with a ⌘K hint, filters, refresh, primary action on the right).
- **Tables:** header and toolbar keep the content padding; the table runs edge to edge with a tinted header band, uppercase sortable mono labels, compact cells (tags, status dots, toggles) and a ⋮ menu per row.
- **Detail pages:** tabs under the header, cards of key-value rows, actions in the header.
- **Overlays:** dialogs for short decisions, named destructive confirmations, sheets for side editing, bottom sheets on phones.
- **Radius:** badge 4, control 6, panel 10, dialog 14.
- **Breakpoints:** 1440, 768 and 390. Phones cover monitoring, device control, pairing and integrations; the editor needs at least a tablet in landscape (1024) and is a read-only preview on a phone.
- **Empty states:** a short reason and one primary action for every list page.

### Roles and household

- Owner and Editor (ADR-015). There's no global Space switcher: Space-scoped tables get a Space column and filter, and the Spaces page has per-Space Displays, Members and Shared resources tabs.
- Editors don't see Owner-only areas (Integrations, Extensions, People, Activity, Settings). On shared screens, Owner-only actions are disabled with a tooltip that names the Owner.
- **Device control** follows [ADR-018](../decisions/ADR-018-integration-write-policy.md): each integration has an Owner-only "Allow device control" setting, off by default. There are no per-widget approvals. Editors bind and publish controls; with writes off, a control shows live state as a read-only readout. Display detail has a Controls tab listing each published control as Enabled, Waiting for state or Read-only.

### Integrations and Extensions

- Each connection is its own integration (for example Home Assistant · Home and · Cabin).
- **Extensions** is the single catalog for widget and integration bundles: Browse (Curated = Haku's index, Custom = a repository the Owner added), Installed and Sources. The design is on Flows page 13 (HAK-88); the model is proposed in ADR-020 (PR #91).
- **Add integration** shows built-in kinds (Home Assistant, external adapter) plus connectors from installed extensions, and links to Extensions.

### Display editor

- A dotted canvas workspace (pan and zoom) shows all of a display's pages side by side, each in a bezel with a label row (number, name, Home badge, ⋯). Widgets always snap to the page's fixed grid.
- A Landscape / Portrait toggle at the top left switches the whole canvas when the display enables both orientations ([ADR-019](../decisions/ADR-019-display-level-orientation.md)).
- Widgets that don't fit a layout are Unplaced: they float on the canvas outside the pages, are kept in the draft, and block publishing until placed or removed.
- Floating bottom toolbar: Add widget · Add page │ select / hand │ undo / redo │ zoom │ fit. Top right: Cancel · **Review & publish (n)** · **Live | Draft**.
- The widget picker follows the macOS Control Center editor: categories on the left, live previews at real footprints on the right, multi-select, and a "From extensions" category.
- The grid (hairlines and intersection dots) shows only on the page being edited or dragged onto.
- The canvas is React Flow, used as a shell around Haku's own model and shared grid rules, with dnd-kit as the fallback ([ADR-021](../decisions/ADR-021-editor-canvas.md), proposed after a successful spike).

## Display runtime

Primary reference: SPEC-01/HARDWARE. Learn its principles; never recreate its components.

- **Widget anatomy:** body (chassis) → content → **readout well** (a recessed, high-contrast area for the key value) → controls → **LED indicator**.
- **The accent is an LED, not a fill.** "On" means something lights up: a lit dot, lit segments, or lit numerals. Whole tiles aren't tinted.
- **Motifs:** dot-matrix for meters, progress, bar graphs and calendars; tick rulers for sliders, scales and calibration.
- **Type:** uppercase mono labels with wide tracking, big light-weight numerals for values. Labels stay at least 13–14 px at 800 × 480 with AA contrast.
- **Tactile controls:** keycap buttons with visible pressed depth, plus sliders, steppers and dials sized for touch (44 × 44 CSS px target).
- **Status tags:** a thin coloured bar plus mono text (STALE, SENDING, NO DATA, FAILED, NO REPLY, MISMATCH, CANCELED, SETUP, READ-ONLY), short enough to fit a 2×2 header. Never colour alone. Stale and unavailable values dim to 45%. Studio's status badge is the same design.
- **Grid:** 800 × 480 reference, 10 × 6, cell 68, gap 10, origin (15, 11). Footprints: 1×1, 2×1, 2×2, 4×2, 4×4, 6×4.
- **Long values:** values never wrap; labels stay on one line with an ellipsis; titles get two lines; readouts keep at most 4 characters plus a unit and scale the unit (W → kW) rather than shrinking type; follow the display locale for 12/24-hour time.
- **Chrome:** the page indicator is hidden at rest and appears only while changing pages. Notices (Reconnecting, Offline, Catching up, Rule, Idle return, Calibration) are a glass pill at the top centre. Device settings open with a swipe down from a thin top-edge zone. Keyboard focus is a 2 px key-coloured ring 4 px outside the widget.
- **Calibration** means the display profile (viewport, orientation, grid), not touch alignment.

### Surface modes (chosen per page)

| Mode | Description |
| --- | --- |
| **Hardware** | Light or dark chassis tiles with readout wells. |
| **Glass** | Translucent blurred tiles over wallpaper or photos, with key values in opaque readout wells. Readability follows the [Glass scrim rules](handoff/glass-scrim.md). |
| LCD | Deferred. A possible future themed variant. |

### Parametric display themes

Set per display:

- **Key colour.** The LED colour and its derived shades. Presets Signal, Amber, Phosphor, Cyan (default) and Violet, plus a custom colour that Studio checks for contrast. In code, derive shades with relative OKLCH.
- **Corner scale.** One multiplier on the display radius scale (tiles 16 and 20, wells 12).
- **Surface mode** for new pages: Hardware (light or dark chassis) or Glass.

A key colour must not compete with status meaning: error and stale states always carry a non-colour signal, so any key colour works. Built-in, community and agent-authored widgets follow the theme through shared presentation roles.

### Charts (display)

Dot-matrix histograms, step lines with hatched fills, pill callouts ("Peak: Wed"), and a big numeral with a comparison ("vs last period"). Plot in the key colour and keep axes faint.

### Layout families

Grid is the confirmed layout. Full Page faces with named slots, Composed and Split exist only as Sketch proposals (Flows page 06) and need an ADR; see [Full Page](full-page.md).

## Sketch files

In the Haku Sketch workspace:

- **Haku DS:** the library. Pages: Cover & Direction, Foundations, Building Blocks, Icons, Components, Patterns, Display Kit, Reference screens, Frame templates, Proposal · Layout families, Symbols.
- **Haku Theme · Dark / Light** and **Haku Key · Signal / Amber / Phosphor / Cyan / Violet:** colour libraries. Haku DS and Haku Flows use Theme · Dark and Key · Cyan by default.
- **Haku Flows:** the flows, built from Haku DS. Each page has a prototype start point.

To switch the theme, use Edit → Replace Library in **both** Haku DS and Haku Flows: Haku DS drives the components, Haku Flows its own layers.

| Flows page | Screens |
| --- | --- |
| 00 Flow index | Summary of every flow |
| 01 Onboarding | O1–O6: initial setup, sign in, wrong password, session ended, invitation |
| 02 Fleet & pairing | F1–F10: displays, new display, pair display (link + QR), display detail, pair replacement, revoke; display side: confirm pairing, no link, link ended, waiting for a publication |
| 03 Authoring | E1–E7 as Mika (Editor): add widgets, bind, drag between pages, review & publish, published, empty page, bind to a read-only integration |
| 05 Runtime states | R1–R20: live Hardware and Glass, command outcomes, offline and connecting, runtime chrome |
| 06 Layout families (proposal) | L1–L3c |
| 07 Household | H1–H11: people, invitations, Spaces, accounts |
| 08 Sharing & device control | S1–S7 Spaces and sharing; A1–A2 display Controls tab; D1–D4 kiosk control states |
| 09 Integrations | I1–I18: list, Add integration (I2), setup, detail, device control |
| 10 Display depth | X1–X10: Pages, Diagnostics, profile and orientations, editor in portrait, Overviews, theme |
| 11 Narrow Studio | N1–N9: phone 390 and tablet |
| 12 Empty states | Z1–Z9 |
| 13 Extensions | K1–K34 and an annotated handoff board |

Shared sample cast: workspace "Home lab"; Kai (KA) is the Owner and Mika (MI) an Editor; Spaces Home, Kitchen and Studio flat; displays Kitchen panel (800 × 480), Hallway clock (480 × 800), Bedroom (800 × 480) and Office portrait (480 × 800). All sample data is invented.

## Open questions

- Full Page: slot schema and compatibility, whether Composed and Split regions snap to the grid, burn-in policy for static faces, and whether a face can change per orientation.
- Editor canvas: zoom levels, what "fit pages" shows, and whether unplaced widgets are scoped to one display.
- The Glass scrim thresholds and the motion durations need validating on the reference display.

## Decisions log

- **2026-11-21 · Studio accent:** Jade. Dark `#4cd2ab`, light `#008668`. Success was shifted toward a yellower green (`#79d157` / `#397f19`) so it stays distinct from the accent.
- **2026-11-21 · Default display key:** Cyan (`#54d8f4`). Presets are Signal, Amber, Phosphor, Cyan and Violet. Cyan is close to Info, so info states also need an icon or label.
- **2026-11-21 · Theme mechanism:** colour variables live in the `Haku Theme · Dark` / `Light` and `Haku Key · *` libraries, and Edit → Replace Library swaps them.
- **2026-11-21 · Icons:** Hugeicons free set (MIT, Stroke Rounded).
- **2026-11-21 · Page indicator:** hidden at rest; shown only while changing pages, as a glass pill over the widgets.
- **2026-11-22 · Spaces and roles:** no global Space switcher; Editors don't see Owner-only areas.
- **2026-11-23 · Device control:** per-control approvals are replaced by the Owner's per-integration "Allow device control" setting ([ADR-018](../decisions/ADR-018-integration-write-policy.md)).
- **2026-11-23 · Orientation:** a display setting with a layout per enabled orientation, switched in the editor by a canvas toggle ([ADR-019](../decisions/ADR-019-display-level-orientation.md)).
- **2026-11-23 · Glass contrast:** Glass tiles use a higher-opacity fill plus a runtime adaptive scrim over bright wallpapers.
- **2026-11-23 · Narrow Studio:** phones cover monitoring, device control, pairing and integrations; editing needs a tablet or desktop.
- **2026-11-23 · Extensions:** one catalog in Extensions › Browse (Curated / Custom); Add integration shows built-in kinds plus installed connectors (HAK-88).
- **2026-11-24 · Handoff decisions:** Studio/Body strong is Geist Medium (500). Motion durations stay provisional until the frontend refines them. The frontend chooses the QR generator. Glass readability uses the per-tile adaptive scrim in [`handoff/glass-scrim.md`](handoff/glass-scrim.md) (proposed). Charts: shadcn/ui Chart (Recharts) in Studio and hand-built SVG primitives in the shared renderer.
