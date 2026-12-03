import { useSearchParams } from "react-router"
import { EditorWorkspace } from "@/features/editor/workspace"
import { editorSample, sampleCatalog, sampleLightId, sampleResources } from "@/features/editor/sample"

export default function EditorFixture() {
  const [params] = useSearchParams()
  const initial = editorSample()
  if (!params.has("long-labels")) {
    return <EditorWorkspace name="Kitchen panel" initial={initial} catalog={sampleCatalog} resources={sampleResources} />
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
