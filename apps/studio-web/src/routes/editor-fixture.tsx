import { EditorWorkspace } from "@/features/editor/workspace"
import { editorSample } from "@/features/editor/sample"

export default function EditorFixture() {
  return <EditorWorkspace name="Kitchen panel" initial={editorSample()} />
}
