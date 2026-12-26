import { newId } from "@haku/browser"
import {
  displayZooms, generateGrid, referenceProfile, v1HouseholdFollows, type GridProfile, type Orientation, type V1Configuration, type V1ResolvedHouseholdDefaults,
} from "@haku/contracts"
import { footprintsFor, newWidget, type CatalogEntry, type WidgetCatalog } from "@/features/editor/catalog"
import type { DraftWidget } from "@/features/editor/model"
import { changeScreen, firstScreen } from "@/features/editor/screen"
import type { BindableLight } from "@/features/editor/widget-inspector"

// The first pages guided setup offers (HAK-532). Each is drawn on the 7-inch grid, 10 × 6 or 6 × 10, and lists what
// each place may hold, best first: the first widget that has something to show is used.

export type Starter = "home" | "calendar" | "clock" | "blank"
type Place = { keys: string[]; at: [col: number, row: number, cols: number, rows: number] }
type Template = Record<Orientation, Place[]>

/** What a household's widgets can show now. */
export type Sources = { catalog: WidgetCatalog; resources: readonly BindableLight[]; household: V1ResolvedHouseholdDefaults | undefined }
/** A place on the page: the widget it holds, or, with none that can show anything yet, what would go there. */
export type Tile = { at: Place["at"]; title: string; entry?: CatalogEntry; widget?: DraftWidget }

const weatherOr = (...keys: string[]) => ["haku.weather", ...keys]
/** The agenda with a calendar to read; without one, the days ahead or the plain calendar. */
const agendaOr = (...keys: string[]) => ["haku.up-next", ...keys]
const home: Template = {
  landscape: [
    { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
    { keys: weatherOr("haku.big-date"), at: [4, 0, 4, 2] },
    { keys: ["haku.climate", "haku.year"], at: [8, 0, 2, 2] },
    { keys: agendaOr("haku.daily", "haku.year"), at: [0, 2, 3, 4] },
    { keys: ["haku.lamp", "haku.switch"], at: [3, 2, 2, 2] },
    { keys: ["haku.fan", "haku.switch", "haku.lamp"], at: [5, 2, 2, 2] },
    { keys: ["haku.hourly", "haku.this-week"], at: [3, 4, 4, 2] },
    { keys: ["haku.media", "haku.month"], at: [7, 2, 3, 3] },
    { keys: ["haku.warmth", "haku.lamp", "haku.switch"], at: [7, 5, 3, 1] },
  ],
  portrait: [
    { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
    { keys: ["haku.climate", "haku.year"], at: [4, 0, 2, 2] },
    { keys: ["haku.hourly", "haku.big-date"], at: [0, 2, 6, 2] },
    { keys: agendaOr("haku.daily", "haku.year"), at: [0, 4, 3, 4] },
    { keys: ["haku.media", "haku.month"], at: [3, 4, 3, 3] },
    { keys: ["haku.warmth", "haku.lamp", "haku.switch"], at: [3, 7, 3, 1] },
    { keys: ["haku.lamp", "haku.switch"], at: [0, 8, 2, 2] },
    { keys: ["haku.fan", "haku.switch", "haku.lamp"], at: [2, 8, 2, 2] },
    { keys: ["haku.switch", "haku.lamp"], at: [4, 8, 2, 2] },
  ],
}
const anyControl = ["haku.climate", "haku.lamp", "haku.fan", "haku.switch"]
/** Home for a household with less to show, most first; the last needs nothing connected. */
const smallerHomes: Template[] = [
  {
    landscape: [
      { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
      { keys: weatherOr("haku.big-date"), at: [4, 0, 6, 2] },
      { keys: agendaOr("haku.daily", "haku.month"), at: [0, 2, 4, 4] },
      { keys: ["haku.media"], at: [4, 2, 4, 2] },
      { keys: anyControl, at: [8, 2, 2, 2] },
      { keys: ["haku.hourly", "haku.this-week"], at: [4, 4, 6, 2] },
    ],
    portrait: [
      { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
      { keys: anyControl, at: [4, 0, 2, 2] },
      { keys: ["haku.hourly", "haku.big-date"], at: [0, 2, 6, 2] },
      { keys: ["haku.media"], at: [0, 4, 6, 2] },
      { keys: agendaOr("haku.daily", "haku.month"), at: [0, 6, 6, 4] },
    ],
  },
  {
    landscape: [
      { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
      { keys: weatherOr("haku.big-date"), at: [4, 0, 6, 2] },
      { keys: agendaOr("haku.daily", "haku.month"), at: [0, 2, 4, 4] },
      { keys: ["haku.media"], at: [4, 2, 6, 2] },
      { keys: ["haku.hourly", "haku.this-week"], at: [4, 4, 6, 2] },
    ],
    portrait: [
      { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
      { keys: ["haku.year"], at: [4, 0, 2, 2] },
      { keys: ["haku.hourly", "haku.big-date"], at: [0, 2, 6, 2] },
      { keys: ["haku.media"], at: [0, 4, 6, 2] },
      { keys: agendaOr("haku.daily", "haku.month"), at: [0, 6, 6, 4] },
    ],
  },
  {
    landscape: [
      { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
      { keys: weatherOr("haku.big-date"), at: [4, 0, 6, 2] },
      { keys: agendaOr("haku.daily", "haku.this-week"), at: [0, 2, 4, 4] },
      { keys: ["haku.month"], at: [4, 2, 4, 4] },
      { keys: anyControl, at: [8, 2, 2, 2] },
      { keys: [...anyControl, "haku.year"], at: [8, 4, 2, 2] },
    ],
    portrait: [
      { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
      { keys: anyControl, at: [4, 0, 2, 2] },
      { keys: weatherOr("haku.big-date"), at: [0, 2, 4, 2] },
      { keys: [...anyControl, "haku.year"], at: [4, 2, 2, 2] },
      { keys: ["haku.month"], at: [0, 4, 6, 4] },
      { keys: agendaOr("haku.daily", "haku.this-week"), at: [0, 8, 6, 2] },
    ],
  },
  {
    landscape: [
      { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
      { keys: weatherOr("haku.big-date"), at: [4, 0, 6, 2] },
      { keys: ["haku.up-next"], at: [0, 2, 4, 4] },
      { keys: ["haku.month"], at: [4, 2, 6, 4] },
    ],
    portrait: [
      { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
      { keys: ["haku.year"], at: [4, 0, 2, 2] },
      { keys: ["haku.hourly", "haku.big-date"], at: [0, 2, 6, 2] },
      { keys: ["haku.month"], at: [0, 4, 6, 4] },
      { keys: ["haku.up-next"], at: [0, 8, 6, 2] },
    ],
  },
  {
    landscape: [
      { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
      { keys: ["haku.month"], at: [0, 2, 4, 4] },
      { keys: ["haku.forecast"], at: [4, 0, 6, 6] },
    ],
    portrait: [
      { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
      { keys: ["haku.year"], at: [4, 0, 2, 2] },
      { keys: ["haku.forecast"], at: [0, 2, 6, 4] },
      { keys: ["haku.month"], at: [0, 6, 6, 4] },
    ],
  },
  {
    landscape: [
      { keys: ["haku.stacked"], at: [0, 0, 4, 4] },
      { keys: ["haku.hourly", "haku.big-date"], at: [4, 0, 6, 2] },
      { keys: ["haku.month"], at: [4, 2, 6, 4] },
      { keys: ["haku.daily", "haku.year"], at: [0, 4, 4, 2] },
    ],
    portrait: [
      { keys: ["haku.stacked"], at: [0, 0, 4, 2] },
      { keys: ["haku.year"], at: [4, 0, 2, 2] },
      { keys: ["haku.hourly", "haku.big-date"], at: [0, 2, 6, 2] },
      { keys: ["haku.month"], at: [0, 4, 6, 4] },
      { keys: ["haku.daily", "haku.this-week"], at: [0, 8, 6, 2] },
    ],
  },
]
const calendar: Template = {
  landscape: [
    { keys: ["haku.big-date"], at: [0, 0, 4, 2] },
    { keys: ["haku.month"], at: [0, 2, 4, 4] },
    { keys: ["haku.up-next"], at: [4, 0, 6, 4] },
    { keys: ["haku.hourly", "haku.this-week"], at: [4, 4, 6, 2] },
  ],
  portrait: [
    { keys: ["haku.big-date"], at: [0, 0, 6, 2] },
    { keys: ["haku.month"], at: [0, 2, 6, 4] },
    { keys: ["haku.up-next"], at: [0, 6, 6, 4] },
  ],
}
const clock: Template = {
  landscape: [
    { keys: ["haku.stacked"], at: [0, 0, 6, 4] },
    { keys: ["haku.big-date"], at: [0, 4, 6, 2] },
    { keys: ["haku.up-next"], at: [6, 0, 4, 6] },
  ],
  portrait: [
    { keys: ["haku.stacked"], at: [0, 0, 4, 4] },
    { keys: ["haku.year"], at: [4, 0, 2, 4] },
    { keys: ["haku.big-date"], at: [0, 4, 6, 2] },
    { keys: ["haku.up-next"], at: [0, 6, 6, 4] },
  ],
}

/** Binds a new widget to what the household has, never twice to one device; null when a required input has nothing. */
function fill(entry: CatalogEntry, { resources, household }: Sources, used: Set<string>): DraftWidget | null {
  const widget = newWidget(entry)
  const taken: string[] = []
  for (const [key, input] of Object.entries(entry.manifest.inputs)) {
    if (v1HouseholdFollows(input.capability)) {
      const has = input.capability.startsWith("weather.") ? household?.weather : input.capability.startsWith("media.") ? household?.mediaPlayer : household?.calendars.length
      if (!has && !input.optional) return null
      continue
    }
    const found = resources.find(item => item.capabilities.includes(input.capability) && item.availability !== "retired" && !used.has(item.id) && !taken.includes(item.id))
    if (!found) {
      if (input.optional) continue
      return null
    }
    taken.push(found.id)
    widget.bindings[key] = input.multiple ? [found.id] : found.id
    if ("label" in widget.settings) widget.settings.label = found.label
  }
  taken.forEach(id => used.add(id))
  return widget
}

function tilesOf(places: Place[], sources: Sources): Tile[] {
  const byKey = new Map([...sources.catalog.values()].map(entry => [entry.key, entry]))
  const used = new Set<string>()
  const placed = new Set<string>()
  return places.map(({ keys, at }) => {
    for (const key of keys) {
      const entry = byKey.get(key)
      // Two of one control show two devices; two of anything else would show the same thing.
      const inputs = Object.values(entry?.manifest.inputs ?? {})
      if (placed.has(key) && inputs.every(input => v1HouseholdFollows(input.capability))) continue
      const widget = entry && fill(entry, sources, used)
      if (!widget) continue
      placed.add(key)
      return { at, title: entry.title, entry, widget }
    }
    return { at, title: byKey.get(keys[0]!)?.title ?? "", }
  })
}

/** Home's places. An agenda works without a calendar, but "No upcoming events" would be wrong before one is connected. */
const homeTiles = (places: Place[], sources: Sources) => tilesOf(sources.household?.calendars.length ? places
  : places.map(place => ({ ...place, keys: place.keys.filter(key => key !== "haku.up-next") })), sources)

/** Home as it would be with everything connected. Setup shows it while there is still something to connect. */
export function plannedHome(orientation: Orientation, sources: Sources) {
  const titles = new Map([...sources.catalog.values()].map(entry => [entry.key, entry.title]))
  return homeTiles(home[orientation].map(place => ({ ...place, keys: place.keys.slice(0, 1) })), sources)
    .map((tile, index) => tile.entry ? tile : { ...tile, title: titles.get(home[orientation][index]!.keys[0]!) ?? "" })
}

/** The starter's layouts this household can fill, best first. */
export function starterLayouts(starter: Exclude<Starter, "blank">, orientation: Orientation, sources: Sources) {
  const templates = starter === "home" ? [home, ...smallerHomes] : [starter === "calendar" ? calendar : clock]
  const fillAll = starter === "home" ? homeTiles : tilesOf
  return templates.map(template => fillAll(template[orientation], sources).flatMap(tile => tile.entry && tile.widget ? [{ ...tile, entry: tile.entry, widget: tile.widget }] : []))
    .filter((tiles, index) => tiles.length === templates[index]![orientation].length || index === templates.length - 1)
}

const orientationOf = (profile: GridProfile): Orientation => profile.widthCssPx >= profile.heightCssPx ? "landscape" : "portrait"

/** The zooms that give a starter at least its 10 × 6 cells, largest first so it reads from across a room. */
export function starterZooms(screen: { widthCssPx: number; heightCssPx: number }) {
  const [cols, rows] = screen.widthCssPx >= screen.heightCssPx ? [10, 6] as const : [6, 10] as const
  return [...displayZooms].sort((a, b) => b - a).filter(zoom => {
    const grid = generateGrid(screen, zoom)
    return grid && grid.cols >= cols && grid.rows >= rows
  })
}

/** Every way to share `extra` columns or rows over `length` of them: how wide each becomes. */
function* shares(length: number, extra: number): Generator<number[]> {
  if (length === 1) return void (yield [1 + extra])
  for (let here = 0; here <= extra; here++) for (const rest of shares(length - 1, extra - here)) yield [1 + here, ...rest]
}
const sum = (values: number[], from: number, to: number) => values.slice(from, to).reduce((total, value) => total + value, 0)

/**
 * The template on a grid with more room: columns and rows widen where every widget they cross offers the new size, so no
 * gap is left; null when they can't. */
function stretched(tiles: (Tile & { entry: CatalogEntry })[], profile: GridProfile, orientation: Orientation): Tile["at"][] | null {
  const [across, down] = orientation === "landscape" ? [10, 6] : [6, 10]
  const extraCols = profile.cols - across, extraRows = profile.rows - down
  const plain = tiles.map(tile => tile.at)
  if (extraCols < 0 || extraRows < 0) return null
  // Past this a widget would grow beyond the sizes any of them offers.
  if (extraCols > 6 || extraRows > 6) return null
  const offers = tiles.map(tile => {
    const sizes = footprintsFor(tile.entry)
    return { cols: new Set(sizes.map(size => size.cols)), rows: new Set(sizes.map(size => size.rows)), sizes: new Set(sizes.map(size => `${size.cols}x${size.rows}`)) }
  })
  // Columns and rows are first narrowed on their own, which leaves few pairs to try together.
  const widths = [...shares(across, extraCols)].filter(share => plain.every(([col, , cols], index) => offers[index]!.cols.has(sum(share, col, col + cols))))
  const heights = [...shares(down, extraRows)].filter(share => plain.every(([, row, , rows], index) => offers[index]!.rows.has(sum(share, row, row + rows))))
  for (const width of widths) for (const height of heights) {
    const fits = plain.every(([col, row, cols, rows], index) => offers[index]!.sizes.has(`${sum(width, col, col + cols)}x${sum(height, row, row + rows)}`))
    if (fits) return plain.map(([col, row, cols, rows]) => [sum(width, 0, col), sum(height, 0, row), sum(width, col, col + cols), sum(height, row, row + rows)])
  }
  return null
}

/** The display's draft with the starter as its only page. Blank keeps the screen's own zoom. */
export function starterConfiguration(configuration: V1Configuration, starter: Starter, sources: Sources): V1Configuration {
  const sized = configuration.profiles[configuration.defaultOrientation] ? configuration : firstScreen(configuration, referenceProfile)!
  const profile = sized.profiles[sized.defaultOrientation]!
  const orientation = orientationOf(profile)
  const page = (base: V1Configuration, tiles: { widget: DraftWidget }[] = [], places: Tile["at"][] = []): V1Configuration => {
    const id = base.homePageId ?? base.pages[0]?.id ?? newId()
    return {
      ...base, homePageId: id, pageOrder: [id],
      // A second shape can't be there yet: a display gets one from its first screen.
      profiles: { [base.defaultOrientation]: base.profiles[base.defaultOrientation] },
      pages: [{
        id, name: "Home", background: null, widgets: tiles.map(tile => tile.widget),
        layouts: { [base.defaultOrientation]: { type: "grid", placements: places.map(([col, row, cols, rows], index) => ({ instanceId: tiles[index]!.widget.id, col, row, cols, rows })) } },
      }],
    }
  }
  if (starter === "blank") return page(sized)
  const layouts = starterLayouts(starter, orientation, sources)
  const zoomed = starterZooms(profile).flatMap(zoom => changeScreen(sized, profile, zoom)?.configuration ?? [])
  for (const tiles of layouts) for (const base of zoomed) {
    const places = stretched(tiles, base.profiles[base.defaultOrientation]!, orientation)
    if (places) return page(base, tiles, places)
  }
  // No layout fills this screen, such as a large monitor: the simplest stands in the middle at its own size.
  const base = zoomed[0] ?? sized, grid = base.profiles[base.defaultOrientation]!
  const [across, down] = orientation === "landscape" ? [10, 6] : [6, 10]
  const left = Math.max(0, Math.floor((grid.cols - across) / 2)), top = Math.max(0, Math.floor((grid.rows - down) / 2))
  const kept = layouts.at(-1)!.map(tile => ({ ...tile, at: [tile.at[0] + left, tile.at[1] + top, tile.at[2], tile.at[3]] as Tile["at"] }))
    .filter(({ at: [col, row, cols, rows] }) => col + cols <= grid.cols && row + rows <= grid.rows)
  return page(base, kept, kept.map(tile => tile.at))
}
