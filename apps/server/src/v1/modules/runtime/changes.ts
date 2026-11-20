export type RuntimeChange = { type: 'display' | 'space' | 'integration'; id: string }

export function createRuntimeChanges() {
  const listeners = new Set<(change: RuntimeChange) => void>()
  return {
    emit(type: RuntimeChange['type'], id: string) {
      for (const notify of listeners) notify({ type, id })
    },
    subscribe(notify: (change: RuntimeChange) => void) {
      listeners.add(notify)
      return () => { listeners.delete(notify) }
    },
  }
}

export type RuntimeChanges = ReturnType<typeof createRuntimeChanges>
