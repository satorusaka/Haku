// `haku-runtime-dev`: runs an extension's runtime module on an author's machine with the sandbox, request checker and
// limits Haku uses (HAK-214), then prints the catalog, each report and whether it fits its capability, the requests
// refused and the module's log. Each --history asks every listed key for that profile (kind:window:resolution:maxItems)
// and checks the report as Haku would (HAK-211). Each --search runs the module's `options` for a choices setting.
// Nothing is installed and no Haku server is needed.
//
//   node apps/server/src/v1/modules/integrations/runtime/dev-cli.ts <extension folder> [--settings settings.json]
//     [--household 1.30,103.83,Asia/Singapore] [--refreshes 2] [--key <resource key>]...
//     [--history sample:6h:raw:72]... [--search <choices setting>:<query>]...
//
// The folder holds haku-extension.json, the built module and the capability files it names. Settings are a JSON
// object of the values an Owner would type, secrets included; they stay on this machine.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import {
  providerResourceSchema, v1ExtensionManifestSchema, v2CapabilityDefinitionSchema, v2ReportValidator, v2StandardCapabilities,
} from '@haku/contracts'
import type { V2CapabilityContract } from '@haku/contracts'
import { resolveConnectionSettings } from '../connection-context.ts'
import { historyWindowSpan, negotiateHistory, summarizeHistory } from '@haku/contracts/v3'
import type { HistoryRequest } from '@haku/contracts/v3'
import { startRunner } from './host.ts'
import { shapeHistory } from './history.ts'
import { runtimeDeclarationFromManifest } from './registry.ts'
import type { RunnerStore } from './host.ts'

type Out = (line: string) => void

export async function runDev(argv: string[], out: Out = line => console.log(line)) {
  const { values: flags, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: { settings: { type: 'string' }, household: { type: 'string' }, refreshes: { type: 'string', default: '1' }, key: { type: 'string', multiple: true }, history: { type: 'string', multiple: true }, search: { type: 'string', multiple: true } },
  })
  const folder = resolve(positionals[0] ?? '.')
  const manifest = v1ExtensionManifestSchema.parse(JSON.parse(readFileSync(join(folder, 'haku-extension.json'), 'utf8')))
  const runtime = runtimeDeclarationFromManifest(manifest)
  if (!runtime || !manifest.runtime) throw new Error('haku-extension.json has no runtime block.')
  const code = readFileSync(join(folder, manifest.runtime.module.path), 'utf8')
  if (createHash('sha256').update(code).digest('hex') !== manifest.runtime.module.sha256) {
    out(`! ${manifest.runtime.module.path} doesn't match the sha256 in haku-extension.json. Haku would refuse this release; rebuild the manifest.`)
  }
  const contracts = new Map<string, V2CapabilityContract>(Object.entries(v2StandardCapabilities))
  for (const file of manifest.capabilities ?? []) {
    const definition = v2CapabilityDefinitionSchema.parse(JSON.parse(readFileSync(join(folder, file.path), 'utf8')))
    contracts.set(definition.name, definition)
  }
  const typed = flags.settings ? JSON.parse(readFileSync(resolve(flags.settings), 'utf8')) as Record<string, unknown> : {}
  const settings = resolveConnectionSettings(manifest.connection, Object.fromEntries(Object.entries(typed).map(([key, value]) => [key, typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)])))
  const household = flags.household ? readHousehold(flags.household) : null
  if (runtime.household !== 'none' && !household) out('! The module asks for the household location. Pass --household latitude,longitude,timeZone.')

  const store: RunnerStore = new Map()
  const runner = await startRunner({
    code, runtime, values: settings, household, store, persist: async () => {},
    onLog: (level, message) => out(`  log ${level}: ${message}`),
    events: {
      raise: event => { out(`  event ${event.kind} for ${event.key} (${event.id})`); return undefined },
      resolve: id => { out(`  event resolved (${id})`) },
    },
  })
  let problems = 0
  try {
    out(`${manifest.title} ${manifest.version}`)
    const listed = await runner.call('catalog', [])
    if (listed.error) throw new Error(`catalog failed: ${listed.error}`)
    const resources = Array.isArray(listed.value) ? listed.value : []
    out(`catalog: ${resources.length} resources in ${listed.cpuMs ?? '?'} ms CPU`)
    for (const resource of resources) {
      const parsed = providerResourceSchema.safeParse(resource)
      const name = typeof resource?.key === 'string' ? resource.key : JSON.stringify(resource).slice(0, 60)
      if (!parsed.success) { problems++; out(`  ✗ ${name}: ${parsed.error.issues.map(issue => `${issue.path.join('.')} ${issue.message}`).join('; ')}`); continue }
      const unknown = parsed.data.capabilities.filter(capability => !contracts.has(capability))
      if (unknown.length) { problems++; out(`  ✗ ${name}: no capability file for ${unknown.join(', ')}`); continue }
      out(`  ✓ ${name} · ${parsed.data.label}${parsed.data.partOf ? ` · part of ${parsed.data.partOf}` : ''} · ${parsed.data.capabilities.join(', ')}`)
    }
    const keys = flags.key?.length ? flags.key : resources.map(resource => resource?.key).filter((key): key is string => typeof key === 'string').slice(0, 20)
    const rounds = Math.max(1, Math.min(10, Number(flags.refreshes) || 1))
    for (let round = 1; round <= rounds; round++) {
      const result = await runner.call('refresh', [keys])
      if (result.error) { problems++; out(`refresh ${round}: failed: ${result.error}`); continue }
      const reports = Array.isArray(result.value) ? result.value : []
      out(`refresh ${round}: ${reports.length} reports in ${result.cpuMs ?? '?'} ms CPU`)
      for (const report of reports) {
        const contract = contracts.get(report?.capability)
        if (!contract) { problems++; out(`  ✗ ${report?.key}: unknown capability ${report?.capability}`); continue }
        if (report.value === null) { out(`  · ${report.key} unavailable`); continue }
        const checked = v2ReportValidator(contract).safeParse(report.value)
        if (!checked.success) { problems++; out(`  ✗ ${report.key}: ${checked.error.issues.map(issue => `${issue.path.join('.')} ${issue.message}`).join('; ')}`); continue }
        out(`  ✓ ${report.key} ${JSON.stringify(report.value).slice(0, 160)}`)
      }
    }
    const zone = household?.timeZone ?? 'UTC'
    for (const text of flags.history ?? []) {
      const [kind, window, resolution, maxItems] = text.split(':')
      const request = { kind, window, resolution, maxItems: Number(maxItems) } as HistoryRequest
      const offer = runtime.history.find(entry => entry.kind === request.kind)
      const { profile, issue } = offer ? negotiateHistory(request, offer) : { issue: { code: 'HISTORY_KIND', message: `runtime.history has no ${kind} offer.` } }
      if (!profile) { problems++; out(`history ${text}: ✗ ${issue!.code}: ${issue!.message}`); continue }
      for (const key of keys) {
        const now = Date.now()
        const span = historyWindowSpan(profile.window, now, zone)
        const result = await runner.call('history', [{ key, kind: profile.kind, window: span, windowName: profile.window, resolution: profile.resolution, maxItems: profile.maxItems, zone }])
        if (result.error) { problems++; out(`history ${text} ${key}: failed: ${result.error}`); continue }
        const outcome = shapeHistory(result.value, { key, profile, window: span, zone, now, refreshSeconds: runtime.refreshSeconds })
        if (outcome.issue?.code === 'HISTORY_NONE') { out(`history ${text} ${key}: none`); continue }
        if (!outcome.report) { problems++; out(`history ${text} ${key}: ✗ ${outcome.issue.code} at ${outcome.issue.path || '/'}: ${outcome.issue.message}`); continue }
        const summary = summarizeHistory(outcome.report, now)
        const items = (outcome.report as Record<string, unknown> & { gaps: unknown[] })
        const count = 'samples' in items ? (items.samples as unknown[]).length : 'buckets' in items ? (items.buckets as unknown[]).length : (items.intervals as unknown[]).length
        out(`history ${text} ${key}: ✓ ${count} items, ${outcome.report.gaps.length} gaps${summary.complete ? '' : ', incomplete'} in ${result.cpuMs ?? '?'} ms CPU`)
      }
    }
    for (const text of flags.search ?? []) {
      const split = text.indexOf(':')
      const key = split < 0 ? text : text.slice(0, split)
      const query = split < 0 ? '' : text.slice(split + 1)
      const setting = manifest.connection?.settings?.find(entry => entry.key === key)
      if (setting?.type !== 'choices') { problems++; out(`search ${key}: ✗ not a choices setting`); continue }
      const result = await runner.call('options', [key, { query }])
      if (result.error) { problems++; out(`search ${text}: failed: ${result.error}`); continue }
      const options = Array.isArray(result.value) ? result.value : []
      out(`search ${text}: ${options.length} options in ${result.cpuMs ?? '?'} ms CPU${options.length > 50 ? ' (Haku keeps 50)' : ''}`)
      for (const option of options.slice(0, 10)) out(`  ${option?.group ? `[${option.group}] ` : ''}${option?.value} · ${option?.label}${option?.detail ? ` · ${option.detail}` : ''}${option?.meta ? ` · ${option.meta}` : ''}`)
    }
    const stats = runner.broker.stats
    out(`requests: ${stats.requests}, refused: ${stats.refused}${Object.keys(stats.refusedBy).length ? ` (${Object.entries(stats.refusedBy).map(([host, count]) => `${host} ×${count}`).join(', ')})` : ''}, ${stats.bytesIn} bytes in`)
    out(`store: ${store.size} entries`)
  } finally { runner.stop() }
  return problems
}

function readHousehold(text: string) {
  const [latitude, longitude, timeZone] = text.split(',')
  const place = { latitude: Number(latitude), longitude: Number(longitude), timeZone: timeZone ?? 'UTC' }
  if (!Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) throw new Error('--household is latitude,longitude,timeZone')
  return place
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runDev(process.argv.slice(2)).then(problems => { process.exitCode = problems ? 1 : 0 }, error => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 2
  })
}
