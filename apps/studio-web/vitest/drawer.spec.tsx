// The More drawer (HAK-143): the widget lists rows as data and the system draws them in a centred dialog. A choice of up
// to five options is a segmented track; more, and each half of a pair, is a select row that opens a list page.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { V2Drawer, V2DrawerChoice, V2WidgetNode, V2WidgetPackage } from '@haku/contracts'
import { WidgetV2, type DisplayWidget, type LightFeedback, type WidgetIntent } from '@haku/renderer-react'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const choice = (label: string, action: string, field: string, list: string, extra: Partial<V2DrawerChoice> = {}): V2DrawerChoice =>
  ({ kind: 'choice', label, input: 'climate', action, value: { bind: `climate.${field}` }, options: { bind: `climate.${list}` }, ...extra })
const climateDrawer: V2Drawer = { sections: [
  { label: 'Mode', rows: [choice('Mode', 'setMode', 'mode', 'modes', { where: { op: 'compare', cmp: 'ne', args: [{ bind: 'item' }, 'off'] }, labels: { fan_only: 'Fan' } })] },
  { label: 'Fan', rows: [choice('Fan', 'setFanMode', 'fanMode', 'fanModes', { labels: { medium: 'Mid' } })] },
  { label: 'Swing', rows: [{ kind: 'pair', rows: [choice('Up/down', 'setSwing', 'swing', 'swingModes'), choice('Left/right', 'setSwingHorizontal', 'swingHorizontal', 'swingHorizontalModes')] }] },
] }
const allActions = ['setPower', 'setTarget', 'setMode', 'setFanMode', 'setSwing', 'setSwingHorizontal']
const report = {
  isOn: true, current: 24, target: 22, min: 16, max: 30, step: 0.5, mode: 'cool', modes: ['off', 'auto', 'cool', 'dry', 'fan_only', 'heat'], action: 'cooling',
  fanMode: 'auto', fanModes: ['auto', 'low', 'medium', 'high'],
  swing: 'auto', swingModes: ['auto', 'up', 'middle', 'down', 'swing', 'off'],
  swingHorizontal: 'center', swingHorizontalModes: ['left', 'center', 'right'],
}

function mount(options: { drawer?: V2Drawer; root?: V2WidgetNode; value?: Record<string, unknown>; inert?: boolean; feedback?: LightFeedback; availability?: 'ready' | 'stale'; actions?: string[] } = {}) {
  const root = options.root ?? { type: 'stack', axis: 'horizontal', children: [{ type: 'text', role: 'title', text: { bind: 'setting.label' } }, { type: 'spacer' }, { type: 'more' }] }
  const manifest: V2WidgetPackage = { formatVersion: 2, key: 'test.climate', release: '1.0.0', title: 'Climate', inputs: { climate: { capability: 'climate.control.v1' } },
    settings: { label: { kind: 'text', label: 'Name', default: 'Living Room' } }, drawer: options.drawer ?? climateDrawer, layouts: [{ footprint: '4x2', root }] }
  const widget: DisplayWidget = { id: id(1), definitionId: id(2), settings: {}, bindings: { climate: id(3) } }
  const intents: WidgetIntent[] = []
  const draw = (value: Record<string, unknown>, feedback = options.feedback, availability = options.availability ?? 'ready') =>
    <WidgetV2 widget={widget} manifest={manifest} cols={4} rows={2} feedback={feedback} onIntent={options.inert ? undefined : intent => intents.push(intent)}
      state={{ instanceId: widget.id, availableActions: (options.actions ?? allActions).map(action => ({ inputKey: 'climate', action: action as 'setPower' })),
        inputs: { climate: { availability, receivedAt: '2026-12-05T00:00:00.000Z', value: value as never } } }} />
  const view = render(draw(options.value ?? report))
  return { intents, rerender: (value: Record<string, unknown>, feedback?: LightFeedback, availability?: 'ready' | 'stale') => view.rerender(draw(value, feedback, availability)) }
}
const more = () => screen.getByRole('button', { name: 'More settings for Living Room' })
const open = () => { fireEvent.click(more()); return screen.getByRole('dialog') }

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('More drawer', () => {
  it('the More button opens a dialog titled with the tile label', () => {
    mount()
    const dialog = open()
    expect(dialog).toHaveAccessibleName('Living Room')
    expect(within(dialog).getByText('Mode')).toBeInTheDocument()
  })

  it('closes with the close button and with Escape', () => {
    mount()
    fireEvent.click(within(open()).getByRole('button', { name: 'Close' }))
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.keyDown(open(), { key: 'Escape' })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('draws ≤5 options as a radio group and sends a choice at once', () => {
    const { intents } = mount()
    const dialog = open()
    const mode = within(dialog).getByRole('radiogroup', { name: 'Mode' })
    expect(within(mode).getAllByRole('radio').map(radio => radio.textContent)).toEqual(['Auto', 'Cool', 'Dry', 'Fan', 'Heat'])
    fireEvent.click(within(mode).getByRole('radio', { name: 'Dry' }))
    expect(intents).toEqual([{ instanceId: id(1), inputKey: 'climate', action: 'setMode', args: { mode: 'dry' } }])
  })

  it('draws 6 or more options as a select row with a next-page arrow', () => {
    mount()
    const dialog = open()
    const select = within(dialog).getByRole('button', { name: 'Up/down: Auto' })
    expect(select.querySelector('[data-icon="chevron-right"]')).not.toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Left/right: Center' })).toBeInTheDocument()
  })

  it('hides a row whose options are empty and a section left with no rows', () => {
    mount({ value: { ...report, fanModes: [] } })
    const dialog = open()
    expect(within(dialog).queryByRole('region', { name: 'Fan' })).toBeNull()
    expect(within(dialog).queryByRole('radiogroup', { name: 'Fan' })).toBeNull()
    expect(within(dialog).getByRole('region', { name: 'Mode' })).toBeInTheDocument()
  })

  it('draws the remaining half of a pair full width', () => {
    mount({ value: { ...report, swingHorizontalModes: [] } })
    const dialog = open()
    const select = within(dialog).getByRole('button', { name: 'Up/down: Auto' })
    expect(select.closest('[data-row]')).toHaveAttribute('data-row', 'choice')
    expect(within(dialog).queryByRole('button', { name: /Left\/right/ })).toBeNull()
  })

  it('hides a row whose action the unit does not take', () => {
    mount({ actions: ['setPower', 'setMode', 'setFanMode'] })
    expect(within(open()).queryByRole('region', { name: 'Swing' })).toBeNull()
  })

  it('hides the More button when no rows are visible', () => {
    mount({ value: { ...report, modes: [], fanModes: [], swingModes: [], swingHorizontalModes: [] } })
    expect(screen.queryByRole('button', { name: /More settings/ })).toBeNull()
  })

  it('does not open from an inert widget, but still draws the glyph', () => {
    mount({ inert: true })
    expect(screen.queryByRole('button', { name: /More settings/ })).toBeNull()
    expect(document.querySelector('[data-more]')).not.toBeNull()
  })

  it('marks a failed row and keeps the others clear', () => {
    mount({ feedback: { failures: { 'climate/setSwing': { message: 'Rejected', tone: 'danger' } }, message: 'Rejected', tone: 'danger' } })
    const dialog = open()
    const failed = within(dialog).getByRole('button', { name: 'Up/down: Auto' }).closest('[data-row]')!
    expect(within(failed as HTMLElement).getByRole('status')).toHaveTextContent('Rejected')
    expect(within(dialog).getAllByRole('status')).toHaveLength(1)
  })

  it('disables every row while the device is unavailable, and stays open', () => { // Review Focus 4
    const { rerender, intents } = mount()
    open()
    rerender(report, undefined, 'stale')
    const dialog = screen.getByRole('dialog')
    for (const radio of within(dialog).getAllByRole('radio')) expect(radio).toHaveAttribute('aria-disabled', 'true')
    expect(within(dialog).getByRole('button', { name: 'Up/down: Auto' })).toBeDisabled()
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Dry' }))
    expect(intents).toEqual([])
  })

  it('shows the raw value and lights nothing when the current value is not offered', () => { // Review Focus 5
    mount({ value: { ...report, swing: 'turbo', mode: 'eco' } })
    const dialog = open()
    expect(within(dialog).getByRole('button', { name: 'Up/down: turbo' })).toBeInTheDocument()
    const mode = within(dialog).getByRole('radiogroup', { name: 'Mode' })
    expect(within(mode).queryAllByRole('radio', { checked: true })).toHaveLength(0)
  })

  it('a drawer with a title expression uses it', () => {
    mount({ drawer: { ...climateDrawer, title: 'Bedroom unit' } })
    fireEvent.click(screen.getByRole('button', { name: 'More settings for Bedroom unit' }))
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Bedroom unit')
  })
})
