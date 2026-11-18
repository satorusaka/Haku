import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { powerIntentSchema, publishedDisplaySchema, widgetStateSchema } from '@haku/contracts'
import fixture from '../../fixture/src/display.json' with { type: 'json' }
import fixtureState from '../../fixture/src/light-state.json' with { type: 'json' }

const { window } = new JSDOM('<!doctype html>')
Object.assign(globalThis, { window, document: window.document, Element: window.Element, SVGElement: window.SVGElement })
const { createApp, h, nextTick, shallowRef } = await import('vue')
const { GridPage } = await import('@haku/renderer')

const { config, definitions } = publishedDisplaySchema.parse(fixture)
const [page] = config.pages
const layout = page.layouts.landscape
const profile = config.profiles.landscape

function mountGrid(t) {
  const state = shallowRef(widgetStateSchema.parse(fixtureState))
  const intents = []
  const app = createApp({
    render: () => h(GridPage, { page, layout, profile, definitions, states: [state.value], onIntent: (intent) => intents.push(intent) }),
  })
  const container = document.createElement('div')
  app.mount(container)
  t.after(() => app.unmount())
  return { state, intents, control: container.querySelector('[role="switch"]'), status: container.querySelector('[role="status"]') }
}

test('emits explicit on and off intents while the status waits for a report', async (t) => {
  const { state, intents, control, status } = mountGrid(t)
  assert.equal(status.textContent, 'Off')
  control.click()
  const on = { instanceId: fixtureState.instanceId, action: 'setPower', args: { isOn: true } }
  assert.deepEqual(intents.map((intent) => powerIntentSchema.parse(intent)), [on])
  assert.equal(status.textContent, 'Off')

  state.value = { ...state.value, light: { availability: 'ready', report: { ...state.value.light.report, isOn: true } } }
  await nextTick()
  assert.equal(status.textContent, 'On')
  control.click()
  assert.deepEqual(intents, [on, { ...on, args: { isOn: false } }])
  assert.equal(status.textContent, 'On')
})

test('stale, unavailable, and read-only states emit no power intent', async (t) => {
  const { state, intents, control, status } = mountGrid(t)
  const ready = state.value
  const cases = [
    [{ ...ready, light: { ...ready.light, availability: 'stale' } }, 'Off · Stale'],
    [{ ...ready, light: { availability: 'unavailable', report: null } }, 'Unavailable'],
    [{ ...ready, powerAllowed: false }, 'Off'],
  ]
  for (const [value, text] of cases) {
    state.value = widgetStateSchema.parse(value)
    await nextTick()
    assert.equal(status.textContent, text)
    assert.equal(control.disabled, true)
    control.dispatchEvent(new window.MouseEvent('click'))
  }
  assert.deepEqual(intents, [])
})
