// Icons picked per option (HAK-151): a Mode tile on a unit that reports climate modes and free-text presets. "Quiet" has
// a picked icon, "auto" and "cool" draw the ones the device reports (ADR-036), and "Boost" has none. `unbound` leaves the
// tile without a resource. `readout` adds a Temperature readout, whose Icon setting uses the full icon picker (HAK-299);
// `untranslated` has its sensor's integration show an icon with no Material Symbol (HAK-305).
import { useSearchParams } from "react-router"
import builtins from "@haku/sdk/builtins"
import { EditorWorkspace } from "@/features/editor/workspace"
import { catalogOf } from "@/features/editor/catalog"
import { editorSample, sampleCatalog, sampleResources } from "@/features/editor/sample"

const modeId = "00000000-0000-4000-8000-000000000402"
const readoutId = "00000000-0000-4000-8000-000000000403"
const unit = { id: "00000000-0000-4000-8000-000000000412", label: "Bedroom fan", availability: "ready", allowDeviceControl: true,
  capabilities: ["control.mode.v1"], values: { "control.mode.v1": {
    mode: "Quiet", modes: ["auto", "cool", "Quiet", "Boost"], icons: { auto: "thermostat_auto", cool: "ac_unit" }, labels: { auto: "Auto", cool: "Cool" },
  } } }

export default function EditorOptionIconsFixture() {
  const [params] = useSearchParams()
  const initial = editorSample()
  const home = initial.configuration.pages[0]!
  const mode = { id: "00000000-0000-4000-8000-000000000422", definitionId: modeId,
    settings: { label: "Bedroom fan", options: null, icons: { Quiet: "bedtime" } },
    bindings: params.has("unbound") ? {} as Record<string, string> : { control: unit.id } }
  home.widgets.push(mode)
  for (const orientation of ["landscape", "portrait"] as const) home.layouts[orientation]?.placements.push({ instanceId: mode.id, col: 4, row: 2, cols: 4, rows: 1 })
  if (params.has("readout")) {
    const readout = { id: "00000000-0000-4000-8000-000000000423", definitionId: readoutId,
      settings: { label: "Living room", icon: "device_thermostat" }, bindings: { sensor: "00000000-0000-4000-8000-000000000013" } }
    home.widgets.push(readout)
    for (const orientation of ["landscape", "portrait"] as const) home.layouts[orientation]?.placements.push({ instanceId: readout.id, col: 0, row: 3, cols: 2, rows: 1 })
  }
  const pkg = builtins.mode.package
  const reading = builtins.readout.package
  const catalog = new Map([...sampleCatalog, ...catalogOf([{ id: modeId, key: pkg.key, title: pkg.title, manifest: pkg },
    { id: readoutId, key: reading.key, title: reading.title, manifest: reading }])])
  const resources = params.has("untranslated")
    ? sampleResources.map(item => item.id === "00000000-0000-4000-8000-000000000013"
      ? { ...item, integrationName: "Home Assistant", requestedIcon: "mdi:ray-vertex" } : item)
    : sampleResources
  return <EditorWorkspace name="Kitchen panel" initial={initial} catalog={catalog} resources={[...resources, unit]} />
}
