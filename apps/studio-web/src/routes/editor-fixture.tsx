import { EditorWorkspace } from "@/features/editor/workspace"
import { editorSample, sampleCatalog, sampleResources } from "@/features/editor/sample"

export default function EditorFixture() {
  return <EditorWorkspace name="Kitchen panel" initial={editorSample()} catalog={sampleCatalog} resources={sampleResources} />
}
