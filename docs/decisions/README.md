# Architecture decision records

| Record | Status |
| --- | --- |
| [ADR-001 · Fixed calibrated display layouts](ADR-001-fixed-grid.md) | Accepted |
| [ADR-002 · Persistent manual grid placement](ADR-002-manual-placement.md) | Accepted |
| [ADR-003 · Orientation-specific layout variants](ADR-003-orientation-variants.md) | Accepted. Per-page enablement superseded by ADR-019. |
| [ADR-004 · Display pages and Home navigation](ADR-004-page-navigation.md) | Accepted |
| [ADR-005 · Backgrounds as a separate capability](ADR-005-backgrounds.md) | Accepted |
| [ADR-006 · Monorepo with documentation](ADR-006-monorepo.md) | Accepted |
| [ADR-007 · Declarative SDK presentation runtime](ADR-007-presentation-runtime.md) | Superseded by ADR-031. |
| [ADR-008 · MCP authoring for Haku displays](ADR-008-mcp-authoring.md) | Accepted. Not yet implemented; first workflow in the backlog (HAK-26). |
| [ADR-009 · MVP display setup, publication, and control](ADR-009-mvp-display-lifecycle.md) | Accepted |
| [ADR-010 · MVP backend, deployment, and display transport](ADR-010-mvp-platform.md) | Accepted |
| [ADR-011 · MVP frontend, page ownership, and widget rendering](ADR-011-mvp-frontend-display-authoring.md) | Accepted. Production frontend stack superseded by ADR-017. |
| [ADR-012 · MVP display revision, recovery, and control feedback](ADR-012-mvp-display-contract.md) | Accepted |
| [ADR-013 · MVP widget format and identity](ADR-013-mvp-widget-format-and-identity.md) | Accepted. Widget format superseded by ADR-031. |
| [ADR-014 · V1 modular server and deployment](ADR-014-v1-server-architecture.md) | Accepted |
| [ADR-015 · Owner, Editor and device authority](ADR-015-v1-household-authority.md) | Accepted. Per-widget control grants superseded by ADR-018. Resource sharing superseded by ADR-025. Context rules superseded by ADR-026. |
| [ADR-016 · External adapter and custom widget contracts](ADR-016-v1-extensions.md) | Accepted. Amendment proposed on 14 December 2026 (adapter settings, household location, catalog order). External adapters removed on 21 December 2026 (HAK-522). |
| [ADR-017 · Production frontend stack](ADR-017-production-frontend.md) | Accepted. Studio component and theme direction superseded by ADR-022. |
| [ADR-018 · Integration-level write permission for published widgets](ADR-018-integration-write-policy.md) | Superseded by ADR-025. |
| [ADR-019 · Display-level orientation](ADR-019-display-level-orientation.md) | Accepted on 23 November 2026. Implemented. |
| [ADR-021 · Studio editor canvas on React Flow](ADR-021-editor-canvas.md) | Accepted on 24 November 2026. Implemented. |
| [ADR-022 · Studio component system](ADR-022-studio-component-system.md) | Accepted on 25 November 2026. Implemented. Amended on 6 December 2026 (Coss on the display Settings page). |
| [ADR-023 · Display clock and text nodes in declarative widgets](ADR-023-display-clock-nodes.md) | Accepted on 28 November 2026. Implemented. |
| [ADR-024 · Light brightness as an optional level on light.power.v1](ADR-024-light-level.md) | Accepted on 28 November 2026. Implemented. |
| [ADR-025 · Server-wide resources and device control on by default](ADR-025-server-wide-resources.md) | Accepted on 28 November 2026. Implemented (HAK-103, HAK-104). |
| [ADR-026 · Smart rotate replaces Owner-defined Context rules](ADR-026-smart-rotate.md) | Accepted on 28 November 2026. Implemented (HAK-105, HAK-101). |
| [ADR-027 · Display appearance: theme, surface and rendering mode](ADR-027-display-appearance.md) | Accepted on 29 November 2026. Implemented. |
| [ADR-028 · Display zoom changes the grid](ADR-028-display-zoom.md) | Accepted on 29 November 2026. Amended on 30 November 2026 with generated grids, on 2 December 2026 with page zoom, and on 27 December 2026 with gutters. Implemented. |
| [ADR-029 · Display navigation: settings page and edge controls](ADR-029-display-navigation.md) | Accepted on 29 November 2026. Implemented. Amended on 6 December 2026 (Unpair confirmation). |
| [ADR-030 · Display settings live on the server](ADR-030-display-settings.md) | Accepted on 29 November 2026. Implemented (HAK-125, HAK-127, HAK-128). |
| [ADR-031 · Widget SDK and style system](ADR-031-widget-sdk-and-style-system.md) | Accepted on 29 November 2026. Style system and primitives amended by ADR-032; icon set by ADR-037. GitHub contribution graph reference widget on hold. |
| [ADR-032 · Surface controls and widget finish](ADR-032-surface-controls-and-widget-finish.md) | Accepted on 1 December 2026. Implemented. Amended on 6 December 2026 (squircle and concentric corners, continuous capsules). Covers and attention tone amendment accepted on 7 December 2026. Warmth amendment accepted on 7 December 2026. Touch-floors amendment accepted on 11 December 2026. Bare tiles amendment accepted on 12 December 2026. |
| [ADR-033 · Generic controls and basic widgets](ADR-033-generic-controls-and-basic-widgets.md) | Accepted on 1 December 2026. Retires the Light widget. Amended on 6 December 2026 for Home Assistant sensors, Readout and Status. Covers amendment accepted on 7 December 2026. Lights and groups amendment accepted on 7 December 2026. Fans and combined calendars (revised 11 December 2026 to replace calendar sets with multi-resource inputs) amendments proposed on 8 December 2026. Forecast amendment accepted on 11 December 2026. Weather widgets amendment (Weather, Hourly, Daily and Forecast) accepted on 12 December 2026. |
| [ADR-034 · Phosphor icons for Studio and the display](ADR-034-phosphor-icons.md) | Superseded by ADR-037. Accepted on 3 December 2026. |
| [ADR-035 · Declared widget settings](ADR-035-declared-settings.md) | Accepted on 5 December 2026. Replaces `settingDefaults` (ADR-031) and amends icon settings (ADR-033). Amended on 6 December 2026 (list cards, collapsible sections). Removable background amendment accepted on 12 December 2026. |
| [ADR-036 · Device parts and option icons from the integration](ADR-036-device-parts-and-option-icons.md) | Accepted on 4 December 2026. Amends the generic controls (ADR-033), the adapter resource description (ADR-016) and the capability schema language (ADR-031). Amended on 6 December 2026 (readable option names). |
| [ADR-037 · Split the Studio and Display icon system](ADR-037-split-icon-system.md) | Accepted on 4 December 2026. Supersedes ADR-034 and amends ADR-031 and ADR-032. Amended 16 December 2026: icons are named by their Material Symbols names. |
| [ADR-038 · Inline sliders: groove and bar](ADR-038-inline-sliders-groove-and-bar.md) | Accepted on 5 December 2026. Amends sliders inside tiles and the touch-target rule (ADR-032); adds seek to `media.playback.v1`. |
| [ADR-039 · More drawer: system-drawn rows](ADR-039-more-drawer-system-drawn-rows.md) | Accepted on 5 December 2026. Supersedes ADR-032's More drawer plan and its `detail` layout. Amended on 6 December 2026 (drawer refinements). Level and toggles rows and the drawer switch accepted on 7 December 2026. |
| [ADR-040 · Household time zone, formats and units](ADR-040-household-formats.md) | Proposed on 12 December 2026. Amends ADR-023 (Clock's hour cycle), ADR-027 (household location) and ADR-030 (runtime settings). |
| [ADR-041 · Sandboxed extension code](ADR-041-sandboxed-extension-code.md) | Accepted on 14 December 2026. Implemented 15 December 2026; amended 22 December 2026 (one runner per runtime connection). Lets an extension ship a sandboxed runtime module; amends ADR-016. Amended on 15 December 2026 (HTTP JSON connector retired, HAK-235). |
| [ADR-042 · One public widget contract for SDK v3](ADR-042-widget-sdk-v3.md) | Accepted on 14 December 2026. Format 3 only: supersedes ADR-031's package and primitive definitions for v3 and amends ADR-012, 016, 023, 030, 032, 033, 035 and 038. |
| [ADR-043 · Plain HTTP on a home network](ADR-043-home-network-mode.md) | Accepted on 27 December 2026. Amends ADR-010: with no address set, Haku runs over plain HTTP on private addresses only. |

**Proposed** awaits a decision. **Accepted** records a decision approved by the project owner. **Superseded** remains as history and links to its replacement. **Rejected** records a considered decision that was declined.

Add an ADR when a decision materially changes architecture, compatibility, or constraints. Record its status, context, choice, alternatives, and consequences. Link the affected specification. For an accepted change that replaces an earlier decision, add a new record and update both the specification and the old ADR's status.

The accepted records capture explicit owner decisions from the architecture handoff and subsequent review. See the [documentation index](../index.md) for the source-of-truth policy.
