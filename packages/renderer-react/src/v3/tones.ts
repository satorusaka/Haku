import type { V3Environment } from './model.ts'

// The categorical slots remain stable even when a report reorders its items.
const light = ['#865500','#005e94','#a22426','#286b0e','#65469a','#12636b','#914270','#555b62']
const dark = ['#ffbd4a','#5ebcfd','#ff716f','#83d86a','#cda9fa','#73d9dc','#ffa7d4','#bec4cc']

export function itemTone(index:unknown, env:V3Environment):string {
  // A loading skeleton keeps every tone neutral (doc 30).
  if (env.skeleton) return 'var(--hv3-skeleton)'
  if (env.tinted) return env.keyColor
  const palette = env.theme === 'light' ? light : dark
  return typeof index === 'number' && Number.isInteger(index) && palette[index]
    ? palette[index]
    : 'var(--hv3-color)'
}
