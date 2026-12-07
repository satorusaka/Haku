import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { V2WidgetNode } from '@haku/contracts'
import { evaluate } from './expressions.ts'
import type { Context } from './widget.tsx'

export const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
export const snap = (value: number, min: number, step: number) => min + Math.round((value - min) / step) * step
export const decimals = (step: number) => (String(step).split('.')[1] ?? '').length
export const fixed = (value: number, step: number) => Number(value.toFixed(decimals(step)))

type SliderNode = Extract<V2WidgetNode, { type: 'slider' }>
/**
 * A slider with `limits` narrowed to the device's own range (a light's warmth) where they bind to numbers inside its
 * min and max. A range that would close up is left as declared.
 */
export function sliderBounds(node: SliderNode, context: Pick<Context, 'scope'>): SliderNode {
  if (!node.limits) return node
  const bound = (expr: V2WidgetNode['when']) => { const value = expr === undefined ? undefined : evaluate(expr, context.scope); return isNumber(value) ? value : undefined }
  const min = Math.max(node.min, bound(node.limits.min) ?? node.min)
  const max = Math.min(node.max, bound(node.limits.max) ?? node.max)
  return max > min ? { ...node, min, max } : node
}

/** How far a finger moves before a press becomes a drag. */
export const dragSlop = 6

/** How often a slider sends while dragging a light, so the room follows the finger without flooding the hub. */
export const sliderThrottleMs = 500

/** The longest a control shows its own value with nothing settling it: past the display's 8 s command deadline. */
const holdMs = 10000

/**
 * The value a control shows after a change until the device settles it (optimistic rendering). It lets go when a report
 * matches it, when the command for it finishes (the report then stands, even if the device rounded it), or when a
 * command fails, gets no reply or reports something else, so the device's value shows again with its tag. A report for
 * an earlier value, from commands still catching up with a run of taps, never shows: the control goes straight from
 * the value asked for to the one confirmed.
 */
export function useHeld<T extends number | string = number>(reported: unknown, feedback: Context['feedback']) {
  const [value, setValue] = useState<T | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const sent = useRef<T | null>(null)
  // The feedback is the control's own (feedbackFor): busy while its command is in flight, failed when it failed.
  const busy = !!feedback?.intents && Object.keys(feedback.intents).length > 0
  const failed = !!feedback?.message
  const release = () => { clearTimeout(timer.current); sent.current = null; setValue(null) }
  useEffect(() => { if (value !== null && reported === value) release() }, [reported, value])
  useEffect(() => { if (failed) release() }, [failed])
  const wasBusy = useRef(busy)
  useEffect(() => {
    if (wasBusy.current && !busy && value !== null && sent.current === value) release()
    wasBusy.current = busy
  }, [busy, value])
  useEffect(() => () => clearTimeout(timer.current), [])
  return {
    value,
    hold: (next: T) => {
      setValue(next)
      clearTimeout(timer.current)
      timer.current = setTimeout(release, holdMs)
    },
    /** Marks the held value as sent, so the end of its command settles it. */
    sent: (next: T) => { sent.current = next },
  }
}

/**
 * How a drag maps to a value. `relative`: the full length covers the full range from wherever the finger lands, so a
 * press never jumps (surface sliders, where the whole tile is the control). `absolute`: the value follows the point
 * under the finger, and a tap sets it there (inline sliders on a track).
 */
export type RangeMode = 'relative' | 'absolute'

export interface RangeGestureOptions {
  /** The device's value as reported; a non-number counts as unknown. */
  reported: unknown
  min: number
  max: number
  step: number
  axis?: 'horizontal' | 'vertical'
  mode: RangeMode
  /** The control takes input at all (it has the action and a way to send). */
  interactive: boolean
  /** A command can go out now; values asked for meanwhile wait for the previous command to finish. */
  ready: boolean
  /** The action has an argument to carry the value; without one nothing is sent. Defaults to true. */
  canSend?: boolean
  /** Sends while dragging, throttled, so a light follows the finger. */
  live?: boolean
  feedback: Context['feedback']
  /** Sends the value as a command. Called only when it differs from the reported value. */
  onSend: (value: number) => void
  /** A press that never became a drag, in relative mode (a slider's power toggle). */
  onTap?: () => void
}

interface Gesture { x: number; y: number; start: number; size: number; left: number; top: number; right: number; bottom: number; moved: boolean; id: number }

/**
 * The gesture and send logic every slider shares: drag slop, pointer capture, taking the drag ahead of the page swipe
 * (ADR-029, ADR-032), throttled live sends, a value queued while a command is pending, and the released value held
 * until the device settles it, so the level never jumps back.
 */
export function useRangeGesture(options: RangeGestureOptions) {
  const { reported, min, max, step, mode, interactive, ready, canSend = true, live = false, feedback, onSend, onTap } = options
  const vertical = options.axis === 'vertical'
  const [dragging, setDragging] = useState<number | null>(null)
  const gesture = useRef<Gesture | null>(null)
  // The last value sent and when; a value waiting for the previous command to finish, sent when it does.
  const sent = useRef<{ value: unknown; at: number }>({ value: undefined, at: 0 })
  const queued = useRef<number | null>(null)
  const current = isNumber(reported) ? reported : min
  const settled = useHeld(reported, feedback)
  const value = dragging ?? settled.value ?? current
  const fraction = (clamp(value, min, max) - min) / (max - min)
  const quantize = (raw: number) => fixed(clamp(snap(raw, min, step), min, max), step)

  const send = (next: number) => {
    if (!canSend || next === reported) return
    // Sent already while dragging: the release only marks it, so the end of that command settles the control.
    if (next === sent.current.value) { if (gesture.current === null) settled.sent(next); return }
    if (!ready) { queued.current = next; return }
    queued.current = null
    sent.current = { value: next, at: Date.now() }
    if (gesture.current === null) settled.sent(next)
    onSend(next)
  }
  // A release while the previous command is still pending goes out once it finishes, so the last value always lands.
  useEffect(() => {
    if (ready && queued.current !== null && gesture.current === null) send(queued.current)
  })
  useEffect(() => { sent.current = { value: undefined, at: 0 } }, [reported])

  const valueAt = (g: Gesture, event: PointerEvent) => {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    if (mode === 'absolute') {
      const along = vertical ? (g.bottom - event.clientY) / g.size : (rtl ? g.right - event.clientX : event.clientX - g.left) / g.size
      return quantize(min + clamp(along, 0, 1) * (max - min))
    }
    const delta = vertical ? (g.y - event.clientY) / g.size : ((event.clientX - g.x) / g.size) * (rtl ? -1 : 1)
    return quantize(g.start + delta * (max - min))
  }
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!interactive) return
    // A slider keeps any drag that starts on it, horizontal ones included, ahead of the page swipe (ADR-029, ADR-032).
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    gesture.current = {
      x: event.clientX, y: event.clientY, start: current, size: vertical ? rect.height : rect.width,
      left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, moved: false, id: event.pointerId,
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
    // On a track the value jumps to the finger at once.
    if (mode === 'absolute') setDragging(valueAt(gesture.current, event))
  }
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const g = gesture.current
    if (!g || g.id !== event.pointerId) return
    if (!g.moved && Math.hypot(event.clientX - g.x, event.clientY - g.y) < dragSlop) return
    g.moved = true
    const next = valueAt(g, event)
    setDragging(next)
    // Lights follow the finger: throttled updates while dragging, then one command on release.
    if (live && ready && Date.now() - sent.current.at >= sliderThrottleMs) send(next)
  }
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const g = gesture.current
    gesture.current = null
    if (!g || g.id !== event.pointerId) return
    if (!g.moved && mode === 'relative') { onTap?.(); return }
    const next = valueAt(g, event)
    setDragging(null)
    if (interactive) { settled.hold(next); send(next) }
  }
  const onPointerCancel = () => { gesture.current = null; setDragging(null) }
  /** Moves by whole steps from the reported value (keyboard). */
  // A key press shows its value at once and holds it until the device settles it, as a released drag does.
  const commit = (next: number) => {
    if (!ready) return
    if (canSend && next !== reported) settled.hold(next)
    send(next)
  }
  /** Moves by whole steps from the value shown (keyboard). */
  const stepBy = (steps: number) => commit(quantize((settled.value ?? current) + steps * step))
  /** Goes straight to a value, snapped and clamped (keyboard Home and End). */
  const setTo = (next: number) => commit(quantize(next))

  return {
    /** What to draw: the finger's value, then the held value, then the reported one. */
    value,
    fraction,
    /** The value under the finger, or null when nothing is being dragged. */
    dragging,
    /** The value held after release until the device settles it, or null. */
    held: settled.value,
    stepBy,
    setTo,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel },
  }
}
