import { readingsOf } from "@/features/editor/full-page/readings"
import { slotsOf } from "@/features/editor/full-page/slots"
import { builtinComplications, homeDefaults, homeResources } from "@/features/editor/sample-home"
import type { ReactNode } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useSearchParams } from "react-router"
import type { CalendarColor } from "@haku/contracts/widgets"
import { SessionProvider } from "@/session/session"
import { WidgetInspector, type BindableLight } from "@/features/editor/widget-inspector"
import { useState } from "react"
import { referenceProfile } from "@haku/contracts"
import type { WidgetCatalog } from "@/features/editor/catalog"
import type { DraftWidget, EditorPage } from "@/features/editor/model"
import { Button } from "@/components/ui/button"
import { EditorWorkspace } from "@/features/editor/workspace"
import { editorSample, sampleCatalog, sampleComplications, sampleLightId, sampleResources } from "@/features/editor/sample"
import { ComplicationCatalogContext, StudioSpaceContext } from "@/features/editor/catalog"
import { addCoverPage, addFullPage } from "@/features/editor/model"
import { removeOrientation } from "@/features/editor/screen"
import { PublishReview, reviewIssues } from "@/features/editor/publish-review"
import { catalogOf } from "@/features/editor/catalog"
import type { WidgetManifest } from "@haku/contracts/widgets"
import listWidgets from "@/features/editor/sample-list-widgets.json"

/** The Space's resources from the query cache, as the live editor has them, so a colour set from a chip shows at once. */
function CachedResources({ initial, children }: { initial: BindableLight[]; children: (resources: BindableLight[]) => ReactNode }) {
  const client = useQueryClient()
  const key = ["spaces", "fixture", "resources", "values"]
  const query = useQuery({ queryKey: key, queryFn: () => client.getQueryData<BindableLight[]>(key) ?? initial, initialData: initial, staleTime: Infinity })
  return children(query.data)
}

export default function EditorFixture() {
  const [params] = useSearchParams()
  const initial = editorSample()
  if (params.has("complications")) {
    // HAK-794: a page of Haku's (`page`, else Stacked clock) with its places filled (`fill`, by reading name), over a home
    // with devices from two integrations. `many`: 500 more sensors.
    const face = [...sampleCatalog.values()].find(entry => entry.key === (params.get("page") ?? "haku.stacked"))!
    const resources = homeResources(params.has("many") ? 500 : 0)
    const readings = readingsOf(builtinComplications, ["inline", "text"], resources, homeDefaults)
    const fill = (params.get("fill") ?? "Outside temperature,Next event,Living room").split(",")
    const complications = Object.fromEntries(slotsOf(face.manifest).flatMap(([slot], index) => {
      const found = readings.find(item => item.name === fill[index])
      return found ? [[slot, { id: `00000000-0000-4000-8000-0000000007b${index}`, definitionId: found.definitionId, settings: found.settings, bindings: found.bindings }]] : []
    }))
    const configuration = addFullPage(initial.configuration, "clock", "Clock",
      { id: "00000000-0000-4000-8000-0000000007a0", definitionId: face.id, bindings: {}, settings: {}, complications })
    return <ComplicationCatalogContext.Provider value={builtinComplications}>
      <EditorWorkspace name="Kitchen panel" initial={{ ...initial, configuration }} catalog={sampleCatalog} resources={resources} />
    </ComplicationCatalogContext.Provider>
  }
  if (params.has("fullpage")) {
    // A Full Page page: the fixture Weather station with Date in its top slot (doc 29).
    // `fullpage=date`: Date page instead, which also comes in tile sizes and has nothing of its own to set on a page.
    const clock = [...sampleCatalog.values()].find(entry => entry.key === (params.get("fullpage") === "date" ? "haku.date-page" : "fixture.weather-station"))!
    const date = [...sampleComplications.values()].find(entry => entry.key === "demo.date")!
    const widget = { id: "00000000-0000-4000-8000-0000000003a0", definitionId: clock.id, bindings: {}, settings: {},
      ...(clock.manifest.slots ? { complications: { top: { id: "00000000-0000-4000-8000-0000000003a1", definitionId: date.id, settings: {}, bindings: {} } } } : {}) }
    const configuration = addFullPage(initial.configuration, "clock", "Clock", widget)
    // `wallpaper`: the page has its own wallpaper, which the clock draws bare on (doc 35).
    if (params.has("wallpaper")) configuration.pages.find(page => page.fullPage)!.background =
      { type: "shader", preset: "meshGradient", colors: null, speed: 1 }
    return <ComplicationCatalogContext.Provider value={sampleComplications}>
      <EditorWorkspace name="Kitchen panel" initial={{ ...initial, configuration }} catalog={sampleCatalog} resources={sampleResources} />
    </ComplicationCatalogContext.Provider>
  }
  if (params.has("calendars")) {
    // HAK-353: Month and Up Next bound to calendars from two integrations, and the same widgets with none. The canvas
    // reads the bound ones from the fixture Space's calendar-range route (visual tests answer it).
    const id = (n: number) => `00000000-0000-4000-8000-0000000004${String(n).padStart(2, "0")}`
    const byKey = (key: string) => [...sampleCatalog.values()].find(entry => entry.key === key)!
    const month = byKey("haku.month"), upNext = byKey("haku.up-next")
    const calendars = [id(90), id(91), id(92)]
    const widgets: { id: string; definitionId: string; bindings: Record<string, string[] | null>; settings: Record<string, never>; at: { col: number; row: number; cols: number; rows: number } }[] = [
      { id: id(1), definitionId: month.id, bindings: { calendar: calendars }, settings: {}, at: { col: 0, row: 0, cols: 4, rows: 4 } },
      // The same calendars in another order on Up Next keep their colours (HAK-371).
      { id: id(4), definitionId: upNext.id, bindings: { schedule: [calendars[1]!, calendars[0]!] }, settings: {}, at: { col: 4, row: 0, cols: 4, rows: 4 } },
      { id: id(3), definitionId: upNext.id, bindings: { schedule: null }, settings: {}, at: { col: 8, row: 0, cols: 2, rows: 2 } },
      { id: id(2), definitionId: month.id, bindings: { calendar: null }, settings: {}, at: { col: 8, row: 2, cols: 2, rows: 2 } },
    ]
    const home = initial.configuration.pages[0]!
    home.widgets = widgets.map(({ at: _at, ...widget }) => widget)
    home.layouts.landscape!.placements = widgets.map(({ id, at }) => ({ instanceId: id, ...at }))
    home.layouts.portrait!.placements = []
    // Each calendar has its own colour (HAK-371), which the Owner changes from a chip's swatch for every widget.
    const calendar = (n: number, label: string, integrationName: string, color: CalendarColor, automaticColor: CalendarColor = color) => ({
      id: id(n), label, integrationName, integrationId: id(integrationName === "Home Assistant" ? 80 : 81), availability: "ready",
      allowDeviceControl: false, capabilities: ["calendar.events.v1", "calendar.range.v1"], color, automaticColor, colorChosen: color !== automaticColor })
    const resources = [...sampleResources, calendar(90, "Family", "Home Assistant", "blue", "amber"), calendar(91, "Work", "Home Assistant", "red", "blue"),
      calendar(92, "School", "Google Calendar", "green"), calendar(93, "Holidays", "Google Calendar", "purple")]
    return <SessionProvider value={{ account: { id: id(99), username: "kai", role: params.get("role") === "editor" ? "editor" : "owner" }, signOut: () => {} }}>
      <StudioSpaceContext.Provider value="fixture">
        <CachedResources initial={resources}>
          {cached => <EditorWorkspace name="Kitchen panel" initial={initial} catalog={sampleCatalog} resources={cached} />}
        </CachedResources>
      </StudioSpaceContext.Provider>
    </SessionProvider>
  }
  if (params.has("lists")) {
    // HAK-483: inputs that take several resources share one picker. Switches over four lights, Batteries over four
    // batteries (one renamed and recoloured), Power over a solar meter and a temperature (units that can't share a scale)
    // and Month over calendars, which keep their own colour.
    const id = (n: number) => `00000000-0000-4000-8000-0000000006${String(n).padStart(2, "0")}`
    // examples/widgets/switch-grid.ts, and two list readouts (each entry's name and reading over a strip in its colour),
    // built with the SDK into sample-list-widgets.json.
    const [switchGrid, batteriesList, powerList] = listWidgets as unknown as WidgetManifest[]
    const byKey = (key: string) => [...sampleCatalog.values()].find(entry => entry.key === key)!
    const month = byKey("haku.month")
    const catalog = new Map([...sampleCatalog, ...catalogOf([
      { id: id(80), key: "examples.switch-grid", title: "Switches", manifest: switchGrid!, extension: { id: "examples", title: "Examples", version: "1.0.0" } },
      { id: id(81), key: "fixture.batteries", title: "Batteries", manifest: batteriesList!, extension: { id: "examples", title: "Examples", version: "1.0.0" } },
      { id: id(82), key: "fixture.power", title: "Power", manifest: powerList!, extension: { id: "examples", title: "Examples", version: "1.0.0" } },
    ])])
    const light = (n: number, label: string, isOn: boolean) => ({ id: id(n), label, integrationName: "Home Assistant", availability: "ready",
      allowDeviceControl: true, capabilities: ["light.power.v1"], values: { "light.power.v1": { isOn } } })
    const sensor = (n: number, label: string, reading: number, unit: string) => ({ id: id(n), label, integrationName: "Home Assistant",
      availability: "ready", allowDeviceControl: false, capabilities: ["sensor.number.v1"], values: { "sensor.number.v1": { value: reading, unit } } })
    const calendar = (n: number, label: string, integrationName: string, color: CalendarColor) => ({ id: id(n), label, integrationName,
      integrationId: id(integrationName === "Home Assistant" ? 70 : 71), availability: "ready", allowDeviceControl: false,
      capabilities: ["calendar.events.v1", "calendar.range.v1"], color, automaticColor: color, colorChosen: false })
    const resources: BindableLight[] = [
      light(10, "Kitchen", true), light(11, "Hall", false), light(12, "Porch", true), light(13, "Study", false), light(14, "Garden", false),
      sensor(20, "Phone", 80, "%"), sensor(21, "Car battery", 54, "%"), sensor(22, "Bike", 12, "%"), sensor(23, "Drill", 3, "%"),
      sensor(24, "Solar", 2.4, "kW"), sensor(25, "Indoor", 21.5, "°C"),
      calendar(30, "Family", "Home Assistant", "blue"), calendar(31, "Work", "Home Assistant", "red"), calendar(32, "School", "Google Calendar", "green"),
      calendar(33, "Holidays in Singapore", "Google Calendar", "purple"),
      ...["Home forecast", "Office"].map((label, index) => ({ id: id(40 + index), label, integrationName: "Open-Meteo", availability: "ready",
        allowDeviceControl: false, capabilities: ["weather.forecast.v1"] })),
    ]
    const widgets: (DraftWidget & { at: { col: number; row: number; cols: number; rows: number } })[] = [
      { id: id(1), definitionId: id(81), bindings: { readings: [id(20), id(21), id(22), id(23)] }, settings: {},
        inputEntries: { readings: { [id(21)]: { name: "EV", color: "teal" as const } } }, at: { col: 0, row: 0, cols: 4, rows: 2 } },
      { id: id(2), definitionId: id(80), bindings: { lights: [id(10), id(11), id(12), id(13)] }, settings: {}, at: { col: 4, row: 0, cols: 4, rows: 2 } },
      { id: id(3), definitionId: id(82), bindings: { readings: [id(24), id(25)] }, settings: {}, at: { col: 0, row: 2, cols: 4, rows: 2 } },
      { id: id(4), definitionId: month.id, bindings: { calendar: [id(30), id(31), id(32)] }, settings: {}, at: { col: 4, row: 2, cols: 4, rows: 4 } },
      // These two follow the household (HAK-816).
      { id: id(5), definitionId: byKey("haku.up-next").id, bindings: { schedule: "household" }, settings: {}, at: { col: 8, row: 0, cols: 2, rows: 2 } },
      { id: id(6), definitionId: byKey("haku.weather").id, bindings: Object.fromEntries(Object.keys(byKey("haku.weather").manifest.inputs).map(key => [key, "household"])),
        settings: {}, at: { col: 8, row: 2, cols: 2, rows: 2 } },
    ]
    const home = initial.configuration.pages[0]!
    home.widgets = widgets.map(({ at: _at, ...widget }) => widget)
    home.layouts.landscape!.placements = widgets.map(({ id, at }) => ({ instanceId: id, ...at }))
    home.layouts.portrait!.placements = []
    // `inspector=<n>`: that widget's inspector alone, at any width. The editor shows inspectors from 1024 px; this checks
    // the picker at phone widths too.
    const alone = params.get("inspector")
    return <SessionProvider value={{ account: { id: id(99), username: "kai", role: "owner" }, signOut: () => {} }}>
      {alone ? <InspectorAlone page={home} widgetId={id(Number(alone))} catalog={catalog} resources={resources} />
        : <EditorWorkspace name="Kitchen panel" initial={initial} catalog={catalog} resources={resources} />}
    </SessionProvider>
  }
  if (params.has("ranges")) {
    // Range layouts (doc 36): widgets at sizes only a range offers, such as Up Next 3×6, Forecast 5×4 and Slider 1×3.
    const id = (n: number) => `00000000-0000-4000-8000-0000000005${String(n).padStart(2, "0")}`
    const byKey = (key: string) => [...sampleCatalog.values()].find(entry => entry.key === key)!
    const widgets = ([
      ["haku.up-next", { col: 0, row: 0, cols: 3, rows: 6 }], ["haku.forecast", { col: 3, row: 0, cols: 5, rows: 4 }],
      ["haku.readout", { col: 3, row: 4, cols: 3, rows: 2 }], ["haku.weather", { col: 6, row: 4, cols: 2, rows: 2 }],
      ["haku.slider", { col: 8, row: 0, cols: 1, rows: 3 }], ["haku.stacked", { col: 8, row: 3, cols: 2, rows: 3 }],
    ] as const).map(([key, at], index) => ({ id: id(index), definitionId: byKey(key).id, bindings: {}, settings: {}, at }))
    const home = initial.configuration.pages[0]!
    home.widgets = widgets.map(({ at: _at, ...widget }) => widget)
    home.layouts.landscape!.placements = widgets.map(({ id, at }) => ({ instanceId: id, ...at }))
    home.layouts.portrait!.placements = []
    return <EditorWorkspace name="Kitchen panel" initial={initial} catalog={sampleCatalog} resources={sampleResources} />
  }
  if (params.has("filters")) {
    // SPIKE
    const id = (n: number) => `00000000-0000-4000-8000-0000000005${String(n).padStart(2, "0")}`
    const byKey = (key: string) => [...sampleCatalog.values()].find(entry => entry.key === key)!
    const widgets = ([
      ["haku.stacked", { col: 0, row: 0, cols: 4, rows: 4 }, { background: false }], ["haku.media", { col: 0, row: 4, cols: 4, rows: 2 }, {}],
      ["haku.climate", { col: 6, row: 0, cols: 4, rows: 2 }, { label: "Living room" }], ["haku.lamp", { col: 6, row: 2, cols: 2, rows: 4 }, { label: "Sofa lamp" }],
      ["haku.weather", { col: 8, row: 2, cols: 2, rows: 2 }, {}], ["haku.icon-switch", { col: 8, row: 4, cols: 2, rows: 2 }, { label: "Coffee", icon: "coffee_maker" }],
    ] as const).map(([key, at, settings], index) => ({ id: id(index), definitionId: byKey(key).id, bindings: {}, settings: { ...settings }, at }))
    const home = initial.configuration.pages[0]!
    home.widgets = widgets.map(({ at: _at, ...widget }) => widget)
    home.layouts.landscape!.placements = widgets.map(({ id, at }) => ({ instanceId: id, ...at }))
    home.layouts.portrait!.placements = []
    home.background = JSON.parse(params.get("filters")!)
    return <EditorWorkspace name="Kitchen panel" initial={initial} catalog={sampleCatalog} resources={sampleResources} />
  }
  if (params.has("cover")) {
    // A cover page (HAK-326): Now playing shows over the pages while media plays, its player filled by the event.
    const nowPlaying = [...sampleCatalog.values()].find(entry => entry.key === "haku.now-playing")!
    const widget = { id: "00000000-0000-4000-8000-0000000003b0", definitionId: nowPlaying.id, bindings: {}, settings: {} }
    const configuration = addCoverPage(initial.configuration, "now-playing", "media.playing", widget)
    return <EditorWorkspace name="Kitchen panel" initial={{ ...initial, configuration }} catalog={sampleCatalog} resources={sampleResources} />
  }
  if (params.has("board")) {
    // Two widgets on the work board and, with a second layout, one shown only in landscape (HAK-730). `board=review` opens
    // the publish review over it.
    const { configuration } = initial
    const home = configuration.pages[0]!
    const taken = new Set(home.widgets.slice(1, 3).map(widget => widget.id))
    for (const layout of Object.values(home.layouts)) layout.placements = layout.placements.filter(item => !taken.has(item.instanceId))
    if (home.layouts.portrait) home.layouts.portrait.placements = home.layouts.portrait.placements.filter(item => item.instanceId !== home.widgets[0]!.id)
    return <>
      <EditorWorkspace name="Kitchen panel" initial={initial} catalog={sampleCatalog} resources={sampleResources} />
      {params.get("board") === "review" && <PublishReview name="Kitchen panel" configuration={configuration} catalog={sampleCatalog} resources={sampleResources}
        issues={reviewIssues(configuration, sampleResources, sampleCatalog)} serverIssues={[]}
        error="" busy={false} blocked={false} onClose={() => {}} onPublish={() => {}} onGoTo={() => {}} />}
    </>
  }
  if (params.has("review")) {
    // The publish review as the server refuses it: the first light measured too small at 2×2 in landscape.
    const { configuration } = initial
    configuration.pages[0]!.widgets[2]!.bindings = { device: null }
    configuration.pages[0]!.widgets[2]!.settings.label = "Hall light"
    const overflow = (zoom: number, variant: string, width: number) => ({ path: "/configuration/pages/0/widgets/0", code: "REQUIRED_OVERFLOW",
      message: `landscape 2x2 at ${zoom}% ${variant}: needs ${width}×150 px, has 150×150. Choose a larger footprint or a compact alternative.` })
    return <>
      <EditorWorkspace name="Kitchen panel" initial={initial} catalog={sampleCatalog} resources={sampleResources} />
      <PublishReview name="Kitchen panel" configuration={configuration} catalog={sampleCatalog} resources={sampleResources}
        issues={reviewIssues(configuration, sampleResources, sampleCatalog)}
        serverIssues={[overflow(75, "interactive", 163), overflow(75, "ambient", 158), overflow(100, "interactive", 154)]}
        error="" busy={false} blocked={false} onClose={() => {}} onPublish={() => {}} onGoTo={() => {}} />
    </>
  }
  if (params.get("layouts") === "portrait") {
    // A display with only a portrait layout, so the Display inspector's Layouts row offers to add landscape.
    const configuration = removeOrientation(initial.configuration, "landscape")!
    return <EditorWorkspace name="Kitchen panel" initial={{ ...initial, configuration }} catalog={sampleCatalog} resources={sampleResources} />
  }
  if (!params.has("long-labels")) {
    // `settings` adds the display's settings entry, as the live editor has: the canvas bar button and the Appearance card.
    const displaySettings = params.has("settings") ? { summary: "Dark · Solid", open: () => {},
      background: { type: "shader" as const, preset: "meshGradient" as const, colors: null, speed: 1 } } : undefined
    return <EditorWorkspace name="Kitchen panel" initial={initial} catalog={sampleCatalog} resources={sampleResources} displaySettings={displaySettings}
      controls={displaySettings && <Button variant="jade">Review &amp; publish<span className="opacity-80">· 3</span></Button>} />
  }

  const [home, lights] = initial.configuration.pages
  const [placed, unplaced] = home!.widgets
  placed!.settings.label = "Living Room Aircon Horizontal swing direction"
  unplaced!.settings.label = "UnplacedWidget".repeat(8)
  home!.layouts.landscape!.placements = home!.layouts.landscape!.placements.filter(item => item.instanceId !== unplaced!.id)
  lights!.name = "DownstairsLighting".repeat(6)

  const catalog = new Map(sampleCatalog)
  const light = catalog.get(sampleLightId)!
  const options = [{ value: "long", label: "LongAvailableOption".repeat(6) }, { value: "short", label: "Short option" }]
  catalog.set(sampleLightId, { ...light, manifest: {
    ...light.manifest,
    settings: {
      ...light.manifest.settings,
      segments: { kind: "choice", label: "Segments", options, default: "short" },
      dropdown: { kind: "choice", label: "Dropdown", options: [...options, { value: "third", label: "Third" }, { value: "fourth", label: "Fourth" }], default: "long" },
    },
  } })
  const resources = [...sampleResources, { ...sampleResources[0], id: "long-resource", label: "LongResourceName".repeat(6) }]
  return <EditorWorkspace name="Kitchen panel" initial={initial} catalog={catalog} resources={resources} />
}

function InspectorAlone({ page, widgetId, catalog, resources }: {
  page: EditorPage; widgetId: string; catalog: WidgetCatalog; resources: readonly BindableLight[]
}) {
  const [widget, setWidget] = useState(() => page.widgets.find(item => item.id === widgetId)!)
  const placement = page.layouts.landscape!.placements.find(item => item.instanceId === widgetId)
  return <main className="min-h-dvh bg-haku-canvas p-4 text-haku-primary">
    <aside aria-label="Widget inspector" className="mx-auto max-w-sm">
      <WidgetInspector widget={widget} page={{ ...page, widgets: page.widgets.map(item => item.id === widgetId ? widget : item) }} placement={placement}
        profile={referenceProfile} resources={resources} entry={catalog.get(widget.definitionId)} selectedCount={1} onEdit={setWidget} onMove={() => {}} />
    </aside>
  </main>
}
