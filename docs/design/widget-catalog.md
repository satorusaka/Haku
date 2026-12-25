# Widget templates and catalog

This catalog records shipped widgets alongside proposed recipes. The [built-in definitions](../../examples/widgets/) (built into `apps/server/src/v1/modules/widgets/builtins.json`) declare the footprints Studio offers. Haku DS "Widget catalog · status" tags each designed widget as Implemented or Recipe.

Templates are reusable compositions. Recipes describe what a widget could show and which sizes to evaluate. Both inventories are reference material, with no promise of implementation or integration support. Studio should only show footprints declared by an actual definition.

## Candidate templates

| Templates | Reusable structure |
| --- | --- |
| ActionTile, StatusTile, ValueTile, ProgressTile, ControlTile, TextTile | Small tiles for a single focal state, value, or action |
| WeatherSummary, MediaSummary, MetricChart | Identity, focal data, and bounded supporting detail |
| ListCard, AgendaCard, ArtworkCard | Bounded rows or image-led layouts with predictable metadata |
| FullPageClock, FullPagePhoto | Curated full-screen layouts with optional [complications](full-page.md) |

Start with the 2×2 light widget in the [MVP contract](../proposals/mvp-data-and-message-contracts.md#first-widget-definition). Reuse the load, stale, unavailable, and action treatments from the [display runtime](display-runtime.md) before expanding the catalog. Controls, sensitive states, and personal data require real provider support and the applicable Haku permissions.

## Recipe library

XS is 1×1, XS Wide is 2×1, S is 2×2, M is 4×2, L is 4×4, and XL is 6×4. Full Page is a proposed layout family, not a grid size.

### Basics

| Recipe | Candidate footprints | Visual brief |
| --- | --- | --- |
| Digital clock | XS, S, M, Full Page | clear tabular digits, optional date/weekday. XS just `09:41`; S time + date; M split digital time / upcoming day context; FP editorial oversized typography with optional complications. Define 12/24-hour options and time zone. The built-in Clock shows no name on the tile; its optional `caption` setting adds a mono caption such as a place. |
| Analog clock face | S, L, Full Page | minimal thin hands, quiet tick marks, selectable indices and accent hand; no fake gloss or complex bezel. In FP, negative space is a feature and complication rings stay outside hands' readability region. |
| Date tile | XS, S, M | `THU 19` with small month, optional weekday. S can display small week strip. M can show week or month context. |
| Countdown | XS, S, M, L | compact remaining days/hours, primary event title, progress-to-date optional. Large shows multi-event countdown; time zone and end-state behavior defined. |
| Text / announcement | XS Wide, S, M, L | a title, short body, optional icon, typographic hierarchy, truncated responsibly. Useful for quotes, notes, reminders, status messages. |
| Link/action launch tile | XS, XS Wide, S | one strong symbol and short label. Entire touch target. Optional status dot. Launch a URL or invoke a declared action subject to permission policy. |
| Status tile | XS, XS Wide, S, M | `Online`, `Running`, `Locked`, etc. with semantic icon/dot, optional last-updated. Status colors always accompanied by meaning. |
| Numeric metric tile | XS, XS Wide, S, M | large number, unit, delta and optional sparkline; XS number only. Avoid precision overload and misleading delta comparison. |
| Progress tile | XS Wide, S, M | percentage + subtle progress bar or segmented ring, optional label. Use for storage usage, tasks, battery, backups. |
| Image tile | S, M, L, XL | image with controlled crop and optional text overlay; support fit/fill, readable text overlay and loading fallback. |
| Haku status | XS, XS Wide, S, M | Built in (HAK-607). One mark for whether Haku works; M names what doesn't. A waiting update is counted, not trouble. |
| Integrations, Displays | S, M, L | Built in (HAK-607). How many work, then each one, with trouble pinned first in words and how long. |
| Updates | XS Wide, S, M, L | Built in (HAK-607). Haku's version, and what has a newer one. Read only. |

### Weather and environment

| Recipe | Candidate footprints | Visual brief |
| --- | --- | --- |
| Current weather | S, M, L, XL, Full Page | large temperature, condition glyph, location; M adds feels-like/high-low; L/XL adds hourly forecast and precipitation; FP has scenic atmospheric visual treatment, current conditions and optional slots. Weather icon should be legible in monochrome and themes. |
| Hourly forecast strip | M, L, XL | horizontally aligned times, simple icons, temperature and precipitation dots. Not a squeezed chart in Small. |
| Daily forecast | L, XL | 4–7 compact rows with high/low bars; distinguish actual probability vs weather type; optional sunshine hours. |
| Rain radar | L, XL, Full Page | geographic map card with animation controls where data/source permits, timestamp, legend and fallback if unavailable. Expensive rendering throttled. |
| Air quality / pollen / UV | XS, S, M | strong single index + semantic category; more detail only at larger sizes. |
| Indoor environment | S, M, L | temperature, humidity, CO2, PM2.5; split primary metric plus supporting values and trend. Do not overuse gauge rings. |
| Sun and moon | S, M, L | sunrise/sunset times with small arc; L adds moon phase and twilight. Decorative arc must not be mistaken for time-progress exactness if approximate. |

### Smart home

| Recipe | Candidate footprints | Visual brief |
| --- | --- | --- |
| Light switch | XS, XS Wide, S, M | Built in as the basic Switch (1×1, 2×1, 2×2) and Slider (1×2, 2×1, 2×2, 4×1, 4×2) on the generic control capabilities ([ADR-033](../decisions/ADR-033-generic-controls-and-basic-widgets.md)); the Light widget is retired and placed Lights become Sliders or Switches. Icon switch, Stepper, Button, Segmented Control, and Readout are built in too. Labels default to the resource name and the Owner picks the icon. |
| Light group / scene | S, M, L | group name, count on, group action. For scenes, present one-tap preset chips/cards with clear active state only when the platform can establish which scene is active. |
| Thermostat | S, M, L | large current and target temperatures; ambient state secondary. L can show setpoint controls, current heating/cooling mode, running indicator, schedule preview. Avoid unsafe tiny up/down controls. |
| Climate/HVAC control | M, L, XL | setpoint, fan/mode icons, on/off, humidity, filtered state; only expose supported provider features. |
| Blind/cover | S, M | open percentage, vertical progress/visual representation, discrete close/stop/open or slider. Cover state and action-pending must be obvious. |
| Fan | S, M | status, speed and oscillation controls where exposed, simple circular icon; no pointless continuous spinning animation. |
| Lock / door | XS, S, M | locked/unlocked clearly stated, strong caution/confirmation for unlocking as required. Don't treat lock actions like ordinary color-changing light switches. |
| Door/window sensor | XS, XS Wide, S | open/closed glyph, last change time in larger sizes, alert style only when truly noteworthy. |
| Motion/presence status | XS, S, M | motion detected/clear, last detection, room context; do not use this to reintroduce proximity-triggered page switching, which was explicitly excluded. |
| Power/energy monitor | S, M, L, XL | live watts, today kWh, comparison trend; L adds source breakdown or timeline, with correct units and interval labels. |
| Device group overview | M, L, XL | grid of 3–8 entities with icon, name, state. Actions should be explicitly predictable; tile may show overview, not all complex controls at once. |
| Robot vacuum | S, M, L | status, area, battery, start/pause/dock; L map only if integration offers usable data and performance allows. |
| Security status | S, M, L | alarm armed/disarmed, camera count/event summary, sensors; prominent confirmation before security-sensitive actions. |

#### Names on small tiles

Switch, Icon Switch, Button, and Slider show up to two name lines on 2×1 and 2×2. On 2×1, the state or reading has a separate line. If the calibrated tile is too short for both name lines, it uses one and keeps that state visible. On 2×2, Stepper gives the name up to two lines beside the plus glyph. Readout and Weather give their name or location up to two lines in their existing mono style. Short names take one line, and longer names end with an ellipsis.

#### Segmented Control

Segmented Control (formerly Mode) uses the same `control.mode.v1` binding and flush segments. It shows up to ten options at 4×2, five at 4×1, two stacked at 2×2, two side by side at 2×1, and one at 1×1. At 4×2, up to three options share one row. Counts four through ten split into rows of 2+2, 3+2, 3+3, 4+3, 4+4, 5+4, and 5+5. Each row fills the tile width.

In Studio, **Show** selects **Both** (icon and label, the default), **Label**, or **Icon** for the widget at every size. A choice without an icon displays its label. The Owner can save and order up to 16 options. Studio shows how many of the available options fit the chosen footprint and warns about undersized touch targets at the page's zoom. Resizing preserves the saved list and its icons. A smaller tile shows the first eligible options in order. See the [segmented layouts amendment](../decisions/ADR-032-surface-controls-and-widget-finish.md#amendment-5-december-2026-segmented-layouts).

### Media

| Recipe | Candidate footprints | Visual brief |
| --- | --- | --- |
| Now Playing | S, M, L, XL, Full Page | album art (or fallback), title, artist, progress and source. S: art + title; M: art + metadata + 1–3 transport actions; L: artwork focal block, album context, timeline, volume. FP: artwork backdrop with contrast scrim and large central content; no unreadable rainbow gradients. Separate ambient and interactive variants. The built-in Media: 2×1 title and play; 2×2 large artwork, a plain play or pause glyph, title, artist and progress; 4×2 artwork, the player name, title, artist, transport and progress; 4×4 full-bleed artwork with the player name, title, artist, an optional power button (a widget setting), transport and progress. No source picking. With nothing playing it shows the system surface. |
| Compact playback control | XS, XS Wide, S | play/pause or previous/play/next where footprint allows; selected output device in larger version. Action feedback independent of media-data stale state. |
| Media queue | M, L, XL | next items with cover thumbnails and durations; 3–6 rows, don't become a desktop spreadsheet. |
| Jellyfin active sessions | M, L, XL | currently playing media, client, position, user scope where permitted, session status; sensitive personal information only where authorized. |
| Recently added media | M, L, XL | 2–5 posters with title/year, opt-in launch action; use consistent aspect ratios/crop and horizontal scroller only when gesture policy safe. |
| Album art / visualizer | L, XL, Full Page | large centered square cover, gentle animated background or static treatment; audiovisual visualizations should be optional, performant, and legally sourced. |

### Calendar, productivity, and information

| Recipe | Candidate footprints | Visual brief |
| --- | --- | --- |
| Next event | XS Wide, S, M | upcoming title, time-until, calendar color dot, location secondary; clear empty state `No upcoming events`. |
| Agenda | M, L, XL | 2–6 events with a vertical time rail, timezone awareness, all-day event treatment, wrapping priority. Do not render full month grids at tiny footprint. |
| Month calendar | L, XL, Full Page | clean seven-column grid with subtle event dots and selected day, optional side agenda; current day accent without painting the entire calendar. |
| Tasks / checklist | S, M, L, XL | next 1–6 items with completion affordance only when action permissions available, progress summary, overdue states. M may be view-only to avoid crowding. |
| Reminders / note board | M, L | pin 2–4 personal notes with quiet icon and date; privacy settings necessary for shared displays. |
| Transit arrival | S, M, L | service or route number, destination, ETA in minutes, live/scheduled indicator, next 2–4 arrivals; Singapore LTA a candidate integration. Use status of prediction freshness. |
| Commute/travel time | S, M | next trip destination and ETA, traffic/transit mode, optional alternative. Never invent real-time routes. |
| RSS/news headlines | M, L, XL | 3–6 headlines with source and timestamp, optional modest thumbnail; no clickbait visual saturation. Ships with the Feeds extension as Headlines (2 or 4 columns wide and 2 to 8 rows tall, with more stories the taller it is), Top story and Latest headline, from XS Wide up (HAK-615). |
| World clocks | S, M, L | two or more time zones; M emphasizes one secondary city, L can show 3–5 with day/night indicator. No microscopic text. |

### Homelab and observability

| Recipe | Candidate footprints | Visual brief |
| --- | --- | --- |
| Server online | XS, XS Wide, S | hostname, healthy/offline state, optional ping/last seen. Red for actual alert only. |
| CPU/RAM | S, M, L | two balanced metrics with tiny trend and unit; charts start at Medium/Large. Use consistent time window labels. |
| Network throughput | M, L, XL | upload/download pair, arrow direction, unit conversion, sparkline/history graph. Rate vs total bytes must be distinct. |
| Disk/storage pool | S, M, L | used/free, percentage progress, pool label, health; larger sizes show multiple volumes, no invented RAID health data. |
| Container/service status | M, L, XL | cards/list of services, green/amber/red dot + label, count healthy/unhealthy, optional restart action only with explicit permissions and confirmation. |
| Uptime monitor | S, M, L | current status, last check and availability over a chosen meaningful window. Thin historical status strip in Large. |
| Proxmox node/VM | M, L, XL | node status, CPU, memory, VMs, selected guests; avoid pretending the platform can manage VM actions without integration support. |
| NAS/backup | M, L | pool usage, last backup time, backup state, next scheduled operation, alert if overdue, source context. |
| Temperature/fan hardware | S, M | °C, fan RPM, safe thresholds and trend; suitable for rack/dashboard monitoring. |
| Incident / alert center | M, L, XL | prioritized active alerts, severity, source, when first seen, resolve/acknowledge only when supported. Avoid full-screen alarming visuals for routine transient warnings. |

### Photo, atmosphere, and Full Page

| Recipe | Candidate footprints | Visual brief |
| --- | --- | --- |
| Photo of the moment | M, L, XL, Full Page | full-bleed image, tasteful crop, optional filename/album/date in corner. Immich a candidate provider. Photo is the focus; chrome almost invisible. Full Page may allow small complication slots. |
| Photo library | XS Wide, S, M, L | photos, videos, albums and named people from Immich, photos taken this month and free storage; Large adds the last twelve months. Ships with the Immich extension (HAK-605). |
| Photos by month | S, M | photos taken in each of the last twelve months, this month in the key colour. Ships with the Immich extension (HAK-605). |
| Photo collage | L, XL, Full Page | deterministic curated collage with clear gaps and border control; avoid random changing layouts that disrupt glanceability. |
| Ambient clock face | Full Page | editorial time, date, subtle horizon/gradient or image background, named slots top/bottom/corners, high contrast, optional burn-in-safe movement policies. |
| Weather landscape | Full Page | large conditions, horizon/sky illustration or appropriate photo, time and forecast summary; data-driven atmosphere should degrade to neutral theme when absent. |
| Media focus | Full Page | Now Playing artwork plus clean oversized track typography, optional small actions, source indicator, configured complications. |
| Home overview face | Full Page | large central time/weather plus 3–5 optional small semantic complications. Not a duplicate freeform dashboard. |
| Quiet focus/timer | Full Page | single countdown, minimal background, pause/end controls in interactive presentation; use simple states instead of busy activity metrics. |
| Nature/ambient scene | Full Page | optional subtle animation or slideshow, weather/time overlay if compatible; default can remain static for low-power displays. |
