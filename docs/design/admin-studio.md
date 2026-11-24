# Admin Studio

**Proposed ·** [Design Language v0.1](README.md)

> For implementation, use the component names and mapping in [`handoff/component-map.md`](handoff/component-map.md) and the reference screens in [`handoff/screens/`](handoff/screens/).

Studio uses a charcoal workspace with a compact header, grouped sidebar, and a wide content area. Use compact information density and purposeful space between workflows. Show one primary action for the current task.

## Shell and reusable components

| Component | Role and states |
| --- | --- |
| App shell and sidebar | Group frequent work such as Displays, Design, and Integrations. Use a subtle active fill, active text, and an accent cue. Reveal the active section on navigation. Offer a drawer or rail at narrower widths. Settings and account controls have predictable locations. |
| Page header, breadcrumbs, tabs | Show display or entity context, task title, concise description when helpful, and the primary action. Keep counts meaningful. Tabs belong to the current entity. |
| Toolbar and filter chips | Search, sort, show active constraints as removable chips, and provide a clear filters action. Keep controls above results. |
| Data table | Semantic header, 52–64 px starting row rhythm, horizontal separators, stable column alignments, and a trailing overflow menu. Support loading, empty, filtered empty, and retry states. At narrow widths keep identity and status visible, with secondary detail in a drawer. |
| Status badge and state panel | Use a named tone with a visible word or icon. Online, Offline, Stale, Error, and Setup required communicate different conditions. Keep last-seen text available when it aids diagnosis. |
| Field, resource picker, and secret input | Visible label, help and inline validation. Distinguish a resource's connection state from authorization. Hide integration credentials in subsequent views. |
| Menu, dialog, inspector drawer | Menus collect secondary actions. Dialogs handle short decisions. Drawers preserve list context while editing. Use dedicated pages for complex tasks. Place infrequent or destructive actions away from routine controls. |
| Display preview and thumbnail | Represent the real target ratio. Distinguish sample, published, and stale previews. A thumbnail opens local details or the editor. |
| Publish bar and validation summary | Distinguish draft edits and the active publication. Link issues to the affected field or grid instance. Show the publication result in the page's context. |

## Main views

| View | Proposed content |
| --- | --- |
| Overview | Real installation and display health, recent activity when available, and the next setup action. Use a short fleet list before considering relationship maps. |
| Displays | Start with a sortable, filterable table for name, state, profile, and last seen. Offer thumbnails when they help identify the screen. A compact card view is an option for fleets where previews matter. |
| Display detail | Candidate tabs are Overview, Pages, Device Settings, and Diagnostics. Show ordered pages and Home, the permanent launch address, pairing, and replacement actions. Label when diagnostic data or device brightness capabilities are unavailable. |
| Pair display | Studio shows the link, matching QR code, expiry, and progress. The display confirms it. Use [the accepted launch and replacement flow](../proposals/mvp-data-and-message-contracts.md#launch-url-and-re-pairing). |
| Integrations | Show configured connections separately from available providers. A Home Assistant setup flow collects endpoint and credentials, tests the connection, and shows usable resources or an actionable error. |
| Components | Preview searchable definitions and supported footprints. Show resource requirements, action availability, compatible sizes, and setup states. |
| Later workspaces | Themes, backgrounds, extensions, context rules, and richer activity can use the same shell and table primitives as those capabilities mature. A page list belongs under its owning display. |

## Page editor

Use a three-region working layout: a collapsible page and widget browser, a fixed-ratio canvas, and a contextual inspector. Canvas zoom affects the preview without changing the calibrated layout. The toolbar can offer orientation selection, grid visibility, fit, undo, preview, and publish as supported. Show the widget's available footprints, binding, content settings, inherited surface, and action access in the inspector.

Studio owns widget and page editing. Its shared renderer previews real geometry and can simulate unavailable data or action feedback without addressing a live device. Draft preview, explicit whole-display publication, and independent page copies follow the [display system](../architecture/display-system.md). See [interaction patterns](interaction-patterns.md) for placement and focus.
