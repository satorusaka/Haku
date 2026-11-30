import { useState, type CSSProperties } from 'react'
import type { V1RuntimeWidgetState, V2WidgetPackage } from '@haku/contracts'
import type { DisplayWidget } from '../index.tsx'
import { StyledSurface } from './surface.tsx'
import { defaultDisplayStyle, referenceCellPitch, type DisplayStyle } from './style.ts'
import { WidgetV2 } from './widget.tsx'

const light: V2WidgetPackage = {
  formatVersion: 2, key: 'haku.light', release: '2.0.0', title: 'Light',
  inputs: { light: { capability: 'light.power.v1' } }, settingDefaults: { label: 'Light' },
  layouts: [
    { footprint: '2x2', root: { type: 'stack', children: [
      { type: 'text', text: { bind: 'setting.label' }, role: 'label' },
      { type: 'value', accent: true, transition: 'numberRoll',
        value: { op: 'default', args: [{ op: 'format', value: { bind: 'light.level' }, style: 'percent' }, { bind: 'light.isOn' }] } },
      { type: 'toggle', input: 'light', action: 'setPower', value: { bind: 'light.isOn' } },
    ] } },
  ],
}
const pill: V2WidgetPackage = {
  formatVersion: 2, key: 'haku.light-pill', release: '2.0.0', title: 'Light pill', container: { shape: 'capsule' },
  inputs: { light: { capability: 'light.power.v1' } }, settingDefaults: { label: 'Hall' },
  layouts: [{ footprint: '2x1', root: { type: 'stack', axis: 'horizontal', justify: 'between', children: [
    { type: 'text', text: { bind: 'setting.label' }, role: 'label' },
    { type: 'value', role: 'title', accent: true,
      value: { op: 'default', args: [{ op: 'format', value: { bind: 'light.level' }, style: 'percent' }, { bind: 'light.isOn' }] } },
  ] } }],
}
const battery: V2WidgetPackage = {
  formatVersion: 2, key: 'example.battery', release: '1.0.0', title: 'Battery',
  inputs: { battery: { capability: 'sensor.number.v1' } }, settingDefaults: { label: 'Car battery' },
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
