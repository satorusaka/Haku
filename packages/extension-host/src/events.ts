// `ctx.events` for runtime modules (Extension Runtime doc 11, HAK-264). The gate checks what one module may raise:
// only kinds its manifest declares, a small closed payload, and at most a few raises a minute and a few live events.
// What happens to an accepted event (which displays react, and how) is the sink's business, not the module's.
import { randomUUID } from 'node:crypto'
import { runtimeEventLimits, suggestedReaction, displayEventKinds } from '@haku/contracts'
import type { RuntimeEventDeclaration, DisplayReaction } from '@haku/contracts'

export type RaisedEvent = {
  id: string
  kind: string
  /** The catalog key the event is about. The sink checks it names a resource of the kind's capability. */
  key: string
  dedupe: string
  payload: unknown
  /** When a `timeout` kind ends by itself. */
  expiresAt?: number
  /** The integration's reaction for the kind (its declaration's suggestion), which caps every display's. */
  reaction?: DisplayReaction
}
export type EventSink = {
  raise(event: RaisedEvent): string | undefined | Promise<string | undefined>
  resolve(id: string): void | Promise<void>
}

export function createEventGate(options: {
  declared: RuntimeEventDeclaration[]
  sink?: EventSink
  now?: () => number
  limits?: typeof runtimeEventLimits
}) {
  const now = options.now ?? Date.now
  const limits = options.limits ?? runtimeEventLimits
  const declared = new Map<string, RuntimeEventDeclaration>(options.declared.map(item => [item.kind, item]))
  const live = new Map<string, RaisedEvent>()
  let raises: number[] = []
  const answer = (value: object) => JSON.stringify(value)

  async function raise(request: { kind?: unknown; key?: unknown; dedupe?: unknown; payload?: unknown }) {
    const kind = String(request.kind)
    const declaration = declared.get(kind)
    if (!declaration) return answer({ error: `Declare ${kind} in runtime.events before raising it.` })
    const key = String(request.key ?? '')
    if (!key || key === 'undefined' || key.length > 128) return answer({ error: 'Name the catalog key the event is about.' })
    const dedupe = request.dedupe === undefined ? `${kind}:${key}` : String(request.dedupe).slice(0, 128)
    const payload = request.payload ?? null
    if (Buffer.byteLength(JSON.stringify(payload)) > limits.payloadBytes) return answer({ error: `Keep an event payload under ${limits.payloadBytes} bytes.` })
    const at = now()
    raises = raises.filter(time => at - time < 60_000)
    if (raises.length >= limits.perMinute) return answer({ error: `Raise at most ${limits.perMinute} events a minute.` })
    for (const [id, event] of live) if (event.expiresAt !== undefined && event.expiresAt <= at) live.delete(id)
    const previous = [...live.values()].find(event => event.dedupe === dedupe)
    if (!previous && live.size >= limits.live) return answer({ error: `Keep at most ${limits.live} events live. Resolve one first.` })
    raises.push(at)
    const event: RaisedEvent = {
      id: previous?.id ?? randomUUID(), kind, key, dedupe, payload,
      expiresAt: declaration.ends === 'timeout' ? at + declaration.timeoutMs! : undefined,
      reaction: suggestedReaction(declaration),
    }
    const refused = await options.sink?.raise(event)
    if (refused) return answer({ error: refused })
    live.set(event.id, event)
    return answer({ id: event.id })
  }

  async function resolve(request: { id?: unknown }) {
    const id = String(request.id)
    const event = live.get(id)
    if (!event) return answer({ error: 'That event isn’t live.' })
    if (declared.get(event.kind)?.ends === 'action') return answer({ error: `${displayEventKinds[event.kind as keyof typeof displayEventKinds].title} ends when a person closes it.` })
    live.delete(id)
    await options.sink?.resolve(id)
    return answer({})
  }

  return {
    /** Answers one `event` host call from the module, as JSON. */
    async handle(payload: string): Promise<string> {
      let request: { op?: unknown; kind?: unknown; key?: unknown; dedupe?: unknown; payload?: unknown; id?: unknown }
      try { request = JSON.parse(payload) } catch { return answer({ error: 'Malformed event request.' }) }
      if (request.op === 'raise') return raise(request)
      if (request.op === 'resolve') return resolve(request)
      return answer({ error: 'Unknown event operation.' })
    },
    live: () => [...live.values()],
  }
}
