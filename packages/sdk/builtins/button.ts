import { defineWidget, icon, setting, templates, text } from '../src/index.ts'
import { iconSetting } from './controls.ts'

// Button (ADR-033): something to press or run, as control.press.v1: a scene, a script, a doorbell chime. The label
// defaults to the resource's name; the Owner picks the icon.
const layouts = templates.Button({ input: 'control', action: 'press', name: setting('label'), icon: iconSetting, nameLines: 2 })

export default defineWidget({
  key: 'haku.button', release: '1.2.0', title: 'Button',
  inputs: { control: 'control.press.v1' },
  settings: { label: text('Name', 'Button'), icon: icon('Icon', 'play_arrow') },
  layouts,
  preview: { inputs: { control: {} }, actions: { control: ['press'] } },
})
