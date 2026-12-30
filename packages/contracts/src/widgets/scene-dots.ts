// The pattern of a `dots` mark: rows of dots as short text, one character per place.
import { sceneDotLimits as limits } from './scene-expression.ts'

/** Dots next to each other in one row with the same letter. `fill` is the letter's place, from 0 for `a`. */
export type SceneDotRun = { fill: number; row: number; column: number; count: number }
export type SceneDotPattern = {
  rows: number
  columns: number
  runs: SceneDotRun[]
  /** The first thing wrong with it, with its position in the text. What follows is not read. */
  problem?: { at: number; found: string; expected: string }
}

/**
 * Reads a pattern. `a` to `i` is a dot in the first to ninth fill, `.` or a space is an empty place, and a line break
 * starts the next row. A number repeats what follows it: `12.3a` is twelve empty places and three dots.
 */
export function readSceneDots(pattern: string): SceneDotPattern {
  const runs: SceneDotRun[] = []
  let row = 0, column = 0, columns = 0, count = ''
  const stop = (at: number, expected: string): SceneDotPattern => ({ rows: row + 1, columns, runs, problem: { at, found: pattern.slice(at, at + 1), expected } })
  for (let at = 0; at < pattern.length; at++) {
    const mark = pattern[at]!
    if (mark >= '0' && mark <= '9') {
      count += mark
      if (Number(count) > limits.side) return stop(at, `at most ${limits.side} in a row`)
      continue
    }
    if (mark === '\n') {
      if (count) return stop(at, 'a dot or an empty place after a number')
      if (++row >= limits.side) return stop(at, `at most ${limits.side} rows`)
      column = 0
      continue
    }
    const fill = mark.charCodeAt(0) - 97
    const empty = mark === '.' || mark === ' '
    if (!empty && !(fill >= 0 && fill < limits.fills)) return stop(at, 'a to i, a dot, a space, a number or a line break')
    const length = count ? Number(count) : 1
    count = ''
    if (column + length > limits.side) return stop(at, `at most ${limits.side} in a row`)
    const last = runs.at(-1)
    if (!empty && length > 0) {
      if (last && last.row === row && last.fill === fill && last.column + last.count === column) last.count += length
      else runs.push({ fill, row, column, count: length })
    }
    column += length
    columns = Math.max(columns, column)
  }
  return count ? stop(pattern.length - 1, 'a dot or an empty place after a number') : { rows: row + 1, columns, runs }
}
