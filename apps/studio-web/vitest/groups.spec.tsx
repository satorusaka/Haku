// Groups (ADR-033 amendment, groups): a Switch bound to a group is half lit with "2 of 4 on" while partly on, a tap
// switches the whole group, and the drawer lists each member as a switch, the rest behind Show all.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { v2StandardCapabilities, type V2WidgetPackage } from '@haku/contracts'
import { WidgetV2, type DisplayWidget, type WidgetIntent } from '@haku/renderer-react'
import builtins, { lamp } from '@haku/sdk/builtins'

const switchWidget = builtins.switch

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date('2026-12-07T09:00:00.000Z')
const member = (n: number, isOn: boolean) => ({ key: `m${n}`, label: `Lamp ${n}`, isOn })
const members = (count: number, on: number) => ({ total: count, on, items: Array.from({ length: count }, (_, n) => member(n + 1, n < on)) })

function mount(manifest: V2WidgetPackage, input: string, cols: number, rows: number, value: unknown) {
  const widget: DisplayWidget = { id: id(1), definitionId: id(2), settings: { label: 'Downstairs' }, bindings: { [input]: id(3) } }
  const intents: WidgetIntent[] = []
  const state = { instanceId: widget.id, availableActions: ['setPower', 'setLevel', 'setMemberPower'].map(action => ({ inputKey: input, action: action as 'setPower' })),
    inputs: { [input]: { availability: 'ready' as const, receivedAt: now.toISOString(), value: value as never } } }
  render(<WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} capabilities={v2StandardCapabilities} now={now}
    locale="en-US" onIntent={intent => intents.push(intent)} state={state} />)
  return { intents }
}
const article = () => document.querySelector('article.hd2') as HTMLElement
function openDrawer() {
  vi.useFakeTimers()
  const surface = article().querySelector('.hd2-surface')!
  fireEvent.pointerDown(surface, { clientX: 10, clientY: 10, pointerId: 1, button: 0 })
  act(() => { vi.advanceTimersByTime(700) })
  fireEvent.pointerUp(surface, { clientX: 10, clientY: 10, pointerId: 1 })
  fireEvent.click(surface)
  vi.useRealTimers()
  return screen.getByRole('dialog')
}

afterEach(() => { cleanup(); vi.useRealTimers() })

describe('a group on a Switch', () => {
  it('is half lit with a count while partly on, and a tap turns the whole group off', () => {
    const { intents } = mount(switchWidget.package, 'control', 2, 1, { isOn: true, members: members(4, 2) })
    expect(article()).toHaveAttribute('data-mixed')
    expect(screen.getByText('2 of 4 on')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch'))
    expect(intents.map(intent => [intent.action, intent.args])).toEqual([['setPower', { isOn: false }]])
  })

  it('reads On, fully lit, when every member is on', () => {
    mount(switchWidget.package, 'control', 2, 1, { isOn: true, members: members(3, 3) })
    expect(article()).not.toHaveAttribute('data-mixed')
    expect(screen.getByText('On')).toBeInTheDocument()
  })

  it('lists each member as a switch in the drawer and switches one at a time', () => {
    const { intents } = mount(switchWidget.package, 'control', 2, 2, { isOn: true, members: members(4, 2) })
    const dialog = openDrawer()
    const group = within(dialog).getByRole('group', { name: 'Members' })
    expect(within(group).getAllByRole('switch').map(item => [item.getAttribute('aria-label'), item.getAttribute('aria-checked')]))
      .toEqual([['Lamp 1', 'true'], ['Lamp 2', 'true'], ['Lamp 3', 'false'], ['Lamp 4', 'false']])
    fireEvent.click(within(group).getByRole('switch', { name: 'Lamp 3' }))
    expect(intents.map(intent => [intent.action, intent.args])).toEqual([['setMemberPower', { member: 'm3', isOn: true }]])
  })

  it('shows seven members and Show all past eight, which opens the whole list', () => {
    mount(switchWidget.package, 'control', 2, 2, { isOn: true, members: members(12, 5) })
    const dialog = openDrawer()
    expect(within(dialog).getAllByRole('switch')).toHaveLength(7)
    fireEvent.click(within(dialog).getByRole('button', { name: /Show all 12/ }))
    expect(within(screen.getByRole('dialog')).getAllByRole('switch')).toHaveLength(12)
  })

  it('has no drawer when the switch is not a group', () => {
    mount(switchWidget.package, 'control', 2, 2, { isOn: true })
    vi.useFakeTimers()
    const surface = article().querySelector('.hd2-surface')!
    fireEvent.pointerDown(surface, { clientX: 10, clientY: 10, pointerId: 1, button: 0 })
    act(() => { vi.advanceTimersByTime(700) })
    vi.useRealTimers()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('a light group', () => {
  it('reads its count on the Light tile and lists its lights in the drawer', () => {
    mount(lamp.package, 'light', 2, 1, {
      isOn: true, level: 80, warmth: null, effect: null, effects: [], supports: { level: true, warmth: false, effect: false }, members: members(4, 1),
    })
    expect(article()).toHaveAttribute('data-mixed')
    expect(screen.getByText('1 of 4 on')).toBeInTheDocument()
    const dialog = openDrawer()
    expect(within(dialog).getByRole('group', { name: 'Lights' })).toBeInTheDocument()
  })
})
