// Templates (ADR-032, HAK-139): the Haku DS "Widget language v2" compositions over the surface-control primitives.
// Each returns layouts by footprint, to spread into `defineWidget({ layouts })`; pick the footprints you want with
// `only`. Authors supply data and names; the system owns the finish, type, spacing and shapes.
import type { V2Expression, V2IconName, V2WidgetNode } from '@haku/contracts'
import {
  and, bind, Button as ButtonNode, eq, Caption, fallback, format, gt, HStack, Icon, Image, includes, Label, ListStepper, match, More, ne, not, or, item, Progress, Repeat, Segmented, Shape, Slider as SliderNode, Spacer, Stepper as StepperNode, Text,
  Title, Toggle, Value, VStack, Well,
} from './index.ts'

type Expr = V2Expression
type Layouts<F extends string> = Record<F, V2WidgetNode>
type NameLines = 1 | 2
/** A template's icon: a named icon, a declared asset, or the icon named by a string setting the Owner picks (ADR-033). */
export type IconRef = V2IconName | { asset: string } | { setting: string }

/** Keeps only the named footprints of a template, for example `only(Switch({...}), '1x1', '2x1')`. */
export function only<F extends string, K extends F>(layouts: Layouts<F>, ...footprints: K[]): Layouts<K> {
  return Object.fromEntries(footprints.map(footprint => [footprint, layouts[footprint]])) as Layouts<K>
}

/** The widget's status while it has one (Sending, Rejected, Stale), shown in a state line in place of the state. */
const status: Expr = { bind: 'status' }

/** A state line's texts with the widget's status taking their place while there is one. */
function withStatus(lines: V2WidgetNode[]): V2WidgetNode[] {
  return [Label(status, { when: status }), ...lines.map(line => ({ ...line, when: line.when === undefined ? not(status) : and(not(status), line.when) }))]
}

/** The state line under a name: one text for on, one for off, so the words are the author's; a group partly on shows its count. */
function stateLine(value: Expr, words: { on: string; off: string }, group?: SwitchOptions['group']) {
  if (!group) return withStatus([Label(words.on, { when: value }), Label(words.off, { when: not(value) })])
  return withStatus([Label(group.count, { when: and(value, group.mixed) }), Label(words.on, { when: and(value, not(group.mixed)) }), Label(words.off, { when: not(value) })])
}
const nameBlock = (name: Expr, supporting: V2WidgetNode[], lines: NameLines = 1) => VStack([Title(name, { lines }), ...supporting], { gap: 0 })
const nameRow = (icon: IconRef, text: V2WidgetNode) => HStack([Icon(icon), text], { gap: 3 })
const namedSurface = (lines: NameLines): { contentLayout?: 'named' } => lines === 2 ? { contentLayout: 'named' } : {}

export type SwitchOptions = {
  input: string
  /** The boolean action, setPower by default. */
  action?: string
  value: Expr
  name: Expr
  /** Maximum name lines on 2×1 and 2×2. Defaults to one. */
  nameLines?: NameLines
  icon: IconRef
  /** The words under the name. */
  state?: { on: string; off: string }
  /** A group of devices: `mixed` is true when only some are on, and `count` reads like "2 of 4". */
  group?: { mixed: Expr; count: Expr }
}

/** A switch: tap anywhere; off is the standard surface and on is lit (1×1 circle, 2×1 pill, 2×2 tile). */
export function Switch(options: SwitchOptions): Layouts<'1x1' | '2x1' | '2x2'> {
  return switchLayouts(options)
}

/** An icon switch: a neutral surface whose icon chip is lit when on. For locks and crowded switch rows. */
export function IconSwitch(options: SwitchOptions): Layouts<'1x1' | '2x1' | '2x2'> {
  return switchLayouts(options, 'chip')
}

function switchLayouts({ input, action = 'setPower', value, name, nameLines = 1, icon, state = { on: 'On', off: 'Off' }, group }: SwitchOptions,
  presentation?: 'chip'): Layouts<'1x1' | '2x1' | '2x2'> {
  const toggle = (content: V2WidgetNode[], compactLines: NameLines = 1) => Toggle(input, action, value, {
    ...(presentation ? { presentation } : {}), content, ...namedSurface(compactLines), ...(group ? { mixed: group.mixed } : {}),
  })
  const nameAndState = () => nameBlock(name, stateLine(value, state, group), nameLines)
  return {
    '1x1': toggle([Icon(icon)]),
    '2x1': toggle([nameRow(icon, nameAndState())], nameLines),
    '2x2': toggle([Icon(icon), nameAndState()]),
  }
}

export type ButtonOptions = {
  input: string
  action: string
  args?: Record<string, Expr>
  name: Expr
  /** Maximum name lines on 2×1 and 2×2. Defaults to one. */
  nameLines?: NameLines
  icon: IconRef
  /** A second line on the 2×2 tile, such as "Scene". */
  detail?: Expr
}

/** A button: tap anywhere; press darkens the surface and sinks it 1 px. */
export function Button({ input, action, args, name, nameLines = 1, icon, detail }: ButtonOptions): Layouts<'1x1' | '2x1' | '2x2'> {
  const button = (content: V2WidgetNode[], compactLines: NameLines = 1) => ButtonNode(input, action, {
    ...(args ? { args } : {}), label: name, content, ...namedSurface(compactLines),
  })
  return {
    '1x1': button([Icon(icon)]),
    '2x1': button([nameRow(icon, nameLines === 2 ? nameBlock(name, [], nameLines) : Title(name, { lines: 1 }))], nameLines),
    '2x2': button([Icon(icon), nameBlock(name, detail === undefined ? [] : [Label(detail)], nameLines)]),
  }
}

export type SliderOptions = {
  input: string
  action: string
  value: Expr
  range: { min: number; max: number; step?: number }
  name: Expr
  /** Maximum name lines on 2×1 and 2×2. Defaults to one. */
  nameLines?: NameLines
  icon: IconRef
  /** How the level reads, such as format.percent(bind('light.level')). Defaults to a percentage; "Off" when missing. */
  reading?: Expr
  /** A line under the name on one-row sliders, such as "Medium". */
  detail?: Expr
  /** A boolean action and the value it toggles, for tap to toggle power. */
  tap?: { action: string; value: Expr }
}

/**
 * A slider: the whole tile is the track and the level is edge-lit. Relative drag anywhere; tap toggles when `tap` is
 * set. 1×2 and 2×2 are vertical; 2×1 and 4×1 horizontal.
 */
export function Slider({ input, action, value, range, name, nameLines = 1, icon, reading, detail, tap }: SliderOptions): Layouts<'1x2' | '2x2' | '2x1' | '4x1'> {
  const shown = reading ?? fallback(format.percent(value), 'Off')
  const level = (size: 'large' | 'small') => [
    Value(shown, { transition: 'numberRoll', when: value, ...(size === 'small' ? { role: 'title' as const } : {}) }),
    Value('Off', { color: 'secondary', when: not(value) }),
  ]
  const slider = (axis: 'horizontal' | 'vertical', content: V2WidgetNode[], compactLines: NameLines = 1) => SliderNode(input, action, value, range, {
    axis, content, ...namedSurface(compactLines), ...(tap ? { tap } : {}),
  })
  return {
    '1x2': slider('vertical', [Icon(icon), Value(reading ?? format.number(value), { role: 'title', transition: 'numberRoll', when: value }), Value('Off', { role: 'title', color: 'secondary', when: not(value) })]),
    '2x2': slider('vertical', [nameBlock(name, withStatus([]), nameLines), ...level('large')]),
    '2x1': slider('horizontal', [nameRow(icon, nameBlock(name, withStatus([Label(shown)]), nameLines))], nameLines),
    '4x1': slider('horizontal', [HStack([
      Icon(icon), nameBlock(name, withStatus(detail === undefined ? [] : [Label(detail)])), Spacer(), ...level('small'),
    ], { gap: 3 })]),
  }
}

export type StepperOptions = {
  input: string
  action: string
  value: Expr
  range: { min: number; max: number; step?: number }
  name: Expr
  /** Maximum name lines on 2×2. Defaults to one. */
  nameLines?: NameLines
  unit?: string
  /** Bounds the resource reports, narrowing `range`: a number's own min, max and step. */
  limits?: { min?: Expr; max?: Expr; step?: Expr }
}

/** A stepper: tap a half, hold to repeat. 2×1 is − value +; 2×2 splits top (name, +) and bottom (value, −). */
export function Stepper({ input, action, value, range, name, nameLines = 1, unit, limits }: StepperOptions): Layouts<'2x1' | '2x2'> {
  const options = { ...(unit ? { unit } : {}), ...(limits ? { limits } : {}) }
  return {
    '2x1': StepperNode(input, action, value, range, { axis: 'horizontal', ...options }),
    '2x2': StepperNode(input, action, value, range, { axis: 'vertical', content: [Title(name, { lines: nameLines })], ...namedSurface(nameLines), ...options }),
  }
}

export type ReadoutOptions = {
  /** The mono label, such as INDOOR. */
  label: Expr
  /** Maximum label lines on 2×2. Defaults to one. */
  nameLines?: NameLines
  value: Expr
  /** A unit set small after the value, such as °C. */
  unit?: Expr
  /** Supporting text: beside the value at 2×1, under it at 2×2. */
  detail?: Expr
  /** A small icon at the trailing edge of the label row. */
  icon?: IconRef
  /** Display words with wrapping in the value slot. */
  words?: boolean
}

/** A readout: a large Geist Light value and a mono label on the surface, no well. */
export function Readout({ label, nameLines = 1, value, unit, detail, icon, words }: ReadoutOptions): Layouts<'2x1' | '2x2'> {
  const heading = (lines: NameLines) => {
    const name = Caption(label, lines === 2 ? { lines } : undefined)
    return icon ? HStack([name, Spacer(), Icon(icon, { size: 'small' })]) : name
  }
  const reading = (lines: NameLines) => words
    ? Title(value, { lines })
    : Value(value, { transition: 'numberRoll', ...(unit === undefined ? {} : { unit }) })
  return {
    '2x1': VStack([
      heading(1),
      HStack([reading(1), Spacer(), ...(detail === undefined ? [] : [Label(detail, { lines: 1 })])], { align: 'end' }),
    ], { gap: 1, justify: 'center' }),
    '2x2': VStack([
      heading(nameLines),
      Spacer(),
      VStack([reading(2), ...(detail === undefined ? [] : [Label(detail, { lines: 1 })])], { gap: 1.5 }),
    ], { gap: 0 }),
  }
}

export type ModeOptions = {
  input: string
  /** The action that takes the mode, in its one text argument. */
  action: string
  /** The current mode. */
  value: Expr
  /** The options: a bind path to a list of text, or an expression such as `default(setting.options, control.modes)`. */
  options: string | Expr
} & Parameters<typeof Segmented>[4]

/**
 * A mode tile 4×1 (HAK-142): a segmented control of up to `limit` options (5 unless given), the current one lit, each a
 * target. A rounded rect (mode tiles are not capsules). Options past the limit wait for the More drawer (HAK-143).
 */
export function Mode({ input, action, value, options, ...rest }: ModeOptions): Layouts<'4x1'> {
  return { '4x1': Segmented(input, action, value, options, rest) }
}

export type SegmentedControlOptions = Omit<ModeOptions, 'limit' | 'arrangement'>

/** Flush segments sized for each footprint. Each takes the first eligible options in source order. */
export function SegmentedControl(config: SegmentedControlOptions): Layouts<'4x1' | '4x2' | '2x2' | '2x1' | '1x1'> {
  const { input, action, value, options, ...rest } = config
  return {
    ...Mode(config),
    '4x2': Segmented(input, action, value, options, { ...rest, limit: 10, arrangement: 'balanced' }),
    '2x2': Segmented(input, action, value, options, { ...rest, limit: 2, arrangement: 'stack' }),
    '2x1': Segmented(input, action, value, options, { ...rest, limit: 2 }),
    '1x1': Segmented(input, action, value, options, { ...rest, limit: 1 }),
  }
}

export type MediaOptions = {
  /** An input bound to media.playback.v1. */
  input: string
  /** An optional mono label over the title; the catalog draws none. */
  label?: Expr
}

/**
 * Media 4×2, as the Media catalog draws it: artwork on the left, the title and artist, three transport targets midway
 * between the text and the bar, and progress that counts forward. The transport targets are regions of the tile, each
 * sized by the 1u guideline. Always tinted (ADR-032): spread `mediaContainer(input)` and `mediaPalette` into the package
 * so the tile takes its colour from the artwork, and a slate while there is none.
 */
export function Media({ input, label }: MediaOptions): Layouts<'4x2'> {
  const field = (name: string) => bind(`${input}.${name}`)
  const idle = eq(field('state'), 'idle')
  // The widget's status (No reply, Stale) takes the artist's line while there is one.
  const details = VStack([
    Title(fallback(field('title'), 'Nothing playing'), { lines: 1, overflow: 'marquee' }),
    Label(status, { lines: 1, overflow: 'marquee', when: status }),
    Label(field('artist'), { lines: 1, overflow: 'marquee', when: and(not(status), not(idle), field('artist')) }),
  ], { gap: 0 })
  return {
    '4x2': HStack([
      Image(field('artwork'), { fit: 'fill' }),
      VStack([
        label === undefined ? details
          : VStack([Caption(label, { lines: 1, overflow: 'marquee', case: 'original', color: 'secondary' }), details], { gap: 1 }),
        // The glyphs take only their own height (their targets reach past the row), so equal spacers centre them
        // between the text and the bar.
        Spacer(),
        HStack([mediaTransport(input)], { gap: 0, justify: 'center' }),
        Spacer(),
        // The position counts forward from the last report while playing.
        mediaProgress(input),
      ], { gap: 0, align: 'stretch' }),
    ], { gap: 3.5, align: 'stretch' }),
  }
}

/** A supported skip button keeps its place while the player is idle. */
export function mediaSkip(input: string, action: 'previous' | 'next'): V2WidgetNode {
  return ButtonNode(input, action, {
    icon: { name: action }, when: bind(`${input}.supports.${action}`), disabled: eq(bind(`${input}.state`), 'idle'),
  })
}

/** Previous, play/pause and next use the same natural spacing at every Media footprint. */
export function mediaTransport(input: string): V2WidgetNode {
  return HStack([mediaSkip(input, 'previous'), mediaPlayPause(input), mediaSkip(input, 'next')],
    { id: 'transport', gap: 0, justify: 'between' })
}

/**
 * Track progress, or an empty track when the player has no timing. With `seek`, the bar scrubs to a position while the
 * player reports `supports.seek` (HAK-161); otherwise it stays read-only.
 */
export function mediaProgress(input: string, showTimes = false, { seek = false } = {}): V2WidgetNode {
  const state = bind(`${input}.state`)
  const position = bind(`${input}.position`)
  const duration = bind(`${input}.duration`)
  return Progress(position, duration, {
    at: bind(`${input}.positionAt`), running: eq(state, 'playing'), showTimes,
    placeholder: or(eq(state, 'idle'), eq(position, null), not(duration)),
    ...(seek ? { input, seek: 'seek', seekable: bind(`${input}.supports.seek`) } : {}),
  })
}

/** Play or pause for a media input: a bare glyph target, or a labelled pill (`pill`) inside a tinted tile. */
export function mediaPlayPause(input: string, { pill = false } = {}): V2WidgetNode {
  const field = (name: string) => bind(`${input}.${name}`)
  const playing = eq(field('state'), 'playing')
  const presentation = pill ? { presentation: 'pill' as const } : {}
  const label = (text: string) => pill ? { label: text } : {}
  return HStack([
    ButtonNode(input, 'play', { icon: { name: 'play' }, ...label('Play'), ...presentation, when: and(field('supports.play'), not(playing)) }),
    ButtonNode(input, 'pause', { icon: { name: 'pause' }, ...label('Pause'), ...presentation, when: and(field('supports.pause'), playing) }),
  ], { gap: 0 })
}

/** The slate a Media tile shows while it has no artwork colour, from the "Custom widget backgrounds" board. */
export const mediaPalette = { media: { light: '#3f4b58', dark: '#3f4b58' } }
/**
 * A Media package's background: while something is playing or paused, the artwork's colour clamped under the satin
 * finish, else the slate; with nothing playing, the system surface.
 */
export const mediaContainer = (input: string) => ({
  background: { kind: 'color' as const, color: bind(`${input}.artwork`), fallback: { palette: 'media' }, when: not(eq(bind(`${input}.state`), 'idle')) },
})

export type ClimateOptions = {
  /** An input with the climate.control.v1 capability. */
  input: string
  /** Shown when the forecast doesn't name its location. */
  name: Expr
  /** The Owner's chosen modes, in order: a list setting whose fixed choices carry the label and icon of each mode. */
  modes: Expr
  /** An optionIcons setting over the unit's modes: the 4×4 chips show the Owner's pick for a mode before its own icon. */
  modeIcons?: string
  /** Maximum name lines on 2×1 and 2×2 (and the 4×2's left half, which is the 2×2). Defaults to one. */
  nameLines?: NameLines
}

/**
 * A climate tile (HAK-144, ADR-032). At 4×2 a power chip, the More button and the name with the unit's mode and room
 * temperature sit on the left; the right half is the target stepper in the split look. At 4×4 the top half has the
 * power chip, name, state and More button; the middle the room temperature beside a row of up to four mode chips; the
 * bottom half is two regions split by a hairline, the fan-mode list stepper on the left (only when the unit reports
 * fan modes and takes setFanMode) and the target stepper on the right. At 2×2 the tile is the 4×2's left half, laid
 * out as the Icon Switch's 2×2 (power chip and More on top, the name and state below); at 2×1 it is laid out as the Icon Switch, a power toggle whose chip shows the
 * mode's glyph beside the name and what it is doing ("Cooling"). The stepper keeps to the unit's own range and step.
 */
export function Climate({ input, name, modes: chosen, modeIcons, nameLines = 1 }: ClimateOptions): Layouts<'2x1' | '2x2' | '4x2' | '4x4'> {
  const field = (name: string) => bind(`${input}.${name}`)
  const isOn = field('isOn')
  // The target in the split look, as a region of the tile: the caption over the value on the divider, + above −.
  const splitTarget = (caption: Expr = 'Target') => StepperNode(input, 'setTarget', field('target'), { min: -100, max: 200, step: 0.5 }, {
    unit: '°', limits: { min: field('min'), max: field('max'), step: field('step') }, presentation: 'split', caption,
  })
  // The unit's HVAC mode, which is its state, rather than hvac_action: many units report idle while they run.
  const modes = [
    ['heat', 'Heat'], ['cool', 'Cool'], ['heat_cool', 'Heat/Cool'], ['auto', 'Auto'], ['dry', 'Dry'], ['fan_only', 'Fan'],
  ] as const
  // A reading of 0° is still a reading, so "reported" is a null check, not a truthiness one.
  const reported = ne(field('current'), null)
  // "Cool · now 33.5°": the mode, then the room temperature when the unit reports one. The widget's status (No reply,
  // Stale) takes the line's place while there is one.
  const state = HStack(withStatus([
    Label('Off', { when: not(isOn), lines: 1 }),
    ...modes.map(([mode, word]) => Label(word, { when: and(isOn, eq(field('mode'), mode)), lines: 1 })),
    // On with no mode yet: just powered on, before the unit reports the mode it came back in.
    Label('On', { when: and(isOn, or(not(field('mode')), eq(field('mode'), 'off'))), lines: 1 }),
    Label('· now', { when: reported, lines: 1 }),
    Label(format.number(field('current'), { digits: 1, unit: '°' }), { when: reported, lines: 1 }),
  ]), { gap: 1 })
  // The 4×4's state line is the mode alone ("Cooling"): the room temperature has its own place in the middle.
  const doing = { heat: 'Heating', cool: 'Cooling', heat_cool: 'Heat/Cool', auto: 'Auto', dry: 'Drying', fan_only: 'Fan' }
  const stateWord = HStack(withStatus([
    Label('Off', { when: not(isOn), lines: 1 }),
    Label(fallback(match(field('mode'), doing), 'On'), { when: isOn, lines: 1 }),
  ]), { gap: 1 })
  // The More button opens the widget's drawer (HAK-143): mode, fan and swing. It draws only when the package declares one.
  const more = More()
  const power = () => Toggle(input, 'setPower', isOn, { presentation: 'chip', icon: { name: 'power' } })
  // A mode chip sends setMode with its mode. The current mode, while the unit is on, sits on the selected disc.
  const modeChip = (selected: boolean) => ButtonNode(input, 'setMode', {
    presentation: 'chip', icon: modeIcons === undefined ? { item: 'icon' } : { item: 'icon', setting: modeIcons }, label: item('label'), args: { mode: item() },
    when: selected ? and(isOn, eq(field('mode'), item())) : not(and(isOn, eq(field('mode'), item()))), ...(selected ? { accent: true } : {}),
  })
  // The glyph of the unit's mode, or power while it is off or names no mode the tile knows.
  const glyphs = { auto: 'climate-auto', heat: 'fire', cool: 'snow', heat_cool: 'heat-cool', dry: 'droplet', fan_only: 'fan' } as const
  const known = or(...Object.keys(glyphs).map(mode => eq(field('mode'), mode)))
  const modeGlyphs = [
    ...Object.entries(glyphs).map(([mode, glyph]) => Icon(glyph, { when: and(isOn, eq(field('mode'), mode)) })),
    Icon('power', { when: not(and(isOn, known)) }),
  ]
  // The 4×2's left half, and the whole 2×2: power chip and More on top, the name and state at the foot.
  const left = () => VStack([
    HStack([power(), Spacer(), more], { gap: 0 }),
    Spacer(),
    nameBlock(name, [state], nameLines),
  ], { gap: 0 })
  const modeRow = Repeat(chosen, 4, HStack([modeChip(true), modeChip(false)], { gap: 0 }), { axis: 'horizontal', gap: 1, where: includes(field('modes'), item()) })
  return {
    // The Icon Switch's 2×1: tap toggles power, the chip shows the mode's glyph (lit while on), long-press opens the drawer.
    '2x1': Toggle(input, 'setPower', isOn, {
      presentation: 'chip', ...namedSurface(nameLines),
      content: [HStack([...modeGlyphs, nameBlock(name, [stateWord], nameLines)], { gap: 3 })],
    }),
    // The 4×2's left half on its own, laid out as the Icon Switch's 2×2: the power chip and More on top, the name and state below.
    '2x2': left(),
    '4x2': HStack([
      left(),
      splitTarget(),
    ], { gap: 0, align: 'stretch' }),
    // The upper half (header, then the room temperature beside the mode row) and the row of regions each take half the tile.
    '4x4': VStack([
      VStack([
      HStack([power(), VStack([Title(name, { lines: 1 }), stateWord], { gap: 0 }), Spacer(), more], { gap: 3.5 }),
      Spacer(),
      HStack([
        VStack([Label('Current', { when: reported, lines: 1 }), Value(format.number(field('current'), { digits: 1, unit: '°' }), { role: 'title', weight: 'medium', when: reported })], { gap: 0 }),
        Spacer(),
        Shape('rule', 'fill'),
        modeRow,
      ], { gap: 4 }),
      ], { gap: 0 }),
      HStack([
        ListStepper(input, 'setFanMode', field('fanMode'), `${input}.fanModes`, {
          presentation: 'split', caption: 'Fan mode', controls: 'leading', when: field('fanModes.0'), labels: { medium: 'Mid' },
        }),
        // The left quadrant stays empty, so the target keeps the right, while the unit reports no fan modes.
        { ...Spacer(), when: not(field('fanModes.0')) },
        splitTarget(),
      ], { gap: 0, align: 'stretch' }),
    ], { gap: 0 }),
  }
}

export type WeatherOptions = {
  /** An input with the weather.forecast.v1 capability. */
  input: string
  name: Expr
  /** Maximum location or name lines on 2×2. Defaults to one. */
  nameLines?: NameLines
}

/** What each condition is called on the tile. */
export const weatherWords: Record<string, string> = {
  sunny: 'Sunny', 'clear-night': 'Clear', 'partly-cloudy': 'Partly cloudy', cloudy: 'Cloudy', fog: 'Fog', rainy: 'Rain',
  pouring: 'Pouring', lightning: 'Lightning', 'lightning-rainy': 'Thunderstorm', snowy: 'Snow', 'snowy-rainy': 'Sleet',
  hail: 'Hail', windy: 'Windy', exceptional: 'Unusual weather',
}

/**
 * The colour a Weather tile takes for each condition (ADR-032), from the Haku DS "Weather colours" board: 9 colours for
 * Home Assistant's 14 conditions, similar ones shared. Each sits inside the background clamp with white text at 4.5:1.
 */
export const weatherColors: Record<string, string> = {
  sunny: '#3f78b0', // Clear
  'clear-night': '#3f4177', // Clear night
  'partly-cloudy': '#4b718b', // Partly cloudy
  cloudy: '#646a70', fog: '#646a70', // Overcast
  rainy: '#59647a', pouring: '#59647a', // Rain
  lightning: '#574477', 'lightning-rainy': '#574477', // Storm
  snowy: '#577782', 'snowy-rainy': '#577782', hail: '#577782', // Snow and ice
  windy: '#3f7773', // Wind
  exceptional: '#914f2f', // Exceptional
}

/** The slate a Weather tile shows while it has no condition. */
export const weatherPalette = { weather: { light: '#59647a', dark: '#59647a' } }
/** A Weather package's background: the condition's colour, else the slate. */
export const weatherContainer = (input: string) => ({
  background: { kind: 'color' as const, color: match(bind(`${input}.condition`), weatherColors), fallback: { palette: 'weather' } },
})

/** The condition glyph. Pass the rendered slot size for a large weather presentation. */
export function weatherIcon(condition: Expr, slotSizePx = 24): V2WidgetNode[] {
  const glyphs: [V2IconName, string[]][] = [
    ['sun', ['sunny']], ['moon', ['clear-night']], ['sun-cloud', ['partly-cloudy']], ['cloud', ['cloudy', 'fog']], ['alert', ['exceptional']],
    ['rain', ['rainy', 'pouring', 'lightning-rainy']], ['flash', ['lightning']], ['snow', ['snowy', 'snowy-rainy', 'hail']], ['wind', ['windy']],
  ]
  const weight = slotSizePx >= 48 ? { fill: true } as const : {}
  return glyphs.map(([icon, conditions]) => Icon(icon, { ...weight, when: conditions.length === 1 ? eq(condition, conditions[0]!) : or(...conditions.map(item => eq(condition, item))) }))
}

/** How many of a column's eight dots light for a chance of rain: one per eighth, the bottom one for any chance at all (listed top first). */
const rainDots = [88, 75, 63, 50, 38, 25, 13, 0]

/**
 * Weather, always tinted by the condition (ADR-032), laid out as the Home board draws it. On the left the place, the
 * condition's glyph, the temperature now and a summary: when rain is next likely ("Rain at 14:00"), else the condition.
 * 4×2 adds a well of the next six hours: the temperature, the chance of rain as eight dots filling the height, and the hour. 2×2 is the left
 * half alone. Spread `weatherContainer(input)` and `weatherPalette` into the package.
 */
export function Weather({ input, name, nameLines = 1 }: WeatherOptions): Layouts<'2x2' | '4x2'> {
  const field = (path: string) => bind(`${input}.${path}`)
  const degrees = (value: Expr) => format.number(value, { digits: 0, unit: '°' })
  const rainAt = field('rainAt')
  const now = (lines: NameLines) => VStack([
    HStack([
      Caption(fallback(field('location'), name), { lines, ...(lines === 2 ? { grow: true } : {}) }),
      ...(lines === 1 ? [Spacer()] : []),
      ...weatherIcon(field('condition')),
    ], { gap: 1, align: 'start' }),
    Spacer(),
    Text(degrees(field('temperature')), { role: 'display', lines: 1, when: field('temperature') }),
    HStack([
      Label('Rain at', { lines: 1, when: rainAt }), Label(format.time(rainAt), { lines: 1, when: rainAt }),
      Label(match(field('condition'), weatherWords), { lines: 1, when: and(not(rainAt), field('condition')) }),
    ], { gap: 1 }),
  ], { gap: 0, align: 'stretch' })
  const chance = item('precipitation')
  const dots = VStack(rainDots.flatMap(above => [
    Shape('circle', 'accent', { when: gt(chance, above) }),
    Shape('circle', 'fillStrong', { when: not(gt(chance, above)) }),
  ]), { gap: 0.5, align: 'center', justify: 'between' })
  const hour = VStack([
    Caption(format.number(item('temperature'), { digits: 0 }), { lines: 1 }),
    dots,
    Caption(format.hour(item('time')), { lines: 1, color: 'secondary' }),
  ], { gap: 2, align: 'center' })
  return {
    '2x2': now(nameLines),
    '4x2': HStack([now(1), Well([Repeat(`${input}.hourly`, 6, hour, { axis: 'horizontal', gap: 0 })])], { gap: 2.5, align: 'stretch' }),
  }
}
