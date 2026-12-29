import { generateGrid, v1ConfigurationSchema, type V1Configuration } from "@haku/contracts"
import { describe, expect, it } from "vitest"
import { footprintsFor, type WidgetCatalog } from "@/features/editor/catalog"
import type { BindableLight } from "@/features/editor/widget-inspector"
import { builtins } from "@/features/editor/sample"
import { firstScreen } from "@/features/editor/screen"
import { starterConfiguration, starterLayouts, type Sources, type Starter } from "./starters"

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const catalog = new Map([...builtins.values()].map((manifest, index) => [id(index + 1), { id: id(index + 1), key: manifest.key, title: manifest.title, manifest }])) as unknown as WidgetCatalog
const device = (n: number, ...capabilities: string[]) => ({ id: id(900 + n), label: `Device ${n}`, capabilities, availability: "ready" }) as unknown as BindableLight
const nothing: Sources["household"] = { calendars: [], holidayCalendar: null, weather: null, mediaPlayer: null }
const households: Record<string, Sources> = {
  nothing: { catalog, resources: [], household: nothing },
  "a speaker and a calendar": { catalog, resources: [], household: { ...nothing, calendars: [id(801)], mediaPlayer: id(802) } },
  "one light": { catalog, resources: [device(1, "light.control.v1")], household: nothing },
  "only weather": { catalog, resources: [], household: { ...nothing, weather: id(803) } },
  "weather and a calendar": { catalog, resources: [], household: { ...nothing, calendars: [id(801)], weather: id(803) } },
  "weather and a light": { catalog, resources: [device(1, "light.control.v1")], household: { ...nothing, weather: id(803) } },
  "a speaker and a light": { catalog, resources: [device(1, "light.control.v1")], household: { ...nothing, mediaPlayer: id(802) } },
  everything: {
    catalog, household: { calendars: [id(801)], holidayCalendar: null, weather: id(803), mediaPlayer: id(802) },
    resources: [device(1, "light.control.v1", "light.warmth.v1"), device(2, "light.control.v1"), device(3, "fan.control.v1"), device(4, "climate.control.v1"),
      device(5, "control.power.v1"), device(6, "control.power.v1"), device(7, "light.control.v1", "light.warmth.v1")],
  },
}
const screens = [[800, 480], [1024, 600], [1280, 800], [1920, 1080], [1024, 768], [1180, 820], [1366, 1024], [2560, 1440], [480, 800], [600, 1024], [800, 1280], [768, 1024], [820, 1180], [1080, 1920], [390, 844]] as const
const empty: V1Configuration = v1ConfigurationSchema.parse({ formatVersion: 1, defaultOrientation: "landscape", profiles: {}, homePageId: null, pageOrder: [], pages: [] })

describe("starter pages", () => {
  for (const [name, sources] of Object.entries(households)) {
    it(`fills the screen for a household with ${name}`, () => {
      for (const starter of ["home", "calendar", "clock"] satisfies Starter[]) for (const [widthCssPx, heightCssPx] of screens) {
        const configuration = starterConfiguration(firstScreen(empty, { widthCssPx, heightCssPx })!, starter, sources)
        const at = `${starter} on ${widthCssPx} × ${heightCssPx}`
        expect(v1ConfigurationSchema.safeParse(configuration).error, at).toBeUndefined()
        const page = configuration.pages[0]!, grid = configuration.profiles[configuration.defaultOrientation]!
        expect(generateGrid(grid, grid.zoom ?? 100), at).toMatchObject({ cols: grid.cols, rows: grid.rows })
        const covered = new Set<string>()
        for (const placement of page.layouts[configuration.defaultOrientation]!.placements) {
          const widget = page.widgets.find(item => item.id === placement.instanceId)!
          expect(footprintsFor(catalog.get(widget.definitionId)), `${at}: ${catalog.get(widget.definitionId)!.key}`).toContainEqual({ cols: placement.cols, rows: placement.rows })
          for (let col = placement.col; col < placement.col + placement.cols; col++) for (let row = placement.row; row < placement.row + placement.rows; row++) {
            expect(covered.has(`${col},${row}`), `${at}: overlap`).toBe(false)
            covered.add(`${col},${row}`)
          }
          for (const [key, input] of Object.entries(catalog.get(widget.definitionId)!.manifest.inputs)) if (!input.optional) expect(widget.bindings[key], `${at}: ${key}`).toBeTruthy()
        }
        // A widget takes the largest size it offers in its place, which can leave a narrow strip. A 1440p monitor has more
        // cells than the widgets can grow into.
        expect.soft(covered.size / (grid.cols * grid.rows), `${at}: ${grid.cols} × ${grid.rows}`).toBeGreaterThanOrEqual(widthCssPx < 2560 ? 0.85 : 0.75)
      }
    })
  }

  const home = (household: string, orientation: "landscape" | "portrait" = "landscape") => starterLayouts("home", orientation, households[household]!)[0]!.map(tile => tile.entry.key)
  it("shows the forecast and a month to a household with only weather", () => {
    expect(home("only weather")).toEqual(["haku.stacked", "haku.month", "haku.forecast"])
    expect(home("weather and a calendar")).toEqual(["haku.stacked", "haku.weather", "haku.up-next", "haku.month"])
  })

  it("leaves the agenda and repeats off Home without a calendar", () => {
    for (const [name, { household }] of Object.entries(households)) for (const orientation of ["landscape", "portrait"] as const) {
      const keys = home(name, orientation)
      if (!household!.calendars.length) expect(keys, name).not.toContain("haku.up-next")
      const views = keys.filter(key => /month|year|week|hourly|daily|date/.test(key))
      expect(new Set(views).size, `${name}: ${keys}`).toBe(views.length)
    }
  })

  it("never puts one device on the page twice", () => {
    const bound = starterLayouts("home", "landscape", households.everything!)[0]!.flatMap(tile => Object.values(tile.widget.bindings)).flat().filter(value => value && value !== "household")
    expect(new Set(bound).size).toBe(bound.length)
  })

  it("starts blank without widgets", () => {
    expect(starterConfiguration(empty, "blank", households.nothing!).pages).toMatchObject([{ name: "Home", widgets: [] }])
  })
})
