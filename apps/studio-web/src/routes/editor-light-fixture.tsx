import { useState } from "react"
import { referenceProfile, type V1Configuration, type V1RuntimeWidgetState } from "@haku/contracts"
import { DisplayGrid, DisplaySurface, WidgetV2 } from "@haku/renderer-react"
import builtins from "@haku/sdk/builtins"
import "@haku/renderer-react/style.css"
import { Button } from "@/components/ui/button"
import { useTheme } from "@/theme/theme"

const light = {
  id: "00000000-0000-4000-8000-000000000001",
  definitionId: "00000000-0000-4000-8000-000000000002",
  settings: { label: "Kitchen light" },
  bindings: { light: "00000000-0000-4000-8000-000000000003" },
}
const page: V1Configuration["pages"][number] = {
  id: "home", name: "Kitchen", background: null, widgets: [light],
  layouts: { landscape: { type: "grid", placements: [{ instanceId: light.id, col: 0, row: 0, cols: 2, rows: 2 }] } },
}

export default function EditorLightFixture() {
  const { theme, setTheme } = useTheme()
  const [isOn, setIsOn] = useState(false)
  const [level, setLevel] = useState(60)
  const [write, setWrite] = useState(true)
  const [stale, setStale] = useState(false)
  const [offline, setOffline] = useState(false)
  const state: V1RuntimeWidgetState = {
    instanceId: light.id,
    inputs: { light: offline ? { availability: "unavailable", receivedAt: null, value: null } :
      { availability: stale ? "stale" : "ready", receivedAt: "2026-11-26T00:00:00.000Z", value: isOn ? { isOn, level } : { isOn } } },
    availableActions: write ? [{ inputKey: "light", action: "setPower" }, { inputKey: "light", action: "setLevel" }] : [],
  }
  return <main className="grid gap-4 p-4">
    <h1 className="text-xl">Light preview</h1>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>Switch Studio theme</Button>
      <Button variant="outline" aria-pressed={!write} onClick={() => setWrite(!write)}>Read-only</Button>
      <Button variant="outline" aria-pressed={stale} onClick={() => setStale(!stale)}>Stale</Button>
      <Button variant="outline" aria-pressed={offline} onClick={() => setOffline(!offline)}>Unavailable</Button>
    </div>
    <div className="max-w-full overflow-auto">
      <DisplaySurface><DisplayGrid page={page} profile={referenceProfile} layout={page.layouts.landscape}
        renderWidget={(widget, rows, cols) => <WidgetV2 widget={widget} manifest={builtins.light.package} cols={cols} rows={rows} state={state}
          onIntent={intent => {
            if (intent.action === "setLevel") { setLevel(Number(intent.args.level)); setIsOn(Number(intent.args.level) > 0) }
            else setIsOn(Boolean(intent.args.isOn))
          }} />} /></DisplaySurface>
    </div>
  </main>
}
