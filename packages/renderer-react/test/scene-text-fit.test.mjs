import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { JSDOM } from 'jsdom'

// Node strips types from .ts only; the renderer's .tsx modules load through esbuild (tsx-hooks.mjs).
register('./tsx-hooks.mjs', import.meta.url)

/** The size a 72-unit text is drawn at in 240 units, in a face that is `advance(size)` ems wide. */
async function drawnSize(advance) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, getComputedStyle: dom.window.getComputedStyle,
    ResizeObserver: class { observe() {} disconnect() {} unobserve() {} }, IS_REACT_ACT_ENVIRONMENT: true })
  dom.window.SVGElement.prototype.getComputedTextLength = function () {
    const size = Number(this.getAttribute('font-size'))
    return size * advance(size)
  }
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { SceneRenderer } = await import('../src/widgets/scene-renderer.tsx')
  const scene = { type: 'scene', size: [240, 84], equivalent: 'Saturday', marks: [{ type: 'text', at: [0, 40], text: 'Saturday', size: 72, paint: 'primary', anchor: 'start', maxWidth: 240 }] }
  const root = createRoot(document.getElementById('root'))
  await React.act(async () => root.render(React.createElement(SceneRenderer, { scene, width: 240, height: 84, scope: {} })))
  const size = Number(document.querySelector('.hw-scene-text').getAttribute('font-size'))
  await React.act(async () => root.unmount())
  return size
}

test('text with a widest width fits it in a face that draws small sizes wider (HAK-771)', async () => {
  const optical = size => 4 + (72 - size) / 40
  const size = await drawnSize(optical)
  assert.ok(size < 72 && Math.abs(size * optical(size) - 240) < 1, `drawn ${size * optical(size)} wide`)
  assert.equal(await drawnSize(() => 3), 72, 'text that fits keeps its size')
})

test('text whose measured width never settles still draws', async () => {
  let turn = 0
  assert.ok(await drawnSize(() => 5 + (turn++ % 2) / 10) < 72)
})
