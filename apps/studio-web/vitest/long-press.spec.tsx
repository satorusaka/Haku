// Long-press opens the More drawer (HAK-143): holding still 500 ms anywhere on the tile, buttons and sliders included.
// Moving first is a drag; a stepper's − and + keep their hold-to-repeat and never open it.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { V2Drawer, V2WidgetNode, V2WidgetPackage } from '@haku/contracts'
import { WidgetV2, type DisplayWidget, type WidgetIntent } from '@haku/renderer-react'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const drawer: V2Drawer = { sections: [{ label: 'Fan', rows: [{ kind: 'choice', label: 'Fan', input: 'climate', action: 'setFanMode', value: { bind: 'climate.fanMode' }, options: { bind: 'climate.fanModes' } }] }] }
const children: V2WidgetNode[] = [
  { type: 'text', role: 'title', text: { bind: 'setting.label' } },
  { type: 'more' },
  { type: 'button', input: 'climate', action: 'setMode', label: 'Dry', args: { mode: 'dry' } },
  { type: 'slider', input: 'climate', action: 'setTarget', value: { bind: 'climate.target' }, min: 16, max: 30, step: 0.5, presentation: 'groove' },
]
const tile: V2WidgetNode = { type: 'stack', children }
const target: V2WidgetNode = { type: 'stepper', input: 'climate', action: 'setTarget', value: { bind: 'climate.target' }, min: 16, max: 30, step: 0.5, axis: 'horizontal' }
const report = { isOn: true, target: 22, mode: 'cool', modes: ['cool', 'dry'], fanMode: 'auto', fanModes: ['auto', 'low', 'high'] }

function mount(options: { cols?: number; rows?: number; withDrawer?: boolean; root?: V2WidgetNode } = {}) {
  const footprint = `${options.cols ?? 4}x${options.rows ?? 2}`
  const root = options.root ?? (footprint === '2x1' ? target : options.withDrawer === false ? { type: 'stack', children: children.filter(node => node.type !== 'more') } as V2WidgetNode : tile)
  const manifest: V2WidgetPackage = { formatVersion: 2, key: 'test.climate', release: '1.0.0', title: 'Climate', inputs: { climate: { capability: 'climate.control.v1' } },
    settings: { label: { kind: 'text', label: 'Name', default: 'Living Room' } }, ...(options.withDrawer === false ? {} : { drawer }), layouts: [{ footprint, root }] }
  const widget: DisplayWidget = { id: id(1), definitionId: id(2), settings: {}, bindings: { climate: id(3) } }
  const intents: WidgetIntent[] = []
  render(<WidgetV2 widget={widget} manifest={manifest} cols={options.cols ?? 4} rows={options.rows ?? 2} onIntent={intent => intents.push(intent)}
    state={{ instanceId: widget.id, availableActions: ['setMode', 'setTarget', 'setFanMode'].map(action => ({ inputKey: 'climate', action: action as 'setMode' })),
      inputs: { climate: { availability: 'ready', receivedAt: '2026-12-05T00:00:00.000Z', value: report as never } } }} />)
  return { intents }
}
const press = (element: Element, x = 10, y = 10) => fireEvent.pointerDown(element, { clientX: x, clientY: y, pointerId: 1, button: 0 })
const release = (element: Element, x = 10, y = 10) => { fireEvent.pointerUp(element, { clientX: x, clientY: y, pointerId: 1 }); fireEvent.click(element) }
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const dialog = () => screen.queryByRole('dialog')

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('long-press', () => {
  it('holding the tile for 500 ms opens the drawer', () => {
    mount()
    press(screen.getByText('Living Room'))
    wait(499)
    expect(dialog()).toBeNull()
    wait(1)
    expect(dialog()).not.toBeNull()
  })

  it('a tap shorter than 500 ms on a button sends and does not open', () => {
    const { intents } = mount()
    const dry = screen.getByRole('button', { name: 'Dry' })
    press(dry)
    wait(200)
    release(dry)
    wait(600)
    expect(intents).toEqual([{ instanceId: id(1), inputKey: 'climate', action: 'setMode', args: { mode: 'dry' } }])
    expect(dialog()).toBeNull()
  })

  it('a long-press on a button opens the drawer and does not send', () => {
    const { intents } = mount()
    const dry = screen.getByRole('button', { name: 'Dry' })
    press(dry)
    wait(500)
    release(dry)
    expect(dialog()).not.toBeNull()
    expect(intents).toEqual([])
  })

  it('the next tap after a long-press works again', () => {
    const { intents } = mount()
    const dry = screen.getByRole('button', { name: 'Dry' })
    press(dry)
    wait(500)
    fireEvent.pointerUp(dry, { clientX: 10, clientY: 10, pointerId: 1 }) // the click lands on the dim, not the tile
    wait(10)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    wait(500)
    fireEvent.click(dry)
    expect(intents).toHaveLength(1)
  })

  it('moving more than 8 px cancels the long-press', () => {
    mount()
    const title = screen.getByText('Living Room')
    press(title)
    fireEvent.pointerMove(title, { clientX: 19, clientY: 10, pointerId: 1 })
    wait(600)
    expect(dialog()).toBeNull()
  })

  it('holding a stepper + repeats and never opens the drawer', () => {
    const { intents } = mount({ cols: 2, rows: 1 })
    const increase = screen.getByRole('button', { name: 'Increase' })
    press(increase)
    wait(1000)
    release(increase)
    wait(600)
    expect(dialog()).toBeNull()
    expect(intents).toHaveLength(1)
    expect(intents[0]!.args.target).toBeGreaterThan(22.5)
  })

  it('a slider held still opens the drawer and sends nothing on release', () => { // Review Focus 2
    const { intents } = mount()
    const hit = document.querySelector<HTMLElement>('.hd2-range-hit')!
    press(hit, 40, 10)
    wait(500)
    expect(dialog()).not.toBeNull()
    fireEvent.pointerUp(hit, { clientX: 40, clientY: 10, pointerId: 1 })
    wait(1000)
    expect(intents).toEqual([])
  })

  it('a widget without a drawer ignores long-press', () => {
    mount({ withDrawer: false })
    press(screen.getByText('Living Room'))
    wait(600)
    expect(dialog()).toBeNull()
  })

  it('long-press opens the drawer on a layout with no More button', () => {
    mount({ cols: 2, rows: 2, root: { type: 'stack', children: [{ type: 'text', role: 'title', text: { bind: 'setting.label' } }] } })
    expect(screen.queryByRole('button', { name: /More settings/ })).toBeNull()
    press(screen.getByText('Living Room'))
    wait(500)
    expect(dialog()).not.toBeNull()
  })

  it('presses inside the open drawer never start another long-press', () => {
    mount()
    press(screen.getByText('Living Room'))
    wait(500)
    fireEvent.pointerUp(document.body)
    wait(10)
    const radio = screen.getByRole('radio', { name: 'Low' })
    press(radio)
    wait(600)
    release(radio)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })
})
