import { bind, defineWidget, icon, setting, templates, text } from '../src/index.ts'
import { iconSetting } from './controls.ts'

// Slider (ADR-033): a 0-100 level, as control.level.v1: a dimmable light, a fan's speed, a blind's position. The whole
// tile is the track with an edge-lit level; a tap toggles power where the device switches. Dragging to 0 turns it off.
// Placed Light widgets become Sliders (dimmable) or Switches.
const options = {
  input: 'control', action: 'setLevel', value: bind('control.level'), range: { min: 0, max: 100 }, name: setting('label'),
  icon: iconSetting, tap: { action: 'setPower', value: bind('control.isOn') },
}
const layouts = templates.Slider({ ...options, nameLines: 2 })
const singleLine = templates.Slider(options)['2x2']
const wide = singleLine.type === 'slider' ? { ...singleLine, axis: 'horizontal' as const } : singleLine

export default defineWidget({
  key: 'haku.slider', release: '1.1.0', title: 'Slider',
  inputs: { control: 'control.level.v1' },
  settings: { label: text('Name', 'Slider'), icon: icon('Icon', 'bulb') },
  layouts: { '1x2': layouts['1x2'], '2x1': layouts['2x1'], '2x2': layouts['2x2'], '4x1': layouts['4x1'], '4x2': wide },
  preview: { inputs: { control: { level: 64, isOn: true } }, actions: { control: ['setLevel', 'setPower'] } },
})
