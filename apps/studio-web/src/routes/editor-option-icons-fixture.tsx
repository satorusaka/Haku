// Icons picked per option (HAK-151): a Mode tile on a unit that reports climate modes and free-text presets. "Quiet" has
// a picked icon, "auto" and "cool" draw the ones the device reports (ADR-036), and "Boost" has none. `unbound` leaves the
// tile without a resource. `readout` adds a Temperature readout, whose Icon setting uses the full icon picker (HAK-299);
// `untranslated` has its sensor's integration show an icon with no Material Symbol (HAK-305). `ordered` saves the Owner's
// Options (HAK-352): Quiet first and cool hidden. `climate` adds a 4×4 Climate whose Modes are cool, dry and heat, with
// a picked icon for dry and a fan speed.
import { useSearchParams } from "react-router"
import { EditorWorkspace } from "@/features/editor/workspace"
import { catalogOf } from "@/features/editor/catalog"
import { builtin, editorSample, sampleCatalog, sampleResources } from "@/features/editor/sample"

const modeId = "00000000-0000-4000-8000-000000000402"
const readoutId = "00000000-0000-4000-8000-000000000403"
const unit = { id: "00000000-0000-4000-8000-000000000412", label: "Bedroom fan", availability: "ready", allowDeviceControl: true,
  capabilities: ["control.mode.v1"], values: { "control.mode.v1": {
    mode: "Quiet", modes: ["auto", "cool", "Quiet", "Boost"], icons: { auto: "thermostat_auto", cool: "ac_unit" }, labels: { auto: "Auto", cool: "Cool" },
  } } }

const climateId = "00000000-0000-4000-8000-000000000404"
const zone = { id: "00000000-0000-4000-8000-000000000414", label: "Living room AC", availability: "ready", allowDeviceControl: true,
  capabilities: ["climate.control.v1"], values: { "climate.control.v1": {
    isOn: true, mode: "dry", modes: ["off", "auto", "heat", "cool", "dry", "fan_only"], action: "drying", current: 24.5, target: 23, unit: "°C",
    min: 16, max: 30, step: 0.5, fanMode: "high", fanModes: ["auto", "low", "medium", "high"], swing: "off", swingModes: ["off", "vertical", "both"],
    swingHorizontal: "off", swingHorizontalModes: ["off", "left_right_auto"],
  } } }

export default function EditorOptionIconsFixture() {
  const [params] = useSearchParams()
  const initial = editorSample()
  const home = initial.configuration.pages[0]!
  const mode = { id: "00000000-0000-4000-8000-000000000422", definitionId: modeId,
    settings: { label: "Bedroom fan", show: "both", icons: { Quiet: "bedtime" }, ...(params.has("ordered") ? { options: ["Quiet", "auto", "Boost"] } : {}) },
    bindings: params.has("unbound") ? {} as Record<string, string> : { control: unit.id } }
  home.widgets.push(mode)
  for (const orientation of ["landscape", "portrait"] as const) home.layouts[orientation]?.placements.push({ instanceId: mode.id, col: 4, row: 2, cols: 4, rows: 1 })
  if (params.has("readout")) {
    const readout = { id: "00000000-0000-4000-8000-000000000423", definitionId: readoutId,
      settings: { label: "Living room", icon: "device_thermostat" }, bindings: { sensor: "00000000-0000-4000-8000-000000000013" } }
    home.widgets.push(readout)
    for (const orientation of ["landscape", "portrait"] as const) home.layouts[orientation]?.placements.push({ instanceId: readout.id, col: 0, row: 3, cols: 2, rows: 1 })
  }
  if (params.has("climate")) {
    const climate = { id: "00000000-0000-4000-8000-000000000424", definitionId: climateId,
      settings: { label: "Living Room", modes: ["cool", "dry", "heat"], modeIcons: { dry: "cloud" }, fanIcons: { high: "air" } },
      bindings: { zone: zone.id } }
    home.widgets.push(climate)
    for (const orientation of ["landscape", "portrait"] as const) home.layouts[orientation]?.placements.push({ instanceId: climate.id, col: 6, row: 0, cols: 4, rows: 4 })
  }
  const pkg = builtin("haku.segmented-control")
  const thermostat = builtin("haku.climate")
  const reading = builtin("haku.readout")
  const catalog = new Map([...sampleCatalog, ...catalogOf([{ id: modeId, key: pkg.key, title: pkg.title, manifest: pkg },
    { id: readoutId, key: reading.key, title: reading.title, manifest: reading },
    { id: climateId, key: thermostat.key, title: thermostat.title, manifest: thermostat }])])
  const resources = params.has("untranslated")
    ? sampleResources.map(item => item.id === "00000000-0000-4000-8000-000000000013"
      ? { ...item, integrationName: "Home Assistant", requestedIcon: "mdi:ray-vertex" } : item)
    : sampleResources
  return <EditorWorkspace name="Kitchen panel" initial={initial} catalog={catalog} resources={[...resources, unit, zone]} />
}
