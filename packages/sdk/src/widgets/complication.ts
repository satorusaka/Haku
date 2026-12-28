// Complications: a shape and its content instead of layouts. The host resolves the content with the
// complication's own grants and hands a face plain text, so a face never sees these inputs.
import type {
  WidgetAction, ComplicationIcon, ComplicationManifest, ComplicationPick, ComplicationText, WidgetMultipleInput, WidgetPredicate, WidgetRef, WidgetScalar, WidgetTextPart,
} from '@haku/contracts/widgets'
import { widgetSunFields, type WidgetSunFieldName } from '@haku/contracts/widgets'
import { record } from './sources.ts'

const reference = (ref: string): WidgetRef => record({ ref })

/** Sunrise and sunset at the household's location. Missing on days without one, so give a fallback. */
export const sun: Readonly<Record<WidgetSunFieldName, WidgetRef>> = Object.freeze(Object.fromEntries(
  Object.keys(widgetSunFields).map(name => [name, reference('$sun.' + name)])) as Record<WidgetSunFieldName, WidgetRef>)

type Zoned = { zone?: string | WidgetRef }
type Text = WidgetTextPart | ComplicationText
const asText = (value: Text): ComplicationText => Array.isArray(value) ? value : [value]
const at = (format: 'time' | 'weekday' | 'day' | 'month', value: WidgetRef, { zone }: Zoned): WidgetTextPart =>
  record({ format, value, ...(zone !== undefined ? { zone } : {}) })

/**
 * Formats a value in a complication's text, in the household's language and clock. `zone` gives the time elsewhere, such
 * as `fmt.time(clock.now, { zone: 'Asia/Tokyo' })`.
 */
export const fmt = Object.freeze({
  /** "19:32" or "7:32 pm". */
  time: (value: WidgetRef, options: Zoned = {}): WidgetTextPart => at('time', value, options),
  /** Short weekday, such as "Tue". */
  weekday: (value: WidgetRef, options: Zoned = {}): WidgetTextPart => at('weekday', value, options),
  /** Day of the month, such as "15". */
  day: (value: WidgetRef, options: Zoned = {}): WidgetTextPart => at('day', value, options),
  /** Short month, such as "Dec". */
  month: (value: WidgetRef, options: Zoned = {}): WidgetTextPart => at('month', value, options),
  /** A number with this many decimals (0–2), or as many as a field such as `sensor.field('digits')` says. */
  number: (value: WidgetRef, digits: 0 | 1 | 2 | WidgetRef = 0): WidgetTextPart => record({ format: 'number' as const, value, ...(digits ? { digits } : {}) }),
  /** The time left until an instant, such as "1 hr 5 mins", or only "1 hr" with `largest`. `zero` is for the last minute, such as "now". */
  until: (value: WidgetRef, options: { style?: 'words' | 'largest'; zero?: string } = {}): WidgetTextPart => record({ format: 'until' as const, value, ...options }),
  /** The name of the option a choice setting has. */
  option: (value: WidgetRef): WidgetTextPart => record({ format: 'option' as const, value }),
  /** `then` while every condition holds, else `otherwise`, or nothing. */
  when: (conditions: readonly WidgetPredicate[], then: Text, otherwise?: Text): WidgetTextPart =>
    record({ when: [...conditions], then: asText(then), ...(otherwise !== undefined ? { else: asText(otherwise) } : {}) }),
})

/** An icon that depends on data: `then` while every condition holds, else `otherwise`, or none. */
export const iconWhen = (conditions: readonly WidgetPredicate[], then: ComplicationIcon, otherwise?: ComplicationIcon): ComplicationIcon =>
  record({ when: [...conditions], then, ...(otherwise !== undefined ? { else: otherwise } : {}) })

/**
 * The first item of a list that meets every condition, such as the next event. Name it in the complication's `picks`,
 * then read its fields with `item`, and how many items meet them with `count`.
 */
export function pick<const Name extends string>(name: Name, from: WidgetRef, where?: (item: Readonly<Record<string, WidgetRef>>) => readonly WidgetPredicate[]) {
  const fields = (scope: string) => new Proxy<Readonly<Record<string, WidgetRef>>>({}, { get: (_, key) => reference(`${scope}.${String(key)}`) })
  const conditions = where?.(fields('$item'))
  return { name, from, ...(conditions?.length ? { where: [...conditions] } : {}), item: fields(`$pick.${name}.item`), count: reference(`$pick.${name}.count`) }
}

/** Joins text, references and formatted values in a complication. */
export const concat = (...parts: WidgetTextPart[]): ComplicationText => parts

export type ComplicationDefinition = {
  key: string
  release: string
  title: string
  /** `inline` (icon and text, up to 24 characters) or `text` (up to 16 characters and an optional label). */
  shape: 'inline' | 'text'
  inputs?: readonly { alias: string; capability: string; optional?: boolean; multiple?: WidgetMultipleInput }[]
  settings?: ComplicationManifest['settings']
  /** Items found in lists, each made with `pick`. */
  picks?: readonly ({ name: string } & ComplicationPick)[]
  content: {
    icon?: ComplicationIcon
    text: Text
    label?: Text
    /** Plain form for screen readers. */
    spoken: Text
    /** Up to 10 characters, literals, settings and the clock only: shown in small slots and while unavailable. */
    short: Text
  }
  /** A trusted command of one of the inputs, run when someone taps the slot. */
  tap?: { action: WidgetAction; args?: Record<string, WidgetScalar> }
  /** Made-up reports and settings that Studio shows it with. */
  preview?: ComplicationManifest['preview']
}

/** A small reading that a page shows in a slot. */
export function defineComplication(definition: ComplicationDefinition): ComplicationManifest {
  const { key, release, title, shape, inputs = [], settings = {}, picks = [], content, tap, preview } = definition
  const declarations = Object.fromEntries(inputs.map(({ alias, capability, optional, multiple }) =>
    [alias, { capability, ...(optional ? { optional } : {}), ...(multiple ? { multiple } : {}) }]))
  if (Object.keys(declarations).length !== inputs.length) throw new Error('Duplicate input alias')
  const found = Object.fromEntries(picks.map(({ name, from, where }) => [name, { from, ...(where ? { where } : {}) }]))
  if (Object.keys(found).length !== picks.length) throw new Error('Duplicate pick name')
  return record({
    formatVersion: 1 as const, kind: 'complication' as const, key, release, title, inputs: declarations, settings, shape,
    ...(picks.length ? { picks: found } : {}),
    content: {
      ...(content.icon ? { icon: content.icon } : {}),
      text: asText(content.text), ...(content.label ? { label: asText(content.label) } : {}),
      spoken: asText(content.spoken), short: asText(content.short),
    },
    ...(tap ? { tap } : {}), ...(preview ? { preview } : {}),
  })
}
