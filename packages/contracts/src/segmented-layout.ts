export const segmentedArrangements = ['row', 'stack', 'balanced'] as const
export type SegmentedArrangement = typeof segmentedArrangements[number]

export const segmentedShowModes = ['label', 'icon', 'both'] as const
export type SegmentedShowMode = typeof segmentedShowModes[number]

export function isSegmentedShowMode(value: unknown): value is SegmentedShowMode {
  return segmentedShowModes.some(mode => mode === value)
}

/** Segment counts in each row, in display order. Each row independently fills the tile width. */
export function segmentedRows(count: number, arrangement: SegmentedArrangement = 'row'): number[] {
  if (count === 0) return []
  if (arrangement === 'stack') return Array.from({ length: count }, () => 1)
  if (arrangement === 'balanced' && count > 3) return [Math.ceil(count / 2), Math.floor(count / 2)]
  return [count]
}
