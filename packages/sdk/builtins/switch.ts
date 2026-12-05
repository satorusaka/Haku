import { bind, defineWidget, icon, setting, templates, text } from '../src/index.ts'
import { iconSetting } from './controls.ts'

// Switch (ADR-033): anything that switches on and off, as control.power.v1. A circle at 1×1, a lit pill at 2×1 and a
// lit tile at 2×2; a tap toggles. The label defaults to the bound resource's name; the Owner picks the icon.
const layouts = templates.Switch({ input: 'control', value: bind('control.isOn'), name: setting('label'), icon: iconSetting, nameLines: 2 })

export default defineWidget({
  key: 'haku.switch', release: '1.1.0', title: 'Switch',
  inputs: { control: 'control.power.v1' },
  settings: { label: text('Name', 'Switch'), icon: icon('Icon', 'power') },
  layouts,
  preview: { inputs: { control: { isOn: true } }, actions: { control: ['setPower'] } },
})
