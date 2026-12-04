// A seekable progress (HAK-161): the bar scrubs on the shared gesture, shows the time under the finger, sends one seek
// on release and holds that position until the player confirms it; without seek it stays a read-only progress bar.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { v2StandardCapabilities, type V2WidgetNode, type V2WidgetPackage } from '@haku/contracts'
import { WidgetV2, type DisplayWidget, type WidgetIntent } from '@haku/renderer-react'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const widget: DisplayWidget = { id: id(1), definitionId: id(2), settings: {}, bindings: { media: id(3) } }
const now = new Date('2026-12-05T09:00:00.000Z')
const progress = (extra: Partial<Extract<V2WidgetNode, { type: 'progress' }>> = {}): V2WidgetNode => ({
  type: 'progress', position: { bind: 'media.position' }, duration: { bind: 'media.duration' }, showTimes: true,
  input: 'media', seek: 'seek', seekable: { bind: 'media.supports.seek' }, ...extra,
})
const report = (extra: Record<string, unknown> = {}) => ({
  state: 'paused', title: 'Night Drive', position: 60, duration: 200, positionAt: now.toISOString(), volume: 35,
  supports: { play: true, pause: true, next: true, previous: true, setVolume: true, seek: true }, ...extra,
})

function mount(node: V2WidgetNode, value: unknown, actions: string[] = ['seek']) {
  const root: V2WidgetNode = { type: 'stack', axis: 'vertical', children: [{ type: 'text', role: 'title', text: 'Kitchen' }, node] }
  const manifest: V2WidgetPackage = { formatVersion: 2, key: 'test.seek', release: '1.0.0', title: 'Speaker', inputs: { media: { capability: 'media.playback.v1' } }, settings: {}, layouts: [{ footprint: '4x2', root }] }
  const intents: WidgetIntent[] = []
  const state = (input: unknown) => ({ instanceId: widget.id, availableActions: actions.map(action => ({ inputKey: 'media', action: action as 'seek' })),
    inputs: { media: { availability: 'ready' as const, receivedAt: now.toISOString(), value: input as never } } })
  const view = render(<WidgetV2 widget={widget} manifest={manifest} cols={4} rows={2} capabilities={v2StandardCapabilities} now={now}
    onIntent={intent => intents.push(intent)} state={state(value)} />)
  const rerender = (next: unknown) => view.rerender(<WidgetV2 widget={widget} manifest={manifest} cols={4} rows={2} capabilities={v2StandardCapabilities} now={now}
    onIntent={intent => intents.push(intent)} state={state(next)} />)
  return { intents, rerender }
}

const rect = { x: 10, y: 0, left: 10, top: 0, width: 200, height: 44, right: 210, bottom: 44, toJSON: () => ({}) } as DOMRect
const hit = () => document.querySelector<HTMLElement>('.hd2-range-hit')!
const elapsed = () => document.querySelector('.hd2-progress-times')!.firstElementChild!

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('seekable progress', () => {
  it('scrubs with the time under the finger and sends one seek on release', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect)
    const { intents } = mount(progress(), report())
    const bar = screen.getByRole('slider', { name: 'Playback position' })
    expect(bar).toHaveAttribute('aria-valuenow', '60')
    expect(bar).toHaveAttribute('aria-valuemax', '200')
    fireEvent.pointerDown(hit(), { clientX: 60, clientY: 22, pointerId: 1 })
    fireEvent.pointerMove(hit(), { clientX: 160, clientY: 22, pointerId: 1 }) // 75 % of 200 s
    expect(bar.querySelector('.hd2-range-track')).toHaveAttribute('data-state', 'active')
    expect(elapsed()).toHaveTextContent('2:30')
    expect(elapsed()).toHaveAttribute('data-scrubbing', 'true')
    expect(intents).toHaveLength(0)
    fireEvent.pointerUp(hit(), { clientX: 160, clientY: 22, pointerId: 1 })
    expect(intents.map(intent => [intent.action, intent.args])).toEqual([['seek', { position: 150 }]])
    expect(elapsed()).not.toHaveAttribute('data-scrubbing')
  })

  it('holds the released position until the player reports it', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect)
    const { rerender } = mount(progress(), report())
    fireEvent.pointerDown(hit(), { clientX: 160, clientY: 22, pointerId: 1 })
    fireEvent.pointerUp(hit(), { clientX: 160, clientY: 22, pointerId: 1 })
    // A report from before the seek lands: the bar stays where it was released.
    rerender(report({ position: 61 }))
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '150')
    rerender(report({ position: 150 }))
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '150')
  })

  it('skips with the keys', () => {
    const { intents } = mount(progress(), report())
    const bar = screen.getByRole('slider')
    fireEvent.keyDown(bar, { key: 'ArrowRight' })
    fireEvent.keyDown(bar, { key: 'PageDown' })
    fireEvent.keyDown(bar, { key: 'Home' })
    expect(intents.map(intent => intent.args)).toEqual([{ position: 65 }, { position: 35 }, { position: 0 }])
  })

  it('stays a read-only progress bar without seek support, a seek action, or a loaded track', () => {
    mount(progress(), report({ supports: { play: true, pause: true, next: true, previous: true, setVolume: true } }))
    expect(screen.queryByRole('slider')).toBeNull()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    cleanup()
    mount(progress(), report(), [])
    expect(screen.queryByRole('slider')).toBeNull()
    cleanup()
    mount(progress({ input: undefined, seek: undefined, seekable: undefined }), report())
    expect(screen.queryByRole('slider')).toBeNull()
    cleanup()
    // Nothing loaded: the placeholder shows an empty, read-only track.
    mount(progress({ placeholder: { op: 'not', arg: { bind: 'media.duration' } } }), report({ state: 'idle', position: null, duration: null }))
    expect(screen.queryByRole('slider')).toBeNull()
    expect(screen.getByRole('img', { name: 'Playback timing unavailable' })).toBeInTheDocument()
  })
})
