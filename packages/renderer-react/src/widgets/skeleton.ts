// Loading skeletons (doc 30, HAK-282). While a bound input waits for its first report, the host draws the widget's own
// layout from its preview and redacts what comes from inputs into rounded grey bars. Authors write nothing for it.
import { useEffect, useRef, useState } from 'react'
import type { WidgetExpr, WidgetFieldPredicate, WidgetManifest, WidgetNode, WidgetPredicate, WidgetTextJoin } from '@haku/contracts/widgets'

/** Show a skeleton only after this long without data, and once shown keep it at least this long, so it never flickers. */
export const skeletonDelayMs = 300
export const skeletonMinimumMs = 300
/** After this long with no report the input counts as unavailable, and doc 27's fade takes over. */
export const loadingTimeoutMs = 10_000

/**
 * `waiting`: loading for under 300 ms, the tile shows its surface only. `skeleton`: the redacted layout. `timedOut`: the
 * waiting inputs count as unavailable. `ready`: draw the data (`reveal` is true for the fade-in after a skeleton).
 */
export type LoadingPhase = { phase: 'ready'; reveal: boolean } | { phase: 'waiting' | 'skeleton' | 'timedOut' }

/**
 * The phase at `now`. `since` is when the tile started waiting (undefined when nothing waits), `shownAt` when its
 * skeleton first appeared, and `doneAt` when the last waiting input got its report.
 */
export function loadingPhase(state: { since?: number; shownAt?: number; doneAt?: number }, loading: boolean, now: number): LoadingPhase {
  const { since, shownAt, doneAt } = state
  if (!loading) {
    // Data arrived. A skeleton that showed stays its minimum, then the content fades in.
    if (shownAt === undefined) return { phase: 'ready', reveal: false }
    if (now < shownAt + skeletonMinimumMs) return { phase: 'skeleton' }
    return { phase: 'ready', reveal: doneAt !== undefined }
  }
  if (since === undefined || now < since + skeletonDelayMs) return { phase: 'waiting' }
  if (now >= since + loadingTimeoutMs) return { phase: 'timedOut' }
  return { phase: 'skeleton' }
}

/** When `loadingPhase` can next change, for a timer; undefined once it can't change without new data. */
export function nextChange(state: { since?: number; shownAt?: number }, loading: boolean, now: number): number | undefined {
  const marks = loading && state.since !== undefined ? [state.since + skeletonDelayMs, state.since + loadingTimeoutMs]
    : !loading && state.shownAt !== undefined ? [state.shownAt + skeletonMinimumMs] : []
  return marks.find(mark => mark > now)
}

/** Track the tile's loading phase across renders, waking at each boundary. */
export function useLoadingPhase(loading: boolean): LoadingPhase {
  const state = useRef<{ since?: number; shownAt?: number; doneAt?: number }>({})
  const [, wake] = useState(0)
  const now = Date.now()
  if (loading && state.current.since === undefined) state.current = { since: now }
  if (!loading && state.current.since !== undefined && state.current.doneAt === undefined) state.current.doneAt = now
  const phase = loadingPhase(state.current, loading, now)
  if (phase.phase === 'skeleton' && state.current.shownAt === undefined) state.current.shownAt = now
  const at = nextChange(state.current, loading, now)
  useEffect(() => {
    if (at === undefined) return
    const timer = setTimeout(() => wake(n => n + 1), Math.max(0, at - Date.now()))
    return () => clearTimeout(timer)
  }, [at])
  // Once the reveal has played, a later wait starts afresh.
  useEffect(() => {
    if (phase.phase === 'ready' && state.current.since !== undefined) state.current = {}
  }, [phase.phase])
  return phase
}

/** Whether the widget draws its own loading look by reading `$status.loading` somewhere; then the host doesn't redact. */
export function drawsOwnLoading(layout: WidgetManifest['layouts'][number] | undefined): boolean {
  return !!layout && /"\$status\.(?:inputs\.\w+\.)?loading"/.test(JSON.stringify(layout))
}

const hostScopes = new Set(['$settings', '$env', '$clock', '$sun', '$surface', '$background', '$status', '$control'])
/**
 * What the renderer redacts while it draws a skeleton: refs into these inputs, every data ref inside their lists
 * (`rows`), and, under a node shown because of a redacted value (`chosen`), its literal words too.
 */
export type Redaction = { inputs: ReadonlySet<string>; rows: boolean; chosen?: boolean }

/** True when an expression reads data the skeleton hides. Literals, settings and host scopes stay. */
export function redacts(redaction: Redaction | undefined, node: WidgetNode, expr: WidgetExpr | WidgetTextJoin | undefined): boolean {
  if (!redaction || node.redact === false || expr === undefined) return false
  // Joined text (HAK-312) is redacted when any of its parts is.
  if (typeof expr === 'object' && 'join' in expr) return expr.parts.some(part => redacts(redaction, node, part))
  if (typeof expr !== 'object') return !!redaction.chosen
  const root = expr.ref.split('.')[0]!
  return redaction.inputs.has(root) || (redaction.rows && root.startsWith('$') && !hostScopes.has(root))
}

/** True when a subtree (a scene, chart or list) reads one of the redacted inputs anywhere. */
export function readsInputs(redaction: Redaction | undefined, value: unknown): boolean {
  if (!redaction || (value as WidgetNode | undefined)?.redact === false) return false
  const json = JSON.stringify(value)
  return [...redaction.inputs].some(alias => json.includes(`"${alias}.`) || json.includes(`"${alias}"`))
}

/**
 * A node shown only when a redacted value equals or passes something (Climate's fan word, say) shows data even when
 * its words are literal, so they become bars too. Presence checks only decide whether a part exists, and stay.
 */
export function chosenBy(redaction: Redaction | undefined, when: WidgetPredicate[] | undefined): Redaction | undefined {
  if (!redaction || redaction.chosen || !when) return redaction
  const fields = when.flatMap(item => 'any' in item ? item.any : [item]).filter((item: WidgetFieldPredicate) => !('present' in item))
  const root = (ref: string) => ref.split('.')[0]!
  return fields.some(item => redaction.inputs.has(root(item.field.ref))) ? { ...redaction, chosen: true } : redaction
}

/**
 * A row of only words (text and values) where any of them reads redacted data is a line: in a skeleton it becomes
 * one bar, its literal separators included, rather than bars broken by "· now".
 */
export function isLine(children: WidgetNode[], redaction: Redaction | undefined): boolean {
  if (!redaction || !children.length || !children.every(child => child.type === 'text' || child.type === 'value')) return false
  return children.some(child => child.redact !== false && (chosenBy(redaction, child.when)?.chosen
    || redacts(redaction, child, child.type === 'text' ? child.text : child.value)))
}
