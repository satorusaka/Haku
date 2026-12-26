// HAK-723: an input that passes the widget's settings shows the report its extension makes for them.
import { act, render } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterAll, beforeAll, expect, it, vi } from "vitest"
import type { WidgetManifest } from "@haku/contracts/widgets"
import { newWidget, StudioSpaceContext, WidgetPreview, type CatalogEntry } from "./catalog"
import type { DraftWidget } from "./model"
import type { BindableLight } from "./widget-inspector"

const queries = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })
const manifest = {
  formatVersion: 1, kind: "widget", key: "demo.count", release: "1.0.0", title: "Count",
  settings: { from: { kind: "text", label: "From", default: "all" } },
  inputs: { sensor: { capability: "sensor.number.v1", settings: ["from"] } },
  layouts: [{ footprint: "2x2", root: { type: "value", value: { ref: "sensor.value" }, unit: { ref: "sensor.unit" } } }],
} as unknown as WidgetManifest
const entry: CatalogEntry = { id: "count", key: manifest.key, title: "Count", manifest }
const sensor = (value: number): BindableLight => ({ id: "s1", label: "Sensor", availability: "ready", allowDeviceControl: false,
  capabilities: ["sensor.number.v1"], values: { "sensor.number.v1": { value, digits: 0, unit: "all" } } })

beforeAll(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }) })
afterAll(() => { vi.unstubAllGlobals() })

it("asks with the widget's settings, and again when they change or the resource reports", async () => {
  const asked: string[] = []
  vi.stubGlobal("fetch", (url: string) => {
    if (!String(url).includes("/resource-report/")) return Promise.reject(new Error("offline"))
    const { from } = JSON.parse(new URL(url, "https://haku.test").searchParams.get("settings")!) as { from: string }
    asked.push(from)
    return Promise.resolve(new Response(JSON.stringify({ report: { value: 40 + asked.length, digits: 0, unit: from } }), { headers: { "content-type": "application/json" } }))
  })
  const placed: DraftWidget = { ...newWidget(entry), bindings: { sensor: "s1" } }
  const view = (widget: DraftWidget, resource: BindableLight) => <QueryClientProvider client={queries}><StudioSpaceContext.Provider value="space">
    <WidgetPreview widget={widget} entry={entry} cols={2} rows={2} resources={[resource]} /></StudioSpaceContext.Provider></QueryClientProvider>
  const first = sensor(7)
  const { container, rerender } = render(view(placed, first))
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
  expect(asked).toEqual(["all"])
  expect(container.textContent).toContain("41")
  const changed = { ...placed, settings: { ...placed.settings, from: "new" } }
  rerender(view(changed, first))
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
  rerender(view(changed, sensor(8)))
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
  expect(asked).toEqual(["all", "new", "new"])
  expect(container.textContent).toContain("43")
})
