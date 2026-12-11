import { useSearchParams } from "react-router"
import builtins from "@haku/sdk/builtins"
import { Button } from "@/components/ui/button"
import { EditorWorkspace } from "@/features/editor/workspace"
import { catalogOf, type CatalogEntry } from "@/features/editor/catalog"
import { editorSample, sampleCatalog, sampleLightId, sampleResources } from "@/features/editor/sample"

export default function EditorFixture() {
  const [params] = useSearchParams()
  if (params.has("lists")) return <ListsFixture params={params} />
  if (params.has("calendars")) return <CalendarsFixture />
  const initial = editorSample()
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
  const choices = [{ value: "long", label: "LongAvailableOption".repeat(6) }, { value: "short", label: "Short option" }]
  catalog.set(sampleLightId, { ...light, manifest: {
    ...light.manifest,
    settings: {
      ...light.manifest.settings,
      checklist: { kind: "list", label: "Checklist", of: { choices }, max: 3, default: ["long", "RemovedOption".repeat(6)] },
      segments: { kind: "choice", label: "Segments", choices, default: "short" },
      dropdown: { kind: "choice", label: "Dropdown", choices: [...choices, { value: "third", label: "Third" }, { value: "fourth", label: "Fourth" }], default: "long" },
    },
  } })
  const resources = [...sampleResources, { ...sampleResources[0], id: "long-resource", label: "LongResourceName".repeat(6) }]
  return <EditorWorkspace name="Kitchen panel" initial={initial} catalog={catalog} resources={resources} />
}

// List settings (ADR-035, HAK-149): a Climate tile whose fixed mode list is checked against the unit (it lacks dry), and a
// Mode tile whose options come from the device ("Boost" was saved but is no longer offered). Flags: `unbound` leaves Mode
// without a resource, `following` saves Mode's options as null, `long` gives Heat (offered) and Heat/Cool (not offered, so it carries a note) very long labels, and `full` has the unit
// offer Heat/Cool too and Climate show four modes, its max, so an offered mode waits in Hidden.
const climateId = "00000000-0000-4000-8000-000000000301"
const modeId = "00000000-0000-4000-8000-000000000302"
const listResources = [
  { id: "00000000-0000-4000-8000-000000000311", label: "Living room aircon", availability: "ready", allowDeviceControl: true, capabilities: ["climate.control.v1"],
    values: { "climate.control.v1": {
      isOn: true, mode: "cool", modes: ["off", "auto", "heat", "cool", "fan_only"], action: "cooling", current: 24.5, target: 23, unit: "°C",
      min: 16, max: 30, step: 0.5, fanMode: "auto", fanModes: ["auto", "low", "high"], swing: "off", swingModes: ["off", "vertical"],
      swingHorizontal: null, swingHorizontalModes: [],
    } } },
  { id: "00000000-0000-4000-8000-000000000312", label: "Fan speed", availability: "ready", allowDeviceControl: true, capabilities: ["control.mode.v1"],
    values: { "control.mode.v1": { mode: "Low", modes: ["Auto", "Low", "Medium", "High", "Turbo", "Silent"] } } },
]

const offeringAll = listResources.map((resource, index) => index > 0 ? resource : { ...resource, values: { "climate.control.v1": {
  ...resource.values["climate.control.v1"], modes: ["off", "auto", "heat", "cool", "heat_cool", "fan_only"] } } })

function ListsFixture({ params }: { params: URLSearchParams }) {
  const initial = editorSample()
  const home = initial.configuration.pages[0]!
  const full = params.has("full")
  const climate = { id: "00000000-0000-4000-8000-000000000321", definitionId: climateId,
    settings: { label: "Living room aircon", modes: full ? ["cool", "auto", "heat", "fan_only"] : ["cool", "auto"] },
    bindings: { climate: listResources[0]!.id } }
  const mode = { id: "00000000-0000-4000-8000-000000000322", definitionId: modeId,
    settings: { label: "Fan speed", options: params.has("following") ? null : ["Low", "Boost"] },
    bindings: params.has("unbound") ? {} as Record<string, string> : { control: listResources[1]!.id } }
  home.widgets.push(climate, mode)
  for (const orientation of ["landscape", "portrait"] as const) {
    home.layouts[orientation]?.placements.push(
      { instanceId: climate.id, col: 0, row: 2, cols: 4, rows: 2 },
      { instanceId: mode.id, col: 4, row: 2, cols: 4, rows: 1 })
  }

  const climatePackage = builtins.climate.package
  const long = params.has("long")
  const modes = climatePackage.settings?.modes
  const settings = long && modes?.kind === "list" && Array.isArray(modes.of.choices)
    ? { ...climatePackage.settings, modes: { ...modes, of: { choices: modes.of.choices.map(choice => choice.value === "heat" ? { ...choice, label: "Heat".repeat(30) } : choice.value === "heat_cool" ? { ...choice, label: "HeatCool".repeat(20) } : choice) } } }
    : climatePackage.settings
  const entries: CatalogEntry[] = [
    { id: climateId, key: climatePackage.key, title: climatePackage.title, manifest: { ...climatePackage, settings } },
    { id: modeId, key: builtins.mode.package.key, title: builtins.mode.package.title, manifest: builtins.mode.package },
  ]
  const catalog = new Map([...sampleCatalog, ...catalogOf(entries)])
  return <EditorWorkspace name="Kitchen panel" initial={initial} catalog={catalog} resources={[...sampleResources, ...(full ? offeringAll : listResources)]} />
}

// Several calendars on one Calendar (multi-resource inputs): Work and Family are bound, in that order, from two
// integrations; School and a retired calendar are not. The preview combines their reports as the server does.
const calendarId = "00000000-0000-4000-8000-000000000401"
const fromNow = (hours: number) => new Date(Date.now() + hours * 3600000).toISOString()
const calendarResource = (n: number, label: string, integrationName: string, events: { title: string; start: string; end: string }[]) => ({
  id: `00000000-0000-4000-8000-00000000041${n}`, label, integrationName, availability: "ready", allowDeviceControl: false,
  capabilities: ["calendar.events.v1"], values: { "calendar.events.v1": { events: events.map(item => ({ ...item, allDay: false })) } },
})
const calendarResources = [
  calendarResource(1, "Work", "Office calendars", [{ title: "Design review", start: fromNow(1), end: fromNow(2) }, { title: "Sprint planning", start: fromNow(26), end: fromNow(27) }]),
  calendarResource(2, "Family", "Home Assistant", [{ title: "Swim class", start: fromNow(3), end: fromNow(4) }, { title: "Bin day", start: fromNow(28), end: fromNow(29) }]),
  calendarResource(3, "School", "Home Assistant", []),
  calendarResource(4, "Holidays", "Office calendars", []),
]

function CalendarsFixture() {
  const initial = editorSample()
  const home = initial.configuration.pages[0]!
  const widget = { id: "00000000-0000-4000-8000-000000000421", definitionId: calendarId, settings: { label: "Household", days: "3" },
    bindings: { calendar: [calendarResources[0]!.id, calendarResources[1]!.id] } }
  home.widgets.push(widget)
  for (const orientation of ["landscape", "portrait"] as const) {
    home.layouts[orientation]?.placements.push({ instanceId: widget.id, col: 0, row: 2, cols: 4, rows: 4 })
  }
  const calendar = builtins.calendar.package
  const catalog = new Map([...sampleCatalog, ...catalogOf([{ id: calendarId, key: calendar.key, title: calendar.title, manifest: calendar }])])
  return <EditorWorkspace name="Kitchen panel" initial={initial} catalog={catalog} resources={[...sampleResources, ...calendarResources]} />
}
