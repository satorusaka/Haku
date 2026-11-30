import type { V1DisplayStreamFrame } from '@haku/contracts'

type Refresh = { type: 'display' | 'space' | 'integration' | 'household'; id: string }
type CommandResult = Extract<V1DisplayStreamFrame, { type: 'command.result' }>
export type CommandNotice = Pick<CommandResult, 'revisionId' | 'commandId' | 'outcome'> & { pairingId: string }
type RuntimeChange = Refresh | ({ type: 'command.result' } & CommandNotice)

export function createRuntimeChanges() {
  const listeners = new Set<(change: RuntimeChange) => void>()
  return {
    emit(type: Refresh['type'], id: string) {
      for (const notify of listeners) notify({ type, id })
    },
    commandResult(notice: CommandNotice) {
      for (const notify of listeners) notify({ type: 'command.result', ...notice })
    },
    subscribe(notify: (change: RuntimeChange) => void) {
      listeners.add(notify)
      return () => { listeners.delete(notify) }
    },
  }
}

export type RuntimeChanges = ReturnType<typeof createRuntimeChanges>
