import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFile, readFile, writeFile } from 'node:fs/promises'
import { arch, platform } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'
import { WebSocket } from 'ws'
import { v1DisplayStreamSchema, v1DisplaySubprotocol, v1RuntimeSnapshotSchema } from '@haku/contracts'
import { api, providerFixture, seed, until } from './seed.mjs'

const [mode, output, app, database] = process.argv.slice(2)
const quick = mode === 'quick'
const duration = quick ? 45000 : 8 * 3600000
const outageDuration = quick ? 12000 : 2 * 3600000
const requestIntervalMs = 100
const scheduledRequests = duration / requestIntervalMs
const docker = promisify(execFile)
const { stdout: hostInfo } = await docker('docker', ['info', '--format',
  '{"os":{{json .OSType}},"release":{{json .KernelVersion}},"arch":{{json .Architecture}},"cpuCount":{{.NCPU}},"memoryBytes":{{.MemTotal}}}',
], { timeout: 7000 })
const host = JSON.parse(hostInfo)
host.arch = { aarch64: 'arm64', x86_64: 'amd64' }[host.arch] ?? host.arch
const clientHost = { os: platform(), arch: arch(), node: process.version }
if (!quick) {
  assert.equal(host.os, 'linux')
  assert.equal(host.cpuCount, 2)
  assert.ok(host.memoryBytes >= 3.5 * 1024 ** 3 && host.memoryBytes <= 4 * 1024 ** 3, 'Use a 4 GiB reference host.')
}
const run = new AbortController()
const delay = milliseconds => sleep(milliseconds, undefined, { signal: run.signal })
process.once('SIGINT', () => run.abort())
process.once('SIGTERM', () => run.abort())
const samples = { read: [], save: [], saveQueue: [], lanRead: [], lanSave: [], publish100: [], projection: [], reconnect: [], commandIntake: [], commandConfirmed: [] }
const errors = []
const sockets = new Set()
const resourceSamples = []
const faults = {}
let countErrors = 0
let offeredRequests = 0
let pacingMissedRequests = 0
let start
let loadDurationSeconds
let completed = false
let baseline
let finalStats
let status
let projectionClock
const addError = error => {
  countErrors++
  if (errors.length < 30) {
    const message = error instanceof Error ? error.message : String(error)
    errors.push(message)
    console.error(JSON.stringify({ type: 'error', time: new Date().toISOString(), message, code: error?.cause?.code }))
  }
}
const sample = async (category, task) => {
  const begin = performance.now()
  const value = await task()
  samples[category].push(performance.now() - begin)
  return value
}
const record = entry => appendFile(output + '.samples.ndjson', JSON.stringify({ time: new Date().toISOString(), ...entry }) + '\n')

async function measureProjectionClock() {
  let lowerOffsetMs = -Infinity
  let upperOffsetMs = Infinity
  // Provider and Haku share the Docker host clock. Bound the clock difference without assuming symmetric network latency.
  for (let index = 0; index < 5; index++) {
    const sent = Date.now()
    const { now } = await providerFixture('clock')
    const received = Date.now()
    assert.ok(Number.isSafeInteger(now))
    lowerOffsetMs = Math.max(lowerOffsetMs, now - received - 1)
    upperOffsetMs = Math.min(upperOffsetMs, now - sent + 1)
  }
  assert.ok(lowerOffsetMs <= upperOffsetMs, 'The provider and driver clocks changed while estimating projection latency.')
  return { lowerOffsetMs, upperOffsetMs }
}

function snapshot(display) {
  return api('/runtime/snapshot?revisionId=' + display.revision, { cookie: display.cookie }).then(({ result }) => {
    const state = v1RuntimeSnapshotSchema.parse(result)
    assert.equal(state.revisionId, display.revision)
    assert.equal(state.widgets.length, 10)
    return state
  })
}

async function attach(display, { slow = false, measure = false } = {}) {
  const begin = performance.now()
  const origin = process.env.HAKU_ORIGIN
  const url = new URL('/api/v1/runtime/stream?widgetFormat=1', origin)
  url.protocol = 'wss:'
  const socket = new WebSocket(url, v1DisplaySubprotocol, {
    headers: { origin, cookie: display.cookie }, handshakeTimeout: 6000, perMessageDeflate: false,
  })
  sockets.add(socket)
  let closing = false
  let first
  let expected = 1
  let snapshotReady = false
  const receipt = new Map()
  socket.on('message', raw => {
    if (run.signal.aborted) return
    try {
      const frame = v1DisplayStreamSchema.parse(JSON.parse(raw))
      assert.equal(frame.seq, expected++)
      if (!first) {
        assert.equal(frame.type, 'sync')
        assert.equal(frame.revisionId, display.revision)
        first = frame
        return
      }
      if (slow || !snapshotReady || frame.type !== 'state') return
      assert.equal(frame.revisionId, display.revision)
      for (const widget of frame.widgets) {
        const report = widget.inputs.device
        const seen = receipt.get(widget.instanceId)
        if (report.availability !== 'ready' || !report.receivedAt || (seen && report.receivedAt <= seen)) continue
        receipt.set(widget.instanceId, report.receivedAt)
        if (seen && start) samples.projection.push(Date.now() + projectionClock.upperOffsetMs - Date.parse(report.receivedAt))
      }
    } catch (error) { addError(error); socket.terminate() }
  })
  socket.on('error', error => { if (!run.signal.aborted && !closing) addError(error) })
  socket.once('close', () => {
    sockets.delete(socket)
    if (!run.signal.aborted && !closing && !slow && snapshotReady) addError('Display socket closed outside a planned reconnect burst.')
  })
  const close = async () => {
    closing = true
    if (socket.readyState === WebSocket.CLOSED) return
    await new Promise(resolve => {
      socket.once('close', resolve)
      socket.terminate()
    })
  }

  try {
    await until('the v1 initial sync', () => first, 6500)
    const state = await snapshot(display)
    for (const widget of state.widgets) receipt.set(widget.instanceId, widget.inputs.device.receivedAt)
    snapshotReady = true
    if (slow) socket.pause()
    if (measure) samples.reconnect.push(performance.now() - begin)
    return { socket, close }
  } catch (error) {
    await close()
    throw error
  }
}

async function resourceObservation(owner) {
  const rss = async container => {
    const { stdout } = await docker('docker', ['top', container, '-eo', 'pid,rss'], { timeout: 7000 })
    const sizes = stdout.trim().split('\n').slice(1).map(row => Number(row.trim().split(/\s+/)[1]))
    assert.ok(sizes.length && sizes.every(Number.isFinite))
    return sizes.reduce((total, size) => total + size, 0) * 1024
  }
  const [[appRss, pgRss], diagnostics, connections, cpu, clock] = await Promise.all([
    Promise.all([rss(app), rss(database)]),
    owner('/owner/diagnostics'),
    docker('docker', ['exec', database, 'sh', '-ceu', `
      export PGPASSWORD="$(cat /run/haku/db-admin/password)"
      exec psql -X -h 127.0.0.1 -U haku_bootstrap -d haku_v1 -At -v ON_ERROR_STOP=1 \\
        -c "SELECT count(*) FROM pg_stat_activity WHERE usename = 'haku_app' AND backend_type = 'client backend'"
    `], { timeout: 7000 }),
    docker('docker', ['stats', '--no-stream', '--format', '{{.CPUPerc}}', app, database], { timeout: 7000 }),
    measureProjectionClock(),
  ])
  projectionClock = clock
  const entry = {
    elapsedSeconds: (performance.now() - start) / 1000, appRss, pgRss,
    appConnections: Number(connections.stdout.trim()), cpu: cpu.stdout.trim().split('\n'),
    socketCount: diagnostics.socketCount, pendingCommands: diagnostics.pendingCommands, smartRotations: diagnostics.smartRotations,
    projectionClock,
  }
  resourceSamples.push(entry)
  await record({ type: 'resources', ...entry })
}

async function exerciseOutage(owner, integrations, failed, unaffected) {
  await providerFixture('offline', 'PUT')
  const began = performance.now()
  try {
    await until('provider loss and disabled affected controls', async () => {
      const bound = (await snapshot(failed)).widgets[0]
      return bound.inputs.device.availability !== 'ready' && !bound.availableActions.length
    }, 15000)
    // An extension's connection has a minute to come back before the integration counts as offline.
    await until('the offline integration', async () => (await owner('/integrations/' + integrations[0])).status === 'offline', 75000)
    let checks = 0
    do {
      const state = await snapshot(unaffected)
      assert.ok(state.widgets.every(widget => widget.inputs.device.availability === 'ready'))
      assert.ok(state.widgets[0].availableActions.some(grant => grant.action === 'setPower'))
      const planned = state.widgets[0]
      const commandId = randomUUID()
      await sample('commandIntake', () => api('/runtime/commands', {
        method: 'POST', cookie: unaffected.cookie, status: 202, body: {
          commandId, revisionId: unaffected.revision, instanceId: planned.instanceId,
          inputKey: 'device', action: 'setPower', args: { isOn: !planned.inputs.device.value.isOn },
        },
      }))
      await sample('commandConfirmed', () => until('an unaffected command confirmation', async () => {
        const { result } = await api('/runtime/commands/' + commandId, { cookie: unaffected.cookie })
        assert.ok(['accepted', 'dispatching', 'confirmed'].includes(result.status), 'The unaffected command must remain usable.')
        return result.status === 'confirmed'
      }))
      checks++
      const delay = Math.min(quick ? 2000 : 30000, outageDuration - (performance.now() - began))
      if (delay > 0) await sleep(delay, undefined, { signal: run.signal })
    } while (performance.now() - began < outageDuration)
    faults.outage = { durationSeconds: (performance.now() - began) / 1000, unaffectedChecks: checks }
  } finally {
    await providerFixture('online', 'PUT')
  }
  const returned = performance.now()
  await until('the recovered provider', async () => (await snapshot(failed)).widgets.every(widget => widget.inputs.device.availability === 'ready'), 75000)
  faults.outage.providerRecoveryMs = performance.now() - returned
}

try {
  await until('the disposable workload provider', async () => {
    try { return await providerFixture('stats') } catch { return null }
  })
  const { owner, displays, integrations, large, publish, restoreParameters } = await seed()
  let active = await Promise.all(displays.map(display => attach(display)))
  const expectedWidgets = displays.reduce((total, display) => total + display.configuration.pages[0].widgets.length, 0)
  assert.equal(expectedWidgets, 100)
  assert.equal(displays.length, 10)
  assert.equal(integrations.length, 5)
  for (let index = 0; index < (quick ? 5 : 30); index++) await sample('publish100', () => publish(large))
  await owner(large.path, { method: 'DELETE', status: 204 })
  baseline = await providerFixture('stats')
  projectionClock = await measureProjectionClock()
  start = performance.now()
  console.log(mode + ' reference workload started at ' + new Date().toISOString())

  async function reconnectBurst() {
    await Promise.all(active.map(connection => connection.close()))
    active = await Promise.all(displays.map(display => attach(display, { measure: true })))
  }

  const slow = await attach(displays[2], { slow: true })
  const running = new Set()
  const saves = new Map()
  const delayUntil = seconds => delay(Math.max(0, start + seconds * 1000 - performance.now()))
  const watch = async operation => {
    try { await operation() } catch (error) { if (!run.signal.aborted) addError(error) }
  }
  const faultsTask = watch(async () => {
    await delayUntil(quick ? 5 : 90)
    await reconnectBurst()
    await delayUntil(quick ? 12 : 180)
    await exerciseOutage(owner, integrations, displays[0], displays[2])
    await reconnectBurst()
  })
  const resourcesTask = watch(async () => {
    for (let elapsed = 0; elapsed < duration; elapsed += quick ? 4000 : 60000) {
      await delay(Math.max(0, start + elapsed - performance.now()))
      await resourceObservation(owner)
    }
  })
  const writes = []
  let tick = 0
  while (tick < scheduledRequests) {
    const expected = start + tick * requestIntervalMs
    if (expected > performance.now()) await delay(expected - performance.now())
    const lagMs = performance.now() - expected
    if (lagMs > 1500) {
      const missed = Math.min(Math.floor(lagMs / requestIntervalMs), scheduledRequests - tick)
      tick += missed
      pacingMissedRequests += missed
      addError(`The benchmark client missed ${missed} scheduled requests after falling ${Math.round(lagMs)} ms behind.`)
      continue
    }
    const slot = tick++ % 10
    const display = displays[Math.floor((tick - 1) / 10) % displays.length]
    const isSave = slot === 0 || slot === 5
    if (running.size >= 64) {
      addError('A scheduled request was skipped because 64 requests were still in flight.')
      continue
    }
    const previousSave = isSave ? saves.get(display) : undefined
    const task = watch(async () => {
      const elapsed = expected - start
      const lanWindow = quick || (elapsed >= 3 * 3600000 && elapsed < 3.5 * 3600000)
      const began = performance.now()
      if (previousSave) {
        await previousSave
        if (run.signal.aborted) return
        samples.saveQueue.push(performance.now() - began)
      }
      offeredRequests++
      if (isSave) {
        const configuration = structuredClone(display.configuration)
        configuration.pages[0].name = 'Draft ' + (display.version + 1)
        const saved = await owner(display.path + '/draft', {
          method: 'PUT', body: { expectedVersion: display.version, configuration },
        })
        display.version = saved.version
        samples.save.push(performance.now() - began)
      } else if (slot % 2 === 0) await sample('read', () => snapshot(display))
      else await sample('read', () => owner(display.path + '/draft'))
      if (lanWindow) samples[isSave ? 'lanSave' : 'lanRead'].push(performance.now() - began)
    })
    if (isSave) saves.set(display, task)
    running.add(task)
    void task.then(() => {
      running.delete(task)
      if (saves.get(display) === task) saves.delete(display)
    })
    if (tick % 600 === 0) {
      const progress = { type: 'progress', tick, errors: countErrors }
      console.log(JSON.stringify(progress))
      writes.push(record(progress))
    }
  }
  await delayUntil(duration / 1000)
  loadDurationSeconds = (performance.now() - start) / 1000
  await Promise.all([...running, faultsTask, resourcesTask, ...writes])
  finalStats = await providerFixture('stats')
  const slowOpen = slow.socket.readyState === WebSocket.OPEN
  await slow.close()
  await Promise.all(active.map(connection => connection.close()))
  status = { slowClientStayedOpen: slowOpen }
  const databaseRestart = performance.now()
  await docker('docker', ['restart', database], { timeout: 25000 })
  await until('database and provider readiness after the restart', async () => {
    try {
      // Docker can assign a new port when restarting a container with a dynamic binding.
      const { stdout } = await docker('docker', ['port', app, '8080/tcp'], { timeout: 3000 })
      const port = /^127\.0\.0\.1:([1-9][0-9]*)$/u.exec(stdout.trim())?.[1]
      if (!port) return false
      const portFile = process.env.HAKU_WORKLOAD_UPSTREAM_FILE
      if ((await readFile(portFile, 'utf8')).trim() !== port) await writeFile(portFile, port + '\n')
      const diagnostics = await owner('/owner/diagnostics')
      return diagnostics.storageReady && diagnostics.integrations.every(integration => integration.status === 'ready')
    } catch { return false }
  }, 120000)
  faults.databaseRestart = { readyAfterMs: performance.now() - databaseRestart }
  const recovery = await Promise.all(displays.map(display => attach(display, { measure: true })))
  await Promise.all(displays.map(async display => {
    const state = await snapshot(display)
    assert.ok(state.widgets.every(widget => widget.inputs.device.availability === 'ready'))
  }))
  await Promise.all(recovery.map(connection => connection.close()))
  await writeFile(process.env.HAKU_WORKLOAD_RESTORE_PARAMETERS, restoreParameters.join('\n') + '\n', { flag: 'wx', mode: 0o600 })
  completed = true
} catch (error) {
  addError(error)
} finally {
  run.abort()
  for (const socket of sockets) socket.terminate()
  function describe(values) {
    const sorted = values.toSorted((left, right) => left - right)
    const percentile = ratio => Number(sorted[Math.ceil(sorted.length * ratio) - 1]?.toFixed(2)) || 0
    return { count: sorted.length, p50: percentile(0.50), p95: percentile(0.95), p99: percentile(0.99) }
  }
  const timingsMs = Object.fromEntries(Object.entries(samples).map(([key, items]) => [key, describe(items)]))
  const peak = Object.fromEntries(['appRss', 'pgRss', 'appConnections', 'pendingCommands', 'smartRotations']
    .map(key => [key, Math.max(0, ...resourceSamples.map(entry => entry[key]))]))
  const durationSeconds = start ? (performance.now() - start) / 1000 : 0
  const observationsSent = finalStats?.reduce((sum, value, index) => sum + value.sent - baseline[index].sent, 0) ?? 0
  const gates = {
    completed, requestRate: offeredRequests === scheduledRequests,
    read: timingsMs.lanRead.count >= (quick ? 1 : 14000) && timingsMs.lanRead.p95 <= 200,
    save: timingsMs.lanSave.count >= (quick ? 1 : 3400) && timingsMs.lanSave.p95 <= 350,
    publication: timingsMs.publish100.count >= (quick ? 5 : 30) && timingsMs.publish100.p95 <= 750,
    projection: timingsMs.projection.count >= observationsSent * 0.93 && timingsMs.projection.p95 <= 500
      && samples.projection.every(value => value >= 0) && observationsSent > 0,
    reconnect: timingsMs.reconnect.count >= 30 && timingsMs.reconnect.p95 <= 5000
      && Number.isFinite(faults.databaseRestart?.readyAfterMs),
    outage: faults.outage?.durationSeconds * 1000 >= outageDuration && faults.outage.unaffectedChecks >= (quick ? 1 : 200)
      && Number.isFinite(faults.outage.providerRecoveryMs),
    resources: resourceSamples.length >= (quick ? 2 : 450)
      && peak.appRss < 512 * 1024 ** 2 && peak.pgRss < 1024 ** 3 && peak.appConnections <= 16,
    noErrors: countErrors === 0,
  }
  const result = {
    mode, host, clientHost, revision: process.env.HAKU_WORKLOAD_REVISION,
    appImageId: process.env.HAKU_WORKLOAD_IMAGE_ID, postgresImageId: process.env.HAKU_WORKLOAD_POSTGRES_ID,
    durationSeconds, loadDurationSeconds, scheduledRequests, offeredRequests, pacingMissedRequests, observationsSent, timingsMs, peak,
    faults: { ...faults, slowClientStayedOpen: status?.slowClientStayedOpen },
    countErrors, errors, gates, passed: Object.values(gates).every(Boolean),
  }
  await record({ type: 'latenciesMs', samples })
  await writeFile(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
  console.log(JSON.stringify(result, null, 2))
  if (!result.passed) process.exitCode = 1
}
