// The cover widgets (ADR-033 amendment): Blind draws slats and a Stop chip only while it moves, Cover turns the arrow
// for the way it moves into Stop, and Garage door opens, closes or stops from one tap, amber while open.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { v2StandardCapabilities, type V2WidgetPackage } from '@haku/contracts'
import { WidgetV2, type DisplayWidget, type WidgetIntent } from '@haku/renderer-react'
import { blind, cover, garage } from '@haku/sdk/builtins'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const widget: DisplayWidget = { id: id(1), definitionId: id(2), settings: { label: 'Garage' }, bindings: { cover: id(3) } }
const now = new Date('2026-12-06T09:00:00.000Z')
const all = { open: true, close: true, stop: true, position: true }
const report = (state: string, position: number | null, extra: Record<string, unknown> = {}) =>
  ({ state, position, since: null, deviceClass: null, supports: all, ...extra })

function mount(manifest: V2WidgetPackage, cols: number, rows: number, value: unknown, availability: 'ready' | 'stale' = 'ready') {
  const intents: WidgetIntent[] = []
  const state = { instanceId: widget.id, availableActions: ['open', 'close', 'stop', 'setPosition'].map(action => ({ inputKey: 'cover', action: action as 'stop' })),
    inputs: { cover: { availability, receivedAt: now.toISOString(), value: value as never } } }
  const view = render(<WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} capabilities={v2StandardCapabilities} now={now}
    locale="en-US" onIntent={intent => intents.push(intent)} state={state} />)
  return { intents, view }
}
const sent = (intents: WidgetIntent[]) => intents.map(intent => [intent.action, intent.args])
const article = () => document.querySelector('article.hd2')!

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('Blind', () => {
  it('draws slats for the closed part and sets the position where it is tapped', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, width: 140, height: 200, right: 140, bottom: 200, toJSON: () => ({}) } as DOMRect)
    const { intents } = mount(blind.package, 2, 2, report('open', 60))
    expect(article()).toHaveAttribute('data-presentation', 'slats')
    expect((article() as HTMLElement).style.getPropertyValue('--hd2-level')).toBe('0.6')
    const surface = screen.getByRole('slider')
    expect(surface).toHaveAttribute('aria-valuenow', '60')
    // A tap a quarter of the way down puts the edge there: 75% open.
    fireEvent.pointerDown(surface, { clientX: 70, clientY: 50, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 70, clientY: 50, pointerId: 1 })
    expect(sent(intents)).toEqual([['setPosition', { position: 75 }]])
  })

  it('shows the Stop chip only while it moves, and Stop never sets the position', () => {
    const rest = mount(blind.package, 2, 2, report('open', 60))
    expect(screen.queryByRole('button', { name: /^Stop/ })).toBeNull()
    expect(article()).not.toHaveAttribute('data-stop')
    rest.view.unmount()
    const { intents } = mount(blind.package, 2, 2, report('closing', 60))
    expect(screen.getByText('Closing')).toBeInTheDocument()
    const stop = screen.getByRole('button', { name: 'Stop Garage' })
    fireEvent.pointerDown(stop, { pointerId: 1 })
    fireEvent.click(stop)
    expect(sent(intents)).toEqual([['stop', {}]])
    cleanup()
    mount(blind.package, 2, 2, report('closing', 60, { supports: { ...all, stop: false } }))
    expect(screen.queryByRole('button', { name: /^Stop/ })).toBeNull()
  })
})

describe('Blind target line', () => {
  it('marks where the blind was sent while it travels, and clears on arrival or once it stops', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, width: 140, height: 200, right: 140, bottom: 200, toJSON: () => ({}) } as DOMRect)
    const { view } = mount(blind.package, 2, 2, report('open', 60))
    const surface = screen.getByRole('slider')
    fireEvent.pointerDown(surface, { clientX: 70, clientY: 50, pointerId: 1 })
    // The finger moves the line; after release it stays at the target while the slats stay where the blind is.
    expect(document.querySelector('.hd2-level-target')).not.toBeNull()
    fireEvent.pointerUp(surface, { clientX: 70, clientY: 50, pointerId: 1 })
    expect((article() as HTMLElement).style.getPropertyValue('--hd2-level')).toBe('0.6')
    expect((article() as HTMLElement).style.getPropertyValue('--hd2-target')).toBe('0.75')
    let current = view
    const rerender = (value: unknown) => current.rerender(<WidgetV2 widget={widget} manifest={blind.package} cols={2} rows={2} capabilities={v2StandardCapabilities} now={now}
      locale="en-US" state={{ instanceId: widget.id, availableActions: [{ inputKey: 'cover', action: 'setPosition' }, { inputKey: 'cover', action: 'stop' }],
        inputs: { cover: { availability: 'ready', receivedAt: now.toISOString(), value: value as never } } }} />)
    rerender(report('opening', 64))
    expect(document.querySelector('.hd2-level-target')).not.toBeNull()
    expect((article() as HTMLElement).style.getPropertyValue('--hd2-target')).toBe('0.75')
    rerender(report('open', 75))
    expect(document.querySelector('.hd2-level-target')).toBeNull()
    // Stopped short: the line goes once the blind stops moving.
    view.unmount()
    const again = mount(blind.package, 2, 2, report('open', 60))
    fireEvent.pointerDown(screen.getByRole('slider'), { clientX: 70, clientY: 150, pointerId: 2 })
    fireEvent.pointerUp(screen.getByRole('slider'), { clientX: 70, clientY: 150, pointerId: 2 })
    current = again.view
    rerender(report('closing', 60))
    expect(document.querySelector('.hd2-level-target')).not.toBeNull()
    rerender(report('open', 50))
    expect(document.querySelector('.hd2-level-target')).toBeNull()
  })
})

describe('Blind while Sending', () => {
  it('keeps the slats on the reported position while the command for a new one is in flight', () => {
    const intents = { 'cover/setPosition': { inputKey: 'cover', action: 'setPosition', args: { position: 25 } } }
    render(<WidgetV2 widget={widget} manifest={blind.package} cols={2} rows={4} capabilities={v2StandardCapabilities} now={now} locale="en-US"
      feedback={{ intents }} state={{ instanceId: widget.id, availableActions: [{ inputKey: 'cover', action: 'setPosition' }],
        inputs: { cover: { availability: 'ready', receivedAt: now.toISOString(), value: report('open', 60) as never } } }} />)
    expect((article() as HTMLElement).style.getPropertyValue('--hd2-level')).toBe('0.6')
    expect(document.querySelector('.hd2-surface')).toHaveAttribute('aria-valuenow', '60')
  })
})

describe('Cover', () => {
  it('turns the arrow for the way it moves into a lit Stop, never three buttons', () => {
    const rest = mount(cover.package, 4, 1, report('open', 60))
    expect(screen.getByText('60% open')).toBeInTheDocument()
    expect(screen.getAllByRole('button').map(button => button.getAttribute('aria-label'))).toEqual(['Garage open', 'Garage close'])
    rest.view.unmount()
    const { intents } = mount(cover.package, 4, 1, report('opening', 72))
    expect(screen.getByText('Opening · 72%')).toBeInTheDocument()
    const buttons = screen.getAllByRole('button')
    expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual(['Garage stop', 'Garage close'])
    expect(buttons[0]).toHaveAttribute('data-accent', 'true')
    fireEvent.click(buttons[0]!)
    expect(sent(intents)).toEqual([['stop', {}]])
  })

  it('reads open and closed for a cover without a position', () => {
    mount(cover.package, 2, 2, report('closing', null, { supports: { ...all, position: false } }))
    expect(screen.getByText('Closing')).toBeInTheDocument()
  })
})

describe('Garage door', () => {
  it('opens when closed, closes when open and stops while it moves, from one tap', () => {
    for (const [state, action] of [['closed', 'open'], ['open', 'close'], ['opening', 'stop'], ['closing', 'stop']] as const) {
      const { intents } = mount(garage.package, 2, 2, report(state, null))
      fireEvent.click(document.querySelector('.hd2-surface')!)
      expect(sent(intents), state).toEqual([[action, {}]])
      cleanup()
    }
  })

  it('is amber while open and says for how long', () => {
    mount(garage.package, 2, 2, report('open', null, { since: new Date(now.getTime() - 12 * 60_000).toISOString() }))
    expect(article()).toHaveAttribute('data-tone', 'attention')
    expect(screen.getByText('Open · 12 min')).toBeInTheDocument()
    cleanup()
    mount(garage.package, 2, 2, report('open', null), 'stale')
    expect(article(), 'stale data never warns').not.toHaveAttribute('data-tone')
  })

  it('draws a progress ring while moving: the position when known, otherwise a turning arc', () => {
    mount(garage.package, 2, 2, report('opening', 40))
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '40')
    cleanup()
    mount(garage.package, 2, 2, report('opening', null))
    expect(document.querySelector('.hd2-ring')).toHaveAttribute('data-indeterminate')
  })

  it('shows one button at 4×1 that reads Open, Close or Stop by state', () => {
    const labels = (state: string) => {
      mount(garage.package, 4, 1, report(state, 40))
      const text = screen.getAllByRole('button').map(button => button.textContent)
      cleanup()
      return text
    }
    expect(labels('closed')).toEqual(['Open'])
    expect(labels('open')).toEqual(['Close'])
    expect(labels('opening')).toEqual(['Stop'])
  })
})
