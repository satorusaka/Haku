// Surface control gestures (ADR-032, HAK-136): stepper debounce and hold to repeat, slider throttling and release,
// and drags on switches that page instead of firing.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { v2StandardCapabilities, type V2CapabilityRegistry, type V2WidgetNode, type V2WidgetPackage } from '@haku/contracts'
import { displayIcons, WidgetV2, type DisplayWidget, type LightFeedback, type WidgetIntent } from '@haku/renderer-react'
import builtins from '@haku/sdk/builtins'

const integer = { type: 'integer', minimum: 0, maximum: 100 } as const
const set = (name: string, schema: object) => ({ args: { type: 'object', properties: { [name]: schema }, required: [name] } })
const capabilities = {
  ...v2StandardCapabilities,
  'light.test-dimmer.v1': {
    report: { type: 'object', properties: { isOn: { type: 'boolean' }, level: integer }, required: ['isOn'] },
    actions: { setPower: set('isOn', { type: 'boolean' }), setLevel: set('level', integer) },
  },
  'test.setpoint.v1': { report: { type: 'object', properties: { target: { type: 'number' } }, required: ['target'] }, actions: { setTarget: set('target', { type: 'number', minimum: 5, maximum: 35 }) } },
} as V2CapabilityRegistry

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const widget: DisplayWidget = { id: id(1), definitionId: id(2), settings: {}, bindings: { x: id(3) } }

function mount(capability: string, footprint: string, root: V2WidgetNode, value: unknown, actions: string[], availability: 'ready' | 'stale' | 'unavailable' = 'ready') {
  const manifest: V2WidgetPackage = { formatVersion: 2, key: 'test.surface', release: '1.0.0', title: 'Test', inputs: { x: { capability } }, settings: {}, layouts: [{ footprint, root }] }
  const intents: WidgetIntent[] = []
  const [cols = 0, rows = 0] = footprint.split('x').map(Number)
  render(<WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} capabilities={capabilities} onIntent={intent => intents.push(intent)}
    state={{ instanceId: widget.id, availableActions: actions.map(action => ({ inputKey: 'x', action: action as 'setPower' })),
      inputs: { x: { availability, receivedAt: '2026-12-03T00:00:00.000Z', value: value as never } } }} />)
  return intents
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('disabled button expressions', () => {
  const button: V2WidgetNode = { type: 'button', input: 'x', action: 'next', label: 'Next',
    disabled: { op: 'compare', cmp: 'eq', args: [{ bind: 'x.state' }, 'idle'] } }
  const layouts: V2WidgetNode[] = [button, { type: 'stack', children: [button] }]

  it.each(layouts)('keeps a $type button available to read without sending an idle command', root => {
    const idle = mount('media.playback.v1', '2x1', root, { state: 'idle' }, ['next'])
    const next = screen.getByRole('button', { name: 'Next' })
    expect(next).toBeVisible()
    fireEvent.click(next)
    expect(idle).toHaveLength(0)

    cleanup()
    const paused = mount('media.playback.v1', '2x1', root, { state: 'paused' }, ['next'])
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(paused.map(intent => intent.action)).toEqual(['next'])
  })
})

describe('stepper', () => {
  const stepper: V2WidgetNode = { type: 'stepper', input: 'x', action: 'setTarget', value: { bind: 'x.target' }, min: 5, max: 35, step: 0.5, unit: '°' }

  it('updates the number at once and sends one command after the taps stop', () => {
    const intents = mount('test.setpoint.v1', '2x1', stepper, { target: 21 }, ['setTarget'])
    const increase = screen.getByRole('button', { name: 'Increase' })
    for (let i = 0; i < 3; i += 1) fireEvent.click(increase)
    expect(screen.getByRole('spinbutton')).toHaveAttribute('aria-valuenow', '22.5')
    act(() => { vi.advanceTimersByTime(450) })
    expect(intents).toHaveLength(0)
    act(() => { vi.advanceTimersByTime(100) })
    expect(intents.map(intent => intent.args)).toEqual([{ target: 22.5 }])
  })

  it('repeats while held and does not step again on release', () => {
    const intents = mount('test.setpoint.v1', '2x1', stepper, { target: 21 }, ['setTarget'])
    const decrease = screen.getByRole('button', { name: 'Decrease' })
    fireEvent.pointerDown(decrease, { clientX: 10, clientY: 10 })
    act(() => { vi.advanceTimersByTime(400 + 120 * 2) })
    fireEvent.pointerUp(decrease)
    fireEvent.click(decrease)
    expect(screen.getByRole('spinbutton')).toHaveAttribute('aria-valuenow', '19.5')
    act(() => { vi.advanceTimersByTime(700) })
    expect(intents.map(intent => intent.args)).toEqual([{ target: 19.5 }])
  })
})

// Climate's 4×2 as 1.1.1 drew it (the default look, a region target stepper with content), kept as a fixture: 1.2.0's own 4×2 uses the split look.
const climate411x42 = {"type":"stack","axis":"horizontal","gap":0,"align":"stretch","children":[{"type":"stack","axis":"vertical","gap":0,"children":[{"type":"toggle","presentation":"chip","icon":{"name":"power"},"input":"climate","action":"setPower","value":{"bind":"climate.isOn"}},{"type":"spacer"},{"type":"stack","axis":"vertical","gap":0,"children":[{"type":"text","role":"title","lines":1,"text":{"bind":"setting.label"}},{"type":"stack","axis":"horizontal","gap":1,"children":[{"type":"text","role":"label","when":{"bind":"status"},"text":{"bind":"status"}},{"type":"text","role":"label","when":{"op":"and","args":[{"op":"not","arg":{"bind":"status"}},{"op":"not","arg":{"bind":"climate.isOn"}}]},"lines":1,"text":"Off"},{"type":"text","role":"label","when":{"op":"and","args":[{"op":"not","arg":{"bind":"status"}},{"op":"and","args":[{"bind":"climate.isOn"},{"op":"compare","cmp":"eq","args":[{"bind":"climate.mode"},"heat"]}]}]},"lines":1,"text":"Heat"},{"type":"text","role":"label","when":{"op":"and","args":[{"op":"not","arg":{"bind":"status"}},{"op":"and","args":[{"bind":"climate.isOn"},{"op":"compare","cmp":"eq","args":[{"bind":"climate.mode"},"cool"]}]}]},"lines":1,"text":"Cool"},{"type":"text","role":"label","when":{"op":"and","args":[{"op":"not","arg":{"bind":"status"}},{"op":"and","args":[{"bind":"climate.isOn"},{"op":"compare","cmp":"eq","args":[{"bind":"climate.mode"},"heat_cool"]}]}]},"lines":1,"text":"Heat/Cool"},{"type":"text","role":"label","when":{"op":"and","args":[{"op":"not","arg":{"bind":"status"}},{"op":"and","args":[{"bind":"climate.isOn"},{"op":"compare","cmp":"eq","args":[{"bind":"climate.mode"},"auto"]}]}]},"lines":1,"text":"Auto"},{"type":"text","role":"label","when":{"op":"and","args":[{"op":"not","arg":{"bind":"status"}},{"op":"and","args":[{"bind":"climate.isOn"},{"op":"compare","cmp":"eq","args":[{"bind":"climate.mode"},"dry"]}]}]},"lines":1,"text":"Dry"},{"type":"text","role":"label","when":{"op":"and","args":[{"op":"not","arg":{"bind":"status"}},{"op":"and","args":[{"bind":"climate.isOn"},{"op":"compare","cmp":"eq","args":[{"bind":"climate.mode"},"fan_only"]}]}]},"lines":1,"text":"Fan"},{"type":"text","role":"label","when":{"op":"and","args":[{"op":"not","arg":{"bind":"status"}},{"op":"and","args":[{"bind":"climate.isOn"},{"op":"or","args":[{"op":"not","arg":{"bind":"climate.mode"}},{"op":"compare","cmp":"eq","args":[{"bind":"climate.mode"},"off"]}]}]}]},"lines":1,"text":"On"},{"type":"text","role":"label","when":{"op":"and","args":[{"op":"not","arg":{"bind":"status"}},{"bind":"climate.current"}]},"lines":1,"text":"· now"},{"type":"text","role":"label","when":{"op":"and","args":[{"op":"not","arg":{"bind":"status"}},{"bind":"climate.current"}]},"lines":1,"text":{"op":"format","value":{"bind":"climate.current"},"style":"number","digits":1,"unit":"°"}}]}]}]},{"type":"stepper","axis":"vertical","unit":"°","limits":{"min":{"bind":"climate.min"},"max":{"bind":"climate.max"},"step":{"bind":"climate.step"}},"content":[{"type":"text","role":"caption","text":"Target"}],"input":"climate","action":"setTarget","value":{"bind":"climate.target"},"min":-100,"max":200,"step":0.5}]} as V2WidgetNode

describe('the default stepper look is unchanged', async () => {
  const { default: builtins } = await import('@haku/sdk/builtins')
  const state = { target: 21 }

  it('keeps the markup of a surface stepper, a vertical region stepper and an inline stepper', () => {
    const inline: V2WidgetNode = { type: 'stack', axis: 'vertical', children: [
      { type: 'text', text: 'Target', role: 'label' },
      { type: 'stepper', input: 'x', action: 'setTarget', value: { bind: 'x.target' }, min: 5, max: 35, step: 0.5 },
    ] }
    mount('test.setpoint.v1', '2x1', { type: 'stepper', input: 'x', action: 'setTarget', value: { bind: 'x.target' }, min: 5, max: 35, step: 0.5, unit: '°' }, state, ['setTarget'])
    const surface = document.body.innerHTML
    cleanup()
    mount('test.setpoint.v1', '2x2', inline, state, ['setTarget'])
    const nested = document.body.innerHTML
    cleanup()
    const report = { isOn: true, mode: 'cool', modes: ['off', 'cool'], action: 'cooling', current: 33.5, target: 29.5, unit: '°C', min: 16, max: 30, step: 0.5 }
    render(<WidgetV2 widget={{ ...widget, bindings: { climate: id(3) } }} manifest={{ ...builtins.climate.package, layouts: [{ footprint: '4x2', root: climate411x42 }] }} cols={4} rows={2} capabilities={capabilities}
      onIntent={() => {}} state={{ instanceId: widget.id, availableActions: ['setPower', 'setTarget'].map(action => ({ inputKey: 'climate', action: action as 'setPower' })),
        inputs: { climate: { availability: 'ready', receivedAt: '2026-12-03T00:00:00.000Z', value: report as never } } }} />)
    const region = document.body.innerHTML
    expect({ surface, nested, region }).toMatchSnapshot()
  })
})

describe('list stepper', () => {
  const fan: V2WidgetNode = { type: 'stepper', input: 'x', action: 'setFanMode', value: { bind: 'x.fanMode' }, options: { bind: 'x.fanModes' } }
  const report = (fanMode: string | null) => ({ isOn: true, unit: '°C', min: 16, max: 30, step: 0.5, fanMode, fanModes: ['auto', 'low', 'high'] })
  const up = () => screen.getByRole('button', { name: 'Next option' })
  const down = () => screen.getByRole('button', { name: 'Previous option' })

  it('moves through its options and sends the option as the argument', () => {
    const intents = mount('climate.control.v1', '2x2', fan, report('low'), ['setFanMode'])
    expect(screen.getByText('Low')).toBeInTheDocument()
    fireEvent.click(up())
    expect(screen.getByText('High')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(700) })
    expect(intents.map(intent => [intent.action, intent.args])).toEqual([['setFanMode', { fanMode: 'high' }]])
  })

  it('does not wrap: the end controls are disabled', () => {
    mount('climate.control.v1', '2x2', fan, report('high'), ['setFanMode'])
    expect(up()).toHaveAttribute('aria-disabled', 'true')
    expect(down()).not.toHaveAttribute('aria-disabled')
    cleanup()
    const intents = mount('climate.control.v1', '2x2', fan, report('auto'), ['setFanMode'])
    expect(down()).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(down())
    act(() => { vi.advanceTimersByTime(700) })
    expect(intents).toHaveLength(0)
  })

  it('steps up to the first option from a value outside the options, and cannot step down', () => {
    const intents = mount('climate.control.v1', '2x2', fan, report('turbo'), ['setFanMode'])
    expect(screen.getByText('Turbo')).toBeInTheDocument()
    expect(down()).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(up())
    act(() => { vi.advanceTimersByTime(700) })
    expect(intents.map(intent => intent.args)).toEqual([{ fanMode: 'auto' }])
  })

  it('steps an inline list stepper the same way, at once', () => {
    const inline: V2WidgetNode = { type: 'stack', axis: 'vertical', children: [fan] }
    const intents = mount('climate.control.v1', '2x2', inline, report('low'), ['setFanMode'])
    fireEvent.click(screen.getByRole('button', { name: 'Previous option' }))
    expect(intents.map(intent => intent.args)).toEqual([{ fanMode: 'auto' }])
  })
})

describe('split stepper', () => {
  const target: V2WidgetNode = { type: 'stepper', input: 'x', action: 'setTarget', value: { bind: 'x.target' }, min: 5, max: 35, step: 0.5, unit: '°',
    presentation: 'split', caption: 'Target' }

  it('draws the caption, the value, the divider on both sides and two controls', () => {
    const intents = mount('test.setpoint.v1', '2x2', target, { target: 24 }, ['setTarget'])
    const split = document.querySelector('.hd2-split') as HTMLElement
    expect(split).toHaveAttribute('data-controls', 'trailing')
    expect(split.querySelector('.hd2-split-caption')).toHaveTextContent('Target')
    expect(split.querySelector('.hd2-value')).toHaveTextContent('24.0°')
    // One hairline on the controls' side (after the value when trailing) and a stub on the opposite edge: nothing behind or beside the value.
    expect(split.querySelectorAll('.hd2-split-rule')).toHaveLength(1)
    expect(split.querySelectorAll('.hd2-split-stub')).toHaveLength(1)
    expect(split.querySelector('.hd2-split-readout')!.nextElementSibling).toHaveClass('hd2-split-rule')
    expect(document.querySelectorAll('.hd2-half')).toHaveLength(2)
    expect(document.querySelector('article')).toHaveAttribute('data-presentation', 'split')
    fireEvent.click(screen.getByRole('button', { name: 'Increase' }))
    act(() => { vi.advanceTimersByTime(700) })
    expect(intents.map(intent => intent.args)).toEqual([{ target: 24.5 }])
  })

  it('puts the controls of a list stepper on the leading edge when asked', () => {
    const fan: V2WidgetNode = { type: 'stepper', input: 'x', action: 'setFanMode', value: { bind: 'x.fanMode' }, options: { bind: 'x.fanModes' },
      presentation: 'split', caption: 'Fan mode', controls: 'leading' }
    mount('climate.control.v1', '2x2', fan, { isOn: true, unit: '°C', min: 16, max: 30, step: 0.5, fanMode: 'quiet', fanModes: ['quiet', 'auto'] }, ['setFanMode'])
    const split = document.querySelector('.hd2-split') as HTMLElement
    expect(split).toHaveAttribute('data-controls', 'leading')
    // Leading controls: the rule comes first, the stub is the lone extra element, and neither sits inside the readout.
    expect(split.firstElementChild).toHaveClass('hd2-split-rule')
    expect(split.querySelectorAll('.hd2-split-readout .hd2-split-rule, .hd2-split-readout .hd2-split-stub')).toHaveLength(0)
    expect(split.querySelector('.hd2-split-caption')).toHaveTextContent('Fan mode')
    expect(split.querySelector('.hd2-value')).toHaveTextContent('Quiet')
    expect(document.querySelectorAll('.hd2-half')).toHaveLength(2)
  })
})

describe('slider', () => {
  const slider: V2WidgetNode = { type: 'slider', input: 'x', action: 'setLevel', value: { bind: 'x.level' }, min: 0, max: 100, step: 1, axis: 'horizontal',
    tap: { action: 'setPower', value: { bind: 'x.isOn' } } }
  const rect = { x: 0, y: 0, left: 0, top: 0, width: 200, height: 70, right: 200, bottom: 70, toJSON: () => ({}) }

  it('drags relative to the whole tile, throttles a light while dragging, and sends the release', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect as DOMRect)
    const intents = mount('light.test-dimmer.v1', '2x1', slider, { isOn: true, level: 20 }, ['setLevel', 'setPower'])
    const track = screen.getByRole('slider')
    fireEvent.pointerDown(track, { clientX: 100, clientY: 30, pointerId: 1 })
    fireEvent.pointerMove(track, { clientX: 120, clientY: 30, pointerId: 1 }) // +10%
    fireEvent.pointerMove(track, { clientX: 140, clientY: 30, pointerId: 1 }) // +20%, inside the throttle window
    expect(track).toHaveAttribute('aria-valuenow', '40')
    expect(intents.map(intent => intent.args)).toEqual([{ level: 30 }])
    act(() => { vi.advanceTimersByTime(300) })
    fireEvent.pointerUp(track, { clientX: 160, clientY: 30, pointerId: 1 }) // +30%
    expect(intents.map(intent => intent.args)).toEqual([{ level: 30 }, { level: 50 }])
    // The released level holds until the report catches up.
    expect(track).toHaveAttribute('aria-valuenow', '50')
  })

  it('toggles power on a tap', () => {
    const intents = mount('light.test-dimmer.v1', '2x1', slider, { isOn: true, level: 20 }, ['setLevel', 'setPower'])
    const track = screen.getByRole('slider')
    fireEvent.pointerDown(track, { clientX: 100, clientY: 30, pointerId: 1 })
    fireEvent.pointerUp(track, { clientX: 101, clientY: 30, pointerId: 1 })
    expect(intents).toEqual([expect.objectContaining({ action: 'setPower', args: { isOn: false } })])
  })
})

describe('switch', () => {
  const toggle: V2WidgetNode = { type: 'toggle', input: 'x', action: 'setPower', value: { bind: 'x.isOn' } }

  it.each(['wifi', 'power'] as const)('keeps the outline-only %s glyph in both 1×1 switch states', name => {
    for (const isOn of [false, true]) {
      const withIcon: V2WidgetNode = { ...toggle, content: [{ type: 'icon', icon: { name } }] }
      mount('light.test-dimmer.v1', '1x1', withIcon, { isOn }, ['setPower'])
      const control = screen.getByRole('switch')
      expect(control).toHaveAttribute('aria-checked', String(isOn))
      expect(control.querySelector('.hd2-switch-mark')).toBeNull()
      expect(control.querySelector('.hd2-icon path')).toHaveAttribute('d', displayIcons[name].regular[0])
      cleanup()
    }
  })

  it.each([true, false])('leaves a named glyph held to fill: %s without a check when the switch is on', fill => {
    mount('light.test-dimmer.v1', '1x1', { ...toggle, content: [{ type: 'icon', icon: { name: 'lock' }, fill }] }, { isOn: true }, ['setPower'])
    const control = screen.getByRole('switch')
    expect(control.querySelector('.hd2-switch-mark')).toBeNull()
    expect(control.querySelector('.hd2-icon')).toHaveAttribute('data-weight', fill ? 'fill' : 'regular')
  })

  it('keeps the separate cue when a switch uses an always-filled transport glyph', () => {
    mount('light.test-dimmer.v1', '1x1', { ...toggle, content: [{ type: 'icon', icon: { name: 'play' } }] }, { isOn: true }, ['setPower'])
    expect(screen.getByRole('switch').querySelector('.hd2-switch-mark')).toHaveAttribute('aria-hidden', 'true')
  })

  it('keeps a bundled SVG viewBox while adding a check when it is on', () => {
    const manifest: V2WidgetPackage = {
      formatVersion: 2, key: 'test.asset-switch', release: '1.0.0', title: 'Asset switch',
      inputs: { x: { capability: 'light.test-dimmer.v1' } }, settings: {},
      assets: { icons: { custom: '<svg viewBox="0 0 32 32"><path d="M0 0h32v32H0z"/></svg>' } },
      layouts: [{ footprint: '1x1', root: { ...toggle, content: [{ type: 'icon', icon: { asset: 'custom' } }] } }],
    }
    render(<WidgetV2 widget={widget} manifest={manifest} cols={1} rows={1} capabilities={capabilities}
      state={{ instanceId: widget.id, availableActions: [], inputs: { x: {
        availability: 'ready', receivedAt: '2026-12-03T00:00:00.000Z', value: { isOn: true },
      } } }} />)
    expect(document.querySelector('.hd2-switch-glyph svg[viewBox="0 0 32 32"]')).toBeInTheDocument()
    expect(document.querySelector('.hd2-switch-mark')).toHaveAttribute('viewBox', '0 0 24 24')
  })

  it('leaves a lit 1×1 chip to its chip fill instead of adding a check', () => {
    mount('light.test-dimmer.v1', '1x1', { ...toggle, presentation: 'chip', content: [{ type: 'icon', icon: { name: 'play' } }] }, { isOn: true }, ['setPower'])
    const control = screen.getByRole('switch')
    expect(control.querySelector('.hd2-chip[data-lit]')).toBeInTheDocument()
    expect(control.querySelector('.hd2-switch-mark')).toBeNull()
  })

  it('fires on a tap but not when a drag starts on it', () => {
    const intents = mount('light.test-dimmer.v1', '2x1', toggle, { isOn: false }, ['setPower'])
    const surface = screen.getByRole('switch')
    fireEvent.pointerDown(surface, { clientX: 10, clientY: 10 })
    fireEvent.pointerMove(surface, { clientX: 60, clientY: 12 })
    fireEvent.click(surface)
    expect(intents).toHaveLength(0)
    fireEvent.pointerDown(surface, { clientX: 10, clientY: 10 })
    fireEvent.click(surface)
    expect(intents.map(intent => intent.args)).toEqual([{ isOn: true }])
  })
})

describe('named compact switch', () => {
  const label = 'Front entrance pendant lights'
  const states: { text: string; on: boolean; availability?: 'stale'; feedback?: LightFeedback }[] = [
    { text: 'On', on: true },
    { text: 'Off', on: false },
    { text: 'Sending', on: true, feedback: { pending: true } },
    { text: 'Stale', on: false, availability: 'stale' },
    { text: 'Failed', on: true, feedback: { message: 'Failed', tone: 'danger' } },
  ]

  it.each(states)('keeps the full accessible name and a separate $text line', ({ text, on, availability, feedback }) => {
    const instance = { ...widget, settings: { label }, bindings: { control: id(3) } }
    const onIntent = vi.fn()
    const root = builtins['icon-switch'].package
    render(<WidgetV2 widget={instance} manifest={root} cols={2} rows={1} feedback={feedback} onIntent={onIntent}
      state={{ instanceId: instance.id, availableActions: [{ inputKey: 'control', action: 'setPower' }],
        inputs: { control: { availability: availability ?? 'ready', receivedAt: '2026-12-05T00:00:00.000Z', value: { isOn: on } } } }} />)
    const control = screen.getByRole('switch', { name: label })
    expect(control.querySelector('.hd2-surface-content')).toHaveAttribute('data-layout', 'named')
    expect(screen.getByText(label)).toHaveAttribute('title', label)
    expect(control.querySelector('[data-role="label"]')).toHaveTextContent(text)
    fireEvent.click(control)
    expect(onIntent).toHaveBeenCalledTimes(availability === 'stale' ? 0 : 1)
  })
})

describe('states', () => {
  const toggle: V2WidgetNode = { type: 'toggle', input: 'x', action: 'setPower', value: { bind: 'x.isOn' } }
  const article = () => document.querySelector('article.hd2')!

  it('shows a stale switch that reports on as a dimmed outline, not lit', () => {
    mount('light.test-dimmer.v1', '2x1', toggle, { isOn: true }, ['setPower'], 'stale')
    expect(article()).toHaveAttribute('data-state', 'stale')
    expect(article()).not.toHaveAttribute('data-lit')
    expect(article()).toHaveAttribute('data-lit-outline')
    expect(screen.getByRole('status')).toHaveTextContent('Stale')
  })

  it('reads a partly-on group as mixed', () => {
    mount('light.test-dimmer.v1', '2x1', { ...toggle, mixed: true }, { isOn: true }, ['setPower'])
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'mixed')
    expect(article()).toHaveAttribute('data-mixed')
    expect(article()).not.toHaveAttribute('data-lit')
  })

  it('shows a read-only switch as a lit readout with no switch to press', () => {
    const intents = mount('light.test-dimmer.v1', '2x1', toggle, { isOn: true }, [])
    expect(article()).toHaveAttribute('data-state', 'readonly')
    expect(article()).toHaveAttribute('data-lit')
    expect(article()).not.toHaveAttribute('data-interactive')
    expect(screen.queryByRole('switch')).toBeNull()
    fireEvent.click(article())
    expect(intents).toHaveLength(0)
  })
})

describe('climate tile (HAK-144)', async () => {
  const { default: builtins } = await import('@haku/sdk/builtins')
  const climate = builtins.climate.package
  const report = { isOn: true, mode: 'cool', modes: ['off', 'cool'], action: 'cooling', current: 33.5, target: 29.5, unit: '°C', min: 16, max: 30, step: 0.5 }

  function mountClimate(value: unknown, actions: string[]) {
    const intents: WidgetIntent[] = []
    render(<WidgetV2 widget={{ ...widget, bindings: { climate: id(3) } }} manifest={climate} cols={4} rows={2} capabilities={capabilities}
      onIntent={intent => intents.push(intent)} state={{ instanceId: widget.id, availableActions: actions.map(action => ({ inputKey: 'climate', action: action as 'setPower' })),
        inputs: { climate: { availability: 'ready', receivedAt: new Date().toISOString(), value: value as never } } }} />)
    return intents
  }

  it('turns the unit off from its chip and keeps the target stepper in the unit\'s range', () => {
    const intents = mountClimate(report, ['setPower', 'setTarget'])
    fireEvent.click(screen.getByRole('switch', { name: 'Living Room power' }))
    expect(intents.map(intent => [intent.action, intent.args])).toEqual([['setPower', { isOn: false }]])
    const spin = screen.getByRole('spinbutton')
    expect(spin).toHaveAttribute('aria-valuemax', '30')
    fireEvent.click(screen.getByRole('button', { name: 'Increase' }))
    fireEvent.click(screen.getByRole('button', { name: 'Increase' }))
    expect(spin).toHaveAttribute('aria-valuenow', '30')
    act(() => { vi.advanceTimersByTime(700) })
    expect(intents.at(-1)).toMatchObject({ action: 'setTarget', args: { target: 30 } })
    expect(screen.getByText('Cool')).toBeInTheDocument()
    expect(screen.getByText('33.5°')).toBeInTheDocument()
  })

  it('shows the HVAC mode, not hvac_action, while the unit is on', () => {
    mountClimate({ ...report, mode: 'cool', action: 'idle' }, ['setPower', 'setTarget'])
    expect(screen.getByText('Cool')).toBeInTheDocument()
    expect(screen.queryByText('Idle')).toBeNull()
  })

  it('shows power as a readout without the action', () => {
    mountClimate({ ...report, isOn: false, action: 'off' }, [])
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.getByText('Off')).toBeInTheDocument()
  })
})

describe('tinted media (ADR-032)', async () => {
  const { default: builtins } = await import('@haku/sdk/builtins')
  const media = builtins.media.package
  const report = { state: 'playing', title: 'Glass Lines', artist: 'Tele', artwork: null, supports: { play: true, pause: true, next: true, previous: true, setVolume: false } }

  it('is tinted with the slate while there is no artwork, and pauses from its transport', () => {
    const intents: WidgetIntent[] = []
    render(<WidgetV2 widget={{ ...widget, bindings: { media: id(3) } }} manifest={media} cols={4} rows={2} capabilities={capabilities}
      onIntent={intent => intents.push(intent)} state={{ instanceId: widget.id, availableActions: ['play', 'pause'].map(action => ({ inputKey: 'media', action: action as 'setPower' })),
        inputs: { media: { availability: 'ready', receivedAt: new Date().toISOString(), value: report as never } } }} />)
    const article = document.querySelector('article.hd2') as HTMLElement
    expect(article).toHaveAttribute('data-on', 'custom')
    expect(article.style.getPropertyValue('--hd2-custom')).toMatch(/#[0-9a-f]{6}/)
    fireEvent.click(screen.getByRole('button', { name: 'Now playing pause' }))
    expect(intents.map(intent => intent.action)).toEqual(['pause'])
    expect(screen.queryByRole('button', { name: 'Now playing play' })).toBeNull()
  })
})

describe('status in the state line', async () => {
  const { default: builtins } = await import('@haku/sdk/builtins')
  const light = builtins.light.package
  const mountLight = (cols: number, rows: number, feedback: object, value: object = { isOn: true, level: 49 }) => {
    const intents: unknown[] = []
    render(<WidgetV2 widget={{ ...widget, bindings: { light: id(4) }, settings: { label: 'Light' } }} manifest={light} cols={cols} rows={rows}
      capabilities={capabilities} feedback={feedback} onIntent={intent => intents.push(intent)}
      state={{ instanceId: widget.id, availableActions: [{ inputKey: 'light', action: 'setPower' }, { inputKey: 'light', action: 'setLevel' }],
        inputs: { light: { availability: 'ready', receivedAt: new Date().toISOString(), value: value as never } } }} />)
    return intents
  }

  it('shows Rejected under the name instead of a tag over the value', () => {
    mountLight(4, 1, { message: 'Rejected', tone: 'danger' })
    expect(screen.getByText('Rejected')).toHaveAttribute('data-status-tone', 'danger')
    expect(document.querySelector('.hd-light-status')).toBeNull()
  })

  it('replaces On with Sending on a switch, and a tap still goes through', () => {
    const intents = mountLight(2, 1, { requested: false, pending: true }, { isOn: true })
    expect(screen.getByText('Sending')).toBeInTheDocument()
    expect(screen.queryByText('On')).toBeNull()
    fireEvent.click(screen.getByRole('switch'))
    expect(intents).toHaveLength(1)
  })
})

describe('tinted weather (ADR-032)', async () => {
  const { default: builtins } = await import('@haku/sdk/builtins')
  const weather = builtins.weather.package
  const report = (condition: string | null, rainAt: string | null = null) => ({
    condition, temperature: 25.4, unit: '°C', high: 32, low: 24, humidity: 78, rainAt,
    hourly: [8, 9, 10, 11, 12, 13, 14].map(hour => ({ time: `2026-12-01T${String(hour).padStart(2, '0')}:00:00`, condition: 'rainy', temperature: 20 + hour, precipitation: hour === 8 ? 40 : 0 })),
  })
  const mountWeather = (value: unknown, cols = 4) => render(<WidgetV2 widget={{ ...widget, bindings: { weather: id(3) }, settings: { label: 'Singapore' } }} manifest={weather}
    cols={cols} rows={2} capabilities={capabilities} locale="en-GB"
    state={{ instanceId: widget.id, availableActions: [], inputs: { weather: { availability: 'ready', receivedAt: new Date().toISOString(), value: value as never } } }} />)
  const tint = () => (document.querySelector('article.hd2') as HTMLElement).style.getPropertyValue('--hd2-custom')

  it('takes its colour from the condition and shows the next six hours with the chance of rain as eight dots', () => {
    mountWeather(report('rainy'))
    expect(document.querySelector('article.hd2')).toHaveAttribute('data-on', 'custom')
    const rainy = tint()
    expect(screen.getByText('25°')).toBeInTheDocument()
    expect(screen.getByText('Rain')).toBeInTheDocument()
    expect(screen.getByText('08')).toBeInTheDocument()
    expect(screen.getByText('13')).toBeInTheDocument()
    expect(screen.queryByText('14')).toBeNull()
    // 40% lights four of 08's eight dots; 0% lights none of the other hours'.
    expect(document.querySelectorAll('.hd2-well .hd2-shape').length).toBe(48)
    expect([...document.querySelectorAll('.hd2-well .hd2-shape')].filter(dot => (dot as HTMLElement).style.background.includes('accent')).length).toBe(4)
    document.body.innerHTML = ''
    mountWeather(report('sunny'), 2)
    expect(tint()).not.toBe(rainy)
    expect(screen.getByText('Sunny')).toBeInTheDocument()
  })

  it('says when rain is next likely in place of the condition', () => {
    mountWeather(report('cloudy', '2026-12-01T14:00:00'), 2)
    expect(screen.getByText('Rain at')).toBeInTheDocument()
    expect(screen.getByText('14:00')).toBeInTheDocument()
    expect(screen.queryByText('Cloudy')).toBeNull()
  })

  it('stays tinted with the slate when the condition is unknown', () => {
    mountWeather(report(null), 2)
    expect(document.querySelector('article.hd2')).toHaveAttribute('data-on', 'custom')
    expect(tint()).toMatch(/#[0-9a-f]{6}/)
  })
})

describe('nested regions', () => {
  const stepper: V2WidgetNode = { type: 'stepper', axis: 'vertical', input: 'x', action: 'setTarget', value: { bind: 'x.target' }, min: 16, max: 30, step: 0.5, unit: '°',
    content: [{ type: 'text', text: 'Target', role: 'label' }] }
  const power: V2WidgetNode = { type: 'toggle', input: 'x', action: 'setPower', value: { bind: 'x.isOn' }, content: [{ type: 'text', text: 'Power', role: 'label' }] }
  const root: V2WidgetNode = { type: 'stack', axis: 'vertical', children: [
    { type: 'stack', axis: 'horizontal', children: [stepper, power] },
  ] }
  const report = { isOn: true, unit: '°C', min: 16, max: 30, step: 0.5, target: 21 }

  it('steps up in the upper half and down in the lower half, and the sibling region keeps its own control', () => {
    const intents = mount('climate.control.v1', '4x2', root, report, ['setTarget', 'setPower'])
    fireEvent.click(screen.getByRole('button', { name: 'Increase' }))
    act(() => { vi.advanceTimersByTime(700) })
    fireEvent.click(screen.getByRole('button', { name: 'Decrease' }))
    fireEvent.click(screen.getByRole('button', { name: 'Decrease' }))
    act(() => { vi.advanceTimersByTime(700) })
    expect(intents.map(intent => [intent.action, intent.args])).toEqual([['setTarget', { target: 21.5 }], ['setTarget', { target: 20.5 }]])
    intents.length = 0
    fireEvent.click(screen.getByText('Power'))
    expect(intents.map(intent => [intent.action, intent.args])).toEqual([['setPower', { isOn: false }]])
  })

  it('renders the markup the region geometry selectors in style.css key on', () => {
    mount('climate.control.v1', '4x2', root, report, ['setTarget', 'setPower'])
    const tile = document.querySelector('.hd2') as HTMLElement
    const column = tile.querySelector(':scope > .hd2-stack') as HTMLElement
    expect(column.getAttribute('data-axis')).not.toBe('horizontal')
    const row = column.querySelector(':scope > .hd2-stack') as HTMLElement
    expect(row).toHaveAttribute('data-axis', 'horizontal')
    expect(row.matches(':has(> .hd2-region)')).toBe(true)
    expect(row!.querySelectorAll(':scope > .hd2-region')).toHaveLength(2)
    expect(row.firstElementChild).toHaveAttribute('data-control', 'stepper')
  })
})

describe('climate 1.4.0', async () => {
  const { default: builtins } = await import('@haku/sdk/builtins')
  const base = { isOn: true, mode: 'cool', modes: ['off', 'cool', 'heat', 'fan_only', 'auto'], current: 31.5, target: 24, unit: '°C', min: 16, max: 30, step: 0.5, fanMode: 'quiet', fanModes: ['quiet', 'auto'] }
  const all = ['setPower', 'setTarget', 'setMode', 'setFanMode']
  function climate(footprint: '4x4' | '4x2', report: Record<string, unknown>, actions = all, settings: Record<string, string[] | Record<string, string>> = {}) {
    const intents: WidgetIntent[] = []
    const [cols = 0, rows = 0] = footprint.split('x').map(Number)
    render(<WidgetV2 widget={{ ...widget, bindings: { climate: id(3) }, settings }} manifest={builtins.climate.package} cols={cols} rows={rows} capabilities={capabilities}
      onIntent={intent => intents.push(intent)} state={{ instanceId: widget.id, availableActions: actions.map(action => ({ inputKey: 'climate', action: action as 'setPower' })),
        inputs: { climate: { availability: 'ready', receivedAt: '2026-12-03T00:00:00.000Z', value: report as never } } }} />)
    return intents
  }
  const chips = () => [...document.querySelectorAll<HTMLElement>('.hd2-button[data-presentation="chip"]')]

  it('draws the mode chips in the setting order, only the modes the unit offers', () => {
    climate('4x4', base)
    expect(chips().map(chip => chip.getAttribute('aria-label'))).toEqual(['Auto', 'Heat', 'Fan', 'Cool'])
    cleanup()
    climate('4x4', base, all, { modes: ['dry', 'cool'] })
    expect(chips().map(chip => chip.getAttribute('aria-label'))).toEqual(['Cool'])
  })

  it('puts the current mode on the selected disc only while the unit is on', () => {
    climate('4x4', base)
    expect(chips().filter(chip => chip.hasAttribute('data-accent')).map(chip => chip.getAttribute('aria-label'))).toEqual(['Cool'])
    expect(chips().find(chip => chip.hasAttribute('data-accent'))).toHaveAttribute('aria-pressed', 'true')
    // The glyph stays Regular (outline).
    expect(document.querySelectorAll('.hd2-button[data-presentation="chip"] svg').length).toBe(4)
    cleanup()
    climate('4x4', { ...base, isOn: false })
    expect(chips()).toHaveLength(4)
    expect(chips().some(chip => chip.hasAttribute('data-accent'))).toBe(false)
  })

  it('a mode chip shows the icon the Owner picked for that mode in modeIcons, as the drawer does', () => {
    const glyph = (name: string) => screen.getByRole('button', { name }).querySelector('svg')?.innerHTML
    climate('4x4', base)
    const heat = glyph('Heat')
    const cool = glyph('Cool')
    cleanup()
    climate('4x4', base, all, { modeIcons: { cool: 'fire' } })
    expect(glyph('Cool')).toBe(heat)
    expect(glyph('Cool')).not.toBe(cool)
    expect(glyph('Heat')).toBe(heat)
  })

  it('sends setMode with the chip mode and names the chip for screen readers', () => {
    const intents = climate('4x4', base)
    fireEvent.click(screen.getByRole('button', { name: 'Heat' }))
    expect(intents.map(intent => [intent.action, intent.args])).toEqual([['setMode', { mode: 'heat' }]])
  })

  it('shows the fan stepper only with fanModes and setFanMode, and the target keeps stepping', () => {
    climate('4x4', base)
    expect(screen.getAllByRole('spinbutton')).toHaveLength(2)
    cleanup()
    climate('4x4', { ...base, fanModes: undefined, fanMode: null })
    expect(screen.getAllByRole('spinbutton')).toHaveLength(1)
    cleanup()
    const intents = climate('4x4', base, ['setPower', 'setTarget', 'setMode'])
    expect(screen.queryByRole('button', { name: 'Next option' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Increase' }))
    act(() => { vi.advanceTimersByTime(700) })
    expect(intents.map(intent => intent.args)).toEqual([{ target: 24.5 }])
  })

  it('captions the steppers and capitalises the fan mode', () => {
    climate('4x4', base)
    const captions = [...document.querySelectorAll('.hd2-split-caption')].map(node => node.textContent)
    expect(captions).toEqual(['Fan mode', 'Target'])
    expect(document.querySelector('.hd2-split[data-controls="leading"] .hd2-value')).toHaveTextContent('Quiet')
  })

  it('captions the current temperature in sentence case, like the stepper captions', () => {
    climate('4x4', base)
    const current = [...document.querySelectorAll('.hd2-text')].find(node => node.textContent === 'Current')
    expect(current).toHaveAttribute('data-role', 'label')
  })

  it('gives the upper half and the row of regions equal shares of the 4×4', () => {
    // The rule is read from style.css, minus the theme root the test DOM does not have.
    const css = readFileSync(resolve(process.cwd(), '../../packages/renderer-react/src/style.css'), 'utf8')
    const rule = css.match(/^\[data-haku-display-theme\] (\.hd2 > \.hd2-stack:not\(\[data-axis="horizontal"\]\):has\(> \.hd2-stack\[data-axis="horizontal"\] > \.hd2-region\) > \.hd2-stack:not\(:has\(> \.hd2-region\)\)) \{ flex: 1 1 0/m)
    expect(rule).not.toBeNull()
    climate('4x4', base)
    const root = document.querySelector('.hd2 > .hd2-stack') as HTMLElement
    const [top, row] = [...root.children] as HTMLElement[]
    expect(root.children).toHaveLength(2)
    expect([...document.querySelectorAll(rule![1]!)]).toEqual([top])
    expect(row!.querySelectorAll(':scope > .hd2-region')).toHaveLength(2)
    cleanup()
    climate('4x2', base)
    expect(document.querySelectorAll(rule![1]!)).toHaveLength(0)
  })

  it('draws the More button where the gear was on the 4×4 and the 4×2 (1.3.0)', () => {
    for (const footprint of ['4x4', '4x2'] as const) {
      climate(footprint, base)
      expect(screen.getAllByRole('button', { name: /^More settings for / }), footprint).toHaveLength(1)
      const gearPath = displayIcons.settings.regular[0]
      expect([...document.querySelectorAll('svg path')].filter(path => path.getAttribute('d') === gearPath), footprint).toHaveLength(0)
      cleanup()
    }
  })
})

describe('mode 1.4.0', async () => {
  const { default: builtins } = await import('@haku/sdk/builtins')
  const seven = ['auto', 'cool', 'heat', 'dry', 'fan_only', 'low', 'high']
  function mode(report: Record<string, unknown>, settings: Record<string, string[] | Record<string, string>> = {}) {
    const intents: WidgetIntent[] = []
    render(<WidgetV2 widget={{ ...widget, bindings: { control: id(3) }, settings: settings as never }} manifest={builtins.mode.package} cols={4} rows={1} capabilities={capabilities}
      onIntent={intent => intents.push(intent)} state={{ instanceId: widget.id, availableActions: [{ inputKey: 'control', action: 'setMode' as 'setPower' }],
        inputs: { control: { availability: 'ready', receivedAt: '2026-12-03T00:00:00.000Z', value: report as never } } }} />)
    return intents
  }
  const labels = () => screen.queryAllByRole('radio').map(radio => radio.textContent)

  it('follows the device when the options are left alone: its first five, in its order', () => {
    mode({ mode: 'heat', modes: seven })
    // No names of its own: the device's text, unless its report names an option (ADR-036).
    expect(labels()).toEqual(['auto', 'cool', 'heat', 'dry', 'fan_only'])
  })

  it('keeps a chosen order', () => {
    mode({ mode: 'eco', modes: ['eco', 'away', 'auto'] }, { options: ['away', 'eco'] })
    expect(labels()).toEqual(['away', 'eco'])
  })

  it('skips a mode the device dropped', () => {
    mode({ mode: 'eco', modes: ['eco', 'auto'] }, { options: ['away', 'eco', 'auto'] })
    expect(labels()).toEqual(['eco', 'auto'])
  })

  it('lights only the current option and keeps the device text as the label', () => {
    mode({ mode: 'heat', modes: seven.slice(0, 5) })
    const lit = screen.queryAllByRole('radio').filter(radio => radio.getAttribute('aria-checked') === 'true')
    expect(lit.map(radio => radio.textContent)).toEqual(['heat'])
    expect(screen.queryAllByRole('radio')).toHaveLength(5)
  })

  it('draws the icon and name the device reports over the label, and the label alone where it reports none (HAK-153)', () => {
    mode({ mode: 'low', modes: ['cool', 'heat_cool', 'low', 'Turbo'], icons: { cool: 'snow', heat_cool: 'heat-cool' }, labels: { cool: 'cool', heat_cool: 'Heat/Cool' } })
    const segment = (name: string) => screen.getByRole('radio', { name })
    for (const name of ['cool', 'Heat/Cool']) {
      expect(segment(name).querySelector('svg')).not.toBeNull()
      expect(segment(name)).toHaveAttribute('data-show', 'both')
    }
    for (const name of ['low', 'Turbo']) {
      expect(segment(name).querySelector('svg')).toBeNull()
      expect(segment(name)).toHaveAttribute('data-show', 'label')
    }
  })

  it('guesses no icon from an option name: a fan preset called auto draws none', () => {
    mode({ mode: 'auto', modes: ['auto', 'sleep'] })
    expect(screen.getByRole('radio', { name: 'auto' }).querySelector('svg')).toBeNull()
  })

  it('fills up to five from a long device list and keeps filling after the dropped modes are skipped', () => {
    mode({ mode: 'auto', modes: seven })
    expect(labels()).toHaveLength(5)
    cleanup()
    // The limit applies after the filter: two of the chosen seven are gone, the five still reported all show.
    mode({ mode: 'auto', modes: ['a', 'b', 'c', 'd', 'e', 'f'] }, { options: ['gone', 'a', 'b', 'gone2', 'c', 'd', 'e', 'f'] })
    expect(labels()).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  describe('the tile CSS for a repeat of options (Mode 1.1.0, still drawn for revisions published with it)', () => {
    // The rules are read from style.css, minus the theme root the test DOM does not have.
    const css = readFileSync(resolve(process.cwd(), '../../packages/renderer-react/src/style.css'), 'utf8')
    const block = css.slice(css.indexOf('Mode 1.1.0, kept for published revisions'), css.indexOf('[data-haku-display-theme] .hd2-button .hd2-icon'))
    const selectors = [...block.matchAll(/^\[data-haku-display-theme\] (.+?) \{/gm)].map(match => match[1]!)
    const [tile, row, option] = selectors
    const matching = (selector: string) => [...document.querySelectorAll(selector)]

    // The Mode 1.1.0 package as migration 0057 published it: a repeat of option wrappers, each a lit and an unlit button.
    const sql = readFileSync(resolve(process.cwd(), '../../apps/server/migrations/v1/0057_climate_mode_lists.sql'), 'utf8')
    const at = sql.indexOf('"key": "haku.mode"')
    const published = JSON.parse(sql.slice(sql.lastIndexOf('$widget$', at) + 8, sql.indexOf('$widget$', at))) as V2WidgetPackage
    function mode110(report: Record<string, unknown>) {
      render(<WidgetV2 widget={{ ...widget, bindings: { control: id(3) } }} manifest={published} cols={4} rows={1} capabilities={capabilities}
        onIntent={() => {}} state={{ instanceId: widget.id, availableActions: [{ inputKey: 'control', action: 'setMode' as 'setPower' }],
          inputs: { control: { availability: 'ready', receivedAt: '2026-12-03T00:00:00.000Z', value: report as never } } }} />)
    }

    function otherTiles() {
      const calendar = { events: [{ title: 'Stand-up', start: '2026-12-03T09:00:00.000Z', end: '2026-12-03T09:30:00.000Z', allDay: false, calendar: 'Work' }] }
      render(<WidgetV2 widget={{ ...widget, bindings: { calendar: id(3) } }} manifest={builtins.calendar.package} cols={4} rows={4} capabilities={capabilities}
        onIntent={() => {}} state={{ instanceId: widget.id, availableActions: [], inputs: { calendar: { availability: 'ready', receivedAt: '2026-12-03T00:00:00.000Z', value: calendar as never } } }} />)
      render(<WidgetV2 widget={{ ...widget, bindings: { climate: id(4) } }} manifest={builtins.climate.package} cols={4} rows={4} capabilities={capabilities}
        onIntent={() => {}} state={{ instanceId: widget.id, availableActions: ['setMode'].map(action => ({ inputKey: 'climate', action: action as 'setPower' })),
          inputs: { climate: { availability: 'ready', receivedAt: '2026-12-03T00:00:00.000Z',
            value: { isOn: true, mode: 'cool', modes: ['cool', 'heat'], current: 30, target: 24, unit: '°C', min: 16, max: 30, step: 0.5 } as never } } }} />)
    }

    it('reads the three rules out of the stylesheet', () => { expect(tile && row && option).toBeTruthy() })

    it('matches the Mode tile, its repeat and its option wrappers', () => {
      expect(published.release).toBe('1.1.0')
      mode110({ mode: 'heat', modes: seven })
      expect(matching(tile!)).toHaveLength(1)
      expect(matching(row!)).toHaveLength(1)
      expect(matching(option!)).toHaveLength(5)
    })

    it('does not match Calendar\'s repeat, Climate\'s mode chips or Mode 1.2.0', () => {
      otherTiles()
      mode({ mode: 'heat', modes: seven })
      expect(document.querySelectorAll('.hd2-stack[data-repeat]').length).toBeGreaterThan(1)
      for (const selector of selectors) expect(matching(selector)).toEqual([])
    })
  })

  it('dims a disabled mode chip like any other disabled button', () => {
    const css = readFileSync(resolve(process.cwd(), '../../packages/renderer-react/src/style.css'), 'utf8')
    const rules = [...css.matchAll(/^\[data-haku-display-theme\] ([^{]+?\[data-presentation="chip"\][^{]*:disabled[^{]*) \{([^}]*)\}/gm)]
    // Either no chip-specific rule (the button's own dimming applies) or one that doesn't restore full opacity.
    for (const [, selector, body] of rules) expect(body, selector).not.toMatch(/opacity:\s*1\b/)
    expect(css).toMatch(/^\[data-haku-display-theme\] \.hd2-button:disabled \{[^}]*opacity: 0\.6/m)
  })

  it('a split stepper half draws no hairline: its override is at least as specific as the plain stepper rule', () => {
    const css = readFileSync(resolve(process.cwd(), '../../packages/renderer-react/src/style.css'), 'utf8')
    // [ids, classes and attributes] of a selector; :is(...) counts as one class, which holds for the selectors compared here.
    const specificity = (selector: string) => {
      const flat = selector.replace(/:is\([^)]*\)/g, '.x')
      return (flat.match(/\[[^\]]*\]/g)?.length ?? 0) + (flat.match(/\.[\w-]+/g)?.length ?? 0)
    }
    const rules = [...css.matchAll(/^([^\n{]*\.hd2-half[^\n{]*\[data-direction="increase"\]) \{([^}]*)\}/gm)].map(match => ({ selector: match[1]!, body: match[2]! }))
    const hairline = rules.filter(rule => /border-bottom:\s*1px/.test(rule.body))
    const split = rules.filter(rule => rule.selector.includes('data-presentation="split"') && /border-bottom:\s*0/.test(rule.body))
    expect(hairline.length).toBeGreaterThan(0)
    expect(split).toHaveLength(1)
    for (const rule of hairline) expect(specificity(split[0]!.selector), rule.selector).toBeGreaterThanOrEqual(specificity(rule.selector))
    // On a tie the later rule wins, so the override must come after.
    for (const rule of hairline) expect(css.indexOf(split[0]!.selector)).toBeGreaterThan(css.indexOf(rule.selector))
  })

  it('sends setMode with the chip mode', () => {
    const intents = mode({ mode: 'heat', modes: seven })
    fireEvent.click(screen.getByRole('radio', { name: 'cool' }))
    expect(intents.map(intent => [intent.action, intent.args])).toEqual([['setMode', { mode: 'cool' }]])
  })
})
