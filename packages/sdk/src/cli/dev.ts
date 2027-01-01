// `haku dev`: runs an extension's module on the author's machine against its real service, with the sandbox, request
// checker and limits Haku uses (HAK-214). It prints the catalog, each report and whether Haku would accept it, the
// requests refused and the module's log. --history asks every listed key for a profile
// (kind:window:resolution:maxItems), --search runs the module's `options` for a choices setting, and
// --calendar asks every listed key for its events between two dates, --report asks for the report a widget's settings call
// for (capability:{…}), --check names every saved link, and
// --photos browses a photo source and resolves its first collection. Nothing is installed and no Haku server is needed. The settings file is a JSON object of the values an Owner would type, secrets
// included; they stay on this machine.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { settingFieldsText, settingForm, settingSearch, settingValueText, shownAddresses } from '@haku/contracts'
import type { V2CapabilityContract } from '@haku/contracts'
import { calendarCaps, isCivilDate, standardRegistry, summarizeHistory } from '@haku/contracts/widgets'
import type { HistoryRequest, WidgetReportSettings } from '@haku/contracts/widgets'
import { askAddressCheck, askCalendar, askHistory, askIdentity, askReport, checkCatalog, checkReports } from '@haku/extension-host/check'
import { startRunner } from '@haku/extension-host/host'
import type { Runner, RunnerStore } from '@haku/extension-host/host'
import { keysPerCall } from '@haku/extension-host/protocol'
import { householdDate, readPhotoPage, resolvePhotos } from '@haku/extension-host/photos'
import { createResourceList } from '@haku/extension-host/resources'
import { runtimeDeclarationFromManifest } from '@haku/extension-host/registry'
import type { RuntimeDeclaration } from '@haku/extension-host/registry'
import { readSettingAnswer } from '@haku/extension-host/setting-answer'
import { checkSettings } from '@haku/extension-host/settings'
import { ExtensionProblem, openRelease } from '../release-files.ts'

type Out = (line: string) => void

export async function runDev(argv: string[], out: Out = line => console.log(line)) {
  const { values: flags, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: { settings: { type: 'string' }, household: { type: 'string' }, refreshes: { type: 'string', default: '1' }, key: { type: 'string', multiple: true }, history: { type: 'string', multiple: true }, search: { type: 'string', multiple: true }, photos: { type: 'string' }, calendar: { type: 'string', multiple: true }, report: { type: 'string', multiple: true }, check: { type: 'boolean' } },
  })
  const folder = resolve(positionals[0] ?? '.')
  const { manifest, module: code, capabilities } = await openRelease(folder)
  const runtime = runtimeDeclarationFromManifest(manifest)
  if (!runtime || code === undefined) throw new ExtensionProblem(['This extension has no runtime module to run.'])
  const contracts = new Map<string, V2CapabilityContract>([...Object.entries(standardRegistry), ...capabilities.map(item => [item.name, item] as const)])
  const typed = flags.settings ? JSON.parse(readFileSync(resolve(flags.settings), 'utf8')) as Record<string, unknown> : {}
  const { values: settings, issues } = checkSettings(manifest.connection,
    Object.fromEntries(Object.entries(typed).map(([key, value]) => [key, settingValueText(manifest.connection?.settings?.find(setting => setting.key === key) ?? {}, value)])))
  if (issues.length) throw new ExtensionProblem(issues.map(({ path, message }) => `${path.slice(1)}: ${message}`))
  const household = flags.household ? readHousehold(flags.household) : null
  if (runtime.household !== 'none' && !household) out('! The module asks for the household location. Pass --household latitude,longitude,timeZone.')

  const store: RunnerStore = new Map()
  const current = new Set<string>()
  const list = createResourceList({
    capability: name => contracts.has(name) ? undefined : `no capability file for ${name}`,
    others: keys => [...current].filter(key => !keys.has(key)).length,
    onChange({ upsert, retire }) {
      for (const { key } of upsert) current.add(key)
      for (const key of retire) current.delete(key)
      if (upsert.length) out(`  resources: added or changed ${upsert.map(({ key }) => key).join(', ')}`)
      if (retire.length) out(`  resources: retired ${retire.join(', ')}`)
    },
  })
  const runner = await startRunner({
    code, runtime, values: settings, household, store, persist: async () => {},
    onResources: change => {
      if (!change.reload) return list.change(change)
      out('  resources: the module asked to list them again')
      return undefined
    },
    onLog: (level, message) => out(`  log ${level}: ${message}`),
    events: {
      raise: event => { out(`  event ${event.kind} for ${event.key} (${event.id})`); return undefined },
      resolve: id => { out(`  event resolved (${id})`) },
    },
  })
  let problems = 0
  try {
    out(`${manifest.title} ${manifest.version}`)
    list.begin()
    const listed = await runner.call('catalog', [])
    if (listed.keyRejected !== undefined) throw new ExtensionProblem([`The service refused the API key: ${listed.error}`])
    if (listed.error) throw new Error(`catalog failed: ${listed.error}`)
    const resources = checkCatalog(list.finish(listed.value), contracts)
    for (const { value } of resources) if (typeof value?.key === 'string') current.add(value.key)
    out(`catalog: ${resources.length} resources in ${listed.cpuMs} ms CPU`)
    for (const { value: resource, problem } of resources) {
      const name = typeof resource?.key === 'string' ? resource.key : JSON.stringify(resource).slice(0, 60)
      if (problem) { problems++; out(`  ✗ ${name}: ${problem}`); continue }
      out(`  ✓ ${name} · ${resource.label}${resource.partOf ? ` · part of ${resource.partOf}` : ''} · ${(resource.capabilities as string[]).join(', ')}`)
    }
    const keys = flags.key?.length ? flags.key : resources.map(({ value }) => value?.key).filter((key): key is string => typeof key === 'string').slice(0, keysPerCall)
    const rounds = Math.max(1, Math.min(10, Number(flags.refreshes) || 1))
    if (runtime.live === 'used') {
      const followed = await runner.call('follow', [keys])
      if (followed.error) problems++
      out(followed.error ? `follow: failed: ${followed.error}` : `follow: ${keys.length} resources in ${followed.cpuMs} ms CPU`)
    }
    for (let round = 1; round <= rounds; round++) {
      const result = await runner.call('refresh', [keys])
      if (result.error) { problems++; out(`refresh ${round}: ${result.keyRejected === undefined ? 'failed' : 'the service refused the API key'}: ${result.error}`); continue }
      const reports = checkReports(result.value, contracts)
      out(`refresh ${round}: ${reports.length} reports in ${result.cpuMs} ms CPU`)
      for (const { value: report, problem } of reports) {
        if (problem) { problems++; out(`  ✗ ${report?.key}: ${problem}`); continue }
        out(report.value === null ? `  · ${report.key} unavailable` : `  ✓ ${report.key} ${JSON.stringify(report.value).slice(0, 160)}`)
      }
    }
    const zone = household?.timeZone ?? 'UTC'
    for (const text of flags.history ?? []) {
      const [kind, window, resolution, maxItems] = text.split(':')
      const request = { kind, window, resolution, maxItems: Number(maxItems) } as HistoryRequest
      for (const key of keys) {
        const now = Date.now()
        const { report, issue, error, cpuMs } = await askHistory(runner, runtime, key, request, now, zone)
        if (error) { problems++; out(`history ${text} ${key}: failed: ${error}`); continue }
        if (issue?.code === 'HISTORY_NONE') { out(`history ${text} ${key}: none`); continue }
        if (!report) { problems++; out(`history ${text} ${key}: ✗ ${issue!.code} at ${issue!.path || '/'}: ${issue!.message}`); continue }
        const count = 'samples' in report ? report.samples.length : 'buckets' in report ? report.buckets.length : report.intervals.length
        out(`history ${text} ${key}: ✓ ${count} items, ${report.gaps.length} gaps${summarizeHistory(report, now).complete ? '' : ', incomplete'} in ${cpuMs} ms CPU`)
      }
    }
    for (const text of flags.report ?? []) {
      const split = text.indexOf(':')
      const capability = split < 0 ? text : text.slice(0, split)
      let given: WidgetReportSettings
      try { given = split < 0 ? {} : JSON.parse(text.slice(split + 1)) as WidgetReportSettings }
      catch { problems++; out(`report ${text}: ✗ give the settings as JSON, such as ${capability}:{"sort":"title"}`); continue }
      const having = resources.filter(({ value }) => keys.includes(String(value?.key)) && (value.capabilities as string[] | undefined)?.includes(capability))
      if (!having.length) { problems++; out(`report ${capability}: ✗ no resource has it`); continue }
      for (const { value: { key } } of having) {
        const { value, error, problem, cpuMs } = await askReport(runner, { key: String(key), capability, settings: given }, contracts.get(capability))
        if (error ?? problem) { problems++; out(`report ${key}: ✗ ${error ?? problem}`); continue }
        out(value ? `report ${key}: ✓ ${JSON.stringify(value).slice(0, 160)} in ${cpuMs} ms CPU` : `report ${key}: the resource's own report serves`)
      }
    }
    for (const text of flags.calendar ?? []) {
      const [start, end] = text.split(':')
      if (!runtime.calendar) { problems++; out('calendar: ✗ the extension has no runtime.calendar'); break }
      if (!start || !end || !isCivilDate(start) || !isCivilDate(end) || start >= end) { problems++; out(`calendar ${text}: ✗ give two dates, such as 2026-12-01:2027-01-01`); continue }
      for (const key of keys) {
        const { report, issue, error, cpuMs } = await askCalendar(runner, { key, start, end, zone, maxItems: calendarCaps.events }, Date.now())
        if (!report) { problems++; out(`calendar ${text} ${key}: ✗ ${error ?? issue!.message}`); continue }
        out(`calendar ${text} ${key}: ✓ ${report.events.length} events${report.truncated ? ', and more' : ''} in ${cpuMs} ms CPU`)
        for (const event of report.events.slice(0, 10)) out(`  ${event.start} · ${event.title}`)
      }
    }
    for (const text of flags.search ?? []) {
      const split = text.indexOf(':')
      const path = split < 0 ? text : text.slice(0, split)
      const typed = split < 0 ? '' : text.slice(split + 1)
      // setting, setting.form, setting.field or setting.form.field: a name is a form where the setting has one of that key.
      const [key = '', ...rest] = path.split('.')
      const setting = manifest.connection?.settings?.find(entry => entry.key === key)
      const form = setting?.forms?.some(({ key }) => key === rest[0]) ? rest.shift() : undefined
      const field = rest.shift()
      const fields = setting && settingForm(setting, form ?? null)
      let values: Record<string, string> | undefined
      if (field === undefined && fields?.length) {
        try { values = settingFieldsText(fields, JSON.parse(typed || '{}')) }
        catch { problems++; out(`search ${path}: ✗ give the form as JSON, such as '${path}:{"${fields[0]!.key}":"…"}'`); continue }
      }
      const search = setting && !rest.length ? settingSearch(setting, { form, field, query: values ? '' : typed, fields: values }, householdDate(household?.timeZone ?? 'UTC', Date.now())) : undefined
      if (!setting || !search) {
        problems++
        out(`search ${path}: ✗ ${setting?.forms && !form ? `name a form, such as ${key}.${setting.forms[0]!.key}` : 'not a setting with a search'}`)
        continue
      }
      if (search.issues.length) { problems++; for (const { message } of search.issues) out(`search ${path}: ✗ ${message}`); continue }
      const result = await runner.call('options', [key, search.request])
      if (result.error) { problems++; out(`search ${text}: failed${result.field === undefined ? '' : ` at ${result.field}`}: ${result.error}`); continue }
      let read: ReturnType<typeof readSettingAnswer>
      try { read = readSettingAnswer(field === undefined ? setting : {}, field === undefined ? form ?? null : null, result.value) }
      catch (error) { problems++; out(`search ${text}: ✗ ${(error as Error).message}`); continue }
      const { options, message, try: tries } = read.answer
      out(`search ${text}: ${options.length} options in ${result.cpuMs} ms CPU`)
      for (const problem of read.problems) { problems++; out(`  ✗ ${problem}`) }
      for (const { group, value, code, note, label, detail, meta, start, end, length, next } of options.slice(0, 10)) {
        const journey = start && end ? [start.text, start.note, '→', end.text, end.note].filter(Boolean).join(' ') : undefined
        out(`  ${group ? `[${group}] ` : ''}${[value, code, note, label, detail, meta, journey, length].filter(Boolean).join(' · ')}${next ? ` · then ${next.label} ${JSON.stringify(next.fields)}` : ''}`)
      }
      if (message) out(`  ${message}`)
      for (const change of tries ?? []) out(`  try ${JSON.stringify(change)}`)
    }
    if (flags.check) {
      for (const { key } of runtime.settings.filter(({ type }) => type === 'address')) {
        if (!settings[key]) continue
        const answer = await askIdentity(runner, key, manifest.title)
        if ('problem' in answer) { problems++; out(`check ${key}: ✗ ${answer.problem}`) }
        else out(answer.name ? `check ${key}: ✓ ${answer.name}` : `check ${key}: the module has no identify handler`)
      }
      for (const { key } of runtime.settings.filter(({ type }) => type === 'addresses')) {
        for (const { id, label, host } of shownAddresses(settings[key] ?? '[]')) {
          const answer = await askAddressCheck(runner, { key, id })
          const name = label === host ? host : `${label} (${host})`
          if ('problem' in answer) { problems++; out(`check ${name}: ✗ ${answer.problem}`) }
          else out(`check ${name}: ✓ ${[answer.label, answer.detail].filter(Boolean).join(' · ')}`)
        }
      }
    }
    if (flags.photos !== undefined) problems += await tryPhotos(runner, runtime, flags.photos, householdDate(household?.timeZone ?? 'UTC', Date.now()), out)
    const stats = runner.broker.stats
    out(`requests: ${stats.requests}, refused: ${stats.refused}${Object.keys(stats.refusedBy).length ? ` (${Object.entries(stats.refusedBy).map(([host, count]) => `${host} ×${count}`).join(', ')})` : ''}, ${stats.bytesIn} bytes in`)
    out(`store: ${store.size} entries`)
  } finally { runner.stop() }
  return problems
}

/** Browses a photo source at a path (the top for an empty one), then resolves the first collection there and fetches one photo. */
async function tryPhotos(runner: Runner, runtime: RuntimeDeclaration, path: string, today: string, out: Out) {
  if (!runtime.photos) { out('photos: ✗ the extension has no runtime.photos'); return 1 }
  try {
    const { value, error, cpuMs } = await runner.call('browse', [{ path: path || null, cursor: null, today }])
    if (error !== undefined) throw new Error(error)
    const { page, problems } = readPhotoPage('browse', value, runtime.photos.picks)
    out(`photos ${path || 'top'}: ${page.collections.length} collections, ${page.photos.length} photos${page.next === null ? '' : ', more to come'} in ${cpuMs} ms CPU`)
    for (const problem of problems) out(`  ✗ ${problem}`)
    for (const item of page.collections.slice(0, 20)) {
      out(`  ${item.group ? `[${item.group}] ` : ''}${item.label}${item.count === undefined ? '' : ` · ${item.count}`} · ${item.kind}${item.id === undefined ? '' : ` ${item.id}`}${item.path === undefined ? '' : ` · path ${item.path}`}`)
    }
    const [first] = page.collections
    if (!first) return problems.length
    const { photos, missing, truncated, problems: wrong } = await resolvePhotos(cursor =>
      runner.call('resolve', [{ picks: [{ kind: first.kind, ...(first.id === undefined ? {} : { id: first.id }) }], cursor, today }]))
    out(`resolve ${first.label}: ${photos.length} photos${truncated ? ' (Haku keeps 5,000)' : ''}${missing.length ? ', but the collection is missing' : ''}`)
    for (const problem of wrong.slice(0, 10)) out(`  ✗ ${problem}`)
    const image = photos[0] && await runner.broker.photo(photos[0].image, AbortSignal.timeout(30_000))
    if (photos[0]) out(image ? `  ✓ ${photos[0].id} · ${Math.ceil(image.length / 1024)} KB` : `  ✗ ${photos[0].id}: Haku could not fetch its image`)
    return problems.length + wrong.length + (photos[0] && !image ? 1 : 0)
  } catch (error) {
    out(`photos: failed: ${error instanceof Error ? error.message : error}`)
    return 1
  }
}

function readHousehold(text: string) {
  const [latitude, longitude, timeZone] = text.split(',')
  const place = { latitude: Number(latitude), longitude: Number(longitude), timeZone: timeZone ?? 'UTC' }
  if (!Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) throw new Error('--household is latitude,longitude,timeZone')
  return place
}
