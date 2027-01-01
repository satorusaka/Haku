// The testing kit: runs an extension's module in the sandbox Haku runs it in, with the same request checks and the same
// CPU, time, size and rate limits. The test supplies the service's answers, the Owner's settings and the time.
import { dirname, resolve } from 'node:path'
import { readAddresses, settingFieldsText, settingForm, settingSearch, settingValueText } from '@haku/contracts'
import type { PhotoImage, PhotoPick, V2CapabilityContract } from '@haku/contracts'
import { standardRegistry } from '@haku/contracts/widgets'
import type { CalendarRangeReport, HistoryReport, HistoryRequest, WidgetReportSettings } from '@haku/contracts/widgets'
import { askAddressCheck, askCalendar, askHistory, askIdentity, askReport, askSignInCode, askSignInToken, checkCatalog, checkReports } from '@haku/extension-host/check'
import type { Checked } from '@haku/extension-host/check'
import { eventsForCall } from '@haku/extension-host/connections'
import type { ConnectionEvent } from '@haku/extension-host/connections'
import type { RaisedEvent } from '@haku/extension-host/events'
import { startRunner } from '@haku/extension-host/host'
import type { Runner } from '@haku/extension-host/host'
import { defaultRunnerLimits, keysPerCall } from '@haku/extension-host/protocol'
import type { RunnerHandler, RunnerLimits } from '@haku/extension-host/protocol'
import { PhotoSourceError, householdDate, readPhotoPage, resolvePhotos } from '@haku/extension-host/photos'
import { createResourceList } from '@haku/extension-host/resources'
import { runtimeDeclarationFromManifest } from '@haku/extension-host/registry'
import { readSettingAnswer } from '@haku/extension-host/setting-answer'
import { checkSettings } from '@haku/extension-host/settings'
import { ownIconsMissing } from '@haku/extension-host/release'
import { ExtensionProblem, buildRelease, configPath } from './release-files.ts'
import type { CapabilityDefinition, ExtensionConfig } from './extension.ts'
import type { RuntimeReport, RuntimeResource, RuntimeSettingAnswer, RuntimeSettingValues } from './runtime-module.ts'

/** A request as the service gets it. Header names are in lower case. */
export type ModuleRequest = { url: URL; method: string; headers: Record<string, string>; body?: string }
export type SettingInput = string | number | boolean | object

export type StartModuleOptions = {
  /** The folder with haku.config.ts. By default the nearest one above the test file. */
  root?: string
  /** An extension to test instead of the folder's haku.config.ts. Its module path is still relative to `root`. */
  extension?: ExtensionConfig
  /** What the Owner entered, secrets included. A list or a location is given as an object. */
  settings?: Record<string, SettingInput>
  /** The household's location. Haku rounds it when the extension declares a coarse one. */
  household?: { latitude: number; longitude: number; timeZone: string } | null
  /** The household's time zone, for an extension that doesn't ask for its location. */
  timeZone?: string
  /** The time the module starts at. It moves only when the test moves it. Now, by default. */
  now?: string | number | Date
  /** Stored entries from an earlier run, to test a restart: pass that module's `store`. */
  store?: Map<string, string>
  /** The access token of a signed-in Owner, for an extension with `runtime.oauth`. */
  signedIn?: string
  /**
   * Answers the module's HTTP requests. Each one already passed Haku's checks, and has the secrets it may carry filled
   * in. Throw to act out a service that can't be reached. Without it, every request fails.
   */
  respond?: (request: ModuleRequest) => Response | Promise<Response>
  /** Where sockets go, for a module that uses `ctx.connections` or `ctx.exchange`: a server the test runs. */
  route?: (hostname: string) => { address: string; port: number } | undefined
  /** Limits to change. Haku's own apply by default, and a test that lifts one no longer proves it. */
  limits?: Partial<RunnerLimits>
}

/** A handler failed, or answered with something Haku would refuse. */
export class ModuleError extends Error {
  /** The reason the module gave with `ctx.keyRejected`, or an empty string without one. Undefined for any other failure. */
  readonly keyRejected: string | undefined
  /** The field the module named with `ctx.fieldError`. */
  readonly field: string | undefined
  constructor(message: string, keyRejected?: string, field?: string) {
    super(message)
    this.keyRejected = keyRejected
    this.field = field
  }
}

export type TestModule = Awaited<ReturnType<typeof startModule>>

const headers = (response: Response) => {
  const found: Record<string, string> = {}
  response.headers.forEach((value, name) => { found[name] = value })
  return found
}

/** What Haku would refuse in one report for a capability, or undefined when it takes it. */
export function reportProblem(definition: CapabilityDefinition, value: unknown) {
  const [checked] = checkReports([{ key: 'report', capability: definition.name, value }], new Map([[definition.name, definition]]))
  return checked!.problem
}

function nearestConfig() {
  let folder = dirname(resolve(process.argv[1] ?? '.'))
  while (!configPath(folder)) {
    if (dirname(folder) === folder) return '.'
    folder = dirname(folder)
  }
  return folder
}

/** Builds the extension's module and starts it. Call `stop()` when the test ends, or use `await using` on Node 24. */
export async function startModule(options: StartModuleOptions = {}) {
  const release = await buildRelease(resolve(options.root ?? nearestConfig()), options.extension)
  const runtime = runtimeDeclarationFromManifest(release.manifest)
  if (!runtime || release.module === undefined) throw new ExtensionProblem(['This extension has no runtime module to test.'])
  const declared = release.manifest.connection?.settings ?? []
  const { values, issues } = checkSettings(release.manifest.connection,
    Object.fromEntries(Object.entries(options.settings ?? {}).map(([key, value]) => [key, settingValueText(declared.find(setting => setting.key === key) ?? {}, value)])),
    undefined, options.now === undefined ? undefined : householdDate(options.timeZone ?? options.household?.timeZone ?? 'UTC', new Date(options.now).getTime()))
  if (issues.length) throw new ExtensionProblem(issues.map(({ path, message }) => `${path.slice(1)}: ${message}`))

  let time = options.now === undefined ? Date.now() : new Date(options.now).getTime()
  if (!Number.isFinite(time)) throw new TypeError('now is not a time.')
  const timeZone = options.timeZone ?? options.household?.timeZone ?? 'UTC'
  const contracts = new Map<string, V2CapabilityContract>([...Object.entries(standardRegistry), ...release.capabilities.map(item => [item.name, item] as const)])
  const requests: ModuleRequest[] = []
  const logs: { level: string; message: string }[] = []
  const calls: { handler: RunnerHandler; cpuMs: number; wallMs: number }[] = []
  const events = new Map<string, RaisedEvent>()
  const arrived: ConnectionEvent[] = []
  const store = options.store ?? new Map<string, string>()
  // A link over https is on the internet, and one over http on the Owner's network.
  const linked = runtime.settings.flatMap(({ key, type }) => type === 'addresses' ? readAddresses(values[key] ?? '[]').map(({ url }) => new URL(url)) : [])
  const onInternet = new Set([...runtime.network.map(({ host }) => host), ...linked.filter(({ protocol }) => protocol === 'https:').map(({ hostname }) => hostname)])
  /** What Haku lists for the connection now, by key. */
  let listed = new Map<string, RuntimeResource>()
  let reloads = 0
  const list = createResourceList({
    capability: name => contracts.has(name) ? undefined : `This extension has no capability ${name}.`,
    others: keys => [...listed.keys()].filter(key => !keys.has(key)).length,
    onChange({ upsert, retire }) {
      for (const resource of upsert) listed.set(resource.key, resource)
      for (const key of retire) listed.delete(key)
    },
  })
  const runner = await startRunner({
    code: release.module, runtime, values, household: options.household ?? null, timeZone, store,
    limits: { ...defaultRunnerLimits, ...options.limits }, now: () => time,
    oauth: { state: options.signedIn === undefined ? null
      : { accessToken: options.signedIn, signedInAt: new Date(time).toISOString(), clientId: 'https://haku.test/',
        ...runtime.oauth?.flow === 'module' ? {} : { refreshToken: 'test', expiresAt: Number.MAX_SAFE_INTEGER } }, save: async () => {} },
    onLog: (level, message) => { logs.push({ level, message }) },
    events: { raise: event => { events.set(event.id, event); return undefined }, resolve: id => { events.delete(id) } },
    // Names resolve to a made-up address that passes the checks: public for a declared host or an https link, local for the rest.
    resolve: async name => [onInternet.has(name) ? '8.8.8.8' : '192.168.1.50'],
    route: options.route,
    onResources: change => {
      if (!change.reload) return list.change(change)
      reloads++
      return undefined
    },
    onConnectionEvent: event => { arrived.push(event) },
    respond: async sent => {
      const request = { ...sent, url: new URL(sent.url), headers: Object.fromEntries(Object.entries(sent.headers).map(([name, value]) => [name.toLowerCase(), value])) }
      requests.push(request)
      if (!options.respond) throw new Error(`${request.url.host}: this test gives no answers (respond).`)
      const response = await options.respond(request)
      return { status: response.status, headers: headers(response), body: Buffer.from(await response.arrayBuffer()) }
    },
  })

  async function call(handler: RunnerHandler, args: unknown[]) {
    const { value, error, keyRejected, field, cpuMs, wallMs } = await runner.call(handler, args)
    calls.push({ handler, cpuMs, wallMs })
    if (error !== undefined) throw new ModuleError(`${handler}: ${error}`, keyRejected, field)
    return value
  }
  // The extension's own icons, which a resource or report may name as `<extension id>:<icon>` (HAK-338).
  const iconsFile = release.manifest.icons && release.files.get(release.manifest.icons.path)
  const ownIcons = iconsFile ? (JSON.parse(iconsFile.toString()) as { icons: Record<string, unknown> }).icons : undefined
  function accept<T>(handler: string, checked: Checked<Record<string, unknown>>[]) {
    // Haku would draw the widget's own icon instead, but the author meant one of theirs, so it is a mistake to say.
    for (const item of checked) {
      const missing = !item.problem && ownIconsMissing(release.manifest, item.value, ownIcons)
      if (missing && missing.length) item.problem = `it names ${missing.join(', ')}, which the extension's icons don't have`
    }
    const refused = checked.filter(({ problem }) => problem)
    if (refused.length) throw new ModuleError(refused.map(({ value, problem }) => `${handler}: Haku would refuse ${String(value.key ?? 'the answer')}: ${problem}`).join('\n'))
    return checked.map(({ value }) => value as T)
  }
  /** Reads what a photo source answered, throwing for anything Haku would leave out. */
  function whole<T extends { problems: string[] }>(handler: string, read: T) {
    if (read.problems.length) throw new ModuleError(read.problems.map(problem => `${handler}: Haku would leave out ${problem}`).join('\n'))
    return read
  }
  async function signInStep<T>(handler: RunnerHandler, ask: (runner: Pick<Runner, 'call'>) => Promise<{ answer?: T; error?: string; cpuMs: number; wallMs: number }>) {
    if (runtime!.oauth?.flow !== 'module') throw new ModuleError(`${handler}: declare oauth.flow 'module' for Haku to call it.`)
    const { answer, error, cpuMs, wallMs } = await ask(runner)
    calls.push({ handler, cpuMs, wallMs })
    if (answer === undefined) throw new ModuleError(`${handler}: ${error}`)
    return answer
  }
  const today = () => householdDate(timeZone, time)
  async function photoPage(handler: 'browse' | 'search', args: Record<string, unknown>) {
    const declared = runtime!.photos
    if (!declared || (handler === 'search' && !declared.search)) throw new ModuleError(`${handler}: declare runtime.photos${declared ? '.search' : ''} for Haku to call it.`)
    const value = await call(handler, [args])
    try { return whole(handler, readPhotoPage(handler, value, declared.picks)).page }
    catch (error) { throw error instanceof PhotoSourceError ? new ModuleError(`${handler}: ${error.message}`) : error }
  }
  async function ask(what: string, key: string, at: { query?: string; form?: string; field?: string }, values?: RuntimeSettingValues): Promise<RuntimeSettingAnswer> {
    const setting = declared.find(entry => entry.key === key)
    const search = setting && settingSearch(setting, { ...at, fields: values && settingFieldsText(settingForm(setting, at.form ?? null) ?? [], values) }, today())
    if (!setting || !search) throw new ModuleError(`${what}: ${key} has no ${values ? 'form' : 'search'}${at.form ? ` ${at.form}` : ''}${at.field ? ` for ${at.field}` : ''}.`)
    if (search.issues.length) throw new ModuleError(`${what}: ${search.issues.map(({ message }) => message).join(' ')}`, undefined, search.issues[0]!.key)
    const value = await call('options', [key, search.request])
    let problems: string[]
    try { ({ problems } = readSettingAnswer(at.field ? {} : setting, at.form ?? null, value)) }
    catch (error) { throw new ModuleError(`${what}: ${(error as Error).message}`) }
    if (problems.length) throw new ModuleError(`${what}: ${problems.join(' ')}`)
    return (Array.isArray(value) ? { options: value } : value) as RuntimeSettingAnswer
  }
  return {
    /** What Haku lists for the connection. Throws `ModuleError` when it would refuse a resource. */
    async catalog() {
      list.begin()
      let value: unknown
      try { value = await call('catalog', []) }
      catch (error) {
        list.abandon()
        throw error
      }
      const resources = accept<RuntimeResource>('catalog', checkCatalog(list.finish(value), contracts))
      listed = new Map(resources.map(resource => [resource.key, resource]))
      return resources
    },
    /** What Haku lists now: the last `catalog()` and what the module changed with `ctx.resources` since. */
    get resources() { return [...listed.values()] },
    /** How often the module asked with `ctx.resources.reload()` for Haku to call `catalog` again. The test calls it. */
    get reloads() { return reloads },
    /** Reads the given resources, or everything listed. Throws when Haku would refuse a report. */
    async refresh(keys = [...listed.keys()]) {
      const reports: RuntimeReport[] = []
      for (let start = 0; start < keys.length; start += keysPerCall) {
        reports.push(...accept<RuntimeReport>('refresh', checkReports(await call('refresh', [keys.slice(start, start + keysPerCall)]), contracts)))
      }
      return reports
    },
    /** Says which resources are in use, for a module with `live: 'used'`, and reads those. */
    async follow(keys: string[]) {
      if (runtime.live !== 'used') throw new ModuleError("follow: declare runtime.live 'used' for Haku to call it.")
      await call('follow', [keys])
      return this.refresh(keys)
    },
    /** Hands the module what arrived on its connections since the last call, and returns what it reports. */
    async deliver() {
      const reports: RuntimeReport[] = []
      while (arrived.length) {
        reports.push(...accept<RuntimeReport>('message', checkReports(await call('message', [arrived.splice(0, eventsForCall(arrived))]), contracts)))
      }
      return reports
    },
    /** Sends an action, as when someone taps a control. */
    async invoke(request: { key: string; capability: string; action: string; args?: Record<string, unknown> }) {
      if (!runtime.actions) throw new ModuleError('invoke: Haku sends no actions unless runtime.actions is true.')
      return await call('invoke', [{ args: {}, ...request }]) as 'accepted' | 'declined'
    },
    /** Searches a `choices` setting or a `choice` with `search` as the Owner types, and answers with the matches. For a search inside a form, name its `field`, and the `form` when there are several. */
    async search(setting: string, query = '', at: { form?: string; field?: string } = {}) { return [...(await ask('search', setting, { query, ...at })).options] },
    /** Fills in the form of a `choices` setting, such as `{ number: 'SQ322', date: '2027-02-12' }`, and answers with `options` and any `message` and `try`. Name the `form` when there are several. */
    async find(setting: string, fields: RuntimeSettingValues, form?: string) { return await ask('find', setting, { form }, fields) },
    /** Asks the module what a link in an `addresses` setting is, as when the Owner pastes it. */
    async check(setting: string, id: string) {
      const answer = await askAddressCheck({ call: async (handler, args) => {
        const result = await runner.call(handler, args)
        calls.push({ handler, cpuMs: result.cpuMs, wallMs: result.wallMs })
        return result
      } }, { key: setting, id })
      if ('problem' in answer) throw new ModuleError(`check: ${answer.problem}`)
      return answer
    },
    /** Asks the module what answers at an `address` setting, as the Test button does. Throws what the Owner would read when it isn't the service. */
    async identify(setting: string) {
      const answer = await askIdentity({ broker: runner.broker, call: async (handler, args) => {
        const result = await runner.call(handler, args, { [setting]: values[setting] ?? '' })
        calls.push({ handler, cpuMs: result.cpuMs, wallMs: result.wallMs })
        return result
      } }, setting, release.manifest.title)
      if ('problem' in answer) throw new ModuleError(`identify: ${answer.problem}`)
      return answer.name
    },
    /** The steps of a sign-in with `oauth.flow: 'module'`. Throws when Haku would refuse an answer. */
    signIn: {
      /** Asks for a code, as when the Owner signs in. */
      start: () => signInStep('signIn.start', askSignInCode),
      /** Asks once whether they approved it, with the `state` that `start` returned. */
      poll: (state: unknown) => signInStep('signIn.poll', runner => askSignInToken(runner, state)),
      /** Signs out. Start the module with `signedIn`. */
      async end() { await call('signIn.end', []) },
    },
    /** The photos the module offers with `runtime.photos`, read as Haku reads them. */
    photos: {
      browse: (path: string | null = null, cursor: string | null = null) => photoPage('browse', { path, cursor, today: today() }),
      search: (query: string, cursor: string | null = null) => photoPage('search', { query, cursor }),
      /** Every photo in a selection, page after page. */
      async resolve(picks: PhotoPick[]) {
        const undeclared = picks.find(({ kind }) => !runtime.photos?.picks.includes(kind))
        if (undeclared) throw new ModuleError(`resolve: declare ${undeclared.kind} in runtime.photos.picks for Haku to ask for it.`)
        let failure: unknown
        try {
          const { problems, ...resolved } = whole('resolve', await resolvePhotos(async cursor => {
            try { return { value: await call('resolve', [{ picks, cursor, today: today() }]) } }
            catch (error) {
              failure = error
              return { error: 'failed' }
            }
          }))
          return resolved
        } catch (error) {
          if (failure) throw failure
          throw error instanceof PhotoSourceError ? new ModuleError(`resolve: ${error.message}`) : error
        }
      },
      /** Fetches an image as Haku does: undefined when it isn't one, is over 25 MB or isn't allowed. */
      fetch: (image: PhotoImage) => runner.broker.photo(image, new AbortController().signal),
    },
    /** Asks for a calendar's events between two dates, the end exclusive. Throws when Haku would refuse the answer. */
    async calendar(key: string, start: string, end: string, maxItems = 80): Promise<CalendarRangeReport> {
      if (!runtime.calendar) throw new ModuleError('calendar: declare runtime.calendar for Haku to call it.')
      const answer = await askCalendar(runner, { key, start, end, maxItems, zone: timeZone }, time)
      calls.push({ handler: 'calendar', cpuMs: answer.cpuMs, wallMs: answer.wallMs })
      if (answer.error !== undefined) throw new ModuleError(`calendar: ${answer.error}`, answer.keyRejected)
      if (!answer.report) throw new ModuleError(`calendar: ${answer.issue!.code}${answer.issue!.path && ` at ${answer.issue!.path}`}: ${answer.issue!.message}`)
      return answer.report
    },
    /**
     * Asks for the report one widget's `settings` call for. Null when the module leaves it to the resource's own report,
     * as one without a `report` handler does; throws when Haku would refuse it.
     */
    async report(key: string, capability: string, settings: WidgetReportSettings = {}): Promise<Record<string, unknown> | null> {
      const answer = await askReport(runner, { key, capability, settings }, contracts.get(capability))
      calls.push({ handler: 'report', cpuMs: answer.cpuMs, wallMs: answer.wallMs })
      if (answer.error !== undefined) throw new ModuleError(`report: ${answer.error}`, answer.keyRejected)
      if (answer.problem !== undefined) throw new ModuleError(`report: Haku would refuse ${key}: ${answer.problem}`)
      return answer.value ?? null
    },
    /** Asks for a resource's history. Null when it has none; throws when Haku would refuse the report. */
    async history(key: string, request: HistoryRequest): Promise<HistoryReport | null> {
      const answer = await askHistory(runner, runtime, key, request, time, timeZone)
      calls.push({ handler: 'history', cpuMs: answer.cpuMs, wallMs: answer.wallMs })
      if (answer.error !== undefined) throw new ModuleError(`history: ${answer.error}`)
      if (answer.report) return answer.report
      if (answer.issue!.code === 'HISTORY_NONE') return null
      throw new ModuleError(`history: ${answer.issue!.code} at ${answer.issue!.path || '/'}: ${answer.issue!.message}`)
    },
    /** Every request that passed Haku's checks, oldest first, with secrets filled in. */
    requests,
    /** What Haku refused to send, by host. */
    get refused() { return { ...runner.broker.stats.refusedBy } },
    logs,
    /** CPU and wall time of each call so far. */
    calls,
    /** Events the module raised and hasn't resolved. */
    events,
    /** What the module keeps between restarts. */
    store,
    /** The time, in milliseconds. */
    get now() { return time },
    /** Moves the time forward. Stored data ages and the request budget refills as they would. */
    advance(ms: number) { time += ms },
    stop() { runner.stop() },
    [Symbol.asyncDispose]: async () => { runner.stop() },
  }
}
