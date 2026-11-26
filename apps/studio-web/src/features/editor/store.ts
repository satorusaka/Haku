import { createStore } from "zustand/vanilla"
import type { EditorDraft } from "./model"

type History = {
  draft: EditorDraft
  before: EditorDraft[]
  after: EditorDraft[]
  commit: (draft: EditorDraft) => void
  undo: () => void
  redo: () => void
  reset: (draft: EditorDraft) => void
}

export function createEditorStore(initial: EditorDraft) {
  return createStore<History>((set, get) => ({
    draft: initial,
    before: [],
    after: [],
    commit(draft) {
      const current = get()
      if (draft === current.draft) return
      set({ draft, before: [...current.before.slice(-49), current.draft], after: [] })
    },
    undo() {
      const { draft, before, after } = get()
      const last = before.at(-1)
      if (last) set({ draft: last, before: before.slice(0, -1), after: [draft, ...after] })
    },
    redo() {
      const { draft, before, after } = get()
      const next = after[0]
      if (next) set({ draft: next, before: [...before, draft], after: after.slice(1) })
    },
    reset(draft) {
      set({ draft, before: [], after: [] })
    },
  }))
}
