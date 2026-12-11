// Light and Warmth (ADR-033 amendment, lights): the lit tile takes the light's warmth, the state line reads the level and
// the warmth, and the More drawer sets brightness and warmth on groove tracks and picks an effect.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { v2StandardCapabilities, type V2WidgetPackage } from '@haku/contracts'
import { WidgetV2, type DisplayWidget, type WidgetIntent } from '@haku/renderer-react'
import { lamp, warmth } from '@haku/sdk/builtins'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const widget: DisplayWidget = { id: id(1), definitionId: id(2), settings: { label: 'Lounge' }, bindings: { light: id(3) } }
const now = new Date('2026-12-07T09:00:00.000Z')
const report = (extra: Record<string, unknown> = {}) => ({
  isOn: true, level: 64, warmth: { kelvin: 3000, min: 2200, max: 6500 }, effect: 'None', effects: ['None', 'Candle'],
  supports: { level: true, warmth: true, effect: true }, ...extra,
})

function mount(manifest: V2WidgetPackage, cols: number, rows: number, value: unknown) {
  const intents: WidgetIntent[] = []
  const state = { instanceId: widget.id, availableActions: ['setPower', 'setLevel', 'setWarmth', 'setEffect'].map(action => ({ inputKey: 'light', action: action as 'setPower' })),
    inputs: { light: { availability: 'ready' as const, receivedAt: now.toISOString(), value: value as never } } }
  render(<WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} capabilities={v2StandardCapabilities} now={now}
    locale="en-US" onIntent={intent => intents.push(intent)} state={state} />)
  return { intents }
}
const article = () => document.querySelector('article.hd2') as HTMLElement
const sent = (intents: WidgetIntent[]) => intents.map(intent => [intent.action, intent.args])
const rect = (width: number, height = 44) => ({ x: 0, y: 0, left: 0, top: 0, width, height, right: width, bottom: height, toJSON: () => ({}) }) as DOMRect

/** Opens the drawer with a long-press on the tile. */
function openDrawer() {
  vi.useFakeTimers()
  const surface = article().querySelector('.hd2-surface')!
  fireEvent.pointerDown(surface, { clientX: 10, clientY: 10, pointerId: 1, button: 0 })
  act(() => { vi.advanceTimersByTime(700) })
  fireEvent.pointerUp(surface, { clientX: 10, clientY: 10, pointerId: 1 })
  // The click that ends a long-press is swallowed, as on a display.
  fireEvent.click(surface)
  vi.useRealTimers()
  return screen.getByRole('dialog')
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers() })

describe('Light', () => {
  it('lights the tile in the light\'s warmth and reads level and warmth', () => {
    mount(lamp.package, 2, 2, report())
    expect(article()).toHaveAttribute('data-lit')
    const warm = article().style.getPropertyValue('--hd2-lit-top')
    expect(warm).toMatch(/^#/)
    expect(screen.getByText('64% · 3,000 K')).toBeInTheDocument()
    cleanup()
    mount(lamp.package, 2, 2, report({ warmth: { kelvin: 6500, min: 2200, max: 6500 } }))
    expect(article().style.getPropertyValue('--hd2-lit-top')).not.toBe(warm)
  })

  it('says Colour, and keeps the key\'s lit colour, while the light shows a colour', () => {
    mount(lamp.package, 2, 1, report({ warmth: { kelvin: null, min: 2200, max: 6500 } }))
    expect(screen.getByText('64% · Colour')).toBeInTheDocument()
    expect(article().style.getPropertyValue('--hd2-lit-top')).toBe('')
  })

  it('reads Off and is not lit while off', () => {
    mount(lamp.package, 2, 1, report({ isOn: false, level: 0, effect: null, warmth: { kelvin: null, min: 2200, max: 6500 } }))
    expect(screen.getByText('Off')).toBeInTheDocument()
    expect(article()).not.toHaveAttribute('data-lit')
  })

  it('sets warmth from the drawer\'s warm-to-cool track, clamped to the light\'s range, and picks an effect', () => {
    const { intents } = mount(lamp.package, 2, 2, report())
    openDrawer()
    fireEvent.click(screen.getByRole('radio', { name: /Candle/ }))
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(400))
    const warmthRow = screen.getByRole('slider', { name: 'Warmth' })
    expect(warmthRow).toHaveAttribute('aria-valuemin', '2200')
    expect(warmthRow).toHaveAttribute('aria-valuemax', '6500')
    expect(warmthRow.querySelector('[data-gradient]')).not.toBeNull()
    // Three quarters along 2200-6500 K is 5425, snapped to the 50 K steps from the declared 1000 K.
    fireEvent.pointerDown(warmthRow, { clientX: 300, clientY: 20, pointerId: 2 })
    fireEvent.pointerUp(warmthRow, { clientX: 300, clientY: 20, pointerId: 2 })
    expect(sent(intents)).toEqual([['setEffect', { effect: 'Candle' }], ['setWarmth', { kelvin: 5450 }]])
  })

  it('hides the warmth and effect rows for a light without them', () => {
    mount(lamp.package, 2, 2, report({ warmth: null, effect: null, effects: [], supports: { level: true, warmth: false, effect: false } }))
    openDrawer()
    expect(screen.getByRole('slider', { name: 'Brightness' })).toBeInTheDocument()
    expect(screen.queryByRole('slider', { name: 'Warmth' })).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Effect' })).toBeNull()
  })
})

describe('Warmth', () => {
  it('paints the tile warm to cool over the light\'s range and steps by 50 K', () => {
    const { intents } = mount(warmth.package, 4, 1, { isOn: true, kelvin: 3000, min: 2200, max: 6500 })
    expect(article()).toHaveAttribute('data-gradient', 'warmth')
    expect(article().style.getPropertyValue('--hd2-warmth-gradient')).toMatch(/^linear-gradient\(to right/)
    const surface = screen.getByRole('slider')
    expect(surface).toHaveAttribute('aria-valuemin', '2200')
    expect(screen.getByText('3,000 K')).toBeInTheDocument()
    fireEvent.keyDown(surface, { key: 'ArrowRight' })
    expect(sent(intents)).toEqual([['setWarmth', { kelvin: 3050 }]])
  })

  it('reads Colour while the light shows a colour, and Off while it is off', () => {
    mount(warmth.package, 4, 1, { isOn: true, kelvin: null, min: 2200, max: 6500 })
    expect(screen.getByText('Colour')).toBeInTheDocument()
    cleanup()
    mount(warmth.package, 4, 1, { isOn: false, kelvin: null, min: 2200, max: 6500 })
    expect(screen.getByText('Off')).toBeInTheDocument()
  })
})
