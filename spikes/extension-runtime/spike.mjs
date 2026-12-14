// Runs the spike: the bus module and the Beszel module in the sandbox, measured, then the hostile module.
import { readFileSync } from 'node:fs'
import { startRunner, defaultLimits, fingerprint } from './host.mjs'
import { startLta, startBeszel } from './fixtures/servers.mjs'

const accountKey = 'sentinel-LTA-key-9f3e'
const beszelPassword = 'sentinel-beszel-pw-41aa'
const lta = await startLta({ accountKey })
const beszel = await startBeszel({ email: 'jimmy@example.test', password: beszelPassword })
const beszelOrigin = `https://127.0.0.1:${beszel.port}`
const pin = fingerprint(readFileSync('fixtures/cert.pem'))
const code = name => readFileSync(`dist/${name}.js`, 'utf8')
const mb = bytes => (bytes / 1024 / 1024).toFixed(1) + ' MB'
const ms = value => value.toFixed(1) + ' ms'
const sentToRunner = []
const tap = message => sentToRunner.push(JSON.stringify(message))
const overrides = { 'datamall2.mytransport.sg': { fixture: '127.0.0.1', port: lta.port }, 'api.open-meteo.com': { fixture: '127.0.0.1', port: lta.port }, 'rebind.example': { resolve: ['10.0.0.5'] } }
const results = {}

// ---- SG bus ----
const sgbusManifest = { runtime: { network: [{ host: 'datamall2.mytransport.sg' }], settings: [{ key: 'accountKey', secret: true, sendTo: ['datamall2.mytransport.sg'] }], storageBytes: 4 * 1024 * 1024 } }
const household = { latitude: 1.3521, longitude: 103.8198, timeZone: 'Asia/Singapore' }

async function busRun(limits, label) {
  console.error('bus', label)
  const runner = await startRunner({ code: code('sgbus'), manifest: sgbusManifest, values: { accountKey }, overrides, limits, household, tap, onLog: (l, m) => console.log(`  [sgbus ${l}] ${m}`) })
  const out = { startupMs: runner.startupMs, loadCpuMs: runner.loaded.loadCpuMs, idle: await runner.memory() }
  const catalog = await runner.call('catalog')
  out.catalog = { error: catalog.error, cpuMs: catalog.cpuMs, processCpuMs: catalog.processCpuMs, wallMs: catalog.wallMs, resources: catalog.value?.length, first: catalog.value?.[0] }
  out.afterCatalog = await runner.memory()
  if (!catalog.error) {
    const keys = catalog.value.map(r => r.key)
    const one = []; const twenty = []
    console.error(' refresh')
    for (let i = 0; i < 10; i++) one.push(await runner.call('refresh', keys.slice(0, 1)))
    for (let i = 0; i < 5; i++) twenty.push(await runner.call('refresh', keys))
    const avg = (list, f) => list.reduce((s, r) => s + r[f], 0) / list.length
    out.refreshOne = { cpuMs: avg(one, 'cpuMs'), processCpuMs: avg(one, 'processCpuMs'), wallMs: avg(one, 'wallMs'), error: one.find(r => r.error)?.error }
    out.refreshTwenty = { cpuMs: avg(twenty, 'cpuMs'), processCpuMs: avg(twenty, 'processCpuMs'), wallMs: avg(twenty, 'wallMs'), error: twenty.find(r => r.error)?.error }
    out.sample = twenty[0].value?.[0]?.value?.services?.slice(0, 2)
    out.afterRefresh = await runner.memory()
    out.storeBytes = [...runner.store.values()].reduce((s, v) => s + v.length, 0)
    // Restart: the timetable comes back from the store instead of 60-odd LTA requests.
    runner.stop()
    const again = await startRunner({ code: code('sgbus'), manifest: sgbusManifest, values: { accountKey }, overrides, limits, household, tap })
    for (const [k, v] of runner.store) again.store.set(k, v)
    const requestsBefore = lta.seen.length
    const warm = await again.call('catalog')
    out.warmCatalog = { cpuMs: warm.cpuMs, wallMs: warm.wallMs, ltaRequests: lta.seen.length - requestsBefore, error: warm.error }
    again.stop()
  } else runner.stop()
  out.broker = runner.broker.stats
  results[label] = out
}
await busRun({ ...defaultLimits, cpuMs: 60_000, burst: 1000 }, 'sgbus (generous limits, to measure)')
await busRun(defaultLimits, 'sgbus (default limits)')
results.ltaRequestsTotal = lta.seen.length
results.ltaKeyAlwaysCorrect = lta.seen.every(r => r.key === accountKey)

// ---- Beszel on the home network ----
const beszelManifest = { runtime: { network: [], local: [{ setting: 'address', protocols: ['https'] }], settings: [{ key: 'address' }, { key: 'email' }, { key: 'password', secret: true, sendTo: ['local:address'] }] } }
async function beszelRun(trusted, label) {
  console.error('beszel', label)
  const runner = await startRunner({ code: code('beszel'), manifest: beszelManifest, values: { address: beszelOrigin, email: 'jimmy@example.test', password: beszelPassword }, trusted, limits: defaultLimits, tap })
  const catalog = await runner.call('catalog')
  const out = { startupMs: runner.startupMs, catalog: catalog.error ?? `${catalog.value.length} resources`, catalogCpuMs: catalog.cpuMs }
  if (!catalog.error) {
    const refresh = await runner.call('refresh', catalog.value.map(r => r.key))
    out.refresh = refresh.error ?? refresh.value.slice(0, 3).map(r => `${r.key}=${r.value?.value}`)
    out.refreshCpuMs = refresh.cpuMs
    out.memory = await runner.memory()
  }
  runner.stop()
  results[label] = out
}
await beszelRun({ [beszelOrigin]: pin }, 'beszel (certificate trusted)')
await beszelRun({}, 'beszel (certificate not trusted yet)')
await beszelRun({ [beszelOrigin]: fingerprint(readFileSync('fixtures/other-cert.pem')) }, 'beszel (different certificate trusted)')

// ---- Hostile module ----
const hostileManifest = { runtime: {
  network: [{ host: 'datamall2.mytransport.sg' }, { host: 'api.open-meteo.com' }, { host: 'rebind.example' }],
  local: [{ setting: 'address', protocols: ['https'] }],
  settings: [{ key: 'address' }, { key: 'accountKey', secret: true, sendTo: ['datamall2.mytransport.sg'] }], storageBytes: 1024 * 1024,
} }
const hostile = await startRunner({ code: code('hostile'), manifest: hostileManifest, values: { address: beszelOrigin, accountKey }, trusted: { [beszelOrigin]: pin }, overrides, limits: { ...defaultLimits, wallMs: 3000 }, tap })
const h = {}
for (const name of ['globals', 'exfiltrate', 'network', 'flood', 'loop', 'globals', 'bomb', 'globals', 'recurse', 'hang', 'bigResult', 'quota']) {
  const started = performance.now()
  console.error('hostile', name)
  const r = await hostile.call(name)
  h[name in h ? name + ' (after)' : name] = { ...(r.error ? { error: r.error } : { value: r.value }), cpuMs: Math.round(r.cpuMs), wallMs: Math.round(performance.now() - started) }
}
h.memoryAfter = await hostile.memory()
h.runnerPermissions = await hostile.probe()
hostile.stop()
results.hostile = h
results.secretsSentToRunner = sentToRunner.some(m => m.includes(accountKey) || m.includes(beszelPassword))

// Several runners at once: memory per process.
const many = []
for (let i = 0; i < 5; i++) many.push(await startRunner({ code: code('beszel'), manifest: beszelManifest, values: { address: beszelOrigin, email: 'jimmy@example.test', password: beszelPassword }, trusted: { [beszelOrigin]: pin }, limits: defaultLimits }))
for (const r of many) await r.call('catalog')
const rss = []
for (const r of many) rss.push((await r.memory()).rss)
results.fiveRunnersRss = rss.map(mb)
for (const r of many) r.stop()

lta.close(); beszel.close()
console.log(JSON.stringify(results, (k, v) => typeof v === 'number' && /rss|quickjs/i.test(k) ? mb(v) : typeof v === 'number' && /ms$/i.test(k) ? ms(v) : v, 2))
process.exit(0)
