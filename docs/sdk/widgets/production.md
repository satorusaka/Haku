# Widgets in the production server

**Status** · Built for [HAK-295](https://linear.app/haku-displays/issue/HAK-295), the server part of [HAK-275](https://linear.app/haku-displays/issue/HAK-275) in the Milestone 8 production cutover (Linear doc 31, §5), and [HAK-322](https://linear.app/haku-displays/issue/HAK-322), the runtime client Studio and the Display share (Linear doc 33, §A). Studio, Display and the Home Assistant adapter moved to this format in HAK-323 to HAK-328. It was numbered 3 until [HAK-577](https://linear.app/haku-displays/issue/HAK-577) restarted widget versions at 1 before v0.1.0.

## One format

Haku runs widget format 1 only. The server seeds the built-ins when it starts and refuses packages and clients of any other format. Migration `0128_widget_format_1` relabels widgets saved as format 3, which is the same format under its old number. Format 2 is gone (HAK-329): there is no conversion of format 2 packages, drafts or revisions, and migration `0103_widget_format_3_only` stops, untouched, on a database that still publishes format 2 widgets or holds an extension release that ships them. Such an installation is replaced by a fresh one (HAK-276).

## Handshake

`GET /api/v1/handshake` answers `{ widgetFormat, registryDigest, serverVersion }` without a session. Clients check it before loading anything else, and reload their capability registry when the digest changes.

Requests that carry widget packages, placements or revisions declare the client's format in the `X-Haku-Widget-Format` header, or in the `widgetFormat` query parameter where a browser can't set headers (the runtime stream). That covers `/api/v1/widgets/**`, display drafts and publications, the runtime snapshot, stream and commands, and the Owner's live display view. A client for another format gets `409 CLIENT_UPDATE_REQUIRED` with the server's `widgetFormat`, before any widget data. Every client must send it.

## Imports

The import keeps the request body as text and hands it to `parseManifest`, so duplicate members, the size envelope and the structural and semantic passes are checked exactly as the CLI and the dev lab check them. The registry is the standard registry (with history and `calendar.range.v1`) plus the capabilities of installed extensions. Keys starting `haku.` are reserved for built-ins. A release is immutable: the same release with other content is refused.

### Extension widgets

An extension release may ship widgets next to its capabilities ([extension packaging](../extension-packaging.md)). When the release is opened, each widget file goes through `parseManifest` with the standard registry plus the release's own capabilities, so an extension widget reads only those (a file with another `formatVersion` is refused); its diagnostics come back as the release's issues, with paths inside the file. It must be a `widget` package and its key must start with the extension's id. Installing checks it again against the installed registry. Its author checks its fit when they build it (below); Haku doesn't measure it.

## Publication

For each placed widget the server checks:

- the footprint is one of the package's layouts;
- the settings with `validateSettings`;
- each binding: an enabled resource with the input's capability; an extension capability only from a connection linked to its extension; an optional input may stay unbound; an input with `multiple` takes an ordered list of up to `max` resources (`TOO_MANY_RESOURCES` past it, or for a list on an input without `multiple`), each checked on its own; a combined (calendar) input is granted no actions, a list input's grants are kept per binding ([list inputs](list-inputs.md)); `inputEntries` may name and colour a list input's entries; `preset` may name the [preset](presets.md) the widget was added from, which only Studio reads;
- **grants**: the actions the placed footprints' layouts send (`placedGrants`), limited to what the capability declares. A footprint that isn't placed grants nothing, so a 2×1 Light that only switches power can't be sent a level. Grants are stored per binding, and the command path already refuses anything else.

## Fit is checked at build time

A household's publish never measures fit and never refuses a widget for it (Jimmy, 17 Dec 2026). Fit is the widget author's to check, when the widget is built:

- **What is checked** (`packages/sdk/src/widgets/fit`): every layout a widget declares, drawn in a headless Chromium with the checked-out renderer, styles and curated fonts. Tiles are drawn on the grid each named display shape (`widgetPagePresets`: Raspberry Pi 7″, iPad, 1080p, 4:3) generates at every display zoom (75 to 200, ADR-028), in both orientations; pages at the smallest shapes of each size class (doc 32). Each target is drawn in the interactive and ambient variants, from the widget's preview data and from that data with every text field and text setting at its longest (`fitData`). The renderer's `inspectLayout` decides fit, as the Display does. `collapsedContent` adds what overflow can't show: a picture under 8 units, or text, a list, columns or a chart drawn with no width or height (`CONTENT_COLLAPSED`, HAK-624).
- **Built-ins**: `node dev/widgets/build-builtins.mjs` runs the check after building `builtins.json`, and `apps/server/test/widget-builtins.test.mjs` runs it in CI. A finding that isn't in `dev/widgets/fit-baseline.json` fails the build. The baseline lists the findings known when the check moved here; clearing it is tracked in Linear. `--accept-fit` rewrites it, only after you've looked at the findings.
- **Extensions**: `haku verify` lists one problem per element, with the author's file and line, the worst size and how many more show it (HAK-627), and fails on any, or when it can't start a browser (`HAKU_FIT_BROWSER` names one). Haku itself never asks for it. Haku's own examples use `node dev/widgets/widget-cli.ts build`, which prints them as warnings.

A widget whose live values outgrow its tile on a real display shows clipped or truncated, as any web layout would. `display_revision_widgets.evidence` is no longer written.

Not yet covered: the command path checks grants and argument schemas, but not yet a range's limits and step.

## Built-ins

`dev/widgets/build-builtins.mjs` builds the built-ins from their SDK sources into `apps/server/src/v1/modules/widgets/builtins.json`. Each release carries a digest of its content (`1.0.0-<12 hex>`), so a changed widget is a new version, never a rewrite. The server seeds them when it starts and makes the current one active; revisions keep the version they pinned until they are published again. Add a built-in to `builtinSources`, run the script and commit the JSON. To remove a built-in, take it out of `builtinSources` the same way: at the next start the server retires it. It leaves the catalog and every display draft, and a display that still shows it drops it at its next publish (no placeholder). A Full Page page whose widget is retired stays as an empty page; a cover page is dropped. A retired built-in that ships again comes back. `apps/server/test/widget-builtins.test.mjs` fails when the JSON is out of date.

The first set is the widgets that exist today: Readout, Light, Climate, Blind, Media, and the Calendar family (Up Next, Up Next + Month, Month, Two Months, Week, 3 Days). Clock, Date, the controls family and the rest join as their HAK-273 and HAK-274 work lands.

## Runtime client

`@haku/browser/widget-runtime` is what Studio and the Display use to talk to the server. The lab transport (`@haku/browser/widget-lab`) stays for the development host.

- **Handshake.** `checkWidgetFormat()` reads `GET /api/v1/handshake` and refuses a server of another format (`WidgetFormatMismatch`). From then on every request carries `X-Haku-Widget-Format: 1`.
- **Snapshot.** `GET /api/v1/runtime/snapshot` parses with `v1RuntimeSnapshotSchema`: packages, and an input may be `loading` (bound to a usable resource of a connected integration that hasn't reported yet), so the display draws a skeleton (doc 30). `availableActions` are the binding's grants while the report is fresh and control is allowed. A list input's report is `{ entries }` (each entry converted to the household's units), and its actions carry the entry's `resourceId`, which the command request sends back; a history list input's widget state lists its `entries` (key, name, icon, colour, index). `widgetResources` turns an input state into the renderer's resource, with the policies the host allows: actions along a range (`setLevel`, `setPosition`, `setTarget`, `setWarmth`, `setVolume`, `setValue`, `seek`, `setTilt`) may stream; everything else sends once. Any action may show the asked-for value until the device reports it (optimistic feedback) when the widget asks, as Climate does for power, mode, fan mode and target; a refusal, or no matching report 5 s after the device took it, shows the reported value again.
- **Registry.** The standard capabilities plus the extension capabilities the snapshot carries (`registryOf`). Packages are validated with it before they render.
- **History and calendar ranges** are read on request, not pushed in the snapshot. A history input reads `GET …/resource-history/:resourceId` with the window, resolution and cap it requests where it is placed (`historyRequestFor`: its request at the footprint, the Owner's period). A history list input reads each bound resource the same way and composes the entries on the host. A calendar range input reads `GET …/calendar-range/:resourceIds?start&end&maxItems` for exactly the civil dates the placed widget shows (`calendarRequestRange`: the input's span from today, widened to every month a `dateGrid` on it can show with the widget's settings). `:resourceIds` is the input's bound calendars in binding order, joined by commas (one for most inputs, up to 8 for an input with `multiple`); the server reads each and merges them with `mergeCalendarRanges` (HAK-353), and paints every calendar in its resource's colour (HAK-371: the Owner's choice, else the provider's, else the one the server gave it; see [calendar colours](calendar.md#calendar-colours)). An unbound optional range input reads nothing: the host draws it with `emptyCalendarRange`, all days known and empty. Both have a display route (`/runtime/…`, bound resources only), a Studio route (`/spaces/:spaceId/…`) and an Owner route (`/owner/…`). The server checks each range report (`checkCalendarRange`), refuses one for other dates, and shares it for five minutes; a failed refresh keeps the last good report. A connection answers ranges through its session's `calendarRange`.
- **Home Assistant** answers calendar ranges from `calendar.get_events` for the exact dates asked, with a stable ID per occurrence (HAK-327). Every numeric sensor offers sample and envelope history, a meter (`state_class` total or total_increasing) also delta history, and binary sensors and covers state history, with no opt-in (HAK-328). Samples, envelopes and states come from the recorder's state rows (`history/history_during_period`); deltas from its long-term statistics (`recorder/statistics_during_period`), which handle meter resets.
- **`$sun`.** `GET /api/v1/runtime/settings` carries `household.sun`: today's and the next six local days' sunrise and sunset at the household location, null where the sun doesn't rise or set. A display derives `$sun` at its own clock with `sunAt`, so it stays right offline for a week.

## Display

The production Display (`apps/display`) draws widgets with the shared renderer (HAK-323). It calls `checkWidgetFormat()` before its session check, so a server of another format shows "Update this display" instead of an empty page, and its runtime stream declares `?widgetFormat=1`. Snapshots and state frames use the format 1 schemas, and the offline copy in IndexedDB keeps only format 1 snapshots (an input still loading when saved restores as unavailable).

Paging, backgrounds, settings, Smart rotate and calibration are unchanged. Each grid cell draws a `Widget` (`display-tile.tsx`) at the cell's real size: pitch from the grid (`gridPitch`), zoom from `widgetGridScale`, the household's zone, language, clock, week start and units, the display's appearance, key colour, surface and Low power, and `$sun` from the week's sun table (`sunAt`). History and calendar range inputs are read from the display routes and refreshed (history at its `freshUntil`, ranges every five minutes and after midnight); a failed refresh keeps the last report as stale.

Commands go out one at a time per control, as the renderer's intent streams decide; the Display only posts each one and resolves when the device confirms it (`command.result` or a status read after 8 s). Any other outcome rejects, so the widget drops what it showed.

## Full Page pages and covers (HAK-326)

- **Full Page pages.** A page with `fullPage: { instanceId }` holds one widget that fills the screen in every orientation, with the widget's `page` layout for the display's size class (doc 32). Its grid layouts stay but hold no placements; a second widget or a placement is refused (`INVALID_FULL_PAGE`, `INVALID_PLACEMENT`). The widget must have a `page` layout. Its grants are what the `page` layouts send. A Full Page widget may carry `complications` by slot (doc 29); only it may (`SLOT_PAGE_ONLY`). Each has its own `id`, pins its own version, binds its own inputs and is granted only its `tap` action. The slot must be declared (`SLOT_UNKNOWN`) and accept the complication's shape (`SLOT_SHAPE`), and a required slot must be filled (`SLOT_REQUIRED`). The import route now takes complication packages; placing one as a widget is refused (`NOT_A_WIDGET`).
- **No screen saver setting** (doc 35, HAK-379). A Full Page Home is the screen saver: after **Return to Home**'s idle time the display rests on it, draws the widget's ambient variant, and swallows the first touch to wake. Stored settings drop the old `screenSaver` when read.
- **Covers.** A cover is published with the pages (Jimmy, 17 Dec 2026): a page with `cover: <event kind>` and `fullPage` holds the widget that `presents` that kind. Cover pages are not in `pageOrder` and can't be Home; one per kind (`DUPLICATE_COVER`), always Full Page (`COVER_FULL_PAGE`), and the widget must present the kind (`NOT_A_COVER`). The presenting input is left unbound (`PRESENTED_INPUT`): the server fills it with each event's resource.
- **Reactions.** Display settings `reactions` (kind → `cover`, `rotate` or `off`) replace the Smart rotate switch ([ADR-026](../../decisions/ADR-026-smart-rotate.md)); an unset kind follows the kind's suggestion. Only the Owner may turn a critical kind off (`OWNER_REQUIRED`). The display events engine (`modules/display-events`) replaces the Smart rotate engine: media playing and calendar starting become events, beside those integrations raise with `ctx.events`. Rotates still reach the display as server navigation; covers reach it as snapshot `events` (newest first, at most 8, each with its cover `pageId` or none for the plain cover), and the cover's widget is granted its presenting input's resource while the event lasts.
- **Display and Studio.** The Display draws events through the cover layer (`apps/display/src/event-covers.tsx`), with the handle bar except on critical covers. Studio adds a cover other than the built-in one from the page picker (**Covers**), shows the page with a Cover badge outside the page order, says **Filled by the event** for the presented input, and has one Reactions row per kind in display settings.
- **Not yet:** a per-integration reaction override in production (the kind's suggestion is the cap).

## Deployment

The server image has no browser: publishing never measures fit, so the server starts without Chromium.
