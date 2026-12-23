// `haku dev --server`: sends each save to the author's own Haku as a test build, so real displays follow it (HAK-620,
// doc 01 in P-HAK-11). The Owner lets this computer in once with a code, and still allows any new access in Studio.
import { fork } from 'node:child_process'
import { existsSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { v1ExtensionComputerBuildSchema, v1ExtensionComputerRequestedSchema, v1ExtensionComputerStatusSchema } from '@haku/contracts'
import type { V1ExtensionComputerStatus } from '@haku/contracts'
import { ExtensionProblem, configPath, manifestPath } from '../release-files.ts'
import { ServerRefusal, certificateProblem, connectTo, serverAddress, tokenStore } from './live-client.ts'
import { watchSources } from './watch.ts'

export type Bundle = { file: Uint8Array; digest: string; id: string; title: string; version: string; repository: string; runsCode: boolean; hints: string[] }
export type Bundled = { bundle?: Bundle; problems: string[] }
type Connected = Extract<V1ExtensionComputerStatus, { state: 'connected' }>
type Connection = Connected['connections'][number]

const pollMs = 1000
const longestRetryMs = 10_000

/** Builds in a process of its own, so nothing is left over from the version before. */
function bundle(root: string) {
  return new Promise<Bundled>(resolve => {
    let built: Bundled | undefined
    const child = fork(process.argv[1]!, ['bundle', root], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'], serialization: 'advanced' })
    child.on('message', message => { built = message as Bundled })
    child.on('exit', () => resolve(built ?? { problems: ['The extension could not be loaded.'] }))
  })
}

const names: Partial<Record<NodeJS.Platform, string>> = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' }
const thisComputer = () => ({ name: hostname().replace(/\.local$/i, '').replace(/[\p{Cc}\p{Cs}]/gu, '').slice(0, 120) || 'Computer', os: names[process.platform] ?? process.platform })

/** Why the server didn't take a build, in the author's terms. */
function buildProblem(error: ServerRefusal) {
  switch (error.code) {
    case 'INCOMPATIBLE_EXTENSION': return [error.needsHaku ? `It needs Haku ${error.needsHaku} or newer.` : 'It needs a newer Haku.']
    case 'EXTENSION_UPDATE_BLOCKED': return ['A display uses a widget, size or photo source this build no longer has. Bring it back, or change that display in Studio.']
    case 'EXTENSION_CAPABILITY_CHANGED': return ['It changes a capability that a published version defined. Give the changed one a new name, such as .v2.']
    case 'EXTENSION_SECRET_REDEFINED': return ['It would send a secret you entered somewhere new. Ask for a new setting instead.']
    case 'EXTENSION_SOURCE_CONFLICT': return ['This extension is installed from another repository.']
    case 'EXTENSION_ID_RESERVED': return ['An id that starts with haku. is for extensions that come with Haku.']
    case 'COMPUTER_EXTENSION_CHANGED': return ['The extension has another id or repository now. Start haku dev again to connect it.']
    case 'EXTENSION_VERSION_CHANGED': return ['Another version was installed in the meantime. Save again to send this one.']
  }
  return error.issues.length ? error.issues.map(({ path, message }) => `${path ? path.slice(1) + ': ' : ''}${message}`) : [error.message]
}

/** The lines that weren't there last time: the server keeps the newest 50, so older ones may be gone. */
export function newLines<Line extends { at: string; level: string; message: string }>(before: Line[], now: Line[]) {
  const same = (a: Line, b: Line) => a.at === b.at && a.level === b.level && a.message === b.message
  for (let shared = Math.min(before.length, now.length); shared > 0; shared--) {
    const start = before.length - shared
    if (now.slice(0, shared).every((line, index) => same(line, before[start + index]!))) return now.slice(shared)
  }
  return now
}

const statuses: Record<string, string> = {
  ready: 'working', offline: 'not connected', invalidCredentials: 'the service refused its sign-in or key', incompatible: 'it reports nothing Haku can use', disabled: 'turned off',
}

/** Prints what changed since the last status. */
export function createReporter(out: (line: string) => void) {
  const seen = new Map<string, Connection>()
  return function report({ connections }: Pick<Connected, 'connections'>) {
    for (const connection of connections) {
      const before = seen.get(connection.id)
      const say = (line: string) => out(`  ${connections.length > 1 ? `${connection.name}: ` : ''}${line}`)
      for (const { level, message } of newLines(before?.logs ?? [], connection.logs)) say(`log ${level}: ${message}`)
      const restarted = before?.startedAt !== connection.startedAt
      for (const [reason, count] of Object.entries(connection.refusedRequests)) {
        const more = count - (restarted ? 0 : before?.refusedRequests[reason] ?? 0)
        if (more > 0) say(`✗ request refused: ${reason}${more > 1 ? ` ×${more}` : ''}`)
      }
      if (connection.problem && connection.problem !== before?.problem) say(`✗ the module stopped: ${connection.problem}`)
      else if (connection.status !== before?.status && statuses[connection.status]) say(`${connection.name} is ${connection.status === 'ready' ? '' : 'stopped: '}${statuses[connection.status]}`)
      seen.set(connection.id, connection)
    }
    for (const id of seen.keys()) if (!connections.some(connection => connection.id === id)) seen.delete(id)
  }
}

export async function runLive(root: string, address: string, out: (line: string) => void, stopping: AbortSignal) {
  const server = serverAddress(address)
  if (!configPath(root) && !existsSync(join(root, manifestPath))) throw new ExtensionProblem([`There is no haku.config.ts or ${manifestPath} in ${root}.`])
  const tokens = tokenStore()
  const haku = connectTo(server)
  const time = () => new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const wait = (ms: number) => sleep(ms, undefined, { signal: stopping }).catch(() => undefined)

  // The newest build that worked, and the one the server has.
  let latest: Bundle | undefined
  let sent: { digest: string; waiting: boolean } | undefined
  let edited = true
  let nudge = () => {}
  const unwatch = watchSources(root, () => { edited = true; nudge() }, !configPath(root))
  /** Until the next edit, or for a while. */
  const pause = (ms: number) => Promise.race([wait(ms), new Promise<void>(resolve => { nudge = resolve })])

  let unreachable = false
  let retryMs = pollMs
  const stopped = new Promise<undefined>(resolve => stopping.addEventListener('abort', () => resolve(undefined), { once: true }))
  /** Asks the server again until it answers. A refusal is an answer, and a certificate problem ends everything. */
  async function reach<T>(ask: () => Promise<T>): Promise<T | undefined> {
    while (!stopping.aborted) {
      try {
        const answer = await Promise.race([ask(), stopped])
        if (unreachable && !stopping.aborted) out(`${time()} Connected again.`)
        unreachable = false
        retryMs = pollMs
        return answer
      } catch (error) {
        if (error instanceof ExtensionProblem) throw error
        const wrong = certificateProblem(error, server)
        if (wrong) throw wrong
        // 5xx is a proxy or a server that is starting.
        if (error instanceof ServerRefusal && error.status < 500) throw error
        if (!unreachable) out(`${time()} ✗ ${server} doesn't answer. Trying again until it does.`)
        unreachable = true
        await wait(retryMs)
        retryMs = Math.min(retryMs * 2, longestRetryMs)
      }
    }
    return undefined
  }

  let modeOff = false
  /** Runs `ask` once Developer mode is on, saying so while it isn't. */
  async function whileDeveloping<T>(ask: () => Promise<T>): Promise<T | undefined> {
    while (!stopping.aborted) {
      try {
        const answer = await reach(ask)
        modeOff = false
        return answer
      } catch (error) {
        if (!(error instanceof ServerRefusal) || error.code !== 'DEVELOPER_MODE_OFF') throw error
        if (!modeOff) out(`Developer mode is off. Turn it on in Studio, under Extensions › Sources.`)
        modeOff = true
        await wait(2000)
      }
    }
    return undefined
  }
  const lapsed = (error: unknown) => error instanceof ServerRefusal && error.status === 401

  async function build() {
    edited = false
    const { bundle: next, problems } = await bundle(root)
    if (next) latest = next
    for (const line of problems) out(`${time()} ✗ ${line}`)
    return next
  }

  /** A token the Owner approved: the stored one, or a new one once its code is entered in Studio. */
  async function connect({ id, title, repository }: Bundle) {
    let token = tokens.get(server, id)
    let codes = 0
    while (!stopping.aborted) {
      if (!token) {
        const asked = await whileDeveloping(() => haku.call(v1ExtensionComputerRequestedSchema, 'POST', '', { body: { ...thisComputer(), extension: { id, title, repository } } }))
        if (!asked) return undefined
        token = asked.token
        out(`${codes ? 'That code ended. The new one is' : 'Your code is'} ${asked.code.slice(0, 3)}-${asked.code.slice(3)}`)
        if (!codes++) out('  Enter it in Studio, under Extensions › Sources › Connect computer.')
      }
      try {
        const status = await whileDeveloping(() => haku.call(v1ExtensionComputerStatusSchema, 'GET', '/current', { token }))
        if (!status) return undefined
        if (status.state === 'connected') {
          tokens.set(server, id, token)
          return token
        }
      } catch (error) {
        if (!lapsed(error)) throw error
        // The code ran out, or this computer was removed or not used for long.
        if (tokens.get(server, id)) tokens.set(server, id, undefined)
        token = undefined
        continue
      }
      await wait(pollMs)
    }
    return undefined
  }

  async function send(token: string, build: Bundle) {
    const started = Date.now()
    sent = { digest: build.digest, waiting: false }
    try {
      const answer = await whileDeveloping(() => haku.call(v1ExtensionComputerBuildSchema, 'POST', '/current/builds', { token, file: build.file }))
      if (!answer) return
      if (answer.state === 'installed') {
        out(`${time()} ✓ Installed${answer.displays ? ` on ${answer.displays} display${answer.displays === 1 ? '' : 's'}` : ''} in ${Date.now() - started} ms`)
        return
      }
      sent.waiting = true
      out(`${time()} ! ${answer.first ? 'The first build waits for you.' : 'This build waits for new access.'} Allow it in Studio${answer.access.length ? ':' : '.'}`)
      for (const line of answer.access) out(`    ${line}`)
    } catch (error) {
      if (!(error instanceof ServerRefusal) || lapsed(error)) throw error
      out(`${time()} ✗ Haku didn't take this build.`)
      for (const line of buildProblem(error)) out(`    ${line}`)
    }
  }

  let token: string | undefined
  try {
    while (!latest && !stopping.aborted) {
      if (!edited) await pause(3_600_000)
      else await build()
    }
    const first = latest
    if (!first || stopping.aborted) return
    for (const hint of first.hints) out(`! ${hint}`)
    token = await connect(first)
    if (!token) return
    out(`${first.title} is live on ${server}. Save to update it, Ctrl+C to stop.`)

    const report = createReporter(out)
    let connectionHint = first.runsCode
    let ran = false
    while (!stopping.aborted) {
      if (edited) await build()
      if (edited) continue
      if (latest && latest.digest !== sent?.digest) await send(token, latest)
      const status = await whileDeveloping(() => haku.call(v1ExtensionComputerStatusSchema, 'GET', '/current', { token }))
      if (!status || status.state !== 'connected') break
      if (sent?.waiting && !status.waiting) {
        sent.waiting = false
        if (status.running === sent.digest) out(`${time()} ✓ Installed`)
        // Haku restarted, or Developer mode was off for a while: it keeps a waiting build only in memory.
        else sent = undefined
      }
      if (ran && !status.running) out(`${time()} The test build was replaced or removed in Studio. The next save sends a new one.`)
      ran = Boolean(status.running)
      if (connectionHint && status.running) {
        if (!status.connections.length) out('  It has no connection yet. Set one up on its page in Studio.')
        connectionHint = false
      }
      report(status)
      await pause(pollMs)
    }
  } catch (error) {
    if (!(error instanceof ServerRefusal)) throw error
    if (error.status === 404) throw new ExtensionProblem([`${server} is not a Haku that takes builds from haku dev. Update it first.`])
    if (error.status === 429) throw new ExtensionProblem(['Too many computers are asking for a code. Try again in a minute.'])
    if (!lapsed(error)) throw new ExtensionProblem([`Haku refused the request: ${error.message}`])
    tokens.set(server, latest!.id, undefined)
    throw new ExtensionProblem(['This computer was removed in Studio. Start haku dev again for a new code.'])
  } finally {
    unwatch()
    if (token && !unreachable) await haku.tell('POST', '/current/stop', { token }).catch(() => undefined)
    haku.close()
  }
  if (sent) out('Stopped. The last build stays on your displays.')
}
