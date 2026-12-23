import { calendarColors } from '@haku/contracts/widgets'
import type { WidgetEnvironment } from './model.ts'

// The categorical slots remain stable even when a report reorders its items. A calendar colour (HAK-371) names its
// slot, so `tone(item.color)` paints a calendar the same in every widget; Studio's calendar swatches use the same paints.
export const toneLight = ['#865500','#005e94','#a22426','#286b0e','#65469a','#12636b','#914270','#555b62']
export const toneDark = ['#ffbd4a','#5ebcfd','#ff716f','#83d86a','#cda9fa','#73d9dc','#ffa7d4','#bec4cc']

/** `keep`: the widget declared this paint keeps its colour in tinted appearance, as calendar events do (HAK-439). */
export function itemTone(index:unknown, env:WidgetEnvironment, keep = false):string {
  // A loading skeleton keeps every tone neutral (doc 30).
  if (env.skeleton) return 'var(--hw-skeleton)'
  if (env.tinted && !keep) return env.keyColor
  const palette = env.theme === 'light' ? toneLight : toneDark
  const slot = typeof index === 'string' ? calendarColors.indexOf(index as typeof calendarColors[number]) : index
  return typeof slot === 'number' && Number.isInteger(slot) && palette[slot]
    ? palette[slot]
    : 'var(--hw-color)'
}
