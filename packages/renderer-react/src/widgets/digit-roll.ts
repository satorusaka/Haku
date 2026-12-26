// How a number's characters roll through its changes (HAK-702), apart from React so it can be tested.
import { slideFrames } from './page-model.ts'

/** How far a character travels as it rolls in or out, in its own heights. */
export const rollTravel = 0.6

/**
 * One character's place in a number. The characters it has shown lie on a strip, each at a whole position: higher when
 * the number rose to it, lower when it fell. It rests at `to`, and mid-roll is part of the way there from `at`.
 */
export type RollColumn = { strip: ReadonlyMap<number, string>; at: number; to: number }

/** What a column the number has just gained showed before. */
const none = ''

/** Columns are counted from the right, so units and decimals stay aligned when the number gains or loses a digit. */
export const restColumns = (text: string): RollColumn[] => [...text].reverse().map(char => ({ strip: new Map([[0, char]]), at: 0, to: 0 }))

/** Where a column is once `progress` of its roll has played. */
export const columnAt = ({ at, to }: RollColumn, progress: number) => at + (to - at) * progress

/**
 * The columns after the number changes to `text`, `progress` of the way through their last roll. A moving column carries
 * on from where it is, past the characters between, and turns round when the number does.
 */
export function rollTo(columns: readonly RollColumn[], text: string, rising: boolean, progress: number): RollColumn[] {
  return [...text].reverse().map((char, index) => {
    const column = columns[index] ?? { strip: new Map([[0, none]]), at: 0, to: 0 }
    const at = columnAt(column, progress), strip = new Map(column.strip)
    let to = column.to
    if (strip.get(to) !== char) {
      to += rising ? 1 : -1
      // The place it would roll to is still in sight with another character on it: go past the end of the strip instead.
      if (strip.get(to) !== char && Math.abs(to - at) < 1) to = rising ? Math.max(...strip.keys()) + 1 : Math.min(...strip.keys()) - 1
      strip.set(to, char)
    }
    // Only what the roll passes stays.
    for (const place of strip.keys()) if (place <= Math.min(at, to) - 1 || place >= Math.max(at, to) + 1) strip.delete(place)
    return { strip, at, to }
  })
}

/** Whether a column still has somewhere to go. */
export const rolling = ({ at, to }: RollColumn) => at !== to

/** The keyframes of the character at `place`; `moves` false keeps the fade and drops the movement. */
export const rollFrames = ({ at, to }: RollColumn, place: number, moves: boolean) =>
  slideFrames(place, at, to).map(({ offset, shift, opacity }) => ({ offset, opacity, ...(moves ? { transform: `translateY(${shift * rollTravel * 100}%)` } : {}) }))
