// Command feedback per action (HAK-143). Each action of a widget is its own lane: a change in the More drawer (fan, then
// swing) goes out while another is in flight, and each keeps its own optimistic value and failure mark. The widget's
// latest outcome still shows in its state line. Pure: the controller owns the timers.
import type { LightFeedback, StatusTone } from '@haku/renderer-react'
import { actionKey } from './v1View.ts'

type Intent = { inputKey: string; action: string; args: Record<string, unknown> }
type Result = { message?: string; tone?: StatusTone }

const toggleValue = (intent: Intent) => {
  const values = Object.values(intent.args)
  return values.length === 1 && typeof values[0] === 'boolean' ? values[0] : undefined
}
const without = <T>(record: Record<string, T> | undefined, key: string) => {
  if (!record || !Object.hasOwn(record, key)) return record
  const { [key]: _, ...rest } = record
  return Object.keys(rest).length ? rest : undefined
}

/** The widget's feedback once `intent` is asked for: shown at once, and any earlier failure of that action cleared. */
export function asking(prev: LightFeedback | undefined, intent: Intent): LightFeedback {
  const key = actionKey(intent.inputKey, intent.action)
  const { inputKey, action, args } = intent
  const failures = without(prev?.failures, key)
  // The state line shows the latest outcome; asking again clears it when it was this action's.
  const ownFailure = prev?.failures && Object.hasOwn(prev.failures, key) && prev.failures[key]?.message === prev.message
  const requested = toggleValue(intent) ?? prev?.requested
  const next: LightFeedback = { ...prev, intents: { ...prev?.intents, [key]: { inputKey, action, args } } }
  if (failures) next.failures = failures; else delete next.failures
  if (ownFailure) { delete next.message; delete next.tone }
  if (requested === undefined) delete next.requested; else next.requested = requested
  return next
}

/** The widget's feedback once the command for `key` finishes; undefined when nothing is left to show. */
export function settled(prev: LightFeedback | undefined, key: string, result: Result): LightFeedback | undefined {
  const finished = prev?.intents?.[key]
  const intents = without(prev?.intents, key)
  const next: LightFeedback = { ...prev }
  if (intents) next.intents = intents; else { delete next.intents; delete next.pending }
  if (finished && toggleValue(finished) !== undefined) delete next.requested
  if (result.message) {
    next.failures = { ...next.failures, [key]: { message: result.message, ...(result.tone ? { tone: result.tone } : {}) } }
    next.message = result.message
    if (result.tone) next.tone = result.tone; else delete next.tone
  }
  return next.intents || next.failures ? next : undefined
}

type Lane<T> = { id: string; next?: T }
const scalarArgs = (intent: Intent) => {
  const values = Object.values(intent.args)
  return values.length > 0 && values.every(value => ['number', 'boolean', 'string'].includes(typeof value))
}

/**
 * The commands in flight, one lane per widget and action. A value asked for again while its action is in flight
 * (a level dragged further, another mode chosen) waits and goes out next, so the final value always lands; a press
 * with no value is dropped. Another action is sent straight away.
 */
export class CommandLanes<T extends Intent = Intent> {
  #lanes = new Map<string, Lane<T>>()
  #key = (instanceId: string, key: string) => `${instanceId} ${key}`

  start(instanceId: string, key: string, intent: T, id: string): 'send' | 'queue' | 'drop' {
    const lane = this.#lanes.get(this.#key(instanceId, key))
    if (!lane) {
      this.#lanes.set(this.#key(instanceId, key), { id })
      return 'send'
    }
    if (!scalarArgs(intent)) return 'drop'
    lane.next = intent
    return 'queue'
  }

  inFlight(instanceId: string, key: string): { id: string } | undefined {
    const lane = this.#lanes.get(this.#key(instanceId, key))
    return lane && { id: lane.id }
  }

  /** Ends the command `id`; returns the intent waiting to go out next, if any. Ignores a command no longer in flight. */
  finish(instanceId: string, key: string, id: string): T | undefined {
    const lane = this.#lanes.get(this.#key(instanceId, key))
    if (lane?.id !== id) return undefined
    this.#lanes.delete(this.#key(instanceId, key))
    return lane.next
  }

  busy(instanceId: string) {
    for (const name of this.#lanes.keys()) if (name.startsWith(`${instanceId} `)) return true
    return false
  }

  clear() { this.#lanes.clear() }
}
