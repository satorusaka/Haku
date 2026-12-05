// A Media cover holds through a track change and a remount (display paging plan, Task 4): the old cover and its tint
// stay until the next cover has decoded, a cover that failed shows the music-note fallback, and a cover this page has
// already decoded is shown loaded on the first render of a remount.
import { act, fireEvent, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ArtworkImage } from '../../../packages/renderer-react/src/v2/artwork.tsx'
import { useImageColor } from '../../../packages/renderer-react/src/v2/widget.tsx'

// Each `new Image()` waits for the test to say whether it decodes (or loads, for the colour sampler).
type Pending = { src: string; decode: { resolve(): void; reject(): void }; image: { onload: null | (() => void); onerror: null | (() => void) } }
let images: Pending[] = []
const pending = (src: string) => images.find(item => item.src.endsWith(src))!
class FakeImage {
  crossOrigin = ''
  onload: null | (() => void) = null
  onerror: null | (() => void) = null
  #src = ''
  #decode!: Pending['decode']
  #promise = new Promise<void>((resolve, reject) => { this.#decode = { resolve, reject: () => reject(new Error('decode')) } })
  get src() { return this.#src }
  set src(value: string) { this.#src = value; images.push({ src: value, decode: this.#decode, image: this }) }
  decode() { return this.#promise }
}

// Each test uses its own URLs: the decoded-cover and colour caches live for the page, as they do on a Display.
let run = 0
const url = (name: string) => `https://covers.test/${run}/${name}`

beforeEach(() => {
  run++
  images = []
  vi.stubGlobal('Image', FakeImage)
})
afterEach(() => vi.unstubAllGlobals())

function Cover({ src }: { src: string }) {
  // As the Media artwork renders it: the music note under the cover.
  return <span className="hd2-image" data-artwork=""><svg data-testid="music" /><ArtworkImage src={src} transition="crossfade" /></span>
}

describe('ArtworkImage', () => {
  it('keeps the previous cover, loaded, until the next one decodes', async () => {
    const view = render(<Cover src={url('a.jpg')} />)
    fireEvent.load(view.container.querySelector('img')!)
    expect(view.container.querySelector('img')).toHaveAttribute('data-loaded')
    view.rerender(<Cover src={url('b.jpg')} />)
    const img = view.container.querySelector('img')!
    expect(img.getAttribute('src')).toBe(url('a.jpg'))
    expect(img).toHaveAttribute('data-loaded')
    await act(async () => { pending('b.jpg').decode.resolve() })
    expect(view.container.querySelector('img')!.getAttribute('src')).toBe(url('b.jpg'))
    expect(view.container.querySelector('img')).toHaveAttribute('data-loaded')
  })

  it('a new cover that fails shows the fallback, not the old cover', async () => { // Review Focus 4
    const view = render(<Cover src={url('a.jpg')} />)
    fireEvent.load(view.container.querySelector('img')!)
    view.rerender(<Cover src={url('b.jpg')} />)
    await act(async () => { pending('b.jpg').decode.reject() })
    expect(view.container.querySelector('img')).toBeNull()
    expect(view.getByTestId('music')).toBeInTheDocument()
  })

  it('after a cover fails, the next one loads in place of the fallback, never the cover before it', async () => {
    const view = render(<Cover src={url('a.jpg')} />)
    fireEvent.load(view.container.querySelector('img')!)
    view.rerender(<Cover src={url('b.jpg')} />)
    await act(async () => { pending('b.jpg').decode.reject() })
    view.rerender(<Cover src={url('c.jpg')} />)
    const img = view.container.querySelector('img')!
    expect(img.getAttribute('src')).toBe(url('c.jpg'))
    expect(img).not.toHaveAttribute('data-loaded')
  })

  it('a remount of a decoded cover is loaded on its first render', () => {
    const first = render(<Cover src={url('a.jpg')} />)
    fireEvent.load(first.container.querySelector('img')!)
    first.unmount()
    const again = render(<Cover src={url('a.jpg')} />)
    expect(again.container.querySelector('img')).toHaveAttribute('data-loaded')
  })
})

describe('useImageColor', () => {
  // jsdom has no canvas: give the sampler one that reads every pixel as #112233.
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      drawImage() {},
      getImageData: () => ({ data: new Uint8ClampedArray(Array.from({ length: 64 }, () => [0x11, 0x22, 0x33, 255]).flat()) }),
    }) as unknown as CanvasRenderingContext2D)
  })

  it('the tint holds across a track change', () => {
    const hook = renderHook(({ src }) => useImageColor(src), { initialProps: { src: url('a.jpg') } })
    act(() => { pending('a.jpg').image.onload?.() })
    expect(hook.result.current).toBe('#112233')
    hook.rerender({ src: url('b.jpg') })
    expect(hook.result.current).toBe('#112233')
  })

  it('a new cover that fails drops the old tint', () => { // review: Important 3
    const hook = renderHook(({ src }) => useImageColor(src), { initialProps: { src: url('a.jpg') } })
    act(() => { pending('a.jpg').image.onload?.() })
    hook.rerender({ src: url('b.jpg') })
    act(() => { pending('b.jpg').image.onerror?.() })
    expect(hook.result.current).toBeUndefined()
  })

  it('a remount answers with the colour it sampled before', () => {
    const first = renderHook(() => useImageColor(url('a.jpg')))
    act(() => { pending('a.jpg').image.onload?.() })
    first.unmount()
    const again = renderHook(() => useImageColor(url('a.jpg')))
    expect(again.result.current).toBe('#112233')
  })

  it('no image, no tint', () => {
    const hook = renderHook(({ src }) => useImageColor(src), { initialProps: { src: url('a.jpg') as string | undefined } })
    act(() => { pending('a.jpg').image.onload?.() })
    hook.rerender({ src: undefined })
    expect(hook.result.current).toBeUndefined()
  })
})
