// What `haku dev --server` prints and keeps. The run against a real server is apps/server/test/v1-haku-dev.test.mjs.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createReporter, newLines } from '../src/cli/live.ts'
import { serverAddress, tokenStore } from '../src/cli/live-client.ts'

const cli = fileURLToPath(new URL('../src/cli/main.ts', import.meta.url))
const folder = async t => {
  const path = await mkdtemp(join(tmpdir(), 'haku-live-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  return path
}
const line = (message, at = '2026-12-24T00:00:00.000Z') => ({ at, level: 'info', message })

test('only lines that are new are printed, even once the oldest are gone', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(message => line(message))
  assert.deepEqual(newLines([], [a, b]), [a, b])
  assert.deepEqual(newLines([a, b], [a, b]), [])
  assert.deepEqual(newLines([a, b, c], [b, c, d]), [d])
  assert.deepEqual(newLines([a, a], [a, a, a]), [a])
  assert.deepEqual(newLines([a, b], [c, d]), [c, d], 'The module started again.')
})

test('a status prints what changed since the last one', () => {
  const printed = []
  const report = createReporter(text => printed.push(text))
  const buses = { id: '1', name: 'Buses', status: 'ready', problem: null, startedAt: 'one', refusedRequests: {}, logs: [] }
  const take = () => printed.splice(0)
  report({ connections: [buses] })
  assert.deepEqual(take(), ['  Buses is working'])
  report({ connections: [{ ...buses, refusedRequests: { 'example.com': 2 }, logs: [line('Hello')] }] })
  assert.deepEqual(take(), ['  log info: Hello', '  ✗ request refused: example.com ×2'])
  report({ connections: [{ ...buses, refusedRequests: { 'example.com': 3 }, logs: [line('Hello')] }] })
  assert.deepEqual(take(), ['  ✗ request refused: example.com'])
  report({ connections: [{ ...buses, startedAt: 'two', refusedRequests: { 'example.com': 1 } }] })
  assert.deepEqual(take(), ['  ✗ request refused: example.com'], 'Counts start over with the module.')
  const stopped = { ...buses, status: 'offline', startedAt: null, problem: 'No key' }
  report({ connections: [stopped] })
  report({ connections: [stopped] })
  assert.deepEqual(take(), ['  ✗ the module stopped: No key'])
  report({ connections: [stopped, { ...buses, id: '2', name: 'Trains', logs: [line('Hi')] }] })
  assert.deepEqual(take(), ['  Trains: log info: Hi', '  Trains: Trains is working'])
})

test('tokens are kept for each server and extension', async t => {
  const store = tokenStore(join(await folder(t), 'haku'))
  assert.equal(store.get('https://a', 'x.y'), undefined)
  store.set('https://a', 'x.y', 'one')
  store.set('https://b', 'x.y', 'two')
  assert.deepEqual([store.get('https://a', 'x.y'), store.get('https://b', 'x.y')], ['one', 'two'])
  store.set('https://a', 'x.y', undefined)
  assert.deepEqual([store.get('https://a', 'x.y'), store.get('https://b', 'x.y')], [undefined, 'two'])
})

test('the server is an HTTPS address, and the folder holds an extension', async t => {
  assert.equal(serverAddress('haku.local:8443/studio'), 'https://haku.local:8443')
  for (const wrong of ['http://haku.local', 'https://me:pw@haku.local', '']) assert.throws(() => serverAddress(wrong), /--server is your Haku/)
  const root = await folder(t)
  const { code, stderr } = await new Promise(resolve => execFile(process.execPath, [cli, 'dev', '--server', 'https://haku.local', root], { timeout: 20_000 }, (error, _out, stderr) => resolve({ code: error?.code, stderr })))
  assert.equal(code, 1)
  assert.match(stderr, /There is no haku\.config\.ts/)
  await assert.rejects(readFile(join(root, 'computers.json')))
})
