// ctx.events (Extension Runtime doc 11, HAK-264): only declared host kinds, bounded, and refreshed by dedupe.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runtimeWidening, v1ExtensionRuntimeSchema } from '@haku/contracts'
import { createEventGate } from '../src/v1/modules/integrations/runtime/events.ts'
import { startRunner } from '../src/v1/modules/integrations/runtime/host.ts'
import { defaultRunnerLimits } from '../src/v1/modules/integrations/runtime/protocol.ts'
import { runtimeDeclarationSchema } from '../src/v1/modules/integrations/runtime/registry.ts'

const raise = (gate, kind, key, extra = {}) => gate.handle(JSON.stringify({ op: 'raise', kind, key, ...extra })).then(JSON.parse)

test('a module raises and resolves a declared event through ctx.events', async () => {
  const seen = []
  const runner = await startRunner({
    code: `globalThis.__module = { catalog: async () => [],
      play: async ctx => { const a = await ctx.events.raise('media.playing', { key: 'kitchen' }); const b = await ctx.events.raise('media.playing', { key: 'kitchen' }); await ctx.events.resolve(a); return [a, b] },
      smoke: async ctx => { try { await ctx.events.raise('safety.smoke', { key: 'hall' }) } catch (e) { return e.message } } }`,
    runtime: runtimeDeclarationSchema.parse({ events: [{ kind: 'media.playing' }] }), values: {}, household: null, limits: defaultRunnerLimits,
    events: { raise: event => { seen.push(['raise', event.kind, event.key, event.dedupe]) }, resolve: id => { seen.push(['resolve', id]) } },
  })
  try {
    const { value: [first, second] } = await runner.call('play', [])
    assert.equal(first, second, 'a repeat with the same dedupe keeps the id')
    assert.deepEqual(seen, [['raise', 'media.playing', 'kitchen', 'media.playing:kitchen'], ['raise', 'media.playing', 'kitchen', 'media.playing:kitchen'], ['resolve', first]])
    assert.match((await runner.call('smoke', [])).value, /Declare safety\.smoke in runtime\.events/)
  } finally { runner.stop() }
})

test('the gate bounds payloads, rate and live events, and lets the sink refuse', async () => {
  let clock = 0
  const gate = createEventGate({ declared: [{ kind: 'media.playing', ends: 'resolve' }], now: () => clock,
    sink: { raise: event => event.key === 'missing' ? 'No such resource.' : undefined, resolve() {} } })
  assert.match((await raise(gate, 'media.playing', 'a', { payload: 'x'.repeat(3000) })).error, /2048 bytes/)
  assert.equal((await raise(gate, 'media.playing', 'missing')).error, 'No such resource.')
  for (const key of ['a', 'b', 'c', 'd']) assert.ok((await raise(gate, 'media.playing', key)).id)
  assert.match((await raise(gate, 'media.playing', 'e')).error, /at most 4 events live/)
  assert.ok((await raise(gate, 'media.playing', 'a')).id, 'a repeat is not a new live event')
  for (let i = 0; i < 5; i++) await raise(gate, 'media.playing', 'a')
  assert.match((await raise(gate, 'media.playing', 'a')).error, /10 events a minute/)
  clock += 60_000
  assert.ok((await raise(gate, 'media.playing', 'a')).id)
})

test('timeout kinds end themselves and action kinds only end by a person', async () => {
  let clock = 0
  const gate = createEventGate({ declared: [{ kind: 'media.playing', ends: 'timeout', timeoutMs: 5000 }], now: () => clock })
  const { id } = await raise(gate, 'media.playing', 'a')
  assert.equal(gate.live()[0].expiresAt, 5000)
  clock = 6000
  assert.notEqual((await raise(gate, 'media.playing', 'a')).id, id, 'an expired event is not refreshed')
  const held = createEventGate({ declared: [{ kind: 'media.playing', ends: 'action' }] })
  const raised = await raise(held, 'media.playing', 'a')
  assert.match(JSON.parse(await held.handle(JSON.stringify({ op: 'resolve', id: raised.id }))).error, /ends when a person closes it/)
})

test('the manifest declares host kinds once, and a new kind widens permissions', () => {
  const base = { module: { path: 'index.js', sha256: 'a'.repeat(64) } }
  assert.equal(v1ExtensionRuntimeSchema.safeParse({ ...base, events: [{ kind: 'doorbell.anything' }] }).success, false)
  assert.equal(v1ExtensionRuntimeSchema.safeParse({ ...base, events: [{ kind: 'media.playing' }, { kind: 'media.playing' }] }).success, false)
  assert.equal(v1ExtensionRuntimeSchema.safeParse({ ...base, events: [{ kind: 'media.playing', ends: 'timeout' }] }).success, false)
  const before = v1ExtensionRuntimeSchema.parse(base)
  const after = v1ExtensionRuntimeSchema.parse({ ...base, events: [{ kind: 'media.playing', suggests: 'none' }, { kind: 'safety.smoke' }] })
  assert.deepEqual(runtimeWidening(before, after).map(item => item.text),
    ['Can show Media playing on your displays', 'Can interrupt every display for alarms (Smoke detected)'])
  assert.deepEqual(runtimeWidening(after, after), [])
})
