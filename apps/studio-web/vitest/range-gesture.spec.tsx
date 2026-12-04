// The shared range gesture (HAK-158): absolute mode for tracks (a tap jumps, a drag follows the finger, RTL and
// vertical), relative mode's tap, and sends that wait for a pending command or have no argument to carry them.
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useRangeGesture, type RangeGestureOptions } from '../../../packages/renderer-react/src/v2/range-gesture.ts'

type Props = Partial<RangeGestureOptions> & { onSend: (value: number) => void; dir?: 'ltr' | 'rtl' }

function Probe({ dir, ...options }: Props) {
  const range = useRangeGesture({ reported: 20, min: 0, max: 100, step: 1, mode: 'absolute', interactive: true, ready: true, feedback: undefined, ...options })
  return <div dir={dir} style={{ direction: dir }} data-testid="track" data-value={range.value} data-dragging={range.dragging ?? ''} {...range.handlers}
    onKeyDown={event => { if (event.key === 'ArrowUp') range.stepBy(1) }} tabIndex={0} />
}

const rect = (width: number, height: number) => ({ x: 10, y: 20, left: 10, top: 20, width, height, right: 10 + width, bottom: 20 + height, toJSON: () => ({}) }) as DOMRect
const track = () => screen.getByTestId('track')

afterEach(() => vi.restoreAllMocks())

describe('absolute mode', () => {
  it('jumps to the point tapped and sends it on release', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(200, 44))
    const onSend = vi.fn()
    render(<Probe onSend={onSend} />)
    fireEvent.pointerDown(track(), { clientX: 160, clientY: 40, pointerId: 1 }) // 150 / 200 = 75 %
    expect(track()).toHaveAttribute('data-dragging', '75')
    fireEvent.pointerUp(track(), { clientX: 160, clientY: 40, pointerId: 1 })
    expect(onSend).toHaveBeenCalledExactlyOnceWith(75)
    // The released value holds until the device settles it.
    expect(track()).toHaveAttribute('data-value', '75')
  })

  it('follows the finger while dragging and clamps past the ends', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(200, 44))
    const onSend = vi.fn()
    render(<Probe onSend={onSend} />)
    fireEvent.pointerDown(track(), { clientX: 60, clientY: 40, pointerId: 1 })
    fireEvent.pointerMove(track(), { clientX: 130, clientY: 40, pointerId: 1 })
    expect(track()).toHaveAttribute('data-dragging', '60')
    fireEvent.pointerMove(track(), { clientX: 400, clientY: 40, pointerId: 1 })
    expect(track()).toHaveAttribute('data-dragging', '100')
    expect(onSend).not.toHaveBeenCalled()
    fireEvent.pointerUp(track(), { clientX: -50, clientY: 40, pointerId: 1 })
    expect(onSend).toHaveBeenCalledExactlyOnceWith(0)
  })

  it('measures from the right edge in RTL', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(200, 44))
    const onSend = vi.fn()
    render(<Probe onSend={onSend} dir="rtl" />)
    fireEvent.pointerDown(track(), { clientX: 160, clientY: 40, pointerId: 1 }) // (210 - 160) / 200 = 25 %
    fireEvent.pointerUp(track(), { clientX: 160, clientY: 40, pointerId: 1 })
    expect(onSend).toHaveBeenCalledExactlyOnceWith(25)
  })

  it('rises from the bottom on a vertical track', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(44, 200))
    const onSend = vi.fn()
    render(<Probe onSend={onSend} axis="vertical" />)
    fireEvent.pointerDown(track(), { clientX: 30, clientY: 70, pointerId: 1 }) // (220 - 70) / 200 = 75 %
    fireEvent.pointerUp(track(), { clientX: 30, clientY: 70, pointerId: 1 })
    expect(onSend).toHaveBeenCalledExactlyOnceWith(75)
  })

  it('snaps to the step', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(200, 44))
    const onSend = vi.fn()
    render(<Probe onSend={onSend} step={10} />)
    fireEvent.pointerDown(track(), { clientX: 77, clientY: 40, pointerId: 1 }) // 33.5 % → 30
    fireEvent.pointerUp(track(), { clientX: 77, clientY: 40, pointerId: 1 })
    expect(onSend).toHaveBeenCalledExactlyOnceWith(30)
  })

  it('takes nothing when the control is not interactive', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(200, 44))
    const onSend = vi.fn()
    render(<Probe onSend={onSend} interactive={false} />)
    fireEvent.pointerDown(track(), { clientX: 160, clientY: 40, pointerId: 1 })
    fireEvent.pointerUp(track(), { clientX: 160, clientY: 40, pointerId: 1 })
    expect(track()).toHaveAttribute('data-dragging', '')
    expect(onSend).not.toHaveBeenCalled()
  })
})

describe('relative mode', () => {
  it('treats a press without a drag as a tap and sends nothing', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(200, 44))
    const onSend = vi.fn()
    const onTap = vi.fn()
    render(<Probe onSend={onSend} onTap={onTap} mode="relative" />)
    fireEvent.pointerDown(track(), { clientX: 160, clientY: 40, pointerId: 1 })
    expect(track()).toHaveAttribute('data-dragging', '')
    fireEvent.pointerUp(track(), { clientX: 162, clientY: 40, pointerId: 1 })
    expect(onTap).toHaveBeenCalledOnce()
    expect(onSend).not.toHaveBeenCalled()
  })
})

describe('sending', () => {
  it('queues a value while a command is pending and sends it once ready', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(200, 44))
    const onSend = vi.fn()
    const { rerender } = render(<Probe onSend={onSend} ready={false} />)
    fireEvent.pointerDown(track(), { clientX: 110, clientY: 40, pointerId: 1 })
    fireEvent.pointerUp(track(), { clientX: 110, clientY: 40, pointerId: 1 })
    expect(onSend).not.toHaveBeenCalled()
    rerender(<Probe onSend={onSend} ready />)
    expect(onSend).toHaveBeenCalledExactlyOnceWith(50)
  })

  it('sends nothing without an argument to carry the value, and skips the reported value', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(200, 44))
    const onSend = vi.fn()
    const { rerender } = render(<Probe onSend={onSend} canSend={false} />)
    fireEvent.pointerDown(track(), { clientX: 160, clientY: 40, pointerId: 1 })
    fireEvent.pointerUp(track(), { clientX: 160, clientY: 40, pointerId: 1 })
    expect(onSend).not.toHaveBeenCalled()
    rerender(<Probe onSend={onSend} />)
    fireEvent.pointerDown(track(), { clientX: 50, clientY: 40, pointerId: 2 }) // 20 %: what the device reports already
    fireEvent.pointerUp(track(), { clientX: 50, clientY: 40, pointerId: 2 })
    expect(onSend).not.toHaveBeenCalled()
  })

  it('steps from the reported value with the keyboard', () => {
    const onSend = vi.fn()
    render(<Probe onSend={onSend} />)
    fireEvent.keyDown(track(), { key: 'ArrowUp' })
    expect(onSend).toHaveBeenCalledExactlyOnceWith(21)
  })
})
