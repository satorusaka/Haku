// The Display's cover layer (Widget Framework doc 29, HAK-262): one cover at a time above the pages, with the page to
// return to. This module is pure so precedence, supersede, waiting, expiry, dedupe and restore are table-tested; the
// React layer only renders `showing` and follows `navigate`.

/** Highest first: a critical cover, a cover, a rotate, the screen saver. */
export type CoverRank = 'critical' | 'cover' | 'rotate' | 'screenSaver'
const order: Record<CoverRank, number> = { critical: 3, cover: 2, rotate: 1, screenSaver: 0 }

/**
 * One signal for the layer. A cover or the screen saver shows a Full Page widget; a rotate moves the pages to `page`.
 * `dedupe` names the same occurrence across repeats, such as one player starting again. `expiresAt` (ms) ends it.
 */
export type CoverSignal = { id: string; rank: CoverRank; at: number; dedupe?: string; expiresAt?: number; page?: string }

export type CoverState = {
  showing?: CoverSignal
  /** Lower-ranked signals that arrived while something higher showed, best first. */
  waiting: CoverSignal[]
  /** Where the pages go back to when the layer empties. Rotate and deliberate navigation move it. */
  returnTo?: string
}

/** What the host should do after a change: what the layer shows now, and where the pages go. */
export type CoverEffect = { state: CoverState; changed: boolean; navigate?: string }
/** The active publication's pages and Home, for restore. */
export type Publication = { pages: readonly string[]; home: string }

export const emptyCovers: CoverState = { waiting: [] }

const rank = (signal: CoverSignal) => order[signal.rank]
const live = (signal: CoverSignal, now: number) => signal.expiresAt === undefined || signal.expiresAt > now
const better = (a: CoverSignal, b: CoverSignal) => rank(b) - rank(a) || b.at - a.at
const sameOccurrence = (a: CoverSignal, b: CoverSignal) => a.rank === b.rank && a.dedupe !== undefined && a.dedupe === b.dedupe

/** The destination to restore: the remembered page while it's still published, otherwise Home. */
export function restoreTarget(returnTo: string | undefined, publication: Publication) {
  return returnTo !== undefined && publication.pages.includes(returnTo) ? returnTo : publication.home
}

/** Empty the layer onto the best waiting signal, or restore the pages when nothing waits. */
function next(state: CoverState, now: number, publication: Publication): CoverEffect {
  const waiting = state.waiting.filter(signal => live(signal, now)).sort(better)
  const [first, ...rest] = waiting
  if (first) return { state: { ...state, showing: first, waiting: rest }, changed: true }
  return { state: { waiting: [] }, changed: true, navigate: restoreTarget(state.returnTo, publication) }
}

/**
 * A signal arrives while the pages show `page`. A repeat of the showing occurrence extends it; a newer signal of the
 * same or higher rank supersedes; a lower one waits (the screen saver never waits). Rotate is never drawn: it ends the
 * screen saver, moves the pages when nothing covers them, and otherwise only changes where a closing cover returns.
 */
export function raise(state: CoverState, signal: CoverSignal, page: string, now: number): CoverEffect {
  const current = state.showing && live(state.showing, now) ? state.showing : undefined
  const waiting = state.waiting.filter(item => live(item, now))
  if (current && sameOccurrence(current, signal)) {
    // A repeat poll of the showing occurrence changes nothing unless its times moved; keep the same state then.
    if (current === state.showing && waiting.length === state.waiting.length && current.expiresAt === signal.expiresAt && current.at === signal.at)
      return { state, changed: false }
    return { state: { ...state, showing: { ...current, expiresAt: signal.expiresAt, at: signal.at }, waiting }, changed: false }
  }
  if (signal.rank === 'rotate') {
    if (!current || current.rank === 'screenSaver') return { state: { waiting }, changed: !!current, navigate: signal.page }
    return { state: { ...state, waiting, returnTo: signal.page ?? state.returnTo }, changed: false }
  }
  if (!current) return { state: { showing: signal, waiting, returnTo: page }, changed: true }
  if (rank(signal) >= rank(current)) {
    // A cover under a critical one waits for it; an older signal of the same rank and the screen saver are dropped.
    const keep = rank(signal) > rank(current) && current.rank !== 'screenSaver' ? [current] : []
    const rest = waiting.filter(item => !sameOccurrence(item, signal))
    return { state: { ...state, showing: signal, waiting: [...keep, ...rest].sort(better) }, changed: true }
  }
  if (signal.rank === 'screenSaver') return { state: { ...state, waiting }, changed: false }
  const rest = waiting.filter(item => !sameOccurrence(item, signal))
  return { state: { ...state, waiting: [...rest, signal].sort(better) }, changed: false }
}

/** Close the showing signal (dismissed, ended or woken). Anything else waiting shows next. */
export function close(state: CoverState, id: string, now: number, publication: Publication): CoverEffect {
  if (state.showing?.id !== id) return { state: { ...state, waiting: state.waiting.filter(item => item.id !== id) }, changed: false }
  return next({ ...state, showing: undefined }, now, publication)
}

/** Expire signals whose time is up; an expired showing cover closes as if dismissed. */
export function tick(state: CoverState, now: number, publication: Publication): CoverEffect {
  if (state.showing && !live(state.showing, now)) return next({ ...state, showing: undefined }, now, publication)
  const waiting = state.waiting.filter(item => live(item, now))
  return { state: waiting.length === state.waiting.length ? state : { ...state, waiting }, changed: false }
}

/**
 * The first touch on the screen saver only wakes the display: the layer closes and the touch goes no further.
 * Returns whether the touch was used up.
 */
export function wake(state: CoverState, now: number, publication: Publication): CoverEffect & { consumed: boolean } {
  if (state.showing?.rank !== 'screenSaver') return { state, changed: false, consumed: false }
  return { ...close(state, state.showing.id, now, publication), consumed: true }
}

/** Someone chose a page on purpose while the layer was busy: that choice wins over the remembered page. */
export function navigated(state: CoverState, page: string): CoverState {
  return state.showing ? { ...state, returnTo: page } : state
}

/**
 * A new publication arrived. A showing screen saver or cover keeps showing; the host swaps in the published screen
 * saver's new revision. If the screen saver was removed, it closes. The return page is checked again on restore.
 */
export function republished(state: CoverState, screenSaver: boolean, now: number, publication: Publication): CoverEffect {
  if (state.showing?.rank === 'screenSaver' && !screenSaver) return close(state, state.showing.id, now, publication)
  return { state, changed: false }
}

/**
 * Smart rotate (ADR-026) as a cover-layer signal (HAK-264): media starting or a calendar event beginning moves the pages
 * like any rotate, so a cover or an alarm outranks it, it ends the screen saver, and repeats of the same navigation only
 * extend it.
 */
export function smartRotateSignal(navigation: { navigationId: string; pageId: string; expiresAt: string; signal?: string }, now: number): CoverSignal {
  return { id: navigation.navigationId, rank: 'rotate', at: now, dedupe: `smart:${navigation.signal ?? 'rotate'}`, expiresAt: Date.parse(navigation.expiresAt), page: navigation.pageId }
}

/** An event the display reacts to, as a signal: a critical kind outranks every cover; a rotate moves to a page that shows its resource. */
export function eventSignal(event: { id: string; at: string; dedupe: string; reaction: 'cover' | 'rotate'; urgency: 'normal' | 'critical'; expiresAt?: number; page?: string }): CoverSignal {
  const rank: CoverRank = event.reaction === 'rotate' ? 'rotate' : event.urgency === 'critical' ? 'critical' : 'cover'
  return { id: event.id, rank, at: Date.parse(event.at), dedupe: event.dedupe, expiresAt: event.expiresAt, ...(rank === 'rotate' ? { page: event.page } : {}) }
}
