// Answers to requests over a module's WebSocket (HAK-559): matched by id, and a long list in one cut into pages of the
// fields the module asked for. A large answer is read in a thread of its own (answer-worker.ts), so it never holds up
// the server, and only its pages reach the sandbox.
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'

export const answerLimits = {
  /** The most an answer may weigh, for a connection opened with `answerBytes`. */
  answerBytes: 32 * 1024 * 1024,
  pageItems: 250,
  /** The most one page weighs, and an answer without its list. */
  pageBytes: 256 * 1024,
  readMs: 10_000,
}

/** What a request wants from its answer. `list` is a path such as `result.items`. A name on the way may have dots in it. */
export type AnswerWanted = { list?: string; fields?: string[] }
export type Answer = {
  /** The answer as JSON, its list emptied. */
  answer: string
  /** Each page as a JSON list. */
  pages: string[]
  total: number
  /** Items left out because one alone is larger than a page. */
  skipped: number
}
export type AnswerRead = { id: number; read: Answer | { error: string } } | null

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Takes the list at `path` out of the answer, leaving an empty one. */
function takeList(message: Record<string, unknown>, path: string) {
  const names = path.split('.')
  const find = (at: unknown, from: number): unknown[] | undefined => {
    if (!isObject(at)) return undefined
    for (let to = from + 1; to <= names.length; to++) {
      const name = names.slice(from, to).join('.')
      if (!Object.hasOwn(at, name)) continue
      if (to < names.length) {
        const list = find(at[name], to)
        if (list) return list
      } else if (Array.isArray(at[name])) {
        const list = at[name] as unknown[]
        at[name] = []
        return list
      }
    }
    return undefined
  }
  return find(message, 0)
}

function paged(list: unknown[], fields: string[] | undefined) {
  const pages: string[] = []
  let page: string[] = []
  let bytes = 2
  let skipped = 0
  const finish = () => {
    if (page.length) pages.push(`[${page.join(',')}]`)
    page = []
    bytes = 2
  }
  for (const item of list) {
    const kept = fields && isObject(item) ? Object.fromEntries(fields.filter(name => Object.hasOwn(item, name)).map(name => [name, item[name]])) : item
    const text = JSON.stringify(kept)
    const size = Buffer.byteLength(text) + 1
    if (size + 2 > answerLimits.pageBytes) {
      skipped++
      continue
    }
    if (page.length === answerLimits.pageItems || bytes + size > answerLimits.pageBytes) finish()
    page.push(text)
    bytes += size
  }
  finish()
  return { pages, skipped }
}

/** The answer in a message, when it is one: a JSON object with the id of a request still waiting. */
export function readAnswer(text: string, waiting: ReadonlyMap<number, AnswerWanted>): AnswerRead {
  let message: unknown
  try { message = JSON.parse(text) } catch { return null }
  if (!isObject(message) || typeof message.id !== 'number') return null
  const { id } = message
  const wanted = waiting.get(id)
  if (!wanted) return null
  const list = wanted.list === undefined ? undefined : takeList(message, wanted.list)
  const answer = JSON.stringify(message)
  if (Buffer.byteLength(answer) > answerLimits.pageBytes) {
    return { id, read: { error: 'The answer is over 256 KiB: name its list, and Haku hands it over in pages.' } }
  }
  // A service that refuses a request answers without the list, so the module gets to see why.
  if (wanted.list !== undefined && !list) return { id, read: { answer, pages: [], total: 0, skipped: 0 } }
  return { id, read: { answer, total: list?.length ?? 0, ...list ? paged(list, wanted.fields) : { pages: [], skipped: 0 } } }
}

const here = dirname(fileURLToPath(import.meta.url))
// Source here, compiled in the `haku-sdk` package.
const workerPath = `${here}/answer-worker.${import.meta.url.endsWith('.ts') ? 'ts' : 'js'}`
export type AnswerJob = { bytes: Uint8Array; waiting: ReadonlyMap<number, AnswerWanted> }
let queue: Promise<unknown> = Promise.resolve()

/** Reads a large message in a thread, one at a time for the whole server. Null too when it takes too long or too much memory. */
export function readLargeAnswer(job: AnswerJob): Promise<AnswerRead> {
  const read = queue.then(() => new Promise<AnswerRead>(resolve => {
    const worker = new Worker(workerPath, { workerData: job, env: {}, resourceLimits: { maxOldGenerationSizeMb: 512 } })
    const finish = (result: AnswerRead) => {
      clearTimeout(deadline)
      void worker.terminate()
      resolve(result)
    }
    const deadline = setTimeout(() => finish(null), answerLimits.readMs)
    worker.once('message', finish)
    worker.once('error', () => finish(null))
    worker.once('exit', () => finish(null))
  }))
  queue = read
  return read
}
