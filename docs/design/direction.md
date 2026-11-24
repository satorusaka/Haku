# Haku design direction

**Status:** Draft direction, agreed in planning on 21 November 2026 and last updated on 23 November 2026. It replaces the Design Language v0.1 look (charcoal and apricot). The working design system is built in Sketch (`Haku DS`). The Codex "Haku Design System" file is a reference for flows and states only.

## Summary

Haku is one system with two expressions, connected by the dot and the tick.

- **Studio** is a precise instrument for the owner: flat, dense and quiet.
- **Display** is an instrument in the room. Each widget has a tactile body with a high-contrast readout, so it reads at a glance.
- **Shared:** Geist and Geist Mono, semantic color variables (dark and light from day one), Hugeicons, a 4 pt spacing base, and a calibration motif of dots for data and state and ticks for measurement and editing.

## Studio

References: NetBird, Cloudflare dashboard, Linear, Vercel. Borrow their structure, never their identity. Don't use an orange accent.

- **Page header:** breadcrumb with icon → title → one-line description with a "Learn more" link → toolbar (search with a ⌘K hint, Filters, refresh, and the primary action on the right).
- **Full-width tables:** the header and toolbar keep the content padding, but the table runs edge to edge. It has a tinted header band, uppercase sortable column labels, compact cells inside rows (tags, status dots, toggles), and a ⋮ menu on each row.
- **Sidebar:** grouped and collapsible, with nested items on a soft selection background.
- **Charts:** a stat-plus-chart row, with the label and big value on the left, faint axes, and a low-contrast area fill.
- **Color:** opacity-based text and border hierarchy. The Studio accent is used only for actions, selection and focus. Choose it from 3–4 candidates shown on real UI.
- **Radius:** small. Controls about 6, panels about 10.
- **Display editor:** a dotted canvas workspace (pan and zoom) holding one or more display frames, such as landscape and portrait variants. Widgets always snap to Haku's fixed cell grid inside a frame, so the canvas is a workspace, not a freeform layout.
  - A floating bottom toolbar: Add · select/hand · undo/redo · zoom/fit.
  - Top-right controls: Cancel · **Review & Publish (n)** · **Live | Draft**.
  - The Add palette has a category rail and search.
  - Grid intersections appear as dots, and frame edges have tick rulers.
- **Widget picker:** modeled on the macOS Control Center editor. Categories sit on the left; live previews on the right are grouped at their real footprints, labeled, and can be dragged to place.

## Display runtime

Primary reference: SPEC-01/HARDWARE. Learn its principles; never recreate its components.

- **Widget anatomy:** body (chassis) → mono label → **readout well** (a recessed, high-contrast area for the key value) → controls → **LED indicator**.
- **The accent is an LED, not a fill.** "On" means something lights up: a lit dot, lit segments, or lit numerals. Whole tiles aren't tinted.
- **Motifs:** dot-matrix for meters, progress, bar graphs and calendars; tick rulers for sliders, scales and calibration.
- **Type:** uppercase mono labels with wide tracking, and big light-weight numerals for values. Labels must stay legible at room distance (about 13–14 px minimum at 800 × 480, with AA contrast). Don't copy the reference's tiny grey labels.
- **Tactile controls:** keycap buttons with a visible pressed depth, plus sliders, steppers and dials sized for touch.
- **Status badges:** a thin colored bar plus mono text, such as STALE, PENDING or UNAVAILABLE. Never rely on color alone. Studio shares this badge.

### Surface modes (chosen per page)

| Mode | Description |
| --- | --- |
| **Hardware** | Light or dark chassis tiles with readout wells. It replaces the earlier "solid tiles" idea. |
| **Glass** | Translucent blurred tiles over wallpaper or photos. It needs a contrast floor (a scrim or minimum tile opacity), and key values sit in readout wells. |
| LCD | Deferred. A possible future themed variant. |

### Parametric display themes

End users customize a display theme with these values:

- **Key color.** The LED/accent color and every derived shade come from one color. In code, derive the shades with relative OKLCH. In Sketch, provide a few preset theme libraries.
- **Corner scale.** One multiplier applied to the whole radius scale.
- **Surface mode.** Hardware (light or dark) or Glass.

Built-in, community and agent-authored widgets all follow the active theme through shared presentation roles.

**Constraint:** a key color must not compete with status semantics. If the key color is red, error states need a distinct non-color signal, such as an icon, a label or a pattern.

## Charts (display)

Use dot-matrix histograms, step lines with hatched fills, pill callouts ("Peak: Wed"), and a big numeral with a comparison ("vs last period"). Plot in the key color, and keep the axes faint.

## Sketch system structure

Files are in `haku-working-dir/design/`:
- `Haku DS.sketch`: the system.
- `Haku Theme · Dark` / `Light`: semantic color variables.
- `Haku Key · Signal / Amber / Phosphor / Cyan / Violet`: display LED colors.

`Haku DS` uses Theme · Dark and Key · Cyan. Swap either with Edit → Replace Library.

`Haku DS` is enabled as a local library. Flow screens live in a separate file, **`Haku Flows.sketch`**, which uses it. Each flow page has a prototype start point:

| Page | Screens |
| --- | --- |
| 00 Flow index | Summary of every flow |
| 01 Onboarding | O1–O6: initial setup, sign in, wrong password, session ended, invitation |
| 02 Fleet & pairing | F1–F10: displays, new display, pair display (link + QR), display detail, pair replacement, revoke; display side: confirm pairing, no link, link ended, waiting for a publication |
| 03 Authoring | E1–E7 as Mika (Editor): add widgets, bind widget, drag between pages, review & publish, published, empty page, bind to a read-only integration |
| 05 Runtime states | R1–R20: live Hardware and Glass, command outcomes, offline and connecting, runtime chrome (Phase H) |
| 06 Layout families (proposal) | L codes |
| 07 Household | H codes: people, invitations, Spaces, accounts |
| 08 Sharing & device control | S1–S7 Spaces and sharing; A1–A2 display Controls tab; D1–D4 kiosk control states |
| 09 Integrations | I1–I21: list, Add integration page, setup, detail, device control |
| 10 Display depth | X1–X10: Pages, Diagnostics, profile and orientations, editor in portrait, Overview, theme |
| 11 Narrow Studio | N1–N9: phone 390 and tablet |
| 12 Empty states | Z1–Z9 |

Page 04 (pre-v1 integrations) was removed in the 2026-11-23 cleanup.

Screen copy follows the current Studio and display apps and the ADRs (pairing link = permanent launch URL + one-time `#pair=` code; replacement keeps the old browser paired until the new link is redeemed; revocation clears the cache and returns to pairing).

- **Pages:**
  - 00 Cover & Direction
  - 01 Foundations
  - 02 Building Blocks (edit here first)
  - 03 Icons
  - 04 Components
  - 05 Patterns
  - 06 Display Kit
  - 07 Reference screens
  - Symbols (component sources)
  - 08 Frame templates
  - 09 Playground
- **Frame templates** (Sketch frame templates, available from the library in Haku Flows):
  - Studio · Page / Table page / Detail page / Dialog / Display editor / Auth
  - Display · Landscape Hardware / Landscape Glass / Portrait Hardware

  Each display template has a hidden, locked "Grid overlay": turn it on while placing widgets. A template is copied when inserted, so anything that must stay in sync (sidebar, top bar, page header) is a component inside it.
- **Widget states** (Denied was renamed Read-only on 2026-11-23; see the ADR-018 rework below):
  - Light 2×2 State: On, Off, Stale, Pending, Unavailable, Denied.
  - Value 2×2 State: Live, Stale, Unavailable.
  - Keycap 2×1 State: Off, On, Pressed, Pending, Denied.
  - On 2×2 widgets, data and action states show a `Display / Status tag` (bar plus mono text: STALE, SENDING, NO DATA, LOCKED) in place of the LED. The readout dims to 45% when stale or unavailable.
  - Keycaps show a loading icon (Pending) or a lock icon (Denied) in the LED slot.
- **Color:**
  - Only color variables are applied; Theme is never a variant property.
  - `Control/Field` sets the fill of inputs, the segmented track and the off checkbox: near-black in dark, white in light. `Control/Knob` is white in both themes.
  - Dark-theme Glass is a frosted near-black (`#101216a8`, raised from `#1012168c` in the contrast pass) so labels keep contrast over bright wallpapers.
- **Primitives:** there's no primitive color scale. Theme variables hold their values directly, which keeps them readable and is enough for two themes plus key presets. If a third theme ever arrives, extract primitives then.
- **Radius rule:**
  - Studio: badge 4, control 6, panel/card 10, dialog 14.
  - Display tiles: 1 row 16, 2 rows 20. Wells are the tile radius minus 8 (12).
  - Editor bezel: 16.
  - Display radii multiply by the theme's corner scale.
- **Motion (proposed, not yet validated):**
  - Direct feedback: 120–180 ms, ease-out.
  - Panels and dialogs: in 200 ms, out 140 ms.
  - Display page swipe: 280 ms.
  - Reduced motion: crossfade only.
- **Type:** 17 text styles, `Studio/*` (Display 32 → Code 13) and `Display/*` (Numeral XL 96 → Caption 13).
- **Layer styles:**
  - Studio / Panel, Raised, Overlay.
  - Display / Chassis: base variable, top highlight and bottom shade gradients, edge highlight, soft shadow.
  - Display / Keycap: chassis plus a bottom lip.
  - Display / Readout well.
  - Studio / Display bezel.
- **Building blocks:**
  - Block / State overlay.
  - The focus recipe: two shadows, a 2 px gap in Surface/Canvas and a 4 px ring in Focus/Ring.
  - Studio / Segmented item and Studio / Canvas selection (Zoom 100% / 55%).
  - Display / LED and Display / Dot meter.
  - Brand / Logo placeholder.
- **Icons:** 66 Hugeicons Stroke Rounded components (`Icon / name`), recolored by tinting a 16/20 px icon slot.
- **Studio components:**
  - Button (Type × State × Size), Icon button, Input, Select, Checkbox, Switch, Nav item.
  - Segmented (2–4), Field (Input, Select, Segmented), Dialog, Key-value row.
  - Table header cell, Table cell (Text, Primary, Mono, Badge, Toggle, Actions).
  - Page header, Top bar, Floating toolbar.
  - Shared / Badge (6 tones), shared with the display.
- **Display widgets:** Light 2×2, Value 2×2, Clock 4×2 and Keycap 2×1, each with Hardware and Glass surfaces. Widgets lean on content (icon, value, name) rather than title labels.
- **Added for flows (2026-11-21):**
  - Studio / Input has a `Content: Placeholder | Filled` property, so typed values render in Text/Primary.
  - Studio / Field has a `Status: Default | Error` property (Input only); Error uses the Error input and a Status/Danger hint.
  - Studio / Copy field (mono value + copy icon) and Shared / QR code (a non-scannable placeholder image, white in both themes).
  - Display / Button: a keycap-styled 3×1 action for system screens.
  - Display / System message: eyebrow, title, body, optional action and a mono meta line, placed at column 1 and centered vertically. Used for pairing, waiting, offline and connecting screens.
- **Light 2×2 is Surface × Power (On, Off) × State (Live, Stale, Pending, Unavailable, Denied).** Power sets the lit or off look; State adds the status tag and dimming. Unavailable exists only as Off (no value to show).
- **Keycap 2×1 State Disabled:** label, icon and LED at 35% opacity. Use it while the display is offline or catching up (controls wait for fresh state). It is distinct from Denied (LOCKED, no control grant).
- **Phase E additions (2026-11-21):**
  - Light 2×2 State adds Failed (FAILED, danger), Unconfirmed (NO REPLY, warning; the outcome couldn't be confirmed), Loading (placeholder bar), and Setup (SETUP, "Not set up").
  - Value 2×2 adds Loading and Setup. Keycap adds Failed and Unconfirmed (alert icon in the LED slot).
  - Status tag Status adds Failed, Unconfirmed, Setup. Labels stay ≤ 8 characters so they fit a 2×2 header.
  - Display primitives on Symbols (board on 06 Display Kit · "Display primitives"):
    - Dot column (Level 0–8) and Chart · Dot bars (7 columns)
    - Chart · Step line (key-colored line, 16% area)
    - Chart · Sparkline
    - List row (dot · mono lead · title · trailing caption)
    - Dot ring (24 dots, Level 0/25/50/75/100)
    - Slider (tick ruler, keycap thumb, Level 0–100)
    - Stepper (keycap − / numeral / +)
    - Artwork (rounded image, override the image)
- **Phase F · widget catalog, first set (2026-11-21).** 20 widgets, each a `Display / Widget · <name>` component with Surface Hardware | Glass. They're grouped by recipe on Symbols from y 5400.

  | Group | Widgets |
  | --- | --- |
  | Time & calendar | Clock 1×1 (stacked hours/minutes), Clock 2×2, Analog clock 2×2 and 4×4 (dot ticks, key-colored second hand), Today 1×1 and 2×2 (big date numeral + 7-dot week strip), Next event 4×2 (countdown dot ring), Agenda 4×4 (list rows + "now" line) |
  | Weather & environment | Weather 2×2, Weather 4×2 (hourly rain as dot columns), Weather 6×4 (hero + 5-day range bars + rain step line), Indoor 2×1 |
  | Smart home | Thermostat 4×2 (ring + target + keycap −/+), Blinds 2×2 (lit slats = closed portion), Lock 2×2, Energy 4×2 (live kW + step line) |
  | Media, homelab & photo | Now playing 4×2 (artwork, dot progress, keycap transport), Server 2×2 (CPU/RAM dot rings), Storage 2×1, Photo 4×4 (full-bleed + caption) |

  Sample pages on 06 Display Kit: Home · Hardware 10×6, Today · Glass 10×6 over wallpaper, Hallway · Portrait 6×10. All sample data is invented.
  Only Light, Value and Keycap have data/action states so far. The new widgets have a Live look only, and should reuse the same tags, dimming and skeletons when built.
- **Page indicator (decided 2026-11-21).** `Display / Page indicator` (formerly Page dots) is a glass pill: 8 px dots, 12 px gap, 12×16 padding, Display/Glass fill with 24 px background blur and a soft shadow. It sits centered 12 px above the bottom edge and overlays widgets.
  - Hidden at rest; every template and page keeps it hidden.
  - It fades in while the page is being swiped or changed (swipe, arrow keys, navigation buttons) and fades out about 1.2 s after the page settles. Reduced motion: fade only.
  - Because it overlays, layouts no longer reserve cells for it.
  - Samples: 06 Display Kit · "changing page" (Hardware and Glass).
- **Phase G · layout families, proposals only (2026-11-21).** Haku DS page "10 Proposal · Layout families":
  - **Full Page faces**, each a component with the safe area and named slots (`Display / Full Page · …`):
    - Editorial clock: huge time, 60-dot seconds strip, top-left inline slot, three bottom stacked slots.
    - Photo: full-bleed, top/bottom scrims.
    - Weather: dotted horizon and sun glow, 5-day row.
    - Media focus: blurred artwork backdrop, keycap transport.
  - A slot-overlay editor view: dashed key outlines and slot names, with the selected slot drawn solid.
  - `Display / Complication` Kind Inline | Stacked fills the slots.
  - Composed (6×6 focus region + three 4×2 widgets) and Split 60:40 (photo region + Today, Weather, Agenda).
  - Haku Flows page "06 Layout families (proposal)": Add page → choose a layout (Grid or a proposal) → choose a face → editor with a slot selected.
  - The face picker uses the widget picker layout (decided 2026-11-21), because a face is a kind of widget component that extensions can also provide.
    - Category rail with search: All faces, Clocks, Photo, Weather, Media, From extensions (0, with an empty hint).
    - Sectioned previews (PNG thumbnails in `design/assets/faces/`).
    - Single select (radio + outline), with each face's source (Haku or extension name).
    - Footer: "Use face".
  - **Full Page inspector (decided 2026-11-21).** The face is fixed for the page and is never changed from the inspector.
    - **Page selected (L3a):** page name + "Full Page · <face>" as read-only text, the face's own options, then a slot list (content name, slot name · kind, chevron).
    - **Slot selected (L3b):** back link to the page, "Slot · <name>" + kind, a Complication selector field, that complication's settings (binding, label), and "Clear slot".
    - **Selector (L3c):** a popover from the field with search, category chips and compatible complications (radio, preview value, source). Incompatible items are collapsed under "Not compatible (n)" with the reason.
    - All slots are optional; empty slots render nothing on the display. The inspector lists compatible content, with incompatible items disabled and the reason shown.
  - Open questions for the ADR:
    - slot schema and compatibility rules
    - whether Composed and Split regions snap to the 10×6 grid (the samples do)
    - burn-in policy for static Full Page faces
    - whether a face can change per orientation
- **Studio components added from the shadcn review (2026-11-22).** Showcase: 04 Components · "Studio additions (shadcn review)".
  - Primitives:
    - List item (Default, Hover, Selected, Disabled, Danger)
    - Radio (Value × State)
    - Kbd, Spinner, Avatar (S, M)
    - Skeleton (Line, Block, Circle)
  - Overlays and feedback:
    - Menu (List items + separator + danger row)
    - Popover container
    - Tooltip (inverted, optional shortcut)
    - Alert (Info, Success, Warning, Danger)
    - Toast (Success, Info, Danger, with action + close)
  - Data and states:
    - Button State Loading (every type and size)
    - Empty state (Empty, No results, Error)
    - Pagination
    - Table cell Kind Select and Skeleton
  - Forms:
    - Radio group
    - Secret input (Hidden, Shown)
    - Combobox · open (searchable resource picker)
    - Textarea (Default, Focus)
    - Studio Slider
    - Checkbox Mixed already existed
  - Structure:
    - Tab (Default, Hover, Selected) + Tabs bar (display detail tabs)
    - Card (header, divider, key-value body)
    - Accordion item (Closed, Open)
    - Sheet (right drawer)
  - Stat chart (stat + area chart row, for Overview).
  - Checked against ui.shadcn.com/docs/components (2026-11-22) and added the remaining useful ones:
    - Progress (0–100 + Indeterminate)
    - Toggle (Off, Hover, On, Disabled) and Toggle group
    - Button group (History, Zoom)
    - Breadcrumb
    - Alert dialog (named destructive confirmation, no close ×)
    - Context menu (Duplicate, Move to page, Change footprint, Remove)
  - Studio / Floating toolbar is rebuilt from these: Add widget · Add page | Toggle group (select/pan) | Button group (undo/redo) · Button group (zoom) | Fit. It's 544 wide.
  - Skipped for now:
    - calendar and date picker, carousel, menubar, navigation menu, hover card
    - input OTP, command palette, resizable, scroll area, aspect ratio, native select, direction, drawer
    - the AI/chat components (possible later for MCP authoring screens)
  - Haku Flows now uses these:
    - Radio replaces all hand-built radios.
    - Alert replaces the pairing waiting notes, the unplaced-widgets note and the Home Assistant connect results.
- **Phase H · runtime chrome (2026-11-22).**
  - Status tag adds Different (MISMATCH, warning) and Canceled (CANCELED, tertiary). Light 2×2 and Keycap 2×1 add State Different and Canceled. Keycap uses an amber undo icon for Different and a grey × for Canceled in the LED slot. Canceled means the command expired (8 s) and the widget keeps its last reported state.
  - `Display / Notice` (Kind: Reconnecting, Offline, Catching up, Rule, Idle return): a 32 px glass pill, top centre, 12 px from the top, overlaying the widgets like the page indicator. Rule shows the rule name and a BACK action that returns to the occupant's page. Idle return shows a countdown before going Home.
  - `Display / Settings sheet` (320×456, glass, right edge): brightness, return to Home, the screen profile (800 × 480 · 10 × 6), Calibrate (screen) and Reload; pairing stays in Studio. Opened by a swipe down from the top edge (decided 2026-11-23); the sheet drops from the top with a grab bar.
  - `Display / Focus ring` (2 px Key/LED, 4 px outside the widget) for keyboard and remote navigation, and `Display / Calibration corner` (a key-colored L mark, flipped for each corner).
  - Calibration means the display profile (viewport, orientation, grid), per `architecture/display-system.md` and ADR-001, not touch alignment. `Display / Notice` adds Kind Calibration ("Screen size changed" with measured vs profile size), matching the renderer's existing mismatch hint. The calibrate screen shows the grid, four corner marks and the measured vs profile size, with "Use this size" or "Keep profile". Saving a new size updates the display profile, which the Owner confirms in Studio (Phase I). The controls are a proposal, since the docs leave them open.
  - Haku Flows 05 Runtime states adds R8–R17: Reconnecting, command mismatch, command canceled, shown by a Context rule, idle return, device settings, keyboard focus, calibrate screen, update needed (HTTP 426) and display retired, plus R18 screen size mismatch (a 1024 × 600 viewport showing the unscaled 800 × 480 page with the Calibration notice).
- **Known gaps:**
  - (Closed 2026-11-22) The offline screen now uses Display / Notice · Offline.
  - Key-value rows use 16 px insets, so they sit 4 px off the 20 px dialog padding.
- **Templates:**
  - Editor: dragging between pages, and a selected widget.
  - Widget picker (multi-select).
  - Display detail.
  - Integrations, plus the Connect Home Assistant dialog.
- **Sketch implementation notes:**
  - Dividers are 1 px inner shadows, because per-side borders don't persist.
  - Shared text styles override local colors, so detach a text layer to recolor it.
  - Corner radius doesn't scale with instance size, hence the zoom variants.

## Design roadmap (agreed 2026-11-21)

| Phase | Scope |
| --- | --- |
| E · Widget foundations | Widget states: Failed (outcome not confirmed), Loading, Setup required. Display primitives: dot-matrix bars, step line, sparkline, list row, progress ring, tick slider, stepper, artwork. |
| F · Widget catalog, first set | Time & calendar, Weather & environment, Smart home, Media/homelab/photo, across XS 1×1 to XL 6×4, Hardware and Glass, with states. A full 10×6 sample page and a 6×10 portrait page. |
| G · Layout families (proposal) | Full Page faces with named slots, a Composed and a Split sample, and the Studio flow to add a page, pick a layout and fill slots. Labelled as proposals for a future ADR. |
| H · Runtime chrome (revised 2026-11-22 for server v1) | Device settings sheet, connection notice, non-touch navigation, idle return to Home, first load, calibration hint. v1 display states: command outcomes Different and Canceled, Context navigation cue and return to the occupant's page, "reload to update" (HTTP 426), retired display. |
| I · Studio depth (revised for v1) | Organised around Owner and Editor. Spaces and People (Space switcher, invitations, memberships, disable Editor), resource sharing to Spaces, Owner control approval in Review & Publish, integrations management (multiple instances, external adapters, test, enable, rotate credential, retirement impact, incompatible provider). Plus display detail tabs, profile and portrait editing, resource picker, Overview, Theme editor. Accounts: console setup code, OIDC with local fallback, password change, session expired. |
| J · Later areas and QA (revised for v1) | Context rules (editor and run history), widget packages (import, upgrade, rollback, blocked-upgrade diagnostics), Activity (audit) and Owner diagnostics, Settings, version history, Backgrounds; Light-theme and accessibility pass. MCP draft review is out: MCP is deferred beyond v1 (ADR-016). |

Source for the v1 revision: `docs/proposals/server-v1/` and ADR-014 to ADR-016 (accepted 2026-11-20). Command outcomes are confirmed, different, failed, unknown (our Unconfirmed) and canceled (expired after 8 s). Data goes stale after 60 s without a report.

## Phase I plan (agreed 2026-11-22)

Built in order I-a household → I-b sharing and approval → I-c integrations → I-d display depth, checking in after each part.

- **Spaces:** no global switcher. Displays and other Space-scoped tables get a Space column and a Space filter. A Spaces page (Owner) lists Spaces, and each Space's detail has Displays, Members and Shared resources tabs. Editors see only their Spaces' displays.
- **Control approval** (superseded on 2026-11-23 by [ADR-018](../decisions/ADR-018-integration-write-policy.md); see "Device control rework" below): publishing is never blocked. New controls stay LOCKED (Denied) on the display until the Owner enables the exact grant. The Owner approves from an Approvals item in the sidebar with a count (all waiting controls across displays) and from each display's Controls tab; display detail shows a banner linking there. Removing and re-adding a share doesn't restore earlier approvals.
- **Editor view:** Owner-only areas (Integrations, Widgets, People, Approvals, Diagnostics) are hidden for Editors. On shared screens, Owner-only actions are disabled with a tooltip ("Only the Owner can pair displays"), and locked controls say they're waiting for the Owner.

- **I-a · household (done 2026-11-22).**
  - Studio / Sidebar gains a Role property (Owner, Editor) and Sections Spaces and Approvals. Owner has Approvals (with a count) under Administration. Editor shows only Overview, Displays, Spaces, Backgrounds and Account › Settings.
  - v1 accounts use usernames, not email. Onboarding copy updated (setup code expires 10 minutes after the server starts). Added: sign in again after the session ends (12 h idle or 7 days), join with an invitation, invitation expired.
  - Haku Flows page "07 Household (Spaces & people)": H1 People (Owner, Editors, pending invitation), H2 Invite Editor (choose Spaces), H3 invitation code shown once, H4 disable Editor, H5 Spaces, H6 archive blocked while a display is active, H8 Displays with Space column and filter, H9 Editor's Displays (New display disabled, tooltip "Only the Owner can add displays"), H10 Account (sessions, OIDC linked), H11 change password.
  - Space detail (Displays, Members, Shared resources tabs), New Space and membership changes move to I-b, next to sharing.

- **I-b · sharing and approval (done 2026-11-22).** Haku Flows page "08 Sharing & approval", 17 screens. No new DS components; `Studio / Tabs` and `Studio / Tab` were imported into Flows.
  - Space detail uses `Studio / Tabs` under the page header: S1 Displays (Controls column shows "1 waiting"), S2 Members (Owner + Editors), S3 Shared resources (resource, integration, shared date, used by, status).
  - S4 Share resources: a checklist of unshared resources from an integration, with search. Copy says controls still need approval on each display.
  - S5 Stop sharing: names the impact (the display loses the value and control right away) and that sharing again needs a new control approval (a new share ID).
  - S6 New Space (name + optional Editors), S7 Add member (existing Editors only; new people are invited from People).
  - P1 Editor's Review & publish: an Info alert "1 new control will be locked on the display", and the inspector shows Control "Waiting for approval". Publishing is not blocked.
  - A1 Approvals (Owner): waiting controls across displays with Display, Space, Published by and a per-row Approve button; "Approve all" in the toolbar. A row can say "Shared again · needs a new approval".
  - Display detail gains tabs: Overview, Controls, Pages, Diagnostics. A2 Overview shows a Warning alert when controls are waiting. A3 Controls tab: control (resource · action), published revision and author, status (Waiting / Approved) and an Enable switch. A4 Editor view: switches disabled, tooltip "Only the Owner can approve controls". A5 after approval.
  - Display: D1 the new control shows LOCKED, D2 tapping it shows a Notice "Waiting for the Owner to approve", D3 approved and working, D4 share removed → Unavailable.
  - Open: whether Approve in the queue should open a confirmation naming the exact action contract, and whether "Approve all" belongs in v1.

- **I-c · integrations (done 2026-11-22).** Haku Flows page "09 Integrations", 11 screens. No new DS components.
  - I1 Integrations list: each connection is its own integration (Home Assistant · Home and · Cabin, the Weather station and Garage sensors adapters, the Simulated lights fixture, a retired Hue). Columns: Name, Kind (Built-in, External adapter, Fixture), Resources, Shared with, Status (Connected, Offline, Incompatible, Disabled, Retired).
  - I2 Add integration: choose Home Assistant, External adapter or Simulated lights. I3 second Home Assistant with a Name field ("Cabin"); plain HTTP only for private addresses. I4 external adapter: name, endpoint (`wss://` unless a private Docker service) and the adapter's token, tested before adding ("Example sensor 1.0.0 · 12 resources · sensor.number.v1"). I5 test failed: a public host over `ws://`.
  - I6 Integration detail · Overview: Connection card (status, endpoint, adapter and protocol, provider instance bound when added, capabilities), Access token card (stored encrypted, last rotated, shared with; Rotate token, Retire), Activity. Header actions Disable and Test connection.
  - I7 Resources tab: resource and key, capability, Shared with, Used by, status Ready / Unavailable (temporary) / Unsupported (unknown capability version) / Retired (no longer reported; a returning key gets a new ID).
  - I8 Rotate token: values show Stale until the adapter reports again. I9 Retire: named confirmation with impact (Spaces, widgets that go Unavailable, approved controls) and "adding it again starts fresh" (new resources, shares and approvals).
  - I10 Incompatible provider: the adapter reports a different provider instance; Haku keeps the old catalog, stops reading, and offers "Add as new integration".
  - I11 Editor resource picker (Mika): the inspector Resource field opens a popover with only resources shared with the display's Space, chips per integration, offline integrations' resources shown as Unavailable, incompatible capabilities collapsed.
  - Sample data on Flows 08 (S3–S5) now uses the same integrations (no CalDAV or Met.no; v1 Home Assistant exposes lights only).

- **I-d · display depth (done 2026-11-22).** Haku Flows page "10 Display depth", 8 screens. No new DS components.
  - X1 Pages tab: page, layout, orientation (Landscape + portrait), status (Home, Published, Edited, New), widget count. X2 Diagnostics tab (Owner): runtime (connection, revision, display app, viewport and DPR, offline cache), pairing, recent command outcomes.
  - X3 the display reports a new screen size: Overview warning and a "Review profile" action. X4 choose: use the new size (grid stays 10 × 6, cells grow, placements stay) or keep the profile (pages stay scaled, the display keeps its size notice). X5 Display profile: orientation, screen size in CSS px, input method, grid, padding and gap, with the resulting cell size.
  - X6 Editor · portrait variant: page inspector with a Portrait variant switch and per-orientation variants (placed / unplaced counts); landscape shown dimmed for reference; "Unplaced in portrait" tray.
  - X7 Owner Overview: waiting approvals, displays with status, integrations needing attention, recent activity.
  - X8 Display theme: key color presets plus custom, corner scale (Square, Standard, Round), surface for new pages, Hardware chassis (Dark, Light), live preview.
  - Decisions from the review are listed in the Phase I review below.

- **Phase I review · decisions (user, 2026-11-23).**
  - Approvals (superseded by ADR-018; the Approvals queue was removed): Approve is one click with an Undo toast. "Approve all" stays in v1, behind a confirmation dialog that lists every request it will approve.
  - Integrations:
    - Disable pauses the integration and keeps its resources, shares and grants; values show Unavailable.
    - Adapter token: the Owner pastes it by default, with a "Generate" button next to the field.
    - Retiring while resources are in use is allowed, with the impact shown and a typed-name confirmation.
    - The resource picker shows integration chips and offline status to Editors.
  - Display profile:
    - Owner and Editors can edit it (not Owner-only).
    - Changes apply right away.
    - Orientation: superseded by [ADR-019](../decisions/ADR-019-display-level-orientation.md). The earlier decision showed a page without a portrait variant as its landscape layout, scaled. Now orientations are a display setting, every page has a layout for each enabled orientation, and the display uses the one that matches its viewport.
  - Theme:
    - Set per display; surface is still chosen per page.
    - Changes apply right away.
    - Preset key colors plus a custom color, which Studio checks for contrast.
    - Error and Stale states always carry a non-color signal (an icon, a striped LED or a label), so any key color works.
  - Pages tab: drag to reorder and "Set as Home" from the row menu. Both change the draft and need a publish.
  - Diagnostics: a secondary "Reload display" button, disabled while the display is offline.
  - Editor's Overview: "My work". It lists the Spaces and displays they can edit, unpublished drafts, their pending control requests and recent publishes.
  - Phase H carry-overs:
    - Device settings open with a swipe down from the top edge. The gesture has to start in a thin top-edge zone so it doesn't clash with sliders.
    - The rule pill stays "Rule name · BACK".
    - A simple first-load screen: chassis, Haku mark, display name and a progress tick row.

- **Phase I review follow-ups (done 2026-11-23, Haku Flows).**
  - A5: Undo toast after a one-click Approve. New A6 · Approve all · confirm, a dialog that lists each control.
  - I4 and I8: a "Generate" button inside the token field, with updated hint copy.
  - X1: drag handles plus a row menu (Set as Home, Move up, Move down, Open in editor), and copy that says changes go into the draft.
  - X2: "Reload display" on the Runtime card. X5: copy says the display updates on save; nothing marks it Owner-only.
  - New X9 · Overview · Editor ("My work").
  - R13: the settings sheet comes down from the top. New R19 · First load and R20 · Rose key (STALE and FAILED keep their labels).
  - X8 key swatches now match the DS key libraries: Signal, Amber, Phosphor, Cyan, Violet, plus Custom.

- **Document cleanup (done 2026-11-23).** Backups are in `design/backups/` (`… 2026-11-23 pre-cleanup.sketch`).
  - Flows page 04 Integrations (pre-v1 MVP) is deleted. Its two unique states now live on 09 as I12 · Integrations · none yet and I13 · Connect Home Assistant · can't reach.
  - F4–F6 (display detail, pair replacement, revoke) now sit on the tabbed Overview, with no grant toggles. H8 (Displays with a Space column) became F1, replacing the old list. Prototype links were re-pointed.
  - The E1–E5 editor inspector shows "Approved · Kai approved switching this light on Kitchen panel" instead of grant wording.
  - Screen codes are unique per page: O onboarding, F fleet and pairing, E editor, R runtime, L layout families, H household, S Spaces, A approvals, P/D publish and display side, I integrations, X display depth.
  - **Shared sample cast.** Workspace crumb "Home lab". Kai (KA) is the Owner and Mika (MI) is an Editor. Spaces: Home, Kitchen and Studio flat. Four displays:
    - Kitchen panel · Kitchen · 800 × 480 · r019
    - Hallway clock · Home · 480 × 800 · r007
    - Bedroom · Home · 800 × 480 · r003
    - Office portrait · Studio flat · 480 × 800 · r002
  - The pairing flow creates a fifth display, Desk clock. Room names on widgets (Living room, Hallway light) are not displays.
  - DS: deleted 07 Template · Display detail, Template · Integrations, Template · Integrations · Connect Home Assistant, and the empty 09 Playground. The 05 Patterns list page uses the Displays/Owner sidebar and the shared cast. The Top bar defaults to KA.
  - Kept by decision (user, 2026-11-23): Studio / Segmented, Toggle group, Toggle and Display / Button stay in the DS even though Flows doesn't use them yet.

## Design gaps (done 2026-11-23)

Covers the open design items on Linear HAK-9, HAK-10 and HAK-19, in that order. The HAK-23 handoff package is next.

- **Contrast and focus (HAK-9).** Every text role was checked against every surface it sits on, in dark and light, plus the key LED colors against the readout well; non-text elements were checked at 3:1. All 198 pairs pass WCAG AA.
  - Token changes:
    - `Border/Control` raised to `#ffffff57` (dark) and `#10121474` (light).
    - New `Border/Control hover` (`#ffffff7a` / `#10121499`).
    - New `Control/Knob on` (`#0b0c0e` / `#ffffff`).
    - `Display/Well text dim` raised to `#ffffff74`.
    - `Display/Glass` raised to `#101216a8` (dark) and `#ffffffa6` (light).
    - `Key/On LED` for Signal and Violet is `#0b0c0e`, and the LED gets a socket ring.
  - Glass labels also rely on an adaptive scrim at runtime, which the renderer applies over bright wallpapers (user decision).
  - New Focus variants: Tab, Segmented item, Toggle and Accordion (inset ring), Secret input, Copy field and Slider. Symbol masters clip their content, so the rings are inset.
  - DS boards: 01 Foundations · "Foundations · Contrast" and "Foundations · Focus states".
- **Widget library (HAK-10).**
  - New widgets: Weather 4×4 and Agenda 4×2, Hardware and Glass.
  - 06 Display Kit samples: the `validation.md` grid, a packed Homelab 10×6, long values and formats (German names, 9 → 10 → 100, 12- and 24-hour time, truncation per footprint), and an empty page. Flows adds E6 · Editor · empty page.
  - "Widget catalog · status" tags each widget Implemented or Recipe. Only Light 2×2 is Implemented (the Server v1 bundled light).
  - Display grid at 800 × 480: cell 68 px, gap 10, origin (15, 11). A widget at column c, row r with footprint w × h sits at (15 + 78c, 11 + 78r) and measures (78w − 10) × (78h − 10).
- **Narrow Studio (HAK-19).** A phone (390) is for monitoring, device control, pairing and integrations. The editor needs a tablet or desktop; on a phone it shows a read-only page preview and "Open on a larger screen to edit". Breakpoints are 390, 768 and 1440, and the editor runs in tablet landscape at 1024.
  - New DS components: Studio / Top bar · Compact (menu button), Nav drawer, Mobile list row (name, status, ⋮), Bottom sheet (dialogs become sheets on a phone) and Toolbar · Compact (search and filter as icon buttons).
  - Flows page "11 Narrow Studio": N1–N7 on a phone (Displays, drawer, display detail, the device control sheet, pair display, integrations, editor preview), N8 Displays at 768, N9 editor at 1024.

## Device control rework (ADR-018, done 2026-11-23)

[ADR-018](../decisions/ADR-018-integration-write-policy.md) replaces per-control approvals with one Owner setting per integration. Backups are in `design/backups/` (`… pre-ADR-018.sketch`).

- **No per-widget approvals anywhere.** The Approvals sidebar item, its count and the Approvals queue are removed. Editors can bind and publish controls for resources shared with their Space; nothing waits for the Owner.
- **Owner setting.** "Allow device control" on each integration is off by default, and off again after an upgrade or restore. Before turning it on, the Owner sees which published controls become active. Turning it off names what becomes read-only. Changes apply without republishing.
  - Flows 09: I1 adds a Device control column. I14 off, I15 confirm with impact, I16 on, I17 turn-off impact, I18 upgrade notice.
  - Flows 11: N4 is the same setting as a bottom sheet.
- **Display Controls tab.** A1 (Owner) and A2 (Editor) list each published control with its status: Enabled, Waiting for state, or Read-only (device control off).
- **Editor flow.** E1–E7 run as Mika. E7 binds a control to a read-only integration: the inspector says it will show state only until the Owner allows device control. Publishing isn't blocked.
- **Kiosk.** D1 enabled, D2 read-only, D3 waiting for state, D4 share removed (Unavailable). With writes off, a control still shows its live state as a readout, without a pressable look.
  - DS: the Light and Keycap `Denied` variants are renamed `Read-only` and styled as readouts; Status tag Denied is renamed Read-only.
- Sample cast: Home Assistant · Home allows device control; Home Assistant · Cabin is read-only (Porch light).
- Flows page 08 is renamed "08 Sharing & device control". The frame templates' grant toggles became status badges.

## Integrations and empty states (done 2026-11-23)

- **Add integration is a page, not a dialog** (I2 grid, I19 list, I20 Community filter, I21 no results).
  - Toolbar: search, an Official / Community filter and a grid/list view switch (icon toggles).
  - Each item shows the integration's logo, name, a one-line description and an Official or Community badge.
  - Sample set (13): Home Assistant, iCal calendar, Jellyfin, Plex and Proxmox (Official); Immich, Beszel, Seerr, TrueNAS, Synology DSM, OpenCloud, Nextcloud and ownCloud (Community). The grid has 5 columns.
  - Logos come from Dashboard Icons (Apache-2.0); the marks belong to their owners. Files and source notes are in `design/assets/integrations/`.
  - This sample list is a design placeholder. Which integrations ship, and what makes one Official, aren't decided.
- **Top bar without a sidebar.** `Studio / Top bar · No sidebar` puts the page title right next to the logo. With a sidebar, the title aligns to the content edge.
- **Empty states.** Flows page "12 Empty states", Z1–Z9, covering the sidebar pages: Overview on first run, no displays yet, only the Home Space, no backgrounds, no Context rules, no extensions installed, People with just the Owner, no activity, and a Displays search with no results. Integrations with none yet is I12. Each has a short reason and one primary action.

## Orientation per display (ADR-019, done 2026-11-23)

[ADR-019](../decisions/ADR-019-display-level-orientation.md) makes orientation a display setting and partly supersedes [ADR-003](../decisions/ADR-003-orientation-variants.md).

- **Display profile.** X5 has an Orientations setting: Landscape only, or Landscape + portrait. Turning portrait on opens X10 "Add portrait layouts?", which generates a draft portrait layout for every page.
- **Unplaced blocks publishing.** Widgets that don't fit the generated layout go to Unplaced, and Review & Publish lists them until they're placed or removed.
- **Editor.** A Landscape / Portrait segmented control at the top left switches the whole canvas, every page at once (X6 shows portrait). It replaces the per-page Portrait variant switch from Phase I-d.
- **Unplaced widgets float.** There's no "Unplaced" header or tray. Unplaced widgets sit anywhere on the canvas outside the pages; their position is kept in the draft only.
- X1 Pages tab shows each page's portrait layout status. Every editor screen in Flows has the toggle and floating unplaced widgets.

## Proposal · Multi-page editor canvas (2026-11-21)

Designed in Sketch (`Template · Display editor · v2`). It needs an ADR before it changes product behavior.

- The editor canvas shows all of a display's pages side by side in page order. Each page is in a thin bezel (the `Studio / Display bezel` style), with a label row above it: number, name, Home badge, surface and a ⋯ menu. The separate page rail is removed.
- A widget can be dragged between pages:
  - the origin footprint fades;
  - a ghost follows the cursor;
  - the target page shows a dashed footprint where the widget will snap.
  Placement inside a page always snaps to the grid.
- The floating toolbar holds Add widget, Add page, the canvas tools, undo/redo and the zoom level. There's no minimap.
- The widget picker supports multi-select (checkboxes plus an outline on each selected widget). Added widgets land in Unplaced, ready to drag onto any page.
- The calibration grid (hairlines plus intersection dots) is hidden at rest. It appears inside a page only while you're editing it: on the page being dragged onto, or the page that holds the selected widget. Page labels don't show the surface mode; the Inspector shows it instead.
- **Unplaced widgets** can be parked on the canvas outside any page. This is a new draft-only state:
  - unplaced widgets are kept in the draft and excluded from publication;
  - Review & Publish should list them.

  This extends ADR-002 (persistent manual placement), which currently assumes every instance has a grid position. ADR-019 now covers Unplaced for orientation layouts: unplaced widgets float on the canvas and block publishing.
- Open questions:
  - zoom levels and what a "fit pages" view shows;
  - whether unplaced widgets are scoped to one display or shared across displays.
- Answered by ADR-019: portrait layouts aren't shown next to landscape pages. The orientation toggle switches the whole canvas.
- The canvas library is decided by a throwaway spike (React Flow 13 as the shell, with dnd-kit as the fallback), per [ADR-017](../decisions/ADR-017-production-frontend.md).

## Decisions log

- **2026-11-21 · Studio accent:** Jade. Dark `#4cd2ab`, light `#008668`. Success was shifted toward a yellower green (`#79d157` / `#397f19`) so it stays distinct from the accent.
- **2026-11-21 · Default display key:** Cyan (`#54d8f4`), for now. Presets are Signal, Amber, Phosphor, Cyan and Violet. Cyan is close to Info, so info states also need an icon or label.
- **2026-11-21 · Theme mechanism:** verified. Color variables live in the `Haku Theme · Dark` / `Light` and `Haku Key · *` libraries, and Edit → Replace Library swaps them.
- **2026-11-21 · Icons:** Hugeicons free set (MIT, Stroke Rounded). Pro styles are not available yet.
- **2026-11-23 · Device control:** per-control approvals are replaced by the Owner's per-integration "Allow device control" setting ([ADR-018](../decisions/ADR-018-integration-write-policy.md)).
- **2026-11-23 · Orientation:** a display setting with a layout per enabled orientation, switched in the editor by a canvas toggle ([ADR-019](../decisions/ADR-019-display-level-orientation.md)).
- **2026-11-23 · Glass contrast:** Glass tiles use a higher-opacity fill plus a runtime adaptive scrim over bright wallpapers.
- **2026-11-23 · Narrow Studio:** phones cover monitoring, device control, pairing and integrations; editing needs a tablet or desktop.
- **2026-11-24 · Handoff decisions:** Studio/Body strong is Geist Medium (500). Motion durations stay provisional until the frontend refines them. The frontend chooses the QR generator. Glass readability uses the per-tile adaptive scrim in [`handoff/glass-scrim.md`](handoff/glass-scrim.md) (proposed). Charts: shadcn/ui Chart (Recharts) in Studio and hand-built SVG primitives in the shared renderer (recommended, pending confirmation).
