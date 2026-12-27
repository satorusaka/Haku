import { appendFileSync, createReadStream, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import pino from 'pino'
import type { Logger } from 'pino'
import { V1StartupError } from './database.ts'

// Haku's log (HAK-757). Each line goes to Docker and to files in the cache folder, which outlive a restart, for the
// Owner to download from Studio. The one-time setup code is printed with console.info instead, so it is never kept.

const levels = ['debug', 'info', 'warn', 'error']
const keepDays = 7
const defaults = { keepBytes: 20 * 1024 * 1024, fileBytes: 2 * 1024 * 1024, flushMs: 1000 }
/** Without a folder, such as in development, this much is kept in memory. */
const memoryBytes = 1024 * 1024
const dayMs = 24 * 3600_000

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'
export function logLevel(value: string | undefined): LogLevel {
  const level = value?.trim().toLowerCase() || 'info'
  if (!levels.includes(level)) throw new V1StartupError(`HAKU_LOG_LEVEL must be one of ${levels.join(', ')}.`)
  return level as LogLevel
}

/** Only these fields: a database error's `detail`, for one, repeats the row's values. */
function errorFields(error: unknown): object {
  if (!(error instanceof Error)) return { message: String(error).slice(0, 500) }
  const { code } = error as { code?: unknown }
  return {
    type: error.name, message: error.message.slice(0, 1000), ...typeof code === 'string' ? { code } : {}, stack: error.stack?.slice(0, 4000),
    ...error.cause instanceof Error ? { cause: errorFields(error.cause) } : {},
  }
}

/** Takes out what could sign someone in: Haku's own secrets, and sign-ins, tokens and queries in what a service said. */
export function createScrubber(secrets: (string | undefined)[]) {
  // As the line holds them, which is JSON.
  const known = secrets.filter(secret => secret !== undefined && secret.length >= 4).map(secret => JSON.stringify(secret).slice(1, -1))
  return (line: string) => known.reduce((text, secret) => text.replaceAll(secret, '•••'), line)
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@"\\]+@/gi, '$1•••@')
    .replace(/([a-z][a-z0-9+.-]*:\/\/[^\s?#"'<>\\]+)[?#][^\s"'<>\\)]*/gi, '$1?•••')
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, '$1 •••')
    .replace(/\beyJ[\w-]{8,}\.[\w-]+\.[\w-]*/g, '•••')
    .replace(/\b((?:(?:access|refresh|id|auth)[_-]?)?(?:token|secret|password)|(?:api|access)[_-]?key)(\s*[=:]\s*|\\":\s*\\")(?!•)[^\s"'\\,;&}]{4,}/gi, '$1$2•••')
}

export type Logs = {
  log: Logger
  /** Every kept line, oldest first, as JSON. */
  lines(): AsyncIterable<string>
  close(): void
}

export function createLogs({ level = 'info', directory, secrets = [], out = process.stdout, now = Date.now, ...given }: {
  level?: LogLevel; directory?: string; secrets?: (string | undefined)[]; out?: { write(line: string): unknown }; now?: () => number
} & Partial<typeof defaults> = {}): Logs {
  const { keepBytes, fileBytes, flushMs } = { ...defaults, ...given }
  const scrub = createScrubber(secrets)
  let waiting = ''
  let memory: string[] = []
  let memorySize = 0
  let folder = directory
  let file: { name: string; size: number } | undefined

  const names = () => readdirSync(folder!).filter(name => /^\d{4}-\d{2}-\d{2}T[\d-]+Z\.jsonl$/.test(name)).sort()
  const today = () => new Date(now()).toISOString().slice(0, 10)

  function prune() {
    const oldest = new Date(now() - keepDays * dayMs).toISOString().slice(0, 10)
    let total = 0
    for (const name of names().reverse()) {
      total += statSync(join(folder!, name)).size
      if (name !== file?.name && (total > keepBytes - fileBytes || name.slice(0, 10) <= oldest)) rmSync(join(folder!, name), { force: true })
    }
  }

  function flush() {
    if (!waiting || !folder) return
    const text = waiting
    waiting = ''
    try {
      if (!file) {
        mkdirSync(folder, { recursive: true, mode: 0o700 })
        const last = names().at(-1)
        if (last) file = { name: last, size: statSync(join(folder, last)).size }
      }
      if (!file || file.size >= fileBytes || file.name.slice(0, 10) !== today()) {
        file = { name: `${new Date(now()).toISOString().replace(/[:.]/g, '-')}.jsonl`, size: 0 }
        prune()
      }
      appendFileSync(join(folder, file.name), text, { mode: 0o600 })
      file.size += Buffer.byteLength(text)
    } catch (error) {
      // A full or read-only disk must not stop Haku. From here the log is kept in memory.
      folder = undefined
      for (const line of text.split(/(?<=\n)/)) keep(line)
      log.warn({ err: error }, 'Haku can’t write to its log folder, so downloaded logs start again after a restart')
    }
  }

  function keep(line: string) {
    if (folder) {
      waiting += line
      return
    }
    memory.push(line)
    memorySize += line.length
    while (memorySize > memoryBytes) memorySize -= memory.shift()!.length
  }

  const log = pino({ level, base: undefined, serializers: { err: errorFields } }, {
    write(raw: string) {
      const line = scrub(raw)
      out.write(line)
      keep(line)
    },
  })
  const timer = setInterval(flush, flushMs)
  timer.unref()
  process.on('exit', flush)

  return {
    log,
    async *lines() {
      flush()
      if (folder) for (const name of names()) {
        try { yield* createInterface({ input: createReadStream(join(folder, name)), crlfDelay: Infinity }) }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
      }
      yield* [...memory]
    },
    close() {
      clearInterval(timer)
      flush()
      process.off('exit', flush)
    },
  }
}

const levelName = (level: number) => level >= 50 ? 'ERROR' : level >= 40 ? 'WARN ' : level >= 30 ? 'INFO ' : 'DEBUG'
type Fields = { message?: string; type?: string; code?: string; stack?: string; cause?: Fields }

/** One kept line as a person reads it, or nothing for one cut short by a crash. */
export function readableLine(line: string, integrationNames: ReadonlyMap<string, string>, integrationId?: string) {
  let entry: Record<string, unknown>
  try { entry = JSON.parse(line) as Record<string, unknown> } catch { return undefined }
  const { level, time, msg, err, integrationId: from, ...rest } = entry
  if (integrationId && from !== integrationId) return undefined
  const about = typeof from === 'string' ? `[${integrationNames.get(from) ?? from}] ` : ''
  const fields = Object.entries(rest).filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => ` ${key}=${typeof value === 'string' && !/\s/.test(value) ? value : JSON.stringify(value)}`).join('')
  const problem = (error: Fields | undefined, label = ''): string => error
    ? `\n    ${label}${(error.stack ?? `${error.type ?? 'Error'}: ${error.message}`).replaceAll('\n', '\n    ')}${error.code ? ` (${error.code})` : ''}${problem(error.cause, 'Caused by ')}` : ''
  return `${new Date(Number(time)).toISOString()} ${levelName(Number(level))} ${about}${String(msg ?? '')}${fields}${problem(err as Fields | undefined)}\n`
}
