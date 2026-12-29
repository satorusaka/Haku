import { renderHook } from "@testing-library/react"
import { v1ConfigurationSchema } from "@haku/contracts"
import { expect, it } from "vitest"
import type { WidgetCatalog } from "@/features/editor/catalog"
import { builtins } from "@/features/editor/sample"
import { firstScreen } from "@/features/editor/screen"
import type { BindableLight } from "@/features/editor/widget-inspector"
import type { Sources, Starter } from "./starters"
import { useStarter } from "./use-starter"

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const catalog = new Map([...builtins.values()].map((manifest, index) => [id(index + 1), { id: id(index + 1), key: manifest.key, title: manifest.title, manifest }])) as unknown as WidgetCatalog
const device = (n: number, capability: string, value: number) => ({ id: id(900 + n), label: `Device ${n}`, capabilities: [capability], availability: "ready", value }) as unknown as BindableLight
const sources = (...resources: BindableLight[]): Sources => ({ catalog, resources, household: { calendars: [], holidayCalendar: null, weather: null, mediaPlayer: null } })
const draft = firstScreen(v1ConfigurationSchema.parse({ formatVersion: 1, defaultOrientation: "landscape", profiles: {}, homePageId: null, pageOrder: [], pages: [] }), { widthCssPx: 800, heightCssPx: 480 })!

const draw = (first: Sources) => {
  const hook = renderHook(({ starter, from }: { starter: Starter; from: Sources }) => useStarter(draft, starter, from), { initialProps: { starter: "home", from: first } })
  const widgets = () => {
    const configuration = v1ConfigurationSchema.parse(hook.result.current)
    const page = configuration.pages[0]!
    expect(page.layouts.landscape!.type === "grid" && page.layouts.landscape!.placements.map(item => item.instanceId)).toEqual(page.widgets.map(item => item.id))
    return new Map(page.widgets.map(item => [catalog.get(item.definitionId)!.key, item.id]))
  }
  return { ...hook, widgets }
}

it("keeps the widgets when a value changes", () => {
  const { rerender, widgets } = draw(sources(device(1, "light.control.v1", 1)))
  const before = widgets()
  expect(before.size).toBeGreaterThan(2)
  rerender({ starter: "home", from: sources(device(1, "light.control.v1", 2)) })
  expect(widgets()).toEqual(before)
})

it("still makes room for a device that turns up, and keeps the widgets that stay", () => {
  const { rerender, widgets } = draw(sources())
  const before = widgets()
  expect(before.has("haku.lamp")).toBe(false)
  rerender({ starter: "home", from: sources(device(1, "light.control.v1", 1)) })
  expect(widgets().has("haku.lamp")).toBe(true)
  expect(widgets().get("haku.stacked")).toBe(before.get("haku.stacked"))
})

it("gives another page its own widgets", () => {
  const { rerender, widgets } = draw(sources())
  const before = widgets()
  rerender({ starter: "clock", from: sources() })
  expect(widgets().get("haku.stacked")).not.toBe(before.get("haku.stacked"))
})
