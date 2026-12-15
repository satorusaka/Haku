import { bind, defineWidget, groupOf, icon, setting, templates, text } from '../src/index.ts'
import { iconSetting } from './controls.ts'

// Switch (ADR-033): anything that switches on and off, as control.power.v1. A circle at 1×1, a lit pill at 2×1 and a
// lit tile at 2×2; a tap toggles. The label defaults to the bound resource's name; the Owner picks the icon.
// Bound to a group (ADR-033 amendment, groups) a tap switches the whole group, a partly-on group is half lit with
// "2 of 4 on", and a long-press opens a drawer listing each member as a switch. Other switches have no drawer.
const group = groupOf('control')
const layouts = templates.Switch({ input: 'control', value: bind('control.isOn'), name: setting('label'), icon: iconSetting, nameLines: 2, group })

export default defineWidget({
  key: 'haku.switch', release: '1.3.0', title: 'Switch',
  inputs: { control: 'control.power.v1' },
  settings: { label: text('Name', 'Switch'), icon: icon('Icon', 'power_settings_new') },
  drawer: { sections: [group.section] },
  layouts,
  preview: { inputs: { control: { isOn: true } }, actions: { control: ['setPower'] } },
})
