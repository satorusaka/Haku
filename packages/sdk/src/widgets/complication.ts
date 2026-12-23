// Complications (doc 29): a shape and its content instead of layouts. The host resolves the content with the
// complication's own grants and hands a face plain text, so a face never sees these inputs.
import type {
  WidgetAction, ComplicationContent, ComplicationManifest, ComplicationText, WidgetRef, WidgetScalar, WidgetTextPart,
} from '@haku/contracts/widgets'
import { widgetSunFields, type WidgetSunFieldName } from '@haku/contracts/widgets'
import { record } from './sources.ts'

const reference = (ref: string): WidgetRef => record({ ref })

/**
 * Sunrise and sunset from the household location (host scope, no grant; see `widgetSunFields`). `nextRising` and
 * `nextSetting` are instants: format them with `fmt.time()`, and complications read only those two. Widgets also get
 * today's `rising` and `setting`, `riseHour` and `setHour` (local hours for a dial), `daylight`, `minutesToNext` and
 * `untilNext` ("8 h 16 m"). Everything is absent on days the sun doesn't rise or set, so give it a fallback.
 */
export const sun: Readonly<Record<WidgetSunFieldName, WidgetRef>> = Object.freeze(Object.fromEntries(
  Object.keys(widgetSunFields).map(name => [name, reference('$sun.' + name)])) as Record<WidgetSunFieldName, WidgetRef>)

/** Host formatting for complication text, using the household's locale and 12/24-hour choice. */
export const fmt = Object.freeze({
  /** "19:32" or "7:32 pm". */
  time: (value: WidgetRef): WidgetTextPart => record({ format: 'time' as const, value }),
  /** Short weekday, such as "Tue". */
  weekday: (value: WidgetRef): WidgetTextPart => record({ format: 'weekday' as const, value }),
  /** Day of the month, such as "15". */
  day: (value: WidgetRef): WidgetTextPart => record({ format: 'day' as const, value }),
  /** Short month, such as "Dec". */
  month: (value: WidgetRef): WidgetTextPart => record({ format: 'month' as const, value }),
  /** A number with a fixed number of decimals (0–2). */
  number: (value: WidgetRef, digits: 0 | 1 | 2 = 0): WidgetTextPart => record({ format: 'number' as const, value, ...(digits ? { digits } : {}) }),
})

/** Join literal text, bindings and formatted parts into one complication text. */
export const concat = (...parts: WidgetTextPart[]): ComplicationText => parts

type Text = WidgetTextPart | ComplicationText
const asText = (value: Text): ComplicationText => Array.isArray(value) ? value : [value]

export type ComplicationDefinition = {
  key: string
  release: string
  title: string
  /** `inline` (icon and text, up to 24 characters) or `text` (up to 16 characters and an optional label). */
  shape: 'inline' | 'text'
  inputs?: readonly { alias: string; capability: string; optional?: boolean }[]
  settings?: ComplicationManifest['settings']
  content: {
    icon?: ComplicationContent['icon']
    text: Text
    label?: Text
    /** Plain form for screen readers. */
    spoken: Text
    /** Up to 10 characters, literals and the clock only: shown in small slots and while unavailable. */
    short: Text
  }
  /** A trusted command of one of the inputs, run when someone taps the slot. */
  tap?: { action: WidgetAction; args?: Record<string, WidgetScalar> }
}

/** Declare a complication. Like `widget()`, this only builds data; the CLI validates it. */
export function defineComplication(definition: ComplicationDefinition): ComplicationManifest {
  const { key, release, title, shape, inputs = [], settings = {}, content, tap } = definition
  const declarations = Object.fromEntries(inputs.map(({ alias, capability, optional }) =>
    [alias, { capability, ...(optional ? { optional } : {}) }]))
  if (Object.keys(declarations).length !== inputs.length) throw new Error('Duplicate input alias')
  return record({
    formatVersion: 1 as const, kind: 'complication' as const, key, release, title, inputs: declarations, settings, shape,
    content: {
      ...(content.icon ? { icon: content.icon } : {}),
      text: asText(content.text), ...(content.label ? { label: asText(content.label) } : {}),
      spoken: asText(content.spoken), short: asText(content.short),
    },
    ...(tap ? { tap } : {}),
  })
}
