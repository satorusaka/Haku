// A command the device didn't carry out (doc 27), as v2 showed it: the host's own words ("No reply", "Failed") and a
// tone, in the tile's state line in place of the state until the tile asks for something again.

export type WidgetStatusTone = 'warning' | 'danger' | 'neutral'
export type WidgetCommandFailure = { message: string; tone: WidgetStatusTone }

const tones: readonly string[] = ['warning', 'danger', 'neutral']
/** Long enough for the host's words, short enough for a state line. */
const longest = 32

/**
 * What a rejected `onIntent` says. A host speaks by rejecting with an Error that carries a `tone` (`warning`, `danger`
 * or `neutral`) and its words as the message; any other rejection reads as "Failed", so a stray error's text never
 * reaches the tile.
 */
export function commandFailure(error: unknown): WidgetCommandFailure {
  const tone = error instanceof Error ? (error as { tone?: unknown }).tone : undefined
  const message = error instanceof Error ? error.message.trim() : ''
  return typeof tone === 'string' && tones.includes(tone) && message
    ? { message: message.length > longest ? message.slice(0, longest - 1) + '…' : message, tone: tone as WidgetStatusTone }
    : { message: 'Failed', tone: 'danger' }
}
