// The Haku DS "Home · Final v2" boards (ADR-032, HAK-140, HAK-141) on the reference 800 × 480 grid: the built-in
// widgets where Haku has one (Clock, Date, Calendar, Media, Light, Climate) and SDK templates for the rest.
// /display/fixture?home&theme=solid-dark (solid-light, glass-dark, glass-light).
import { useState } from 'react'
import type { V1RuntimeWidgetState, V2WidgetNode, V2WidgetPackage } from '@haku/contracts'
import { defaultDisplayStyle, StyledSurface, WidgetV2, type DisplayStyle, type DisplayWidget } from '@haku/renderer-react'
import { bind, Caption, HStack, Icon, Label, setting, Shape, Spacer, templates, Value, VStack, Well } from '@haku/sdk'
import builtins from '@haku/sdk/builtins'
import { fixtureCapabilities, pages, type Theme } from './templates-fixture.tsx'

const { Button, IconSwitch, only, Readout, Slider } = templates
const pitch = { x: (800 - 24 + 8) / 10, y: (480 - 24 + 8) / 6 }
const at = (col: number, row: number) => ({ x: 12 + col * pitch.x, y: 12 + row * pitch.y })
const size = (cols: number, rows: number) => ({ width: cols * pitch.x - 8, height: rows * pitch.y - 8 })

const pkg = (key: string, capability: string, layouts: Record<string, V2WidgetNode>): V2WidgetPackage => ({
  formatVersion: 2, key: `fixture.${key}`, release: '1.0.0', title: key, inputs: { x: { capability } }, settingDefaults: { label: key },
  layouts: Object.entries(layouts).map(([footprint, root]) => ({ footprint, root })),
})

// Weather 4×2: the reading on the surface and the hourly rain chance as a dot matrix in a well.
const hours = [[24, 10, 1], [25, 11, 2], [26, 12, 4], [26, 13, 5], [25, 14, 4], [24, 15, 2]] as const
const weather = HStack([
  VStack([HStack([Caption(setting('label')), Spacer(), Icon('cloud')], { align: 'start' }), Spacer(), Value(bind('x.value')), Label(bind('x.detail'))], { gap: 0 }),
  Well([HStack(hours.map(([temp, hour, rain]) => VStack([
    Caption(`${temp}`), Spacer(),
    ...Array.from({ length: 6 }, (_, dot) => Shape('circle', 5 - dot < rain ? 'accent' : 'fill')),
    Spacer(), Caption(`${hour}`),
  ], { gap: 1, align: 'center' })), { justify: 'between', align: 'stretch' })], { gap: 0 }),
], { gap: 3.5, align: 'stretch' })

type Tile = { name: string; col: number; row: number; cols: number; rows: number; pkg: V2WidgetPackage; value?: unknown; actions?: string[]; label?: string; input?: string }
const builtin = (key: keyof typeof builtins) => builtins[key].package

export const homeTiles: Tile[] = [
  { name: 'Clock', col: 0, row: 0, cols: 2, rows: 2, pkg: builtin('clock'), label: 'Singapore' },
  { name: 'Date', col: 2, row: 0, cols: 2, rows: 2, pkg: builtin('date') },
  { name: 'Weather', col: 4, row: 0, cols: 4, rows: 2, pkg: pkg('weather', 'fixture.reading.v1', { '4x2': weather }), value: { value: '24°', detail: 'Rain at 14:00' }, label: 'Singapore' },
  { name: 'Front door', col: 8, row: 0, cols: 2, rows: 2, pkg: pkg('lock', 'fixture.lock.v1', only(IconSwitch({ input: 'x', action: 'setLocked', value: bind('x.locked'), name: setting('label'), icon: 'lock', state: { on: 'Locked', off: 'Unlocked' } }), '2x2')),
    value: { locked: true }, actions: ['setLocked'], label: 'Front door' },
  { name: 'Calendar', col: 0, row: 2, cols: 4, rows: 2, pkg: builtin('calendar'), input: 'calendar',
    value: { events: [{ title: 'Design review', start: '2026-11-21T10:00:00', end: '2026-11-21T10:45:00', allDay: false, calendar: 'Studio room' }] } },
  { name: 'Climate', col: 4, row: 2, cols: 4, rows: 2, pkg: builtin('climate'), input: 'climate', label: 'Living Room',
    value: { isOn: true, mode: 'cool', modes: ['off', 'cool', 'dry', 'fan_only'], action: 'cooling', current: 33.5, target: 24, unit: '°C', min: 16, max: 30, step: 0.5,
      fanMode: 'auto', fanModes: ['auto', 'low', 'high'], swing: 'off', swingModes: ['off', 'vertical'], swingHorizontal: null, swingHorizontalModes: [] },
    actions: ['setPower', 'setTarget'] },
  { name: 'Bedroom blinds', col: 8, row: 2, cols: 2, rows: 2, pkg: pkg('blinds', 'fixture.level.v1', only(Slider({ input: 'x', action: 'setLevel', value: bind('x.level'), range: { min: 0, max: 100 }, name: setting('label'), icon: 'sliders' }), '2x2')),
    value: { level: 60 }, actions: ['setLevel'], label: 'Bedroom blinds' },
  { name: 'Media', col: 0, row: 4, cols: 4, rows: 2, pkg: builtin('media'), input: 'media',
    value: { state: 'playing', title: 'Night Drive', artist: 'Analog Coast', artwork: artwork(), duration: 248, position: 70, positionAt: '2026-11-21T09:41:00', volume: 40, supports: { play: true, pause: true, next: true, previous: true, setVolume: true } },
    actions: ['previous', 'play', 'pause', 'next'] },
  { name: 'Kitchen', col: 4, row: 4, cols: 2, rows: 1, pkg: builtin('light'), input: 'light', value: { isOn: true, level: 80 }, actions: ['setPower', 'setLevel'], label: 'Kitchen' },
  { name: 'Indoor', col: 6, row: 4, cols: 2, rows: 1, pkg: pkg('readout', 'fixture.reading.v1', only(Readout({ label: setting('label'), value: bind('x.value'), detail: bind('x.detail') }), '2x1')),
    value: { value: '22.8°', detail: '54% RH' }, label: 'Indoor' },
  { name: 'Evening', col: 4, row: 5, cols: 2, rows: 1, pkg: pkg('scene', 'fixture.scene.v1', only(Button({ input: 'x', action: 'activate', name: setting('label'), icon: 'sun' }), '2x1')), value: {}, actions: ['activate'], label: 'Evening' },
  { name: 'All off', col: 6, row: 5, cols: 2, rows: 1, pkg: pkg('scene', 'fixture.scene.v1', only(Button({ input: 'x', action: 'activate', name: setting('label'), icon: 'power' }), '2x1')), value: {}, actions: ['activate'], label: 'All off' },
  { name: 'Living room', col: 8, row: 4, cols: 2, rows: 2, pkg: builtin('light'), input: 'light', value: { isOn: true, level: 64 }, actions: ['setPower', 'setLevel'], label: 'Living room' },
]

function artwork() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3c4f8c"/><stop offset="1" stop-color="#c0603e"/></linearGradient></defs><rect width="256" height="256" fill="url(#g)"/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date('2026-11-21T09:41:00')

function HomeTile({ tile, index, style }: { tile: Tile; index: number; style: DisplayStyle }) {
  const [value, setValue] = useState(tile.value)
  const input = tile.input ?? 'x'
  const inputs = Object.keys(tile.pkg.inputs)
  const widget: DisplayWidget = { id: ids(index + 1), definitionId: ids(index + 500), settings: tile.label ? { label: tile.label } : {}, bindings: Object.fromEntries(inputs.map(key => [key, ids(index + 900)])) }
  const state: V1RuntimeWidgetState = {
    instanceId: widget.id, availableActions: (tile.actions ?? []).map(action => ({ inputKey: input, action: action as 'setPower' })),
    inputs: Object.fromEntries(inputs.map(key => [key, { availability: 'ready', receivedAt: now.toISOString(), value: value as never }])),
  }
  const { x, y } = at(tile.col, tile.row)
  return <div data-tile={tile.name} style={{ position: 'absolute', left: x, top: y, ...size(tile.cols, tile.rows) }}>
    <WidgetV2 widget={widget} manifest={tile.pkg} cols={tile.cols} rows={tile.rows} style={style} state={state} now={now} locale="en-GB" capabilities={fixtureCapabilities}
      onIntent={intent => setValue((current: unknown) => {
        const args = intent.args as Record<string, unknown>
        const next = { ...(current as Record<string, unknown>) }
        if ('isOn' in args) next.isOn = args.isOn
        if ('level' in args) { next.level = args.level; next.isOn = Number(args.level) > 0 }
        if ('locked' in args) next.locked = args.locked
        if ('target' in args) next.target = args.target
        return next
      })} />
  </div>
}

export function HomeFixture({ theme = 'solid-dark', keyColor = defaultDisplayStyle.keyColor, lowPower = false }: { theme?: Theme; keyColor?: string; lowPower?: boolean }) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, keyColor, lowPower, ...partial }
  return <StyledSurface style={style}>
    <div data-board={`home-${theme}`} style={{ position: 'relative', width: 800, height: 480, overflow: 'hidden', ...page }}>
      {homeTiles.map((tile, index) => <HomeTile key={tile.name} tile={tile} index={index} style={style} />)}
    </div>
  </StyledSurface>
}
