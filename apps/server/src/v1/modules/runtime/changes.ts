import type { V1DisplayStreamFrame } from '@haku/contracts'

type Refresh = { type: 'display' | 'space' | 'integration' | 'household'; id: string }
type CommandResult = Extract<V1DisplayStreamFrame, { type: 'command.result' }>
export type CommandNotice = Pick<CommandResult, 'revisionId' | 'commandId' | 'outcome'> & { pairingId: string }
type RuntimeChange = Refresh | ({ type: 'command.result' } & CommandNotice) | { type: 'reload'; displayId: string }

export function createRuntimeChanges() {
  // A listener answers true when it passed the change on to a screen, so a reload can say whether anyone got it.
  const listeners = new Set<(change: RuntimeChange) => boolean | void>()
  return {
    emit(type: Refresh['type'], id: string) {
      for (const notify of listeners) notify({ type, id })
    },
    commandResult(notice: CommandNotice) {
      for (const notify of listeners) notify({ type: 'command.result', ...notice })
    },
    /** Ask every open stream of the display to reload the app. Answers how many got it. */
    reload(displayId: string) {
      let delivered = 0
      for (const notify of listeners) if (notify({ type: 'reload', displayId }) === true) delivered++
      return delivered
    },
    subscribe(notify: (change: RuntimeChange) => boolean | void) {
      listeners.add(notify)
      return () => { listeners.delete(notify) }
    },
  }
}

export type RuntimeChanges = ReturnType<typeof createRuntimeChanges>
