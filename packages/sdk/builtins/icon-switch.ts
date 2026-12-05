import { bind, defineWidget, icon, setting, templates, text } from '../src/index.ts'
import { iconSetting } from './controls.ts'

// Icon switch (ADR-033): a switch shown as an icon chip on the surface, for things that don't suit a lit tile, such as
// a lock or a door. control.power.v1; the label defaults to the bound resource's name; the Owner picks the icon.
const layouts = templates.IconSwitch({ input: 'control', value: bind('control.isOn'), name: setting('label'), icon: iconSetting, nameLines: 2 })

export default defineWidget({
  key: 'haku.icon-switch', release: '1.1.0', title: 'Icon switch',
  inputs: { control: 'control.power.v1' },
  settings: { label: text('Name', 'Switch'), icon: icon('Icon', 'plug') },
  layouts,
  preview: { inputs: { control: { isOn: true } }, actions: { control: ['setPower'] } },
})
