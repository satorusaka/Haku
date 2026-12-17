// A page that moves holds its shader on the frame it shows and picks up from there when it settles (display paging plan,
// Task 7): pausing never resets the shader to its first frame.
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useShaderFrame } from '../../../packages/renderer-react/src/display/shader-frame.ts'
import { shaderFrame } from '../../../packages/renderer-react/src/display/background.ts'

const background = { type: 'shader' as const, preset: 'meshGradient' as const, colors: null, speed: 1 }
let now = 0
let queued: FrameRequestCallback[] = []
const advance = (ms: number) => {
  for (let at = 0; at < ms; at += 16) {
    now += 16
    const run = queued
    queued = []
    act(() => { run.forEach(callback => callback(now)) })
  }
}

beforeEach(() => {
  now = 0
  queued = []
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { queued.push(callback); return queued.length })
  vi.stubGlobal('cancelAnimationFrame', () => { queued = [] })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('useShaderFrame', () => {
  it('holds its frame while paused and resumes from it, never from the start', () => {
    const { result, rerender } = renderHook(({ paused }) => useShaderFrame(background, true, paused), { initialProps: { paused: false } })
    advance(1000)
    const held = result.current
    expect(held).toBeGreaterThan(shaderFrame(background, 900, true))
    rerender({ paused: true })
    advance(1000)
    expect(result.current).toBe(held)
    rerender({ paused: false })
    advance(100)
    expect(result.current).toBeGreaterThanOrEqual(held)
    expect(result.current).toBeLessThan(shaderFrame(background, 1300, true))
  })

  it('asks for no animation frames while paused', () => { // Review Focus 5
    renderHook(() => useShaderFrame(background, true, true))
    expect(queued).toHaveLength(0)
  })

  it('a shader that does not animate stays on its still frame', () => {
    const { result } = renderHook(() => useShaderFrame(background, false, false))
    advance(500)
    expect(result.current).toBe(shaderFrame(background, 0, false))
  })
})
