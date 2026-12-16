import {
  type V3Node, type V3SceneMark, add, clock, clockWeekDay, compare, frame, glide, group, mul, overlay, scene, sceneText, select, text,
  when,
} from '@haku/sdk/v3'

// Shared parts of the Clock and Date widgets (HAK-273, approved mock round 12).

/**
 * Palette: `sage` names the month on the date faces, `warm` is the sun, `ink` and `quiet` are the primary and secondary
 * text colours for scenes (a scene's own `primary` is the key colour), and `onKey` is text on a key-colour band.
 */
export const palette = {
  sage: { light: '#3f7a62', dark: '#619882', tinted: 'key' as const },
  warm: { light: '#c9771a', dark: '#f2b45a' },
  ink: { light: '#101214', dark: '#fafafc' },
  quiet: { light: '#44464e', dark: '#bac0c9' },
  groove: { light: '#d0d0cc', dark: '#38393d' },
  onKey: { light: '#fafafc', dark: '#0d1514' },
}

/** Tertiary text in a scene: the secondary colour at the strength the layout's tertiary level uses. */
export const TERTIARY = 0.58
/** Advance of one Google Sans Code character, in ems. */
export const MONO_ADVANCE = 0.6

/** The time's AM/PM, beside it at its top, on 12-hour households only. Takes no layout space. */
export const dayPeriod = (size: number, inset: number) => overlay(
  when(text(clock.dayPeriod, 'caption', { family: 'mono', weight: 600, size, transform: 'uppercase', tracking: 'wide' }),
    { field: clock.h12, equals: true }),
  'trailingTop', inset)

const days = [0, 1, 2, 3, 4, 5, 6] as const

/**
 * The week as a column beside the Stacked clock: seven weekday labels spread over `height`, today lit with its date in
 * the key colour. At midnight the date glides to the new day and the lit label crossfades, so the column is a scene.
 */
export function weekColumn(height: number, size: number, letters: 2 | 3, gap: number): V3Node {
  const label = size * MONO_ADVANCE * letters
  const width = Math.ceil(label + gap + size * MONO_ADVANCE * 2)
  const pitch = (height - size) / 6
  const y = (i: number) => Math.round((size / 2 + i * pitch) * 100) / 100
  const font = { family: 'mono', weight: 600, anchor: 'start', case: 'upper' } as const
  const name = (i: typeof days[number]) => letters === 2 ? clockWeekDay(i).weekdayMin : clockWeekDay(i).weekday
  const marks: V3SceneMark[] = [
    ...days.map(i => group([sceneText([0, y(i)], name(i), size, 'quiet', font)],
      { opacity: select(clockWeekDay(i).weekend, TERTIARY * 0.6, TERTIARY) })),
    ...days.map(i => glide(group([sceneText([0, y(i)], name(i), size, 'ink', font)],
      { opacity: select(clockWeekDay(i).today, 1, 0) }))),
    // The date sits on today's row, so at midnight it glides to the new day.
    glide(sceneText([label + gap, add(size / 2, mul(clock.weekdayIndex, pitch))], clock.day, size, 'accent', font)),
  ]
  return frameScene(scene([width, height], marks, { equivalent: clock.weekdayLong }), width, height)
}

/** A fixed scene drawn at one scene unit per layout unit. */
export const frameScene = (node: V3Node, width: number, height: number): V3Node =>
  ({ ...node, modifiers: [...(node.modifiers ?? []), frame({ width, height })] })

/** A scene mark shown only while `on` is true (a fade when wrapped in `glide`). */
export const showWhen = (on: Parameters<typeof select>[0], ...children: V3SceneMark[]) =>
  group(children, { opacity: select(on, 1, 0) })
export const isEqual = (a: Parameters<typeof compare>[1], b: Parameters<typeof compare>[2]) => compare('eq', a, b)
