// The pieces the three Full Page weather widgets share (HAK-460): Weather 1, Weather 2 and Weather 3 replace the Weather station.
// Each reads one weather.forecast.v1 input. Their page layouts are drawn once at the compact size and stepped up by size
// class (doc 32), as the Clock and Date pages are: `k` scales every size, inset and gap.
import { icon, input, level, stack, text, textSetting, value, weatherCondition, when } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetRef } from 'haku-sdk/widgets'
import { pageLayouts } from './clock-date.ts'

export const weather = input('weather', 'weather.forecast.v1')
export const field = (name: string) => weather.field(name as Parameters<typeof weather.field>[0])
export const hourly = field('hourly'), daily = field('daily')
export const settings = (name: string) => ({ label: textSetting('Name', name) })
export { pageLayouts }

export type Typography = NonNullable<Parameters<typeof text>[2]>
type Stack = Parameters<typeof stack>[0]

/** What each condition is called. */
const conditionWords = [
  ['sunny', 'Sunny'], ['clear-night', 'Clear'], ['partly-cloudy', 'Partly cloudy'], ['cloudy', 'Cloudy'], ['fog', 'Fog'],
  ['rainy', 'Rain'], ['pouring', 'Heavy rain'], ['lightning', 'Lightning'], ['lightning-rainy', 'Thunderstorms'],
  ['snowy', 'Snow'], ['snowy-rainy', 'Sleet'], ['hail', 'Hail'], ['windy', 'Windy'], ['exceptional', 'Severe weather'],
] as const
/** The condition in words, one node per condition and only the current one shown. */
export const conditionText = (typography: Typography, tone?: 'secondary') => conditionWords.map(([id, words]) => {
  const node = when(text(words, 'title', typography), { field: field('condition'), equals: id })
  return tone ? level(node, tone) : node
})

export const row = (options: Omit<Stack, 'axis'>, ...children: WidgetNode[]) => stack({ axis: 'horizontal', ...options }, ...children)
export const column = (options: Omit<Stack, 'axis'>, ...children: WidgetNode[]) => stack({ axis: 'vertical', ...options }, ...children)
/** Who the forecast must be credited to, when its licence asks for it. */
export const credit = (typography: Typography, tone: 'secondary' | 'tertiary' = 'tertiary') =>
  when(level(text(field('credit'), 'caption', { lines: 1, ...typography }), tone), { field: field('credit'), present: true })
/** A filled condition glyph; icons stop at 96. */
export const glyph = (condition: WidgetRef, size: number) => icon(weatherCondition(condition), undefined, Math.min(96, Math.round(size)), true)
/** Whole degrees, a dash while unknown. */
export const degrees = (ref: WidgetRef, typography: Typography, tone?: 'secondary' | 'tertiary') =>
  value(ref, { unit: '°', digits: 0, fallback: '—', typography, ...(tone ? { level: tone } : {}) })
/** Sizes scaled by `k`, rounded to whole units. */
export const scaler = (k: number) => (n: number) => Math.round(n * k)
