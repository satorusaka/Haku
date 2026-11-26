import { EditorWorkspace } from "@/features/editor/workspace"
import { editorSample, sampleLightId, sampleResources } from "@/features/editor/sample"

export default function EditorFixture() {
  return <EditorWorkspace name="Kitchen panel" initial={editorSample()} lightId={sampleLightId} resources={sampleResources} footprints={[{ cols: 2, rows: 2 }, { cols: 4, rows: 2 }]} />
}
