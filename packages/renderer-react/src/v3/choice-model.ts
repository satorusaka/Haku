// A choice's options (HAK-294), shared by the tile's segmented control and the drawer's choice rows. Pure, so the
// rules can be tested without a browser.
import type { V3ChoiceOptions } from '@haku/contracts/v3'
import { namedIcons } from '../v2/icons.ts'
import { read, type Scope } from './model.ts'

export type ChoiceOption = { value: string; label: string; icon?: string }

/** An option without a label of its own reads as the device gives it, capitalised and with spaces for underscores. */
export function optionLabel(value: string) {
  const spaced = value.replaceAll('_', ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/** A map the device reports, keyed by option: text values only, and for icons Haku icon names only (ADR-036). */
function reportedMap(ref: V3ChoiceOptions['options'] | undefined, scope: Scope, icons: boolean) {
  const value = ref === undefined ? undefined : read(ref, scope)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return new Map<string, string>()
  return new Map(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string' &&
    (icons ? Object.hasOwn(namedIcons, entry[1]) : entry[1].trim() !== '')))
}

/**
 * The options in list order, each once, up to `limit`. A label is the device's, else the author's, else the option
 * itself; an icon the device's, else the author's.
 */
export function choiceOptions(choice: V3ChoiceOptions, scope: Scope, limit = 64): ChoiceOption[] {
  const list = read(choice.options, scope)
  if (!Array.isArray(list)) return []
  const labels = reportedMap(choice.reported?.labels, scope, false)
  const icons = reportedMap(choice.reported?.icons, scope, true)
  const seen = new Set<string>()
  const options: ChoiceOption[] = []
  for (const value of list.slice(0, 64)) {
    if (options.length >= limit) break
    if (typeof value !== 'string' || seen.has(value)) continue
    seen.add(value)
    const label = labels.get(value) ?? (choice.labels && Object.hasOwn(choice.labels, value) ? choice.labels[value]! : optionLabel(value))
    const icon = icons.get(value) ?? (choice.icons && Object.hasOwn(choice.icons, value) ? choice.icons[value] : undefined)
    options.push({ value, label, ...(icon ? { icon } : {}) })
  }
  return options
}

/** Segment counts in each row, in display order, as v2 arranged them: one row, one per row, or two balanced rows past 3. */
export function choiceRows(count: number, arrangement: 'row' | 'stack' | 'balanced' = 'row'): number[] {
  if (count === 0) return []
  if (arrangement === 'stack') return Array.from({ length: count }, () => 1)
  if (arrangement === 'balanced' && count > 3) return [Math.ceil(count / 2), Math.floor(count / 2)]
  return [count]
}

/** Arrow keys move along a row, and between rows to the segment above or below; Home and End go to the ends. */
export function focusIndex(key: string, index: number, row: number, start: number, rows: readonly number[], total: number) {
  const count = rows[row]!
  switch (key) {
    case 'Home': return 0
    case 'End': return total - 1
    case 'ArrowLeft': return Math.max(start, index - 1)
    case 'ArrowRight': return Math.min(start + count - 1, index + 1)
    case 'ArrowUp':
    case 'ArrowDown': {
      const direction = key === 'ArrowUp' ? -1 : 1
      if (rows.length === 1) return Math.min(total - 1, Math.max(0, index + direction))
      const nextCount = rows[row + direction]
      if (nextCount === undefined) return index
      const nextStart = direction < 0 ? start - nextCount : start + count
      return nextStart + Math.floor((index - start + 0.5) * nextCount / count)
    }
  }
}
