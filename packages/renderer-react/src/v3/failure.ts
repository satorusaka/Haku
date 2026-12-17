// A command the device didn't carry out (doc 27), as v2 showed it: the host's own words ("No reply", "Failed") and a
// tone, in the tile's state line in place of the state until the tile asks for something again.

export type V3StatusTone = 'warning' | 'danger' | 'neutral'
export type V3CommandFailure = { message: string; tone: V3StatusTone }

const tones: readonly string[] = ['warning', 'danger', 'neutral']
/** Long enough for the host's words, short enough for a state line. */
const longest = 32

/**
 * What a rejected `onIntent` says. A host speaks by rejecting with an Error that carries a `tone` (`warning`, `danger`
 * or `neutral`) and its words as the message; any other rejection reads as "Failed", so a stray error's text never
 * reaches the tile.
 */
export function commandFailure(error: unknown): V3CommandFailure {
  const tone = error instanceof Error ? (error as { tone?: unknown }).tone : undefined
  const message = error instanceof Error ? error.message.trim() : ''
  return typeof tone === 'string' && tones.includes(tone) && message
    ? { message: message.length > longest ? message.slice(0, longest - 1) + '…' : message, tone: tone as V3StatusTone }
    : { message: 'Failed', tone: 'danger' }
}
