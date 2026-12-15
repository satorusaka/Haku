// The Haku DS "Home · Final v2" boards (ADR-032, HAK-140, HAK-141) on the reference 800 × 480 grid: the built-in
// widgets where Haku has one (Clock, Date, Calendar, Media, Light, Climate, Weather) and SDK templates for the rest.
// /display/fixture?home&theme=solid-dark (solid-light, glass-dark, glass-light).
import { useState, type CSSProperties } from 'react'
import type { V1RuntimeWidgetState, V2WidgetNode, V2WidgetPackage } from '@haku/contracts'
import { defaultDisplayStyle, StyledSurface, WidgetV2, type DisplayStyle, type DisplayWidget } from '@haku/renderer-react'
import { bind, setting, templates } from '@haku/sdk'
import builtins from '@haku/sdk/builtins'
import { fixtureCapabilities, pages, type Theme } from './templates-fixture.tsx'

const { Button, IconSwitch, only, Readout, Slider, Switch, weatherIcon } = templates
const pitch = { x: (800 - 24 + 8) / 10, y: (480 - 24 + 8) / 6 }
const at = (col: number, row: number) => ({ x: 12 + col * pitch.x, y: 12 + row * pitch.y })
const size = (cols: number, rows: number) => ({ width: cols * pitch.x - 8, height: rows * pitch.y - 8 })

const pkg = (key: string, capability: string, layouts: Record<string, V2WidgetNode>): V2WidgetPackage => ({
  formatVersion: 2, key: `fixture.${key}`, release: '1.0.0', title: key, inputs: { x: { capability } }, settings: { label: { kind: 'text', label: 'Name', default: key } },
  layouts: Object.entries(layouts).map(([footprint, root]) => ({ footprint, root })),
})

export type Tile = { name: string; col: number; row: number; cols: number; rows: number; pkg: V2WidgetPackage; value?: unknown; actions?: string[]; label?: string; input?: string; settings?: Record<string, unknown>; iconSize?: number; nextArtwork?: string }
const builtin = (key: keyof typeof builtins) => builtins[key].package
const hourAt = (hour: number) => `2026-11-21T${String(hour).padStart(2, '0')}:00:00`
/** A weather.forecast.v1 report with hours given as [hour, temperature, chance of rain], in the display's local time. */
export const weatherReport = (condition: string, temperature: number, high: number, low: number, hours: [number, number, number?][], rainAt?: number) => ({
  condition, temperature, unit: '°C', high, low, humidity: 78, rainAt: rainAt === undefined ? null : hourAt(rainAt),
  hourly: hours.map(([hour, temp, precipitation = 40]) => ({ time: hourAt(hour), condition, temperature: temp, precipitation })),
})

export const homeTiles: Tile[] = [
  { name: 'Clock', col: 0, row: 0, cols: 2, rows: 2, pkg: builtin('clock'), settings: { caption: 'Singapore' } },
  { name: 'Date', col: 2, row: 0, cols: 2, rows: 2, pkg: builtin('date') },
  { name: 'Weather', col: 4, row: 0, cols: 4, rows: 2, pkg: builtin('hourly'), input: 'weather', label: 'Singapore', value: weatherReport('cloudy', 24, 32, 25, [[10, 24, 10], [11, 25, 25], [12, 26, 55], [13, 26, 75], [14, 25, 45], [15, 24, 25]], 14) },
  { name: 'Front door', col: 8, row: 0, cols: 2, rows: 2, pkg: pkg('lock', 'fixture.lock.v1', only(IconSwitch({ input: 'x', action: 'setLocked', value: bind('x.locked'), name: setting('label'), icon: 'lock', state: { on: 'Locked', off: 'Unlocked' } }), '2x2')),
    value: { locked: true }, actions: ['setLocked'], label: 'Front door' },
  { name: 'Calendar', col: 0, row: 2, cols: 4, rows: 2, pkg: builtin('calendar'), input: 'calendar',
    value: { events: [{ title: 'Design review', start: '2026-11-21T10:00:00', end: '2026-11-21T10:45:00', allDay: false, calendar: 'Studio room' }] } },
  { name: 'Climate', col: 4, row: 2, cols: 4, rows: 2, pkg: builtin('climate'), input: 'climate', label: 'Living Room',
    value: { isOn: true, mode: 'cool', modes: ['off', 'cool', 'dry', 'fan_only'], action: 'cooling', current: 33.5, target: 24, unit: '°C', min: 16, max: 30, step: 0.5,
      fanMode: 'auto', fanModes: ['auto', 'low', 'high'], swing: 'off', swingModes: ['off', 'vertical'], swingHorizontal: null, swingHorizontalModes: [] },
    actions: ['setPower', 'setTarget', 'setMode', 'setFanMode'] },
  { name: 'Bedroom blinds', col: 8, row: 2, cols: 2, rows: 2, pkg: pkg('blinds', 'fixture.level.v1', only(Slider({ input: 'x', action: 'setLevel', value: bind('x.level'), range: { min: 0, max: 100 }, name: setting('label'), icon: 'blinds' }), '2x2')),
    value: { level: 60 }, actions: ['setLevel'], label: 'Bedroom blinds' },
  { name: 'Media', col: 0, row: 4, cols: 4, rows: 2, pkg: builtin('media'), input: 'media',
    value: { state: 'playing', title: 'Night Drive', artist: 'Analog Coast', artwork: artwork(), duration: 248, position: 70, positionAt: '2026-11-21T09:41:00', volume: 40, isOn: true, supports: { play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true } },
    actions: ['previous', 'play', 'pause', 'next', 'setPower'] },
  { name: 'Kitchen', col: 4, row: 4, cols: 2, rows: 1, pkg: builtin('light'), input: 'light', value: { isOn: true, level: 80 }, actions: ['setPower', 'setLevel'], label: 'Kitchen' },
  { name: 'Indoor', col: 6, row: 4, cols: 2, rows: 1, pkg: pkg('readout', 'fixture.reading.v1', only(Readout({ label: setting('label'), value: bind('x.value'), detail: bind('x.detail') }), '2x1')),
    value: { value: '22.8°', detail: '54% RH' }, label: 'Indoor' },
  { name: 'Evening', col: 4, row: 5, cols: 2, rows: 1, pkg: pkg('scene', 'fixture.scene.v1', only(Button({ input: 'x', action: 'activate', name: setting('label'), icon: 'sunny' }), '2x1')), value: {}, actions: ['activate'], label: 'Evening' },
  { name: 'All off', col: 6, row: 5, cols: 2, rows: 1, pkg: pkg('scene', 'fixture.scene.v1', only(Button({ input: 'x', action: 'activate', name: setting('label'), icon: 'power' }), '2x1')), value: {}, actions: ['activate'], label: 'All off' },
  { name: 'Living room', col: 8, row: 4, cols: 2, rows: 2, pkg: builtin('light'), input: 'light', value: { isOn: true, level: 64 }, actions: ['setPower', 'setLevel'], label: 'Living room' },
]

const reviewOff: Record<string, object> = {
  'Front door': { locked: false },
  Climate: { isOn: false, mode: 'off' },
  'Bedroom blinds': { level: 0 },
  Media: { state: 'paused' },
  Kitchen: { isOn: false, level: 0 },
  'Living room': { isOn: false, level: 0 },
}

export function iconReviewTiles(on: boolean): Tile[] {
  const blinds = homeTiles.find(tile => tile.name === 'Bedroom blinds')!
  const blindsLayout = only(Slider({ input: 'x', action: 'setLevel', value: bind('x.level'), range: { min: 0, max: 100 },
    name: setting('label'), icon: 'blinds' }), '2x1')
  return [
    ...homeTiles.filter(tile => !['Evening', 'All off', 'Bedroom blinds'].includes(tile.name)).map(tile => !on && reviewOff[tile.name]
      ? { ...tile, value: { ...(tile.value as object), ...reviewOff[tile.name] } } : tile),
    { ...blinds, rows: 1, label: 'Blinds', pkg: pkg('blinds', 'fixture.level.v1', blindsLayout),
      value: on ? blinds.value : reviewOff[blinds.name] },
    ...(['wifi', 'lightbulb'] as const).map((icon, index): Tile => ({
      name: icon, col: 4 + index, row: 5, cols: 1, rows: 1,
      pkg: pkg(icon, 'control.power.v1', only(Switch({ input: 'x', value: bind('x.isOn'), name: setting('label'), icon }), '1x1')),
      value: { isOn: on }, actions: ['setPower'], label: icon,
    })),
    { name: 'Large weather', col: 6, row: 5, cols: 2, rows: 1, iconSize: 48, value: { condition: 'cloudy' },
      pkg: pkg('large-weather', 'weather.forecast.v1', { '2x1': { type: 'stack', axis: 'horizontal', children: weatherIcon(bind('x.condition'), 48) } }),
    },
  ]
}

const playing = { state: 'playing', title: 'Night Drive', artist: 'Analog Coast', artwork: artwork(), duration: 208, position: 79, positionAt: '2026-11-21T09:41:00', volume: 35, isOn: true,
  supports: { play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true, seek: true } }
const idle = { state: 'idle', title: null, artist: null, artwork: null, duration: null, position: null, positionAt: null, volume: 40, isOn: true,
  supports: { play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true } }
const mediaActions = ['previous', 'play', 'pause', 'next', 'setPower', 'setVolume', 'seek']
/** The Sketch Media catalog, drawn on the reference display pitch. */
export function mediaTiles(state: 'playing' | 'idle' | 'long', cover: string | null = null): Tile[] {
  const value = state === 'idle' ? idle : state === 'long'
    ? { ...playing, title: 'Night Drive through the city before the morning comes', artist: 'Analog Coast and the Midnight Orchestra' }
    : playing
  return [
    { col: 0, row: 0, cols: 2, rows: 2 },
    { col: 2.2, row: 0, cols: 4, rows: 2 },
    { col: 0, row: 2.2, cols: 4, rows: 1 },
    { col: 0.1, row: 3.45, cols: 6, rows: 3 },
    { col: 7, row: 0, cols: 4, rows: 4 },
    { col: 11.7, row: 0, cols: 4, rows: 6 },
  ].map(tile => ({
    ...tile, name: `Media ${tile.cols}x${tile.rows}`, pkg: builtin('media'), input: 'media',
    value: cover === 'missing' ? { ...value, artwork: null }
      : cover === 'failed' ? { ...value, artwork: '/display/fixture-media-artwork.svg' }
      : cover === 'available' || (tile.rows !== 1 && tile.cols !== 2) ? value : { ...value, artwork: null },
    nextArtwork: cover === 'failed' ? playing.artwork : undefined,
    actions: mediaActions,
    label: state === 'long' ? 'HomePod Mini in the upstairs living room and dining area' : 'HomePod Mini',
  }))
}

/** /display/fixture?climate: the Climate built-in at 4x4 (mode row, cool selected, fan mode quiet, target 24) beside the 4x2, 2x2 and 2x1 (on and off). */
const cooling = { isOn: true, mode: 'cool', modes: ['off', 'auto', 'heat', 'cool', 'dry', 'fan_only'], action: 'cooling', current: 33.5, target: 24, unit: '°C', min: 16, max: 30, step: 0.5,
  fanMode: 'quiet', fanModes: ['auto', 'quiet', 'low', 'medium', 'high'], swing: 'off', swingModes: ['off', 'vertical'], swingHorizontal: null, swingHorizontalModes: [] }
export const climateTiles: Tile[] = [
  { name: 'Climate 4x4', col: 0, row: 0, cols: 4, rows: 4, pkg: builtin('climate'), input: 'climate', value: cooling, actions: ['setPower', 'setMode', 'setFanMode', 'setTarget'], label: 'Living Room' },
  { name: 'Climate 4x2', col: 4, row: 0, cols: 4, rows: 2, pkg: builtin('climate'), input: 'climate', value: cooling, actions: ['setPower', 'setMode', 'setFanMode', 'setTarget'], label: 'Living Room' },
  { name: 'Climate 2x2', col: 4, row: 2, cols: 2, rows: 2, pkg: builtin('climate'), input: 'climate', value: cooling, actions: ['setPower', 'setMode', 'setFanMode', 'setTarget'], label: 'Primary Bedroom Aircon' },
  { name: 'Climate 2x1', col: 6, row: 2, cols: 2, rows: 1, pkg: builtin('climate'), input: 'climate', value: cooling, actions: ['setPower', 'setMode', 'setFanMode', 'setTarget'], label: 'Primary Bedroom Aircon' },
  { name: 'Climate 2x1 off', col: 6, row: 3, cols: 2, rows: 1, pkg: builtin('climate'), input: 'climate', value: { ...cooling, isOn: false }, actions: ['setPower', 'setMode', 'setFanMode', 'setTarget'], label: 'Bedroom' },
]

function artwork() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3c4f8c"/><stop offset="1" stop-color="#c0603e"/></linearGradient></defs><rect width="256" height="256" fill="url(#g)"/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date('2026-11-21T09:41:00')

export function HomeTile({ tile, index, style }: { tile: Tile; index: number; style: DisplayStyle }) {
  const [value, setValue] = useState(tile.value)
  const input = tile.input ?? 'x'
  const inputs = Object.keys(tile.pkg.inputs)
  const widget: DisplayWidget = { id: ids(index + 1), definitionId: ids(index + 500), settings: { ...(tile.label ? { label: tile.label } : {}), ...tile.settings }, bindings: Object.fromEntries(inputs.map(key => [key, ids(index + 900)])) }
  const state: V1RuntimeWidgetState = {
    instanceId: widget.id, availableActions: (tile.actions ?? []).map(action => ({ inputKey: input, action: action as 'setPower' })),
    inputs: Object.fromEntries(inputs.map(key => [key, { availability: 'ready', receivedAt: now.toISOString(), value: value as never }])),
  }
  const { x, y } = at(tile.col, tile.row)
  return <div data-tile={tile.name} style={{ position: 'absolute', left: x, top: y, ...size(tile.cols, tile.rows), '--hd2-icon': tile.iconSize ? `${tile.iconSize}px` : undefined } as CSSProperties}>
    <WidgetV2 widget={widget} manifest={tile.pkg} cols={tile.cols} rows={tile.rows} style={style} state={state} now={now} locale="en-GB" capabilities={fixtureCapabilities}
      onIntent={intent => setValue((current: unknown) => {
        const args = intent.args as Record<string, unknown>
        const next = { ...(current as Record<string, unknown>) }
        if ('isOn' in args) next.isOn = args.isOn
        if ('level' in args) { next.level = args.level; next.isOn = Number(args.level) > 0 }
        if ('locked' in args) next.locked = args.locked
        if ('target' in args) next.target = args.target
        if ('volume' in args) next.volume = args.volume
        if ('mode' in args) next.mode = args.mode
        if ('fanMode' in args) next.fanMode = args.fanMode
        if (intent.action === 'pause') next.state = 'paused'
        if (intent.action === 'play') next.state = 'playing'
        if (tile.nextArtwork && (intent.action === 'next' || (tile.cols === 2 && intent.action === 'play'))) next.artwork = tile.nextArtwork
        return next
      })} />
  </div>
}

export function HomeFixture({ theme = 'solid-dark', keyColor = defaultDisplayStyle.keyColor, lowPower = false, cornerScale = 1, tiles = homeTiles, width = 800, height = 480 }: {
  theme?: Theme; keyColor?: string; lowPower?: boolean; cornerScale?: number; tiles?: Tile[]; width?: number; height?: number
}) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, keyColor, lowPower, ...partial, cornerScale }
  return <StyledSurface style={style}>
    <div data-board={`home-${theme}`} style={{ position: 'relative', width, height, overflow: 'hidden', ...page }}>
      {tiles.map((tile, index) => <HomeTile key={tile.name} tile={tile} index={index} style={style} />)}
    </div>
  </StyledSurface>
}
