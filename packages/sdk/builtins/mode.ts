import { bind, Button, defineWidget, eq, fallback, fromInput, HStack, includes, item, list, not, Repeat, setting, text } from '../src/index.ts'

// Mode (ADR-033): one option from a list, as control.mode.v1: a select, a fan preset. A 4×1 tile of up to five options
// side by side, the current one lit; each is a target. The Owner picks and orders the options; left alone, the tile
// follows the device's own list, and an option the device no longer reports is skipped. A list longer than five shows
// its first five until the More drawer lands (HAK-143).
const current = eq(bind('control.mode'), item())
const chip = (lit: boolean) => Button('control', 'setMode', {
  args: { mode: item() }, label: item(), when: lit ? current : not(current), ...(lit ? { accent: true } : {}),
})

export default defineWidget({
  key: 'haku.mode', release: '1.1.0', title: 'Mode',
  inputs: { control: 'control.mode.v1' },
  settings: {
    label: text('Name', 'Mode'),
    options: list('Options', fromInput('control', 'modes'), { max: 5, default: null }),
  },
  layouts: {
    '4x1': Repeat(fallback(setting('options'), bind('control.modes')), 5, HStack([chip(true), chip(false)], { gap: 0 }),
      { axis: 'horizontal', gap: 0, where: includes(bind('control.modes'), item()) }),
  },
  preview: { inputs: { control: { mode: 'Auto', modes: ['Auto', 'Low', 'Medium', 'High'] } }, actions: { control: ['setMode'] } },
})
