// The Haku DS "Widget language v2 · Final · Templates" boards, rebuilt from the SDK templates with the real renderer
// (HAK-141). Tiles sit at the board's own coordinates (1440 × 880), so a screenshot compares with the Sketch export
// directly. /display/fixture?templates&theme=solid-dark (solid-light, glass-dark, glass-light), &key=%23ffb330.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { V1RuntimeWidgetState, V2CapabilityRegistry, V2ScalarSchema, V2WidgetNode, V2WidgetPackage } from '@haku/contracts'
import { v2StandardCapabilities } from '@haku/contracts'
import { defaultDisplayStyle, StyledSurface, WidgetV2, type DisplayStyle, type DisplayWidget, type LightFeedback } from '@haku/renderer-react'
import { bind, setting, templates } from '@haku/sdk'

const { Button, IconSwitch, Media, Mode, only, Readout, Slider, Stepper, Switch } = templates

/** A weather package tinted by its condition, as the built-ins are: Weather (now) at 2×2, the Hourly forecast at 4×2. */
const weatherPkg = (footprint: '2x2' | '4x2'): V2WidgetPackage => ({
  ...pkg('weather', 'weather.forecast.v1', footprint === '2x2'
    ? only(templates.WeatherNow({ input: 'x', name: setting('label') }), '2x2')
    : only(templates.HourlyForecast({ input: 'x', name: setting('label') }), '4x2')),
  palette: templates.weatherPalette, container: templates.weatherContainer('x'),
})
/** A weather.forecast.v1 report with hours as [hour, temperature] in the display's local time. */
const weatherValue = (condition: string, temperature: number, high: number, low: number, hours: [number, number, number?][], location?: string) => ({
  ...(location ? { location } : {}), condition, temperature, unit: '°C', high, low, humidity: 78, rainAt: null,
  hourly: hours.map(([hour, temp, precipitation = 40]) => ({ time: `2026-11-21T${String(hour).padStart(2, '0')}:00:00`, condition, temperature: temp, precipitation })),
})
/** A Media package tinted from its artwork, as the built-in is. */
const tinted = (base: V2WidgetPackage): V2WidgetPackage => ({ ...base, palette: templates.mediaPalette, container: templates.mediaContainer('x') })

export type Theme = 'solid-dark' | 'solid-light' | 'glass-dark' | 'glass-light'
export const themes: Theme[] = ['solid-dark', 'solid-light', 'glass-dark', 'glass-light']

const bool = { type: 'boolean' } as const
const num = (minimum?: number, maximum?: number) => ({ type: 'number' as const, ...(minimum === undefined ? {} : { minimum }), ...(maximum === undefined ? {} : { maximum }) })
const set = (name: string, schema: V2ScalarSchema) => ({ args: { type: 'object' as const, properties: { [name]: schema }, required: [name] } })
/** Fixture capabilities: a dimmable light, a lock, a network switch, a scene, a set point and a fan. */
export const fixtureCapabilities: V2CapabilityRegistry = {
  ...v2StandardCapabilities,
  'fixture.dimmer.v1': {
    report: { type: 'object', properties: { isOn: bool, level: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['isOn'] },
    actions: { setPower: set('isOn', bool), setLevel: set('level', { type: 'integer', minimum: 0, maximum: 100 }) },
  },
  'fixture.lock.v1': { report: { type: 'object', properties: { locked: bool }, required: ['locked'] }, actions: { setLocked: set('locked', bool) } },
  'fixture.scene.v1': { report: { type: 'object', properties: {} }, actions: { activate: { args: { type: 'object', properties: {} } } } },
  'fixture.setpoint.v1': { report: { type: 'object', properties: { target: num() }, required: ['target'] }, actions: { setTarget: set('target', num(5, 35)) } },
  'fixture.level.v1': {
    report: { type: 'object', properties: { level: { type: 'integer', minimum: 0, maximum: 100 }, detail: { type: 'string', maxLength: 32 } }, required: ['level'] },
    actions: { setLevel: set('level', { type: 'integer', minimum: 0, maximum: 100 }) },
  },
  'fixture.mode.v1': {
    report: { type: 'object', properties: { mode: { type: 'string', maxLength: 8, enum: ['auto', 'cool', 'dry', 'fan'] },
      modes: { type: 'array', maxItems: 4, items: { type: 'string', maxLength: 8, enum: ['auto', 'cool', 'dry', 'fan'] } } }, required: ['mode'] },
    actions: { setMode: set('mode', { type: 'string', maxLength: 8, enum: ['auto', 'cool', 'dry', 'fan'] }) },
  },
  'fixture.reading.v1': {
    report: { type: 'object', properties: { value: { type: 'string', maxLength: 16 }, detail: { type: 'string', maxLength: 32 }, color: { type: 'string', maxLength: 7 } }, required: ['value'] },
    actions: {},
  },
}

type Tile = {
  name: string
  x: number; y: number; cols: number; rows: number
  pkg: V2WidgetPackage
  value?: unknown
  actions?: string[]
  label: string
  pressed?: boolean
  availability?: 'ready' | 'stale' | 'unavailable'
  feedback?: LightFeedback
}

const pkg = (key: string, capability: string, layouts: Record<string, V2WidgetNode>): V2WidgetPackage => ({
  formatVersion: 2, key: `fixture.${key}`, release: '1.0.0', title: key, inputs: { x: { capability } }, settings: { label: { kind: 'text', label: 'Name', default: key } },
  layouts: Object.entries(layouts).map(([footprint, root]) => ({ footprint, root })),
})
const name = setting('label')
const light = Switch({ input: 'x', value: bind('x.isOn'), name, icon: 'lightbulb' })
const lock = IconSwitch({ input: 'x', action: 'setLocked', value: bind('x.locked'), name, icon: 'lock', state: { on: 'Locked', off: 'Unlocked' } })
const wifi = IconSwitch({ input: 'x', value: bind('x.isOn'), name, icon: 'wifi', state: { on: 'Home network', off: 'Off' } })
const night = Button({ input: 'x', action: 'activate', name, icon: 'bedtime' })
const allOff = Button({ input: 'x', action: 'activate', name, icon: 'power', detail: 'Scene' })
const dimmer = Slider({ input: 'x', action: 'setLevel', value: bind('x.level'), range: { min: 0, max: 100 }, name, icon: 'lightbulb', tap: { action: 'setPower', value: bind('x.isOn') } })
const volume = Slider({ input: 'x', action: 'setLevel', value: bind('x.level'), range: { min: 0, max: 100 }, name, icon: 'music_note' })
const fan = Slider({ input: 'x', action: 'setLevel', value: bind('x.level'), range: { min: 0, max: 100 }, name, icon: 'tune', detail: bind('x.detail') })
const heating = Stepper({ input: 'x', action: 'setTarget', value: bind('x.target'), range: { min: 5, max: 35, step: 0.5 }, name, unit: '°' })
const setpoint = Stepper({ input: 'x', action: 'setTarget', value: bind('x.target'), range: { min: 5, max: 35, step: 0.5 }, name })
const indoor = Readout({ label: name, value: bind('x.value'), detail: bind('x.detail') })
const media = Media({ input: 'x' })
const mode = Mode({ input: 'x', action: 'setMode', value: bind('x.mode'), options: 'x.modes' })
// The segmented control's icon looks (HAK-142): icons alone, named by their labels, and icons over their labels.
const modeIcons = { auto: 'thermostat_auto', cool: 'ac_unit', dry: 'water_drop', fan: 'air' } as const
const modeIconOnly = Mode({ input: 'x', action: 'setMode', value: bind('x.mode'), options: 'x.modes', icons: modeIcons, show: 'icon' })
const modeIconLabel = Mode({ input: 'x', action: 'setMode', value: bind('x.mode'), options: 'x.modes', icons: modeIcons, show: 'both' })
const group = Switch({ input: 'x', value: bind('x.isOn'), name, icon: 'lightbulb', group: { mixed: true, count: '2 of 4' } })

const u1 = 70.4, u2 = 148.8, u4 = 305.6, v1 = 69.33, v2 = 146.67
const size = (w: number, h: number) => ({ cols: w === u1 ? 1 : w === u2 ? 2 : 4, rows: h === v1 ? 1 : 2 })

/** Every template tile on the board, at the board's coordinates. */
export const tiles: Tile[] = [
  { name: 'Switch 1×1 · Off', x: 40, y: 52, ...size(u1, v1), pkg: pkg('switch', 'fixture.dimmer.v1', only(light, '1x1')), value: { isOn: false }, actions: ['setPower'], label: 'Light' },
  { name: 'Switch 1×1 · On', x: 134.4, y: 52, ...size(u1, v1), pkg: pkg('switch', 'fixture.dimmer.v1', only(light, '1x1')), value: { isOn: true }, actions: ['setPower'], label: 'Light' },
  { name: 'Switch 2×1 · Off', x: 228.8, y: 52, ...size(u2, v1), pkg: pkg('switch', 'fixture.dimmer.v1', only(light, '2x1')), value: { isOn: false }, actions: ['setPower'], label: 'Hall' },
  { name: 'Switch 2×1 · On', x: 401.6, y: 52, ...size(u2, v1), pkg: pkg('switch', 'fixture.dimmer.v1', only(light, '2x1')), value: { isOn: true }, actions: ['setPower'], label: 'Hall' },
  { name: 'Switch 2×2 · Off', x: 574.4, y: 52, ...size(u2, v2), pkg: pkg('switch', 'fixture.dimmer.v1', only(light, '2x2')), value: { isOn: false }, actions: ['setPower'], label: 'Pendant' },
  { name: 'Switch 2×2 · On', x: 747.2, y: 52, ...size(u2, v2), pkg: pkg('switch', 'fixture.dimmer.v1', only(light, '2x2')), value: { isOn: true }, actions: ['setPower'], label: 'Pendant' },
  { name: 'Icon switch 2×1 · Locked', x: 944, y: 52, ...size(u2, v1), pkg: pkg('lock', 'fixture.lock.v1', only(lock, '2x1')), value: { locked: true }, actions: ['setLocked'], label: 'Front door' },
  { name: 'Icon switch 2×1 · Unlocked', x: 1116.8, y: 52, ...size(u2, v1), pkg: pkg('lock', 'fixture.lock.v1', only(lock, '2x1')), value: { locked: false }, actions: ['setLocked'], label: 'Front door' },
  { name: 'Button 1×1', x: 40, y: 252, ...size(u1, v1), pkg: pkg('button', 'fixture.scene.v1', only(night, '1x1')), value: {}, actions: ['activate'], label: 'Good night' },
  { name: 'Button 2×1', x: 134.4, y: 252, ...size(u2, v1), pkg: pkg('button', 'fixture.scene.v1', only(night, '2x1')), value: {}, actions: ['activate'], label: 'Good night' },
  { name: 'Button 2×1 · Pressed', x: 307.2, y: 252, ...size(u2, v1), pkg: pkg('button', 'fixture.scene.v1', only(night, '2x1')), value: {}, actions: ['activate'], label: 'Good night', pressed: true },
  { name: 'Button 2×2', x: 480, y: 252, ...size(u2, v2), pkg: pkg('button', 'fixture.scene.v1', only(allOff, '2x2')), value: {}, actions: ['activate'], label: 'All off' },
  { name: 'Icon switch 2×2 · On', x: 676.8, y: 252, ...size(u2, v2), pkg: pkg('wifi', 'fixture.dimmer.v1', only(wifi, '2x2')), value: { isOn: true }, actions: ['setPower'], label: 'Wi-Fi' },
  { name: 'Icon switch 2×2 · Off', x: 849.6, y: 252, ...size(u2, v2), pkg: pkg('wifi', 'fixture.dimmer.v1', only(wifi, '2x2')), value: { isOn: false }, actions: ['setPower'], label: 'Wi-Fi' },
  { name: 'Stepper 2×1', x: 1046.4, y: 252, ...size(u2, v1), pkg: pkg('stepper', 'fixture.setpoint.v1', only(setpoint, '2x1')), value: { target: 21.5 }, actions: ['setTarget'], label: 'Heating' },
  { name: 'Slider 1×2 · 40%', x: 40, y: 472, cols: 1, rows: 2, pkg: pkg('dimmer', 'fixture.dimmer.v1', only(dimmer, '1x2')), value: { isOn: true, level: 40 }, actions: ['setLevel', 'setPower'], label: 'Pendant' },
  { name: 'Slider 2×2 · 64%', x: 134.4, y: 472, ...size(u2, v2), pkg: pkg('dimmer', 'fixture.dimmer.v1', only(dimmer, '2x2')), value: { isOn: true, level: 64 }, actions: ['setLevel', 'setPower'], label: 'Pendant' },
  { name: 'Slider 2×2 · Off', x: 307.2, y: 472, ...size(u2, v2), pkg: pkg('dimmer', 'fixture.dimmer.v1', only(dimmer, '2x2')), value: { isOn: false }, actions: ['setLevel', 'setPower'], label: 'Pendant' },
  { name: 'Slider 2×1 · 50%', x: 480, y: 472, ...size(u2, v1), pkg: pkg('volume', 'fixture.level.v1', only(volume, '2x1')), value: { level: 50 }, actions: ['setLevel'], label: 'Volume' },
  { name: 'Slider 4×1 · 30%', x: 652.8, y: 472, ...size(u4, v1), pkg: pkg('fan', 'fixture.level.v1', only(fan, '4x1')), value: { level: 30, detail: 'Medium' }, actions: ['setLevel'], label: 'Fan speed' },
  { name: 'Stepper 2×2', x: 1006.4, y: 472, ...size(u2, v2), pkg: pkg('heating', 'fixture.setpoint.v1', only(heating, '2x2')), value: { target: 22.5 }, actions: ['setTarget'], label: 'Heating' },
  { name: 'Mode 4×1', x: 40, y: 672, ...size(u4, v1), pkg: pkg('mode', 'fixture.mode.v1', only(mode, '4x1')), value: { mode: 'cool', modes: ['auto', 'cool', 'dry', 'fan'] }, actions: ['setMode'], label: 'Mode' },
  { name: 'Readout 2×1', x: 369.6, y: 672, ...size(u2, v1), pkg: pkg('readout', 'fixture.reading.v1', only(indoor, '2x1')), value: { value: '22.8°', detail: '54% RH' }, label: 'Indoor' },
  { name: 'Readout 2×2 · Clock', x: 542.4, y: 672, ...size(u2, v2), pkg: pkg('readout', 'fixture.reading.v1', only(indoor, '2x2')), value: { value: '09:41', detail: 'Saturday 21 Nov' }, label: 'Singapore' },
  { name: 'Media 4×2', x: 715.2, y: 672, ...size(u4, v2), pkg: tinted(pkg('media', 'media.playback.v1', only(media, '4x2'))),
    value: { state: 'playing', title: 'Night Drive', artist: 'Analog Coast', artwork: artwork(), duration: 248, position: 100, positionAt: '2026-11-29T09:41:00.000Z', volume: 40, supports: { play: true, pause: true, next: true, previous: true, setVolume: true } },
    actions: ['previous', 'play', 'pause', 'next'], label: 'Media' },
  // States (ADR-032), below the board.
  { name: 'State · Stale', x: 40, y: 900, ...size(u2, v1), pkg: pkg('switch', 'fixture.dimmer.v1', only(light, '2x1')), value: { isOn: true }, actions: ['setPower'], label: 'Hall', availability: 'stale' },
  { name: 'State · Unavailable', x: 212.8, y: 900, ...size(u2, v1), pkg: pkg('switch', 'fixture.dimmer.v1', only(light, '2x1')), value: { isOn: false }, actions: ['setPower'], label: 'Hall', availability: 'unavailable' },
  { name: 'State · Sending', x: 385.6, y: 900, ...size(u2, v1), pkg: pkg('switch', 'fixture.dimmer.v1', only(light, '2x1')), value: { isOn: false }, actions: ['setPower'], label: 'Hall', feedback: { requested: true, pending: true } },
  { name: 'State · Failed', x: 558.4, y: 900, ...size(u2, v1), pkg: pkg('switch', 'fixture.dimmer.v1', only(light, '2x1')), value: { isOn: false }, actions: ['setPower'], label: 'Hall', feedback: { message: 'Failed', tone: 'danger' } },
  { name: 'State · Read-only', x: 731.2, y: 900, ...size(u2, v1), pkg: pkg('switch', 'fixture.dimmer.v1', only(light, '2x1')), value: { isOn: true }, actions: [], label: 'Hall' },
  { name: 'State · Mixed', x: 904, y: 900, ...size(u2, v1), pkg: pkg('switch', 'fixture.dimmer.v1', only(group, '2x1')), value: { isOn: true }, actions: ['setPower'], label: 'Kitchen' },
  { name: 'State · Mixed 2×2', x: 1076.8, y: 900, ...size(u2, v2), pkg: pkg('switch', 'fixture.dimmer.v1', only(group, '2x2')), value: { isOn: true }, actions: ['setPower'], label: 'Kitchen' },
  // Segmented icon looks, below the states.
  { name: 'Segmented 4×1 · Icons', x: 40, y: 1012, ...size(u4, v1), pkg: pkg('mode', 'fixture.mode.v1', only(modeIconOnly, '4x1')), value: { mode: 'cool', modes: ['auto', 'cool', 'dry', 'fan'] }, actions: ['setMode'], label: 'Mode' },
  { name: 'Segmented 4×1 · Icon and label', x: 369.6, y: 1012, ...size(u4, v1), pkg: pkg('mode', 'fixture.mode.v1', only(modeIconLabel, '4x1')), value: { mode: 'dry', modes: ['auto', 'cool', 'dry', 'fan'] }, actions: ['setMode'], label: 'Mode' },
]

/** The board's placeholder artwork: a blue to rust gradient. */
/** Album artwork as the board draws it: a diagonal gradient (slate blue by default, or the olive "Mushi" cover). */
function artwork(from = '#1f2a36', to = '#8fb0cc') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="256" height="256" fill="url(#g)"/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

const captions: { text: string; x: number; y: number }[] = [
  { text: 'SWITCH  ·  tap anywhere', x: 40, y: 32 }, { text: 'ICON SWITCH  ·  the chip is the state', x: 944, y: 32 },
  { text: 'BUTTON  ·  press darkens and sinks 1 px', x: 40, y: 232 }, { text: 'ICON SWITCH 2×2', x: 676.8, y: 232 }, { text: 'STEPPER 2×1', x: 1046.4, y: 232 },
  { text: 'SLIDER  ·  whole tile is the track, edge-lit level', x: 40, y: 452 }, { text: 'STEPPER 2×2  ·  tap a half', x: 1006.4, y: 452 },
  { text: 'MODE 4×1', x: 40, y: 652 }, { text: 'READOUT  ·  no well', x: 369.6, y: 652 }, { text: 'MEDIA 4×2', x: 715.2, y: 652 },
  { text: 'STATES  ·  stale, unavailable, sending, failed, read-only, mixed', x: 40, y: 880 },
  { text: 'SEGMENTED 4×1  ·  show icon, show both', x: 40, y: 992 },
]

export const pages: Record<Theme, { style: Partial<DisplayStyle>; page: CSSProperties }> = {
  'solid-dark': { style: {}, page: { background: '#0b0c0e' } },
  'solid-light': { style: { appearance: 'light' }, page: { background: '#e9e9e6' } },
  'glass-dark': { style: { surface: 'glass' }, page: { background: 'linear-gradient(to bottom right, #1d3557 0%, #6b3f74 55%, #e0894a 100%)' } },
  'glass-light': { style: { surface: 'glass', appearance: 'light' }, page: { background: 'linear-gradient(to bottom right, #cfe3f2 0%, #f2e7f0 50%, #f3d2b8 100%)' } },
}

const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date('2026-11-29T09:41:00')

/** Holds a tile in its pressed look, for the board's "Pressed" sample. */
function Pressed({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.querySelector('.hd2')?.setAttribute('data-pressed', '') })
  return <div ref={ref} style={{ display: 'contents' }}>{children}</div>
}

/** One tile with live local state, so the controls can be tried in the fixture. */
function TileView({ tile, index, style }: { tile: Tile; index: number; style: DisplayStyle }) {
  const [value, setValue] = useState(tile.value)
  const widget: DisplayWidget = { id: ids(index + 1), definitionId: ids(index + 500), settings: { label: tile.label }, bindings: { x: ids(index + 900) } }
  const state: V1RuntimeWidgetState = {
    instanceId: widget.id, availableActions: (tile.actions ?? []).map(action => ({ inputKey: 'x', action: action as 'setPower' })),
    inputs: { x: { availability: tile.availability ?? 'ready', receivedAt: now.toISOString(), value: value as never } },
  }
  const element = <WidgetV2 widget={widget} manifest={tile.pkg} cols={tile.cols} rows={tile.rows} style={style} state={state} now={now} locale="en-GB" feedback={tile.feedback}
    capabilities={fixtureCapabilities} onIntent={intent => {
      const args = intent.args as Record<string, unknown>
      setValue((current: unknown) => {
        const next = { ...(current as Record<string, unknown>) }
        if ('isOn' in args) { next.isOn = args.isOn; if (args.isOn && next.level === undefined) next.level = 64; if (!args.isOn) delete next.level }
        if ('level' in args) { next.level = args.level; next.isOn = Number(args.level) > 0; if (!next.isOn) delete next.level }
        if ('locked' in args) next.locked = args.locked
        if ('target' in args) next.target = args.target
        if ('mode' in args) next.mode = args.mode
        return next
      })
    }} />
  return <div data-tile={tile.name} style={{ position: 'absolute', left: tile.x, top: tile.y, width: tile.cols === 1 ? u1 : tile.cols === 2 ? u2 : u4, height: tile.rows === 1 ? v1 : v2 }}>
    {tile.pressed ? <Pressed>{element}</Pressed> : element}
  </div>
}

export function TemplatesFixture({ theme = 'solid-dark', keyColor = defaultDisplayStyle.keyColor, lowPower = false, night = false }: { theme?: Theme; keyColor?: string; lowPower?: boolean; night?: boolean }) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, keyColor, lowPower, night, ...partial }
  const ink = style.appearance === 'dark' ? '#fffffff5' : '#101214'
  return <StyledSurface style={style}>
    <div data-board={theme} style={{ position: 'relative', width: 1440, height: 1100, overflow: 'hidden', ...page }}>
      {captions.map(caption => <span key={caption.text} style={{ position: 'absolute', left: caption.x, top: caption.y, color: ink, font: '400 11px/14px "Geist Mono Variable", monospace', whiteSpace: 'pre' }}>{caption.text}</span>)}
      {tiles.map((tile, index) => <TileView key={tile.name} tile={tile} index={index} style={style} />)}
    </div>
  </StyledSurface>
}

/** A package with its own background (ADR-032, HAK-138): a palette colour, or a colour bound from the input. */
const custom = (base: V2WidgetPackage, background: NonNullable<V2WidgetPackage['container']>['background'], color?: string): V2WidgetPackage => ({
  ...base, ...(color ? { palette: { brand: { light: color, dark: color } } } : {}), container: { background },
})
const brand = { kind: 'color' as const, color: { palette: 'brand' } }

/** The Sketch "Custom widget backgrounds · satin" board: the same colours on a dark page, a light page and glass. */
export const customTiles: Tile[] = [
  { name: 'Media · artwork slate', x: 40, y: 60, ...size(u4, v2), pkg: tinted(pkg('media', 'media.playback.v1', only(media, '4x2'))),
    value: { state: 'playing', title: 'Glass Lines', artist: 'Tele', artwork: artwork(), duration: 248, position: 100, positionAt: '2026-11-29T09:41:00.000Z', supports: { play: true, pause: true, next: true, previous: true, setVolume: true } }, actions: ['previous', 'play', 'pause', 'next'], label: 'Media' },
  { name: 'Media · artwork olive', x: 361.6, y: 60, ...size(u4, v2), pkg: tinted(pkg('media', 'media.playback.v1', only(media, '4x2'))),
    value: { state: 'playing', title: 'Mushi', artist: 'Tele', artwork: artwork('#2a2716', '#e0d496'), duration: 248, position: 100, positionAt: '2026-11-29T09:41:00.000Z', supports: { play: true, pause: true, next: true, previous: true, setVolume: true } }, actions: ['previous', 'play', 'pause', 'next'], label: 'Media' },
  { name: 'Weather · drizzle', x: 40, y: 222.67, ...size(u4, v2), pkg: weatherPkg('4x2'), value: weatherValue('rainy', 25, 32, 25, [[8, 26, 80], [9, 27, 70], [10, 29, 45], [11, 30, 30], [12, 31, 15], [13, 31, 5]], 'Singapore'), label: 'Weather' },
  // The drizzle forecast names its location, which the widget shows over its label; the sunny one falls back to the label.
  { name: 'Weather · sunny 2×2', x: 683.2, y: 60, ...size(u2, v2), pkg: weatherPkg('2x2'), value: weatherValue('sunny', 31, 33, 26, []), label: 'Singapore' },
  { name: 'Brand · homelab 2×2', x: 848, y: 60, ...size(u2, v2), pkg: custom(pkg('readout', 'fixture.reading.v1', only(indoor, '2x2')), brand, '#4b3f8c'),
    value: { value: '12/12', detail: 'Proxmox · 3 nodes' }, label: 'Homelab' },
  { name: 'Brand switch · On', x: 1012.8, y: 60, ...size(u2, v1), pkg: custom(pkg('switch', 'fixture.dimmer.v1', only(light, '2x1')), brand, '#4b3f8c'),
    value: { isOn: true }, actions: ['setPower'], label: 'Desk' },
  { name: 'Brand switch · Off', x: 1012.8, y: 137.33, ...size(u2, v1), pkg: custom(pkg('switch', 'fixture.dimmer.v1', only(light, '2x1')), brand, '#4b3f8c'),
    value: { isOn: false }, actions: ['setPower'], label: 'Desk' },
  { name: 'System surface', x: 361.6, y: 222.67, ...size(u2, v2), pkg: pkg('readout', 'fixture.reading.v1', only(indoor, '2x2')), value: { value: 'Theme', detail: 'surface' }, label: 'System' },
]

/** Custom backgrounds in three bands: dark page, light page and glass (?custom). */
export function CustomFixture({ lowPower = false, tinted = false }: { lowPower?: boolean; tinted?: boolean }) {
  const bands: Theme[] = ['solid-dark', 'solid-light', 'glass-dark']
  return <div style={{ width: 1440 }}>
    {bands.map(theme => {
      const { style: partial, page } = pages[theme]
      const style: DisplayStyle = { ...defaultDisplayStyle, lowPower, ...(tinted ? { rendering: 'tinted' as const } : {}), ...partial }
      return <StyledSurface key={theme} style={style}>
        <div data-board={theme} style={{ position: 'relative', height: 400, overflow: 'hidden', ...page }}>
          <span style={{ position: 'absolute', left: 40, top: 32, color: style.appearance === 'dark' ? '#fffffff5' : '#101214', font: '400 11px/14px "Geist Mono Variable", monospace' }}>{theme.toUpperCase()}</span>
          {customTiles.map((tile, index) => <TileView key={tile.name} tile={tile} index={index} style={style} />)}
        </div>
      </StyledSurface>
    })}
  </div>
}
