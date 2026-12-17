import { useSearchParams } from "react-router"
import { Button } from "@/components/ui/button"
import { EditorWorkspace } from "@/features/editor/workspace"
import { editorSample, sampleCatalog, sampleComplications, sampleLightId, sampleResources } from "@/features/editor/sample"
import { ComplicationCatalogContext } from "@/features/editor/catalog"
import { addCoverPage, addFullPage } from "@/features/editor/model"
import { PublishReview, reviewIssues } from "@/features/editor/publish-review"

export default function EditorFixture() {
  const [params] = useSearchParams()
  const initial = editorSample()
  if (params.has("fullpage")) {
    // A Full Page page: the Typography clock with Date in its top slot (doc 29).
    const clock = [...sampleCatalog.values()].find(entry => entry.key === "haku.typography-clock")!
    const date = [...sampleComplications.values()].find(entry => entry.key === "demo.date")!
    const widget = { id: "00000000-0000-4000-8000-0000000003a0", definitionId: clock.id, bindings: {}, settings: {},
      complications: { top: { id: "00000000-0000-4000-8000-0000000003a1", definitionId: date.id, settings: {}, bindings: {} } } }
    const configuration = addFullPage(initial.configuration, "clock", "Clock", widget)
    return <ComplicationCatalogContext.Provider value={sampleComplications}>
      <EditorWorkspace name="Kitchen panel" initial={{ ...initial, configuration }} catalog={sampleCatalog} resources={sampleResources} />
    </ComplicationCatalogContext.Provider>
  }
  if (params.has("media")) {
    const media = [...sampleCatalog.values()].find(entry => entry.key === "haku.media")!
    const page = initial.configuration.pages[0]!
    const spots = [[0, 0, 2, 2], [2, 0, 4, 1], [6, 0, 4, 2], [0, 2, 6, 3], [6, 2, 3, 3], [9, 0, 3, 6]] as const
    page.widgets = spots.map((_, i) => ({ id: `00000000-0000-4000-8000-0000000004${10 + i}`, definitionId: media.id, bindings: {}, settings: {} }))
    page.layouts.landscape!.placements = spots.map(([col, row, cols, rows], i) => ({ instanceId: page.widgets[i]!.id, col, row, cols, rows }))
    page.layouts.portrait!.placements = []
    initial.configuration.profiles.landscape = { ...initial.configuration.profiles.landscape!, cols: 13, rows: 6, widthCssPx: 1054, heightCssPx: 510 }
    return <EditorWorkspace name="Kitchen panel" initial={initial} catalog={sampleCatalog} resources={sampleResources} />
  }
  if (params.has("cover")) {
    // A cover page (HAK-326): Now playing shows over the pages while media plays, its player filled by the event.
    const nowPlaying = [...sampleCatalog.values()].find(entry => entry.key === "haku.now-playing")!
    const widget = { id: "00000000-0000-4000-8000-0000000003b0", definitionId: nowPlaying.id, bindings: {}, settings: {} }
    const configuration = addCoverPage(initial.configuration, "now-playing", "media.playing", widget)
    return <EditorWorkspace name="Kitchen panel" initial={{ ...initial, configuration }} catalog={sampleCatalog} resources={sampleResources} />
  }
  if (params.has("review")) {
    // The publish review as the server refuses it: the first light measured too small at 2×2 in landscape.
    const { configuration } = initial
    configuration.pages[0]!.widgets[2]!.bindings = { device: null }
    configuration.pages[0]!.widgets[2]!.settings.label = "Hall light"
    const overflow = (zoom: number, variant: string, width: number) => ({ path: "/configuration/pages/0/widgets/0", code: "REQUIRED_OVERFLOW",
      message: `landscape 2x2 at ${zoom}% ${variant}: needs ${width}×150 px, has 150×150. Choose a larger footprint or a compact alternative.` })
    return <>
      <EditorWorkspace name="Kitchen panel" initial={initial} catalog={sampleCatalog} resources={sampleResources} />
      <PublishReview name="Kitchen panel" configuration={configuration} catalog={sampleCatalog} resources={sampleResources}
        issues={reviewIssues(configuration, sampleResources, sampleCatalog)}
        serverIssues={[overflow(75, "interactive", 163), overflow(75, "ambient", 158), overflow(100, "interactive", 154)]}
        error="" busy={false} blocked={false} onClose={() => {}} onPublish={() => {}} onGoTo={() => {}} />
    </>
  }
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
