import { useSearchParams } from "react-router"
import { Button } from "@/components/ui/button"
import { EditorWorkspace } from "@/features/editor/workspace"
import { editorSample, sampleCatalog, sampleLightId, sampleResources } from "@/features/editor/sample"

export default function EditorFixture() {
  const [params] = useSearchParams()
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
