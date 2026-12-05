// Optimistic rendering: a control shows what was asked for until the device settles it, never an earlier value from
// commands still catching up with a run of taps, and goes back to the device's value only when a command fails.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { v2StandardCapabilities, type V2CapabilityRegistry, type V2WidgetNode, type V2WidgetPackage } from '@haku/contracts'
import { WidgetV2, type DisplayWidget, type LightFeedback, type WidgetIntent } from '@haku/renderer-react'

const set = (name: string, schema: object) => ({ args: { type: 'object', properties: { [name]: schema }, required: [name] } })
const capabilities = {
  ...v2StandardCapabilities,
  'test.pair.v1': {
    report: { type: 'object', properties: { fanMode: { type: 'string', maxLength: 16 }, swing: { type: 'string', maxLength: 16 } }, required: ['fanMode', 'swing'] },
    actions: { setFanMode: set('fanMode', { type: 'string', maxLength: 16 }), setSwing: set('swing', { type: 'string', maxLength: 16 }) },
  },
  'test.setpoint.v1': { report: { type: 'object', properties: { target: { type: 'number', nullable: true } }, required: ['target'] }, actions: { setTarget: set('target', { type: 'number', minimum: 5, maximum: 35 }) } },
} as V2CapabilityRegistry

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const widget: DisplayWidget = { id: id(1), definitionId: id(2), settings: {}, bindings: { x: id(3) } }
const stepper: V2WidgetNode = { type: 'stepper', input: 'x', action: 'setTarget', value: { bind: 'x.target' }, min: 5, max: 35, step: 0.5, unit: '°' }

function harness(capability: string, footprint: string, root: V2WidgetNode, actions: string[]) {
  const manifest: V2WidgetPackage = { formatVersion: 2, key: 'test.optimistic', release: '1.0.0', title: 'Test', inputs: { x: { capability } }, settings: {}, layouts: [{ footprint, root }] }
  const intents: WidgetIntent[] = []
  const [cols = 0, rows = 0] = footprint.split('x').map(Number)
  const view = (value: unknown, feedback?: LightFeedback) => <WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} capabilities={capabilities}
    feedback={feedback} onIntent={intent => intents.push(intent)}
    state={{ instanceId: widget.id, availableActions: actions.map(action => ({ inputKey: 'x', action: action as 'setTarget' })),
      inputs: { x: { availability: 'ready', receivedAt: new Date().toISOString(), value: value as never } } }} />
  return { intents, view }
}

const sending = (target: number): LightFeedback => ({ intents: { 'x/setTarget': { inputKey: 'x', action: 'setTarget', args: { target } } } })

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('optimistic rendering', () => {
  it('goes straight from the value asked for to the one confirmed, skipping reports for earlier taps', () => {
    const { intents, view } = harness('test.setpoint.v1', '2x1', stepper, ['setTarget'])
    const { rerender } = render(view({ target: 24 }))
    const spin = screen.getByRole('spinbutton')
    fireEvent.click(screen.getByRole('button', { name: 'Increase' }))
    act(() => { vi.advanceTimersByTime(600) })
    expect(intents.map(intent => intent.args)).toEqual([{ target: 24.5 }])
    rerender(view({ target: 24 }, sending(24.5)))
    // A second tap while the first command is in flight.
    fireEvent.click(screen.getByRole('button', { name: 'Increase' }))
    expect(spin).toHaveAttribute('aria-valuenow', '25')
    // The first command lands: the device reports 24.5 and the display drops that command's intent.
    rerender(view({ target: 24.5 }))
    expect(spin, 'no jump back to the first tap').toHaveAttribute('aria-valuenow', '25')
    act(() => { vi.advanceTimersByTime(600) })
    expect(intents.map(intent => intent.args)).toEqual([{ target: 24.5 }, { target: 25 }])
    rerender(view({ target: 24.5 }, sending(25)))
    expect(spin).toHaveAttribute('aria-valuenow', '25')
    rerender(view({ target: 25 }))
    expect(spin).toHaveAttribute('aria-valuenow', '25')
  })

  it('shows the device\'s value again when the command fails', () => {
    const { view } = harness('test.setpoint.v1', '2x1', stepper, ['setTarget'])
    const { rerender } = render(view({ target: 24 }))
    fireEvent.click(screen.getByRole('button', { name: 'Increase' }))
    act(() => { vi.advanceTimersByTime(600) })
    rerender(view({ target: 24 }, sending(24.5)))
    expect(screen.getByRole('spinbutton')).toHaveAttribute('aria-valuenow', '24.5')
    rerender(view({ target: 24 }, { message: 'No reply', tone: 'warning' }))
    expect(screen.getByRole('spinbutton')).toHaveAttribute('aria-valuenow', '24')
  })

  it('shows a dash, not the range minimum, when there is no value, and waits to step', () => {
    const { intents, view } = harness('test.setpoint.v1', '2x1', stepper, ['setTarget'])
    render(view({ target: null }))
    expect(screen.getByRole('spinbutton')).not.toHaveAttribute('aria-valuenow')
    expect(screen.getByText('—')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Increase' }))
    act(() => { vi.advanceTimersByTime(600) })
    expect(intents).toHaveLength(0)
  })

  it('lights the Mode option asked for at once, and none when there is no data', async () => {
    const { default: builtins } = await import('@haku/sdk/builtins')
    const mode = builtins.mode.package
    const value = { mode: 'auto', modes: ['auto', 'low', 'high'] }
    const view = (report: unknown, feedback?: LightFeedback) => <WidgetV2 widget={{ ...widget, bindings: { control: id(3) } }} manifest={mode} cols={4} rows={1}
      feedback={feedback} onIntent={() => {}} state={{ instanceId: widget.id, availableActions: [{ inputKey: 'control', action: 'setMode' as 'setPower' }],
        inputs: { control: { availability: 'ready', receivedAt: new Date().toISOString(), value: report as never } } }} />
    const lit = () => [...document.querySelectorAll('[role=radio][aria-checked="true"]')].map(radio => radio.textContent)
    const { rerender } = render(view(value))
    expect(lit()).toEqual(['auto'])
    rerender(view(value, { intents: { 'control/setMode': { inputKey: 'control', action: 'setMode', args: { mode: 'low' } } } }))
    expect(lit(), 'the option asked for, before the device reports it').toEqual(['low'])
    rerender(view(value, { message: 'Failed', tone: 'danger' }))
    expect(lit(), 'back to the device\'s mode when the command fails').toEqual(['auto'])
    rerender(view({ mode: null, modes: ['auto', 'low', 'high'] }))
    expect(lit()).toEqual([])
  })

  it('lays every intent on one input over its report, so two changes in flight both show', () => {
    const root: V2WidgetNode = { type: 'stack', children: [{ type: 'text', role: 'body', text: { bind: 'x.fanMode' } }, { type: 'text', role: 'body', text: { bind: 'x.swing' } }] }
    const { view } = harness('test.pair.v1', '2x2', root, ['setFanMode', 'setSwing'])
    render(view({ fanMode: 'auto', swing: 'off' }, { intents: {
      'x/setFanMode': { inputKey: 'x', action: 'setFanMode', args: { fanMode: 'low' } },
      'x/setSwing': { inputKey: 'x', action: 'setSwing', args: { swing: 'vertical' } },
    } }))
    expect(screen.getByText('low')).toBeInTheDocument()
    expect(screen.getByText('vertical')).toBeInTheDocument()
  })
})
