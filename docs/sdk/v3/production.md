# Widget format 3 in the production server

**Status** · Built for [HAK-295](https://linear.app/haku-displays/issue/HAK-295), the server part of [HAK-275](https://linear.app/haku-displays/issue/HAK-275) in the Milestone 8 production cutover (Linear doc 31, §5), and [HAK-322](https://linear.app/haku-displays/issue/HAK-322), the runtime client Studio and the Display share (Linear doc 33, §A). Studio, Display and the Home Assistant adapter move to format 3 in HAK-323 to HAK-328, replacing v2 in place (no two-format clients). Format 2 is deleted in HAK-329.

## One format per server

A server runs one widget format, chosen with `HAKU_WIDGET_FORMAT` (`2` by default). The cutover is a fresh, empty installation started with `HAKU_WIDGET_FORMAT=3`. There is no conversion of format 2 packages, drafts or revisions.

| | Format 2 server | Format 3 server |
| --- | --- | --- |
| Catalog (`GET /api/v1/widgets`) | Format 2 definitions | Format 3 definitions |
| Imports | `formatVersion: 2` packages | `formatVersion: 3` packages, through the shared v3 parser |
| Publication | v2 checks | v3 checks, grants and trusted measurement |
| Built-ins | Seeded by migrations | Seeded by the server when it starts |

A definition belongs to one format (`widget_definitions.format_version`), so a v3 built-in can share its key with the v2 one until v2 is removed.

## Handshake

`GET /api/v1/handshake` answers `{ widgetFormat, registryDigest, serverVersion }` without a session. Clients check it before loading anything else, and reload their capability registry when the digest changes.

Requests that carry widget packages, placements or revisions declare the client's format in the `X-Haku-Widget-Format` header, or in the `widgetFormat` query parameter where a browser can't set headers (the runtime stream). That covers `/api/v1/widgets/**`, display drafts and publications, the runtime snapshot, stream and commands, and the Owner's live display view. A client for another format gets `409 CLIENT_UPDATE_REQUIRED` with the server's `widgetFormat`, before any widget data. Format 2 clients predate the header, so a format 2 server treats an undeclared client as format 2. A format 3 server requires it.

## Imports

The import keeps the request body as text and hands it to `parseManifest`, so duplicate members, the size envelope and the structural and semantic passes are checked exactly as the CLI and the dev lab check them. The registry is the v3 standard registry (with history and `calendar.range.v1`) plus the capabilities of installed extensions. Keys starting `haku.` are reserved for built-ins. A release is immutable: the same release with other content is refused.

### Extension widgets

An extension release may ship format 3 widgets next to its capabilities ([extension packaging](../extension-packaging.md)). When the release is opened, each widget file whose `formatVersion` is 3 goes through `parseManifest` with the standard registry plus the release's own capabilities, so a v3 extension widget reads only those; its diagnostics come back as the release's issues, with paths inside the file. It must be a `widget` package and its key must start with the extension's id. Installing checks it again against the installed registry. The widget is measured like any other when a display publishes it.

## Publication

For each placed v3 widget the server checks:

- the footprint is one of the package's layouts;
- the settings with `validateSettings`;
- each binding: an enabled resource with the input's capability; an extension capability only from a connection linked to its extension; an optional input may stay unbound; an input with `multiple` takes an ordered list of up to `max` resources (`TOO_MANY_RESOURCES` past it, or for a list on an input without `multiple`), each checked on its own and granted no actions;
- **grants**: the actions the placed footprints' layouts send (`placedGrants`), limited to what the capability declares. A footprint that isn't placed grants nothing, so a 2×1 Light that only switches power can't be sent a level. Grants are stored per binding, and the command path already refuses anything else.

A display only holds widgets of the server's format (`WIDGET_FORMAT_UNSUPPORTED`).

## Trusted measurement

Every v3 widget a revision places is measured in a server-side headless Chromium, inside the publication's transaction:

- **Targets**: each orientation the widget is placed on, at every display zoom (75, 100, 125, 150, 200 per ADR-028) whose generated grid can hold the footprint, in both the interactive and ambient variants. Each target uses the grid that zoom generates for the orientation's screen: its real pitch, padding and gap (`v3TileGeometry` in `@haku/contracts/v3`). The renderer scale is the grid pitch over the reference pitch, so 800 × 480 at 100% renders at scale 1.
- **Profile**: the display's appearance settings (dark for Automatic), key colour, surface, corners and low power, and the household's language, hour cycle and time zone. A household that leaves the language to each display is measured in en-GB.
- **Data**: the bound resources' current reports, converted to the household's units, with the grants above.
- **Worker**: the checked-out React renderer, styles and curated fonts built into one script (`apps/server/v3-measurement`, built by `npm run build`). The page blocks every network request and service worker. Authors supply data only; no author code runs.

A `REQUIRED_OVERFLOW` (or other non-ok status) on any target refuses the publication with `422 INVALID_PUBLICATION`, naming the orientation, footprint, zoom and variant. A browser that can't start, or evidence that doesn't match the targets, gives `503 MEASUREMENT_UNAVAILABLE` and leaves the active revision as it was. A client can never submit its own fit.

The evidence is stored per placed widget in `display_revision_widgets.evidence`: targets, bounds, renderer bundle digest, browser version, profile, declared graphics cost, and an input digest over package, settings, resources, grants, registry, profile and targets.

Not yet covered: a later change to display settings or household formats doesn't re-measure; live values that stop fitting fall back at runtime as in the lab. The command path checks v3 grants and argument schemas, but not yet a range's limits and step.

## Built-ins

`dev/v3/build-builtins.mjs` builds the v3 built-ins from their SDK sources into `apps/server/src/v1/modules/widgets/v3-builtins.json`. Each release carries a digest of its content (`1.0.0-<12 hex>`), so a changed widget is a new version, never a rewrite. A format 3 server seeds them when it starts and makes the current one active; revisions keep the version they pinned until they are published again. Add a built-in to `builtinSources`, run the script and commit the JSON. `apps/server/test/v3-builtins.test.mjs` fails when the JSON is out of date.

The first set is the v3 widgets that exist today: Readout, Light, Climate, Blind, Media, and the Calendar family (Up Next, Up Next + Month, Month, Two Months, Week, 3 Days). Clock, Date, the controls family and the rest join as their HAK-273 and HAK-274 work lands.

## Runtime client

`@haku/browser/v3-runtime` is what Studio and the Display use to talk to a format 3 server. The lab transport (`@haku/browser/v3`) stays for the development host.

- **Handshake.** `connectV3()` reads `GET /api/v1/handshake` and refuses a server of another format (`WidgetFormatMismatch`). From then on every request carries `X-Haku-Widget-Format: 3`.
- **Snapshot.** `GET /api/v1/runtime/snapshot` parses with `v1RuntimeSnapshotV3Schema`: v3 packages, and an input may be `loading` (bound to a usable resource of a connected integration that hasn't reported yet), so the display draws a skeleton (doc 30). `availableActions` are the binding's grants while the report is fresh and control is allowed. `widgetResources` turns an input state into the renderer's resource, with the policies the host allows: actions along a range (`setLevel`, `setPosition`, `setTarget`, `setWarmth`, `setVolume`, `setValue`, `seek`, `setTilt`) may stream and show the asked-for value; everything else sends once and waits for the device.
- **Registry.** The v3 standard capabilities plus the extension capabilities the snapshot carries (`registryOf`). Packages are validated with it before they render.
- **History and calendar ranges** are read on request, not pushed in the snapshot. A history input reads `GET …/resource-history/:resourceId` with its declared window, resolution and cap. A calendar range input reads `GET …/calendar-range/:resourceIds?start&end&maxItems` for exactly the civil dates the placed widget shows (`calendarRequestRange`: the input's span from today, widened to every month a `dateGrid` on it can show with the widget's settings). `:resourceIds` is the input's bound calendars in binding order, joined by commas (one for most inputs, up to 8 for an input with `multiple`); the server reads each and merges them with `mergeCalendarRanges` (HAK-353), and paints every calendar in its resource's colour (HAK-371: the Owner's choice, else the provider's, else the one the server gave it; see [calendar colours](calendar.md#calendar-colours)). An unbound optional range input reads nothing: the host draws it with `emptyCalendarRange`, all days known and empty. Both have a display route (`/runtime/…`, bound resources only), a Studio route (`/spaces/:spaceId/…`) and an Owner route (`/owner/…`). The server checks each range report (`checkCalendarRange`), refuses one for other dates, and shares it for five minutes; a failed refresh keeps the last good report. A connection answers ranges through its session's `calendarRange`.
- **Home Assistant** answers calendar ranges from `calendar.get_events` for the exact dates asked, with a stable ID per occurrence (HAK-327). Every numeric sensor offers sample and envelope history, a meter (`state_class` total or total_increasing) also delta history, and binary sensors and covers state history, with no opt-in (HAK-328). Samples, envelopes and states come from the recorder's state rows (`history/history_during_period`); deltas from its long-term statistics (`recorder/statistics_during_period`), which handle meter resets.
- **`$sun`.** `GET /api/v1/runtime/settings` carries `household.sun`: today's and the next six local days' sunrise and sunset at the household location, null where the sun doesn't rise or set. A display derives `$sun` at its own clock with `sunAt`, so it stays right offline for a week.

## Display

The production Display (`apps/display`) runs format 3 only (HAK-323; Jimmy, 17 December 2026: no two-format path). It calls `connectV3()` before its session check, so a format 2 server shows "Update this display" instead of an empty page, and its runtime stream declares `?widgetFormat=3`. Snapshots and state frames use the V3 schemas, and the offline copy in IndexedDB keeps only format 3 snapshots (an input still loading when saved restores as unavailable).

Paging, backgrounds, settings, Smart rotate and calibration are unchanged. Each grid cell draws a `WidgetV3` (`v3-tile.tsx`) at the cell's real size: pitch from the grid (`gridPitch`), zoom from `v3GridScale`, the household's zone, language, clock, week start and units, the display's appearance, key colour, surface and Low power, and `$sun` from the week's sun table (`sunAt`). Night dimming draws the ambient variant. History and calendar range inputs are read from the display routes and refreshed (history at its `freshUntil`, ranges every five minutes and after midnight); a failed refresh keeps the last report as stale.

Commands go out one at a time per control, as the renderer's intent streams decide; the Display only posts each one and resolves when the device confirms it (`command.result` or a status read after 8 s). Any other outcome rejects, so the widget drops what it showed.

## Full Page and the screen saver (HAK-326)

- **Full Page pages.** A page with `fullPage: { instanceId }` holds one widget that fills the screen in every orientation, with the widget's `page` layout for the display's size class (doc 32). Its grid layouts stay but hold no placements; a second widget or a placement is refused (`INVALID_FULL_PAGE`, `INVALID_PLACEMENT`). The widget must have a `page` layout. It is measured as a page, in layout units at each display zoom the screen has a grid for (`v3PageGeometry`), so each target names its size class; its grants are what the `page` layouts send. A Full Page widget may carry `complications` by slot (doc 29); only it may (`SLOT_PAGE_ONLY`). Each has its own `id`, pins its own version, binds its own inputs and is granted only its `tap` action. The slot must be declared (`SLOT_UNKNOWN`) and accept the complication's shape (`SLOT_SHAPE`), and a required slot must be filled (`SLOT_REQUIRED`). The face is measured with each slot's worst-case text (`worstCaseComplication`). The import route now takes complication packages; placing one as a widget is refused (`NOT_A_WIDGET`).
- **Screen saver.** Display settings keep `screenSaver.widget` (ADR-030). A format 3 server takes a v3 widget with a `page` layout and no inputs, checks its settings with `validateSettings`, and `GET /api/v1/runtime/settings` carries its v3 package. The Display draws it as a page (`V3Tile` at 0×0) in the ambient variant.
- **Covers.** A cover is published with the pages (Jimmy, 17 Dec 2026): a page with `cover: <event kind>` and `fullPage` holds the widget that `presents` that kind. Cover pages are not in `pageOrder` and can't be Home; one per kind (`DUPLICATE_COVER`), always Full Page (`COVER_FULL_PAGE`), and the widget must present the kind (`NOT_A_COVER`). The presenting input is left unbound (`PRESENTED_INPUT`): the server fills it with each event's resource. It is measured with a worst-case report and the cover's worst-case `$event` title and source.
- **Reactions.** Display settings `reactions` (kind → `cover`, `rotate` or `off`) replace the Smart rotate switch ([ADR-026](../../decisions/ADR-026-smart-rotate.md)); an unset kind follows the kind's suggestion. Only the Owner may turn a critical kind off (`OWNER_REQUIRED`). The display events engine (`modules/display-events`) replaces the Smart rotate engine: media playing and calendar starting become events, beside those integrations raise with `ctx.events`. Rotates still reach the display as server navigation; covers reach it as snapshot `events` (newest first, at most 8, each with its cover `pageId` or none for the plain cover), and the cover's widget is granted its presenting input's resource while the event lasts.
- **Display and Studio.** The Display draws events through the cover layer (`apps/display/src/event-covers.tsx`), above the screen saver, with the handle bar except on critical covers. Studio adds a cover from the widget picker (**Cover · Media playing**), shows the page with a Cover badge outside the page order, says **Filled by the event** for the presented input, and has one Reactions row per kind in display settings.
- **Not yet:** a per-integration reaction override in production (the kind's suggestion is the cap).

## Deployment

The server image installs Alpine's Chromium, which the server finds at `/usr/bin/chromium-browser`. A format 3 server launches it once at startup and refuses to start if it can't. `HAKU_V3_BROWSER` names another Chromium; with neither, Playwright's own browser is used.
