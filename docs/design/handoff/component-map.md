# Haku DS → shadcn/ui (Base UI) component map

**Status:** Handoff for [ADR-017](../../decisions/ADR-017-production-frontend.md), 24 November 2026. Studio only. The shared widget renderer and Display Runtime don't use shadcn/ui.

Install the shadcn/ui Base UI variant of each component, then restyle it with the tokens in [`tokens.css`](tokens.css). Keep shadcn's behaviour and accessibility; change only appearance and variants. "Build" means there's no shadcn equivalent, so compose it from primitives and tokens.

Reference images are in [`screens/`](screens/). The source of truth is the Haku DS library in the Sketch workspace.

## Primitives

| Haku DS component | Variants and states in Sketch | shadcn/ui | Notes |
| --- | --- | --- | --- |
| Studio / Button | Type Primary, Secondary, Ghost, Danger × State Default, Hover, Pressed, Focus, Disabled, Loading × Size S (28), M (32) | Button | Map Type to `variant` and Size to `size`. Loading shows a spinner and keeps the label width. Radius `--haku-radius-control`. |
| Studio / Icon button | Ghost, Secondary × states | Button (`size="icon"`) | Every icon button needs a tooltip with its name and shortcut. |
| Studio / Input | Content Placeholder, Filled × Default, Hover, Focus, Error, Disabled | Input | Fill `Control/Field`, border `Border/Control`, hover `Border/Control hover`. Optional leading icon. |
| Studio / Secret input | Hidden, Shown, Focus | Input + icon button | Reveal toggle; never pre-fill saved secrets. |
| Studio / Textarea | Default, Focus | Textarea | |
| Studio / Select | Default, Open | Select | Trigger matches Input. |
| Combobox · open | searchable resource picker | Combobox / Command in Popover | Used by the resource picker (I11, K21): chips filter by integration; incompatible items collapse under "Not compatible (n)". |
| Studio / Checkbox | Off, On, Mixed × Default, Focus, Disabled | Checkbox | |
| Studio / Radio, Radio group | On, Off × states | Radio Group | |
| Studio / Switch | Off, On × Default, Focus, Disabled | Switch | Knob `Control/Knob`; on-state knob `Control/Knob on` in dark. |
| Studio / Slider | Default, Focus | Slider | Studio only; the display slider is a renderer primitive. |
| Studio / Segmented (2–4), Segmented item | Default, Selected, Focus | Toggle Group (`type="single"`) | Used for Landscape / Portrait and view switches. |
| Studio / Toggle, Toggle group | Off, Hover, On, Disabled | Toggle, Toggle Group | Floating toolbar select / hand tools. |
| Studio / Button group | History, Zoom | Button Group | |
| Studio / Tab, Tabs | Default, Hover, Selected, Focus | Tabs | Underline indicator in `Accent/Solid`; tab bar sits on a 1 px `Border/Default` rule. |
| Studio / Tooltip | inverted, optional shortcut | Tooltip | Includes a `Kbd` for the shortcut. |
| Studio / Kbd | | Kbd | |
| Studio / Spinner | | Spinner | |
| Studio / Avatar | S, M | Avatar | Initials only (KA, MI). |
| Studio / Skeleton | Line, Block, Circle | Skeleton | |
| Studio / Progress | 0–100, Indeterminate | Progress | |
| Studio / Accordion item | Closed, Open, Focus | Accordion | |
| Studio / Breadcrumb | | Breadcrumb | Used in the top bar ("Home lab / Displays"). |
| Studio / Pagination | | Pagination | |

## Overlays and feedback

| Haku DS component | shadcn/ui | Notes |
| --- | --- | --- |
| Studio / Dialog | Dialog | 520 wide by default, radius `--haku-radius-dialog`, header (title + description + close), body, footer with actions right-aligned. Becomes a Bottom sheet below 768. |
| Alert dialog (named destructive confirmation, no ×) | Alert Dialog | For revoke, retire, remove. Names the thing being destroyed; typed confirmation where the design shows one. |
| Studio / Sheet (right drawer) | Sheet (`side="right"`) | |
| Studio / Bottom sheet | Drawer / Sheet (`side="bottom"`) | Phone only (N4, N5, N6). |
| Studio / Popover container | Popover | |
| Studio / Menu, Context menu | Dropdown Menu, Context Menu | Row ⋮ menus; danger item last, separated. |
| Studio / Alert | Alert | Info, Success, Warning, Danger: subtle status fill, status icon, title + description. |
| Studio / Toast | Sonner (Toast) | Success, Info, Danger, with action (for example Undo) and close. |

## Haku components to build

| Haku DS component | Build from | Notes |
| --- | --- | --- |
| Shared / Badge (status badge) | Badge (restyled) | Mono uppercase text with a 2 px colour bar on the left. Tones: Neutral, Success, Warning, Danger, Info, Accent. Never colour alone. Shared with the display's status tag. Text ≤ 12 characters. |
| Studio / Key-value row | — | Label (Text/Secondary) · value (Text, Mono or Badge) · optional meta. 44 high, 16 px insets, 1 px inner divider. |
| Studio / Copy field | Input + Button | Mono read-only value with a copy button; toast on copy. |
| Studio / Card | Card | Header row (title + optional action), divider, body of key-value rows or list. Radius `--haku-radius-panel`. |
| Studio / Empty state | — | Icon tile, title, one-line reason, one primary action. Variants Empty, No results, Error. |
| Studio / Page header | Breadcrumb + text | Crumb with icon → title → one-line description with "Learn more" → actions right. |
| Toolbar · Compact / Toolbar | Input + Select + Toggle Group + Button | Search (⌘K hint), filters, view toggle, primary action right. Collapses to icon buttons below 768. |
| Studio / Table header cell, Table cell | Table | Full-width table: header band tinted (`Surface/Raised`), uppercase mono sortable labels, 56 px rows, cells Text, Primary (two lines), Mono, Badge, Toggle, Select, Actions (⋮), Skeleton. |
| Studio / Mobile list row | — | Name, status and ⋮; replaces tables below 768. |
| Studio / Top bar, Top bar · No sidebar, Top bar · Compact | — | Logo, breadcrumb, server status badge, notifications, avatar. The title sits next to the logo when there's no sidebar. Compact adds a menu button. |
| Studio / Sidebar, Nav item, Nav drawer | Sidebar | Grouped sections (Workspace, Connect, Administration) with counts. Role variants: Editors don't see Owner-only items. Drawer on phones. |
| Studio / Floating toolbar | Toggle Group + Button Group | Editor bottom toolbar: Add widget · Add page │ select / hand │ undo / redo │ zoom − 55% + │ fit. |
| Studio / Editor actions | Buttons + Segmented | Cancel · Review & publish (n) · Live / Draft. |
| Studio / Display bezel, Display page label | — | Editor canvas page frame; part of the canvas spike, not the shell. |
| Studio / Stat chart | — | Stat + area chart row for Overview. Charting library to be chosen. |
| Shared / QR code | QR library | Real, scannable code in production. |

## Focus

Every interactive component uses the focus recipe from Sketch: a 2 px gap in `Surface/Canvas` and a 2 px ring in `Focus/Ring` (`--haku-shadow-focus`). Inside clipped containers (tabs, segmented items, accordion) the ring is inset. See [`screens/ds-focus-states.png`](screens/ds-focus-states.png).

## Not in shadcn/ui and not in scope for Studio

Display widgets, keycaps, LEDs, dot meters, readout wells, the display status tag, notices and the settings sheet belong to the shared renderer and Display Runtime. They use Base UI directly or plain elements, styled with the same tokens.
