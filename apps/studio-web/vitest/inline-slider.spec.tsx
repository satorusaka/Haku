// The inline range primitive (HAK-159): RangeTrack's groove and bar, the inline slider on the shared gesture in
// absolute mode (tap, drag, keyboard, unknown and unavailable values), and progress drawn as a bar.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { v2StandardCapabilities, type V2CapabilityRegistry, type V2WidgetNode, type V2WidgetPackage } from '@haku/contracts'
import { WidgetV2, type DisplayWidget, type WidgetIntent } from '@haku/renderer-react'
import { RangeTrack } from '../../../packages/renderer-react/src/v2/range-track.tsx'

const capabilities = {
  ...v2StandardCapabilities,
  'test.volume.v1': {
    report: { type: 'object', properties: { volume: { type: 'integer', minimum: 0, maximum: 100 } }, required: [] },
    actions: { setVolume: { args: { type: 'object', properties: { volume: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['volume'] } } },
  },
} as V2CapabilityRegistry

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const widget: DisplayWidget = { id: id(1), definitionId: id(2), settings: {}, bindings: { x: id(3) } }
const slider = (extra: Partial<Extract<V2WidgetNode, { type: 'slider' }>> = {}): V2WidgetNode =>
  ({ type: 'slider', input: 'x', action: 'setVolume', value: { bind: 'x.volume' }, min: 0, max: 100, step: 1, presentation: 'groove', ...extra })

function mount(node: V2WidgetNode, value: unknown, actions: string[] = ['setVolume']) {
  const root: V2WidgetNode = { type: 'stack', axis: 'vertical', children: [{ type: 'text', role: 'title', text: 'Kitchen' }, node] }
  const manifest: V2WidgetPackage = { formatVersion: 2, key: 'test.inline', release: '1.0.0', title: 'Speaker', inputs: { x: { capability: 'test.volume.v1' } }, settings: {}, layouts: [{ footprint: '4x2', root }] }
  const intents: WidgetIntent[] = []
  render(<WidgetV2 widget={widget} manifest={manifest} cols={4} rows={2} capabilities={capabilities} onIntent={intent => intents.push(intent)}
    state={{ instanceId: widget.id, availableActions: actions.map(action => ({ inputKey: 'x', action: action as 'setVolume' })),
      inputs: { x: { availability: 'ready', receivedAt: '2026-12-05T00:00:00.000Z', value: value as never } } }} />)
  return intents
}

const rect = { x: 10, y: 0, left: 10, top: 0, width: 200, height: 44, right: 210, bottom: 44, toJSON: () => ({}) } as DOMRect
const track = () => document.querySelector('.hd2-range-track')!
/** Pointer input goes to the track's hit box; keys and ARIA stay on the slider. */
const hit = () => document.querySelector<HTMLElement>('.hd2-range-hit')!

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('RangeTrack', () => {
  it('draws a groove with its level, an edge line, and the value only while active', () => {
    const { rerender } = render(<RangeTrack fraction={0.42} style="groove" label="42" />)
    expect(track()).toHaveAttribute('data-style', 'groove')
    expect(track()).toHaveAttribute('style', expect.stringContaining('--hd2-range-level: 42%'))
    expect(track().querySelector('.hd2-range-edge')).not.toBeNull()
    expect(track().querySelector('.hd2-range-value')).toBeNull()
    rerender(<RangeTrack fraction={0.42} style="groove" state="active" label="42" />)
    expect(track().querySelector('.hd2-range-value')).toHaveTextContent('42')
    expect(track().querySelector('.hd2-range-value')).toHaveAttribute('data-side', 'after')
    rerender(<RangeTrack fraction={0.9} style="groove" state="active" label="90" />)
    expect(track().querySelector('.hd2-range-value')).toHaveAttribute('data-side', 'before')
  })

  it('draws a bar with no edge and no value, vertical too', () => {
    render(<RangeTrack fraction={0.5} style="bar" axis="vertical" state="active" label="50" />)
    expect(track()).toHaveAttribute('data-axis', 'vertical')
    expect(track().querySelector('.hd2-range-edge')).toBeNull()
    expect(track().querySelector('.hd2-range-value')).toBeNull()
  })

  it('shows an empty track when the value is unknown, and clamps out-of-range fractions', () => {
    const { rerender } = render(<RangeTrack fraction={0.6} style="groove" state="unknown" />)
    expect(track()).toHaveAttribute('style', expect.stringContaining('--hd2-range-level: 0%'))
    expect(track().querySelector('.hd2-range-edge')).toBeNull()
    rerender(<RangeTrack fraction={1.4} style="bar" />)
    expect(track()).toHaveAttribute('style', expect.stringContaining('--hd2-range-level: 100%'))
  })
})

describe('inline slider', () => {
  it('is a slider with its value, in the groove style by default for track', () => {
    mount(slider({ presentation: 'track' }), { volume: 35 })
    const control = screen.getByRole('slider', { name: 'Speaker volume' })
    expect(control).toHaveAttribute('aria-valuenow', '35')
    expect(control).toHaveAttribute('aria-valuemin', '0')
    expect(control).toHaveAttribute('aria-valuemax', '100')
    expect(control).toHaveAttribute('aria-orientation', 'horizontal')
    expect(control).toHaveAttribute('tabindex', '0')
    expect(track()).toHaveAttribute('data-style', 'groove')
  })

  it('draws the bar style when asked', () => {
    mount(slider({ presentation: 'bar' }), { volume: 35 })
    expect(track()).toHaveAttribute('data-style', 'bar')
  })

  it('jumps to a tap, shows the value while dragging and sends once on release', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect)
    const intents = mount(slider(), { volume: 35 })
    const control = screen.getByRole('slider')
    fireEvent.pointerDown(hit(), { clientX: 110, clientY: 22, pointerId: 1 })
    expect(control).toHaveAttribute('aria-valuenow', '50')
    expect(track()).toHaveAttribute('data-state', 'active')
    fireEvent.pointerMove(hit(), { clientX: 150, clientY: 22, pointerId: 1 })
    expect(track().querySelector('.hd2-range-value')).toHaveTextContent('70')
    expect(intents).toHaveLength(0)
    fireEvent.pointerUp(hit(), { clientX: 150, clientY: 22, pointerId: 1 })
    expect(intents.map(intent => [intent.action, intent.args])).toEqual([['setVolume', { volume: 70 }]])
    // The released value holds until the device reports it.
    expect(control).toHaveAttribute('aria-valuenow', '70')
    expect(track()).toHaveAttribute('data-state', 'rest')
  })

  it('steps with arrows and Page keys and jumps with Home and End', () => {
    const intents = mount(slider(), { volume: 35 })
    const control = screen.getByRole('slider')
    fireEvent.keyDown(control, { key: 'ArrowRight' })
    expect(control).toHaveAttribute('aria-valuenow', '36')
    fireEvent.keyDown(control, { key: 'PageDown' })
    expect(control).toHaveAttribute('aria-valuenow', '26')
    fireEvent.keyDown(control, { key: 'End' })
    fireEvent.keyDown(control, { key: 'Home' })
    expect(control).toHaveAttribute('aria-valuenow', '0')
    expect(intents.map(intent => intent.args)).toEqual([{ volume: 36 }, { volume: 26 }, { volume: 100 }, { volume: 0 }])
  })

  it('shows an unknown volume as unavailable and takes no input', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect)
    const intents = mount(slider(), {})
    const control = screen.getByRole('slider')
    expect(control).toHaveAttribute('aria-valuetext', 'Unavailable')
    expect(control).not.toHaveAttribute('aria-valuenow')
    expect(control).not.toHaveAttribute('tabindex')
    expect(track()).toHaveAttribute('data-state', 'unknown')
    fireEvent.pointerDown(hit(), { clientX: 110, clientY: 22, pointerId: 1 })
    fireEvent.pointerUp(hit(), { clientX: 110, clientY: 22, pointerId: 1 })
    fireEvent.keyDown(control, { key: 'End' })
    expect(intents).toHaveLength(0)
  })

  it('keeps its place, disabled, when the action is unavailable; a slider without a presentation hides', () => {
    mount(slider(), { volume: 35 }, [])
    expect(screen.getByRole('slider')).toHaveAttribute('aria-disabled', 'true')
    expect(track()).toHaveAttribute('data-state', 'disabled')
    cleanup()
    mount(slider({ presentation: undefined }), { volume: 35 }, [])
    expect(screen.queryByRole('slider')).toBeNull()
  })
})

describe('progress', () => {
  it('draws the bar style', () => {
    const root: V2WidgetNode = { type: 'progress', position: 30, duration: 120, showTimes: true } as V2WidgetNode
    mount(root, { volume: 35 })
    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '25')
    expect(bar.querySelector('.hd2-range-track')).toHaveAttribute('data-style', 'bar')
    expect(bar.querySelector('.hd2-range-track')).toHaveAttribute('style', expect.stringContaining('--hd2-range-level: 25%'))
  })
})

// Vertical ranges (HAK-160): a slider that rises from the bottom, its value in place of the high glyph while dragging,
// and a progress with the remaining time above the bar and the elapsed time below it.
describe('vertical', () => {
  const tall = { x: 0, y: 20, left: 0, top: 20, width: 44, height: 200, right: 44, bottom: 220, toJSON: () => ({}) } as DOMRect
  const icons = { low: { name: 'volume-low' }, high: { name: 'volume-high' } } as const

  it('rises from the bottom when dragged up and steps with the keys', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(tall)
    const intents = mount(slider({ axis: 'vertical' }), { volume: 35 })
    const control = screen.getByRole('slider')
    expect(control).toHaveAttribute('aria-orientation', 'vertical')
    expect(track()).toHaveAttribute('data-axis', 'vertical')
    fireEvent.pointerDown(hit(), { clientX: 22, clientY: 170, pointerId: 1 }) // (220 - 170) / 200 = 25 %
    fireEvent.pointerMove(hit(), { clientX: 22, clientY: 70, pointerId: 1 }) // 75 %
    expect(control).toHaveAttribute('aria-valuenow', '75')
    fireEvent.pointerUp(hit(), { clientX: 22, clientY: 70, pointerId: 1 })
    fireEvent.keyDown(control, { key: 'ArrowUp' })
    expect(intents.map(intent => intent.args)).toEqual([{ volume: 75 }, { volume: 76 }])
  })

  it('shows the value in place of the high glyph only while a vertical groove is dragged', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(tall)
    mount(slider({ axis: 'vertical', icons }), { volume: 35 })
    const high = () => document.querySelector('[data-end="high"]')!
    expect(document.querySelector('[data-end="low"] svg')).not.toBeNull()
    expect(high().querySelector('svg')).not.toBeNull()
    fireEvent.pointerDown(hit(), { clientX: 22, clientY: 120, pointerId: 1 })
    expect(high()).toHaveTextContent('50')
    expect(high().querySelector('svg')).toBeNull()
    fireEvent.pointerUp(hit(), { clientX: 22, clientY: 120, pointerId: 1 })
    expect(high().querySelector('svg')).not.toBeNull()
  })

  it('keeps both glyphs on a horizontal slider, whose value shows beside the edge', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect)
    mount(slider({ icons }), { volume: 35 })
    fireEvent.pointerDown(hit(), { clientX: 110, clientY: 22, pointerId: 1 })
    expect(document.querySelectorAll('.hd2-range-end svg')).toHaveLength(2)
    expect(track().querySelector('.hd2-range-value')).toHaveTextContent('50')
  })

  it('draws a vertical progress with the remaining time above and the elapsed time below', () => {
    mount({ type: 'progress', position: 30, duration: 120, showTimes: true, axis: 'vertical' } as V2WidgetNode, { volume: 35 })
    const group = document.querySelector('.hd2-progress-group')!
    expect(group).toHaveAttribute('data-axis', 'vertical')
    expect([...group.children].map(child => child.textContent)).toEqual(['−1:30', '', '0:30'])
    expect(screen.getByRole('progressbar').querySelector('.hd2-range-track')).toHaveAttribute('data-axis', 'vertical')
  })
})
