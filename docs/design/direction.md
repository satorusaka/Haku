# Haku design direction

**Status:** Current design direction, updated 25 November 2026 for [ADR-022](../decisions/ADR-022-studio-component-system.md). The [implementation handoff](handoff/README.md) carries the patterns, tokens and references. The [Sketch build log](sketch-log.md) records the earlier design work.

Accepted ADRs govern the architecture and product contracts.

## Summary

Studio is a precise, dense administration tool. Display Runtime is a tactile, glanceable instrument. The dot marks data and state, and the tick marks measurement and editing.

## Studio

[Coss UI](https://coss.com/ui) is the default for Studio components, including typography, spacing within controls, neutral colours, surfaces, borders, radii, shadows, focus, selection and semantic feedback. Use Haku DS for the retained patterns below and Haku Flows for page composition, hierarchy, interactions and states.

- **Shell and canvas.** Keep the Haku top bar and grouped, collapsible sidebar (Workspace, Connect, Administration). Align the flush, square main canvas to the sidebar and header as in Haku Flows. Use Haku Shell for the chrome (dark `#0b0c0e`, light `#f6f7f8`) and Haku Surface/Canvas for the content (dark `#0b0c0e`, light `#f9fafb`). Keep Geist typography and Haku separators in the shell and Displays layout. Use Coss neutrals for generic cards, dialogs and menus. Use a neutral selection background and Jade foreground for the current navigation item. The editor swaps the sidebar for the full canvas and places the title beside the logo.
- **Primary CTA.** Use a dedicated Jade variant, dark `#4cd2ab` and light `#008668`. Secondary actions and generic controls use Coss. Keep Jade out of the global primary token, tab selection, checkboxes, radio buttons, switches, focus rings, links, semantic success and chart palettes.
- **Icons.** Use Hugeicons Free Stroke Rounded for Studio ([ADR-037](../decisions/ADR-037-split-icon-system.md)). Use background, Jade foreground and a label for the current navigation item and active tools. Follow the surrounding Coss component’s icon sizing and give icon-only controls accessible names.
- **Action menus.** Use the outline icon button with horizontal dots for overflow actions in headers, table rows, and phone lists.
- **Button and menu labels.** Stop at the first matching rule. Use a trailing chevron for options or disclosure and a trailing arrow for navigation. Use a leading icon for familiar actions and for distinct actions in a group when the symbols help people scan. Add an ellipsis (…) to a label when the action needs a separate form or selection and no icon applies. Use text alone for the remaining labels, including neutral dialog actions. Keep labels for simple confirmations and final submissions free of ellipses.
- **Badges.** `StatusBadge` shows a state: a thin colour bar and short mono text on a tint of the state’s colour. Always name the state in words, never by colour alone. When space runs out it drops its detail whole, then shortens the label and gives the full text in a tooltip. `LabelBadge` says what something is, such as Built-in, Home or Prerelease, and has no bar or colour. The Display status tag is separately implemented.
- **Browser tab titles.** Name the page first, then its section, then Studio: “Kitchen · Displays · Haku Studio”. The editor reads “Edit Kitchen · Haku Studio”. `LiveShell` sets it from the page title; pages outside the shell call `usePageTitle`.
- **Page header and tables.** Keep the breadcrumb, title, concise context and action hierarchy. Where the design uses an edge-to-edge table, align the header and toolbar to the content inset, and carry the table to the canvas edges. The Displays page is a grid ruled the same way: each cell shows the display's Home page in the editor's bezel, in the display's own theme and background, with its status, Space, screen size and publish date, and the whole cell opens the display. The Overview is ruled into bands: what needs attention first, then one band per topic with its number and a faint trend in the left column and the detail beside it. A left cell with a page of its own links to it, marked by a chevron. Follow Haku Flows for the Displays toolbar layout and responsive search and filter behavior. Use the registry Button, Input, Select and Menu with Coss styling and sizes. Preserve meaningful empty, error and no-results states.
- **Detail and authentication.** Retain the detail tabs and key-value grouping, and the Sketch authentication composition, hierarchy and states. Use Coss cards, fields, buttons, menus and feedback. Use Coss dialogs, sheets and drawers for the Haku overlay patterns.
- **Responsive layout.** Review 1440, 768 and 390 px widths. Phones cover monitoring, device control, pairing and integrations. The editor needs tablet landscape (1024 px) or desktop for editing, with a read-only preview on phones.

### Roles and household

- Owner and Editor (ADR-015). There's no global Space switcher: Space-scoped tables get a Space column and filter, and the Spaces page has per-Space Displays, Members and Shared resources tabs.
- Editors don't see Owner-only areas (Integrations, Extensions, People, Activity, Settings). On shared screens, Owner-only actions are disabled with a tooltip that names the Owner.
- **Device control** follows [ADR-018](../decisions/ADR-018-integration-write-policy.md): each integration has an Owner-only "Allow device control" setting, off by default. There are no per-widget approvals. Editors bind and publish controls; with writes off, a control shows live state as a read-only readout. Display detail has a Controls tab listing each published control as Enabled, Waiting for state or Read-only.

### Integrations and Extensions

- Each connection is its own integration (for example Home Assistant · Home and · Cabin).
- **Extensions** is the single catalog for widget and integration bundles: Browse (Curated = Haku's index, Custom = a repository the Owner added), Installed and Sources. The design is on Flows page 13 (HAK-88); the shipped model is described in [Server v1 extension packages](../sdk/extensions.md).
- **Integrations** opens in the sidebar to Connected and Add integration, like Extensions. **Connected** lists every connection, problems first with the action that fixes them.
- **Add integration** shows Home Assistant, installed extensions that run code on the server, and catalog extensions still to install. Each card has its widgets, what it brings in and what connecting asks for.
- An integration's page has the tabs Overview, Resources and Settings.

### Display editor

- A dotted canvas workspace (pan and zoom) shows all of a display's pages side by side, each in a bezel with a label row (number, name, Home badge, ⋯). Widgets always snap to the page's fixed grid. It opens with the whole Home page fitted and centred between the controls, never above 100%.
- A Landscape / Portrait toggle at the top left switches the whole canvas when the display enables both orientations ([ADR-019](../decisions/ADR-019-display-level-orientation.md)).
- Widgets that don't fit a layout are Unplaced: they float on the canvas outside the pages, are kept in the draft as a work board, and publishing leaves them out.
- Floating bottom toolbar: Add widget · Add page │ select / hand │ undo / redo │ zoom │ fit. Top right: Cancel · **Review & publish (n)** · **Live | Draft**.
- The widget picker follows the macOS Control Center editor: categories on the left, live previews at real footprints on the right, multi-select, and a "From extensions" category.
- The grid (hairlines and intersection dots) shows only on the page being edited or dragged onto.
- The canvas is React Flow, used as a shell around Haku's own model and shared grid rules, with dnd-kit as the fallback ([ADR-021](../decisions/ADR-021-editor-canvas.md)). Coss supplies the toolbar, palette, inspector and menu controls. Canvas widgets use the shared Haku renderer.

## Display runtime

The Display design uses Geist and Geist Mono, Material Symbols Rounded (outline at rest and Fill for state, with a steady outline for line-only glyphs; [ADR-037](../decisions/ADR-037-split-icon-system.md)), and a 4 px spacing base. Use SPEC-01/HARDWARE as inspiration for original Haku components.

- **Widget anatomy** ([ADR-032](../decisions/ADR-032-surface-controls-and-widget-finish.md)): a satin surface with a glass rim. A control tile is the control from edge to edge, and its surface shows the state. Values sit on the surface in Geist Light; a recessed **well** holds dense data only (charts, dot matrices, lists).
- **The key colour marks what is lit.** On control tiles the whole surface takes a soft key tint; levels are a glowing key-colour edge; LEDs and icon chips light in the key colour. Information tiles keep the neutral surface.
- **Motifs:** dot-matrix for meters, progress, bar graphs and calendars; tick rulers for sliders, scales and calibration.
- **Type:** uppercase mono labels with wide tracking, big light-weight numerals for values. Labels stay at least 13–14 px at 800 × 480 with AA contrast.
- **Tactile controls:** keycap buttons with visible pressed depth, plus sliders, steppers and dials sized for touch (44 × 44 CSS px target).
- **Status tags:** a thin coloured bar plus mono text (STALE, SENDING, NO DATA, FAILED, NO REPLY, MISMATCH, CANCELED, SETUP, READ-ONLY), short enough to fit a 2×2 header. Never colour alone. Stale and unavailable values dim to 45%. The Studio badge shares the anatomy through a separate Studio implementation.
- **Grid:** 800 × 480 reference, 10 × 6, cell 68, gap 10, origin (15, 11). Footprints: 1×1, 2×1, 2×2, 4×2, 4×4, 6×4.
- **Long values:** values never wrap; labels stay on one line with an ellipsis; titles get two lines; readouts keep at most 4 characters plus a unit and scale the unit (W → kW) rather than shrinking type; follow the display locale for 12/24-hour time.
- **Chrome:** the page indicator is hidden at rest and appears only while changing pages. Notices (Reconnecting, Offline, Catching up, Rule, Idle return, Calibration) are a glass pill at the top centre. Device settings open with a swipe down from a thin top-edge zone. Keyboard focus is a 2 px key-coloured ring 4 px outside the widget.
- **Calibration** means the display profile (viewport, orientation, grid), not touch alignment.

### Surface modes (chosen per page)

| Mode | Description |
| --- | --- |
| **Hardware** (Solid) | Light or dark satin tiles; wells only for dense data. |
| **Glass** | Translucent blurred tiles over wallpaper or photos, with smoked wells for dense data. Readability follows the [Glass scrim rules](handoff/glass-scrim.md). |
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

| Sketch resource | Role |
| --- | --- |
| **Haku DS** | Retained Studio brand and application patterns. Generic Studio symbols remain available for assembling wireframes. |
| **Haku Flows** | Studio page layout, navigation, hierarchy, interactions and states. Display frames remain high-fidelity design references. |
| **Haku Theme · Dark / Light** | Display theme foundations and source of the retained Studio shell and Jade values. |
| **Haku Key · Signal / Amber / Phosphor / Cyan / Violet** | Display instrument key colours. |
| **Display Kit** | High-fidelity Runtime, controls, instruments and widgets. |

In Sketch, use Edit → Replace Library in both Haku DS and Haku Flows to compare themes. The files default to Theme · Dark and Key · Cyan.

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

Earlier entries record the decisions in effect at the time. The current Studio rules are above.

- **2026-11-21 · Studio accent:** Jade. Dark `#4cd2ab`, light `#008668`. Success was shifted toward a yellower green (`#79d157` / `#397f19`) so it stays distinct from the accent.
- **2026-11-21 · Default display key:** Cyan (`#54d8f4`). Presets are Signal, Amber, Phosphor, Cyan and Violet. Cyan is close to Info, so info states also need an icon or label.
- **2026-11-21 · Theme mechanism:** colour variables live in the `Haku Theme · Dark` / `Light` and `Haku Key · *` libraries, and Edit → Replace Library swaps them.
- **2026-11-21 · Icons:** Hugeicons free set (MIT, Stroke Rounded). Replaced by Phosphor on 2026-12-03 (ADR-034). On 2026-12-04, ADR-037 restores Hugeicons Free in Studio and adopts Material Symbols Rounded on Display.
- **2026-11-21 · Page indicator:** hidden at rest; shown only while changing pages, as a glass pill over the widgets.
- **2026-11-22 · Spaces and roles:** no global Space switcher; Editors don't see Owner-only areas.
- **2026-11-23 · Device control:** per-control approvals are replaced by the Owner's per-integration "Allow device control" setting ([ADR-018](../decisions/ADR-018-integration-write-policy.md)).
- **2026-11-23 · Orientation:** a display setting with a layout per enabled orientation, switched in the editor by a canvas toggle ([ADR-019](../decisions/ADR-019-display-level-orientation.md)).
- **2026-11-23 · Glass contrast:** Glass tiles use a higher-opacity fill plus a runtime adaptive scrim over bright wallpapers.
- **2026-11-23 · Narrow Studio:** phones cover monitoring, device control, pairing and integrations; editing needs a tablet or desktop.
- **2026-11-23 · Extensions:** one catalog in Extensions › Browse (Curated / Custom); Add integration shows built-in kinds plus installed connectors (HAK-88).
- **2026-11-24 · Handoff decisions:** Studio/Body strong is Geist Medium (500). Motion durations stay provisional until the frontend refines them. The frontend chooses the QR generator. Glass readability uses the per-tile adaptive scrim in [`handoff/glass-scrim.md`](handoff/glass-scrim.md) (proposed). Charts: shadcn/ui Chart (Recharts) in Studio and hand-built SVG primitives in the shared renderer.
- **2026-11-25 · Studio component system.** Coss UI becomes the default. The deep-black Haku shell and Jade primary CTA remain, with Coss styling for generic Studio states and surfaces. See [ADR-022](../decisions/ADR-022-studio-component-system.md).
