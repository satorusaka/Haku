import { Fragment, useState, type CSSProperties } from 'react'
import { v2SettingDefaults, type V1RuntimeWidgetState, type V2WidgetPackage } from '@haku/contracts'
import type { DisplayWidget } from '../index.tsx'
import { StyledSurface } from './surface.tsx'
import { defaultDisplayStyle, referenceCellPitch, type DisplayStyle } from './style.ts'
import { RangeTrack, type RangeTrackProps } from './range-track.tsx'
import { WidgetV2 } from './widget.tsx'

/** The built-in Light as the SDK defines it (packages/sdk/builtins/light.ts), for fixtures without a server. */
export const light: V2WidgetPackage = {"formatVersion": 2, "key": "haku.light", "release": "2.0.0", "title": "Light", "inputs": {"light": {"capability": "light.power.v1"}}, "settings": {"label": {"kind": "text", "label": "Name", "default": "Light"}, "showLevelMeter": {"kind": "toggle", "label": "Show level meter", "default": true}}, "layouts": [{"footprint": "2x2", "root": {"type": "stack", "axis": "vertical", "children": [{"type": "stack", "axis": "horizontal", "justify": "between", "children": [{"type": "text", "role": "label", "text": {"bind": "setting.label"}}, {"type": "shape", "when": {"bind": "light.isOn"}, "shape": "circle", "fill": "accent"}, {"type": "shape", "when": {"op": "not", "arg": {"bind": "light.isOn"}}, "shape": "circle", "fill": "fillStrong"}]}, {"type": "value", "transition": "numberRoll", "value": {"op": "default", "args": [{"op": "format", "value": {"bind": "light.level"}, "style": "percent"}, {"bind": "light.isOn"}]}}, {"type": "bar", "when": {"op": "and", "args": [{"bind": "setting.showLevelMeter"}, {"bind": "light.isOn"}, {"bind": "light.level"}]}, "value": {"bind": "light.level"}}, {"type": "toggle", "input": "light", "action": "setPower", "value": {"bind": "light.isOn"}}]}}, {"footprint": "4x2", "root": {"type": "stack", "axis": "horizontal", "gap": 3, "align": "stretch", "children": [{"type": "stack", "axis": "vertical", "children": [{"type": "stack", "axis": "horizontal", "justify": "between", "children": [{"type": "text", "role": "label", "text": {"bind": "setting.label"}}, {"type": "shape", "when": {"bind": "light.isOn"}, "shape": "circle", "fill": "accent"}, {"type": "shape", "when": {"op": "not", "arg": {"bind": "light.isOn"}}, "shape": "circle", "fill": "fillStrong"}]}, {"type": "value", "transition": "numberRoll", "value": {"op": "default", "args": [{"op": "format", "value": {"bind": "light.level"}, "style": "percent"}, {"bind": "light.isOn"}]}}]}, {"type": "stack", "axis": "vertical", "justify": "end", "children": [{"type": "bar", "when": {"op": "and", "args": [{"bind": "setting.showLevelMeter"}, {"bind": "light.isOn"}, {"bind": "light.level"}]}, "value": {"bind": "light.level"}}, {"type": "toggle", "input": "light", "action": "setPower", "value": {"bind": "light.isOn"}}]}]}}, {"footprint": "2x1", "root": {"type": "stack", "axis": "horizontal", "justify": "between", "children": [{"type": "text", "role": "label", "text": {"bind": "setting.label"}}, {"type": "value", "role": "title", "value": {"op": "default", "args": [{"op": "format", "value": {"bind": "light.level"}, "style": "percent"}, {"bind": "light.isOn"}]}}, {"type": "toggle", "input": "light", "action": "setPower", "value": {"bind": "light.isOn"}}]}}, {"footprint": "1x1", "root": {"type": "toggle", "input": "light", "action": "setPower", "value": {"bind": "light.isOn"}}}]}
const pill: V2WidgetPackage = {
  formatVersion: 2, key: 'haku.light-pill', release: '2.0.0', title: 'Light pill', container: { shape: 'capsule' },
  inputs: { light: { capability: 'light.power.v1' } }, settings: { label: { kind: 'text', label: 'Name', default: 'Hall' } },
  layouts: [{ footprint: '2x1', root: { type: 'stack', axis: 'horizontal', justify: 'between', children: [
    { type: 'text', text: { bind: 'setting.label' }, role: 'label' },
    { type: 'value', role: 'title', accent: true,
      value: { op: 'default', args: [{ op: 'format', value: { bind: 'light.level' }, style: 'percent' }, { bind: 'light.isOn' }] } },
  ] } }],
}
const battery: V2WidgetPackage = {
  formatVersion: 2, key: 'example.battery', release: '1.0.0', title: 'Battery',
  inputs: { battery: { capability: 'sensor.number.v1' } }, settings: { label: { kind: 'text', label: 'Name', default: 'Car battery' } },
  palette: { brand: { light: '#ffd166', dark: '#7a3cff' }, ink: { light: '#3d2600', dark: '#efe6ff' } },
  container: { background: { kind: 'color', color: { palette: 'brand' } } },
  layouts: [{ footprint: '2x2', root: { type: 'stack', children: [
    { type: 'text', text: { bind: 'setting.label' }, role: 'label' },
    { type: 'text', role: 'display', color: { palette: 'ink' }, transition: 'slide',
      text: { op: 'format', value: { bind: 'battery.value' }, style: 'percent' } },
    { type: 'text', text: 'Charging', role: 'caption' },
  ] } }],
}

const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const instance = (n: number, label: string, input: string): DisplayWidget =>
  ({ id: ids(n), definitionId: ids(n + 100), settings: { label }, bindings: { [input]: ids(n + 200) } })

const combos: { name: string; style: Partial<DisplayStyle> }[] = [
  { name: 'Solid · Dark', style: {} },
  { name: 'Solid · Light', style: { appearance: 'light' } },
  { name: 'Glass · Dark', style: { surface: 'glass' } },
  { name: 'Glass · Light', style: { surface: 'glass', appearance: 'light' } },
  { name: 'Tinted · Dark', style: { rendering: 'tinted' } },
  { name: 'Tinted · Light · Glass', style: { rendering: 'tinted', appearance: 'light', surface: 'glass' } },
  { name: 'Low power · Glass · Dark', style: { surface: 'glass', lowPower: true } },
  { name: 'Solid · Dark · 200%', style: { cellPitch: referenceCellPitch * 2 } },
]
const wallpaper: CSSProperties = { background: 'radial-gradient(circle at 20% 30%, #ff8a5c, transparent 55%), radial-gradient(circle at 80% 70%, #4f7cff, transparent 50%), #1b1e36' }

/** Every style combination side by side, for visual review of the version 2 renderer (HAK-112). */
export function StyleMatrixFixture({ keyColor = defaultDisplayStyle.keyColor }: { keyColor?: string }) {
  const [isOn, setIsOn] = useState(true)
  const now = new Date('2026-11-29T09:41:00')
  const lightState = (id: string): V1RuntimeWidgetState => ({
    instanceId: id, availableActions: [{ inputKey: 'light', action: 'setPower' }],
    inputs: { light: { availability: 'ready', receivedAt: now.toISOString(), value: isOn ? { isOn, level: 64 } : { isOn } } },
  })
  const batteryState = (id: string): V1RuntimeWidgetState => ({
    instanceId: id, availableActions: [], inputs: { battery: { availability: 'ready', receivedAt: now.toISOString(), value: { value: 82, unit: '%' } } },
  })
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, max-content)', gap: 16, padding: 16, background: '#000', fontFamily: 'system-ui' }}>
    {combos.map(({ name, style: partial }, index) => {
      const style = { ...defaultDisplayStyle, keyColor, ...partial }
      const cell = (n: number) => style.cellPitch * n - style.cellPitch * 10 / referenceCellPitch
      const base = index * 10
      const lamp = instance(base + 1, 'Kitchen', 'light'), hall = instance(base + 2, 'Hall', 'light'), car = instance(base + 3, 'Car battery', 'battery')
      return <figure key={name} style={{ margin: 0 }}>
        <figcaption style={{ color: '#aaa', font: '12px system-ui', marginBottom: 6 }}>{name}</figcaption>
        <StyledSurface style={style}>
          <div style={{ display: 'flex', gap: style.cellPitch - cell(1), alignItems: 'flex-start', padding: 12,
            ...(style.surface === 'glass' ? wallpaper : { background: style.appearance === 'light' ? '#f9fafb' : '#0b0c0e' }) }}>
            <div style={{ width: cell(2), height: cell(2) }}>
              <WidgetV2 widget={lamp} manifest={light} cols={2} rows={2} style={style} state={lightState(lamp.id)} now={now}
                onIntent={intent => setIsOn(Boolean(intent.args.isOn))} />
            </div>
            <div style={{ width: cell(2), height: cell(2) }}>
              <WidgetV2 widget={car} manifest={battery} cols={2} rows={2} style={style} state={batteryState(car.id)} now={now} />
            </div>
            <div style={{ width: cell(2), height: cell(1) }}>
              <WidgetV2 widget={hall} manifest={pill} cols={2} rows={1} style={style} state={lightState(hall.id)} now={now} />
            </div>
          </div>
        </StyledSurface>
      </figure>
    })}
  </div>
}

// GitHub-style contribution graph: an extension capability with 53 weeks × 7 days (ADR-031's reference widget).
const contributions: V2WidgetPackage = {
  formatVersion: 2, key: 'github.contributions', release: '1.0.0', title: 'Contributions',
  inputs: { contrib: { capability: 'github.contributions.v1' } }, settings: { label: { kind: 'text', label: 'Name', default: 'satorusaka' } },
  palette: { leaf: { light: '#1a7f37', dark: '#3fb950' } },
  layouts: [{ footprint: '4x2', root: { type: 'stack', gap: 1.5, children: [
    { type: 'stack', axis: 'horizontal', justify: 'between', children: [
      { type: 'stack', axis: 'horizontal', gap: 1.5, children: [{ type: 'icon', icon: { name: 'integration_instructions' } }, { type: 'text', text: { bind: 'setting.label' }, role: 'label' }] },
      { type: 'text', role: 'caption', text: { op: 'format', value: { bind: 'contrib.total' }, style: 'number', unit: 'this year' } },
    ] },
    { type: 'gridRepeat', items: { bind: 'contrib.days' }, limit: 371, flow: 'column', lines: 7, gap: 1,
      cell: { type: 'shape', shape: 'roundedSquare', fill: { ramp: { palette: 'leaf' }, steps: 5, step: { op: 'scale', value: { bind: 'item.count' }, domain: [0, 8], steps: 5 } } } },
  ] } }],
}
const thermostat: V2WidgetPackage = {
  formatVersion: 2, key: 'example.thermostat', release: '1.0.0', title: 'Thermostat',
  inputs: { climate: { capability: 'example.climate.control.v1' } }, settings: { label: { kind: 'text', label: 'Name', default: 'Living room' } },
  layouts: [{ footprint: '2x2', root: { type: 'stack', children: [
    { type: 'stack', axis: 'horizontal', gap: 1.5, children: [{ type: 'icon', icon: { name: 'thermometer_add' }, accent: true }, { type: 'text', text: { bind: 'setting.label' }, role: 'label' }] },
    { type: 'value', value: { op: 'format', value: { bind: 'climate.current' }, style: 'number', digits: 1 }, unit: '°C' },
    { type: 'stepper', input: 'climate', action: 'setTarget', value: { bind: 'climate.target' }, min: 10, max: 28, step: 0.5 },
  ] } }],
}
const dimmer: V2WidgetPackage = {
  formatVersion: 2, key: 'example.dimmer', release: '1.0.0', title: 'Dimmer',
  inputs: { light: { capability: 'example.dimmer.v1' } }, settings: { label: { kind: 'text', label: 'Name', default: 'Desk lamp' } },
  layouts: [{ footprint: '2x2', root: { type: 'stack', children: [
    { type: 'stack', axis: 'horizontal', justify: 'between', children: [{ type: 'text', text: { bind: 'setting.label' }, role: 'label' }, { type: 'icon', icon: { name: 'lightbulb' }, accent: true }] },
    { type: 'value', role: 'title', transition: 'numberRoll', value: { op: 'format', value: { bind: 'light.level' }, style: 'percent' } },
    { type: 'slider', input: 'light', action: 'setLevel', value: { bind: 'light.level' }, min: 0, max: 100, step: 1 },
  ] } }],
}
const energy: V2WidgetPackage = {
  formatVersion: 2, key: 'example.energy', release: '1.0.0', title: 'Energy',
  inputs: { power: { capability: 'example.energy.v1' } }, settings: { label: { kind: 'text', label: 'Name', default: 'House power' } },
  palette: { amber: { light: '#b35c00', dark: '#ffb340' } },
  layouts: [{ footprint: '4x2', root: { type: 'grid', columns: 2, gap: 2, children: [
    { type: 'stack', children: [
      { type: 'text', text: { bind: 'setting.label' }, role: 'label' },
      { type: 'value', value: { op: 'format', value: { bind: 'power.watts' }, style: 'number' }, unit: 'W', transition: 'numberRoll' },
      { type: 'chart', kind: 'line', series: { bind: 'power.today' }, limit: 48, color: { palette: 'amber' } },
    ] },
    { type: 'stack', children: [
      { type: 'stack', axis: 'horizontal', gap: 2, children: [
        { type: 'ring', value: { bind: 'power.solar' }, color: 'success' },
        { type: 'stack', gap: 0.5, children: [{ type: 'text', text: 'Solar', role: 'caption' }, { type: 'text', role: 'title', text: { op: 'format', value: { bind: 'power.solar' }, style: 'percent' } }] },
      ] },
      { type: 'chart', kind: 'bar', series: { bind: 'power.week' }, limit: 7 },
      { type: 'chart', kind: 'heatmap', series: { bind: 'power.hours' }, limit: 24, color: { palette: 'amber' } },
    ] },
  ] } }],
}
const scenes: V2WidgetPackage = {
  formatVersion: 2, key: 'example.scenes', release: '1.0.0', title: 'Scenes',
  inputs: { home: { capability: 'example.scenes.v1' } }, settings: {},
  layouts: [{ footprint: '4x1', root: { type: 'stack', axis: 'horizontal', gap: 2, children: [
    { type: 'button', input: 'home', action: 'activate', icon: { name: 'sunny' }, label: 'Morning', args: { scene: 'morning' } },
    { type: 'button', input: 'home', action: 'activate', icon: { name: 'tv' }, label: 'Movie', args: { scene: 'movie' } },
    { type: 'button', input: 'home', action: 'activate', icon: { name: 'bedtime' }, label: 'Night', args: { scene: 'night' } },
    { type: 'bar', value: { bind: 'home.progress' } },
  ] } }],
}

const days = Array.from({ length: 371 }, (_, index) => ({ count: Math.max(0, Math.round(Math.sin(index / 9) * 3 + Math.sin(index * 1.7) * 3 + (index % 7 > 4 ? -2 : 1))) }))
const now = new Date('2026-11-29T09:41:00')
const ready = (value: unknown) => ({ availability: 'ready' as const, receivedAt: now.toISOString(), value: value as never })

/** The HAK-113 primitives in three display styles: grids, repeats, drawing, icons and controls. */
export function PrimitivesFixture({ keyColor = defaultDisplayStyle.keyColor }: { keyColor?: string }) {
  const [target, setTarget] = useState(21.5)
  const [level, setLevel] = useState(64)
  const [log, setLog] = useState('')
  const widgets: { pkg: V2WidgetPackage; cols: number; rows: number; input: string; value: unknown; actions: string[] }[] = [
    { pkg: contributions, cols: 4, rows: 2, input: 'contrib', value: { total: days.reduce((sum, day) => sum + day.count, 0), days }, actions: [] },
    { pkg: energy, cols: 4, rows: 2, input: 'power', actions: [],
      value: { watts: 1840, solar: 72, today: Array.from({ length: 48 }, (_, i) => 600 + Math.sin(i / 6) * 500 + (i % 5) * 60), week: [12, 9, 14, 11, 16, 8, 10], hours: Array.from({ length: 24 }, (_, i) => Math.abs(Math.sin(i / 4)) * 10) } },
    { pkg: thermostat, cols: 2, rows: 2, input: 'climate', value: { current: 20.8, target }, actions: ['setTarget'] },
    { pkg: dimmer, cols: 2, rows: 2, input: 'light', value: { level }, actions: ['setLevel'] },
    { pkg: scenes, cols: 4, rows: 1, input: 'home', value: { progress: 40 }, actions: ['activate'] },
  ]
  const styles: { name: string; style: Partial<DisplayStyle> }[] = [
    { name: 'Solid · Dark', style: {} }, { name: 'Solid · Light', style: { appearance: 'light' } }, { name: 'Tinted · Dark', style: { rendering: 'tinted' } },
  ]
  return <div style={{ display: 'grid', gap: 16, padding: 16, background: '#000', fontFamily: 'system-ui' }}>
    <output style={{ color: '#aaa', font: '12px system-ui' }}>{log || 'Use a control to see its command.'}</output>
    {styles.map(({ name, style: partial }) => {
      const style = { ...defaultDisplayStyle, keyColor, ...partial }
      const size = (n: number) => style.cellPitch * n - 10
      return <figure key={name} style={{ margin: 0 }}>
        <figcaption style={{ color: '#aaa', font: '12px system-ui', marginBottom: 6 }}>{name}</figcaption>
        <StyledSurface style={style}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, padding: 12, width: size(10) + 24, background: style.appearance === 'light' ? '#f9fafb' : '#0b0c0e' }}>
            {widgets.map(({ pkg, cols, rows, input, value, actions }, index) => {
              const widget = instance(index + 50, String(v2SettingDefaults(pkg.settings).label ?? pkg.title), input)
              const state: V1RuntimeWidgetState = { instanceId: widget.id, inputs: { [input]: ready(value) }, availableActions: actions.map(action => ({ inputKey: input, action: action as 'setPower' })) }
              return <div key={pkg.key} style={{ width: size(cols), height: size(rows) }}>
                <WidgetV2 widget={widget} manifest={pkg} cols={cols} rows={rows} style={style} state={state} now={now}
                  onIntent={intent => {
                    setLog(`${pkg.title}: ${intent.action} ${JSON.stringify(intent.args)}`)
                    if (intent.action === 'setTarget') setTarget(Number(intent.args.value))
                    if (intent.action === 'setLevel') setLevel(Number(intent.args.value))
                  }} />
              </div>
            })}
          </div>
        </StyledSurface>
      </figure>
    })}
  </div>
}

// The inline range primitive (HAK-159): the groove and bar in each state, then a speaker tile that uses both, on the
// themes the Haku DS "Slider study" boards draw. /display/fixture?ranges
const speaker = (tinted: boolean): V2WidgetPackage => ({
  formatVersion: 2, key: 'example.speaker', release: '1.0.0', title: 'Speaker',
  inputs: { media: { capability: 'media.playback.v1' } }, settings: { label: { kind: 'text', label: 'Name', default: 'Kitchen' } },
  ...(tinted ? { palette: { tone: { light: '#3c4f8c', dark: '#3c4f8c' } }, container: { background: { kind: 'color', color: { palette: 'tone' } } } } : {}),
  layouts: [{ footprint: '4x2', root: { type: 'stack', axis: 'vertical', gap: 2, children: [
    { type: 'text', role: 'title', text: { bind: 'media.title' } },
    // Seekable (HAK-161): the player in this fixture reports supports.seek.
    { type: 'progress', position: { bind: 'media.position' }, duration: { bind: 'media.duration' }, showTimes: true, input: 'media', seek: 'seek', seekable: { bind: 'media.supports.seek' } },
    { type: 'slider', input: 'media', action: 'setVolume', value: { bind: 'media.volume' }, min: 0, max: 100, step: 1, presentation: 'groove' },
  ] } }],
})
// The vertical cases from Haku DS "Slider study · vertical" (HAK-160): a fan's speed as a full-height groove, a washer's
// cycle as a read-only bar, and a speaker's volume as a column with its glyphs at the ends.
const fan: V2WidgetPackage = {
  formatVersion: 2, key: 'example.fan', release: '1.0.0', title: 'Fan',
  inputs: { fan: { capability: 'control.level.v1' } }, settings: { label: { kind: 'text', label: 'Name', default: 'Bedroom fan' } },
  layouts: [{ footprint: '2x3', root: { type: 'stack', axis: 'horizontal', gap: 3, align: 'stretch', children: [
    { type: 'stack', axis: 'vertical', grow: true, children: [
      { type: 'text', role: 'title', text: { bind: 'setting.label' } },
      { type: 'text', role: 'label', text: 'Speed' },
      { type: 'spacer' },
      { type: 'value', value: { op: 'format', value: { bind: 'fan.level' }, style: 'percent' } },
    ] },
    { type: 'slider', input: 'fan', action: 'setLevel', value: { bind: 'fan.level' }, min: 0, max: 100, step: 1, presentation: 'groove', axis: 'vertical' },
  ] } }],
}
const washer: V2WidgetPackage = {
  formatVersion: 2, key: 'example.washer', release: '1.0.0', title: 'Washer',
  inputs: { washer: { capability: 'sensor.number.v1' } }, settings: { label: { kind: 'text', label: 'Name', default: 'Washer' } },
  layouts: [{ footprint: '2x3', root: { type: 'stack', axis: 'horizontal', gap: 3, align: 'stretch', children: [
    { type: 'stack', axis: 'vertical', grow: true, children: [
      { type: 'text', role: 'title', text: { bind: 'setting.label' } },
      { type: 'text', role: 'label', text: 'Rinse' },
      { type: 'spacer' },
      { type: 'value', value: { op: 'format', value: { bind: 'washer.value' }, style: 'number' } },
      { type: 'text', role: 'caption', text: 'min left' },
    ] },
    { type: 'progress', position: 52, duration: 90, axis: 'vertical' },
  ] } }],
}
const volumeColumn: V2WidgetPackage = {
  formatVersion: 2, key: 'example.volume-column', release: '1.0.0', title: 'Speaker',
  inputs: { media: { capability: 'media.playback.v1' } }, settings: { label: { kind: 'text', label: 'Name', default: 'Kitchen' } },
  layouts: [{ footprint: '2x3', root: { type: 'stack', axis: 'horizontal', gap: 2, align: 'stretch', justify: 'between', children: [
    { type: 'progress', position: { bind: 'media.position' }, duration: { bind: 'media.duration' }, showTimes: true, axis: 'vertical' },
    { type: 'slider', input: 'media', action: 'setVolume', value: { bind: 'media.volume' }, min: 0, max: 100, step: 1, presentation: 'groove', axis: 'vertical',
      icons: { low: { name: 'volume_down' }, high: { name: 'volume_up' } } },
  ] } }],
}
const rangeThemes: { name: string; style: Partial<DisplayStyle>; tinted?: boolean }[] = [
  { name: 'Solid · Dark', style: {} },
  { name: 'Solid · Light', style: { appearance: 'light' } },
  { name: 'Glass · Dark', style: { surface: 'glass' } },
  { name: 'Tinted background · Dark', style: {}, tinted: true },
]
const specimens: { label: string; props: RangeTrackProps }[] = [
  { label: 'Groove · rest', props: { fraction: 0.42, style: 'groove' } },
  { label: 'Groove · dragging', props: { fraction: 0.42, style: 'groove', state: 'active', label: '42' } },
  { label: 'Groove · dragging near the end', props: { fraction: 0.9, style: 'groove', state: 'active', label: '90' } },
  { label: 'Groove · unknown', props: { fraction: 0, style: 'groove', state: 'unknown' } },
  { label: 'Groove · disabled', props: { fraction: 0.42, style: 'groove', state: 'disabled' } },
  { label: 'Bar · rest', props: { fraction: 0.4, style: 'bar' } },
  { label: 'Bar · scrubbing', props: { fraction: 0.4, style: 'bar', state: 'active' } },
  { label: 'Bar · unknown', props: { fraction: 0, style: 'bar', state: 'unknown' } },
]

export function RangeFixture({ keyColor = defaultDisplayStyle.keyColor }: { keyColor?: string }) {
  const [volume, setVolume] = useState(35)
  const [speed, setSpeed] = useState(60)
  const [position, setPosition] = useState(79)
  const value = { state: 'playing', title: 'Night Drive', position, duration: 208, positionAt: null, volume,
    supports: { play: true, pause: true, next: true, previous: true, setVolume: true, seek: true } }
  // The fixture's player answers a command at once, as a confirming report would.
  const answer = (intent: { action: string; args: Record<string, unknown> }) => intent.action === 'seek' ? setPosition(Number(intent.args.position))
    : intent.action === 'setLevel' ? setSpeed(Number(intent.args.level)) : setVolume(Number(intent.args.volume))
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, max-content)', gap: 16, padding: 16, background: '#000', fontFamily: 'system-ui' }}>
    {rangeThemes.map(({ name, style: partial, tinted = false }, index) => {
      const style = { ...defaultDisplayStyle, keyColor, ...partial }
      const cell = (n: number) => style.cellPitch * n - 10
      const tile = instance(index + 60, 'Kitchen', 'media')
      return <figure key={name} data-board={`range-${index}`} style={{ margin: 0 }}>
        <figcaption style={{ color: '#aaa', font: '12px system-ui', marginBottom: 6 }}>{name}</figcaption>
        <StyledSurface style={style}>
          <div style={{ display: 'flex', gap: 24, padding: 16, alignItems: 'flex-start',
            ...(style.surface === 'glass' ? wallpaper : { background: tinted ? '#2a3766' : style.appearance === 'light' ? '#f9fafb' : '#0b0c0e' }) }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'max-content 200px', gap: '10px 16px', alignItems: 'center', color: 'var(--hd2-secondary)', font: '11px system-ui' }}>
              {specimens.map(({ label, props }) => <Fragment key={label}>
                <span>{label}</span>
                <span className="hd2-range" style={{ minHeight: 26 }}><RangeTrack {...props} /></span>
              </Fragment>)}
              <span>Vertical · groove and bar</span>
              <span style={{ display: 'flex', gap: 24, height: 96 }}>
                <span className="hd2-range" data-axis="vertical"><RangeTrack fraction={0.6} style="groove" axis="vertical" /></span>
                <span className="hd2-range" data-axis="vertical"><RangeTrack fraction={0.6} style="groove" axis="vertical" state="active" /></span>
                <span className="hd2-range" data-axis="vertical"><RangeTrack fraction={0.35} style="bar" axis="vertical" /></span>
                <span className="hd2-range" data-axis="vertical"><RangeTrack fraction={0.35} style="bar" axis="vertical" state="active" /></span>
              </span>
            </div>
            <div style={{ width: cell(4), height: cell(2) }}>
              <WidgetV2 widget={tile} manifest={speaker(tinted)} cols={4} rows={2} style={style} now={now}
                state={{ instanceId: tile.id, availableActions: [{ inputKey: 'media', action: 'setVolume' }, { inputKey: 'media', action: 'seek' }], inputs: { media: ready(value) } }}
                onIntent={answer} />
            </div>
            {[
              { pkg: volumeColumn, input: 'media', value, actions: ['setVolume'] },
              { pkg: fan, input: 'fan', value: { level: speed }, actions: ['setLevel'] },
              { pkg: washer, input: 'washer', value: { value: 38 }, actions: [] },
            ].map(({ pkg, input, value: reported, actions }, n) => {
              const w = { ...instance(index * 10 + n + 70, pkg.title, input), settings: {} }
              return <div key={pkg.key} style={{ width: cell(2), height: cell(3), flex: 'none' }}>
                <WidgetV2 widget={w} manifest={pkg} cols={2} rows={3} style={style} now={now}
                  state={{ instanceId: w.id, availableActions: actions.map(action => ({ inputKey: input, action: action as 'setLevel' })), inputs: { [input]: ready(reported) } }}
                  onIntent={answer} />
              </div>
            })}
          </div>
        </StyledSurface>
      </figure>
    })}
  </div>
}
