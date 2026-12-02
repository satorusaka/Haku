import { and, bind, Button, defineWidget, eq, HStack, not, text } from '../src/index.ts'

// Mode (ADR-033): one option from a list, as control.mode.v1: a select, a fan preset. A 4×1 tile of up to five
// options side by side, the current one lit; each is a target. A list longer than five shows its first five until the
// More drawer lands (HAK-143).
const slots = [0, 1, 2, 3, 4]
const option = (index: number) => bind(`control.modes.${index}`)
const current = (index: number) => eq(bind('control.mode'), option(index))

export default defineWidget({
  key: 'haku.mode', release: '1.0.1', title: 'Mode',
  inputs: { control: 'control.mode.v1' },
  settings: { label: text('Name', 'Mode') },
  layouts: {
    '4x1': HStack(slots.flatMap(index => [
      Button('control', 'setMode', { args: { mode: option(index) }, label: option(index), accent: true, when: and(option(index), current(index)) }),
      Button('control', 'setMode', { args: { mode: option(index) }, label: option(index), when: and(option(index), not(current(index))) }),
    ]), { gap: 0, align: 'stretch' }),
  },
  preview: { inputs: { control: { mode: 'Auto', modes: ['Auto', 'Low', 'Medium', 'High'] } }, actions: { control: ['setMode'] } },
})
