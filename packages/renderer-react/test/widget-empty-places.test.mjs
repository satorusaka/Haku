// HAK-694: a stack that only holds places for complications is left out while they are empty.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
register('./tsx-hooks.mjs', import.meta.url)
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { Widget } = await import('../src/widgets/index.tsx')

const slot = name => ({ type: 'slot', slot: name })
const places = { type: 'column', gap: 8, children: [{ type: 'rule' }, { type: 'row', gap: 8, children: [slot('left'), slot('right')] }] }
const manifest = {
  formatVersion: 1, kind: 'widget', key: 'demo.places', release: '1.0.0', title: 'Places', inputs: {}, settings: {},
  slots: { left: { accepts: ['inline'] }, right: { accepts: ['inline'] } },
  layouts: [{ footprint: 'page', root: { type: 'column', gap: 8, children: [{ type: 'text', text: 'Hello' }, places] } }],
}
const sunset = { shape: 'inline', text: '19:00', short: 'Sunset', spoken: 'Sunset at 19:00', label: 'Sunset', unavailable: false }
const draw = props => renderToStaticMarkup(createElement(Widget, { manifest, footprint: 'page', resources: {}, ...props }))

test('empty places take their stack and rule with them', () => {
  const html = draw({})
  assert.match(html, /Hello/)
  assert.doesNotMatch(html, /hw-rule|hw-slot/)
})

test('one filled place brings the stack back, without the empty one', () => {
  const html = draw({ complications: { right: sunset } })
  assert.match(html, /hw-rule/)
  assert.match(html, /data-slot="right"/)
  assert.doesNotMatch(html, /data-slot="left"/)
})

test('Studio shows Add in the empty places', () => {
  assert.equal(draw({ slotTargets: true }).match(/data-empty="true"[^>]*aria-label="Add a complication"/g)?.length, 2)
})
