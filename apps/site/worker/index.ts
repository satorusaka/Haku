// The site is static files. This answers only for extensions, so a new release shows without building the site again.
// Every hour it reads both catalogs from GitHub. For an extension that changed since the build, it reads the release
// the catalog names, and checks each file against its digest. Everything else comes from the build.
import { describeExtension, pageOf, type CatalogEntry, type Extension, type Group } from '../src/extension-entry.ts'

export type Env = { ASSETS: { fetch: (request: Request) => Promise<Response> }; VERSION?: { id: string } }
type Context = { waitUntil: (promise: Promise<unknown>) => void }
type Listed = Extension & { digest?: string }
type Kept = { time: number; list: Listed[] }

const hour = 60 * 60 * 1000
const catalogs: [group: Group, file: string][] = [
  ['Official', 'satorusaka/haku-extension-catalog/main/haku-catalog.json'],
  ['Community', 'satorusaka/haku-community-catalog/main/haku-community.json'],
]
/** Only there to try the SDK with. */
const hidden = new Set(['satorusaka/haku-sample-metrics'])
/** Cloudflare lets one request make 50 others. */
const mostReads = 40
const raw = 'https://raw.githubusercontent.com/'

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('')
async function read(path: string, most: number, digest?: string) {
  const response = await fetch(raw + path, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`${path}: ${response.status}`)
  const bytes = await response.arrayBuffer()
  if (bytes.byteLength > most) throw new Error(path + ' is too large')
  if (digest && hex(await crypto.subtle.digest('SHA-256', bytes)) !== digest) throw new Error(path + ' isn’t the file the catalog names')
  return bytes
}
const decode = (bytes: ArrayBuffer) => new TextDecoder().decode(bytes)
const at = (entry: { repository: string; commit?: string }, path: string) => `${entry.repository}/${entry.commit}/${path}`

/** A catalog's releases, without the malformed, hidden and blocked ones. */
export function entriesOf(catalog: any): CatalogEntry[] {
  const listed: any[] = catalog.repositories ?? catalog.extensions
  if (!Array.isArray(listed)) throw new Error('Not a catalog')
  const blocked: any[] = Array.isArray(catalog.blocked) ? catalog.blocked : []
  return listed.filter(
    entry =>
      /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9_.-]*$/.test(entry?.repository) &&
      /^[a-f0-9]{40}$/.test(entry.commit) &&
      /^[a-f0-9]{64}$/.test(entry.manifestDigest) &&
      !hidden.has(entry.repository) &&
      !blocked.some(block => block.repository === entry.repository && (!block.versions || block.versions.includes(entry.version))),
  )
}

const asset = (env: Env, url: URL, path: string) => env.ASSETS.fetch(new Request(new URL(path, url)))
const built = async (env: Env, url: URL) => (await (await asset(env, url, '/catalog/index.json')).json()) as Listed[]

/** Reads both catalogs. One that can't be read keeps what it had before. */
async function readCatalogs(before: Listed[], fromBuild: Listed[]) {
  const known = new Map([...before, ...fromBuild].map(item => [`${item.repository}@${item.commit}`, item]))
  let reads = 0
  const groups = await Promise.all(
    catalogs.map(async ([group, file]) => {
      const last = before.filter(item => item.group === group)
      try {
        const entries = entriesOf(JSON.parse(decode(await read(file, 1024 * 1024))))
        const items = await Promise.all(
          entries.map(async entry => {
            const same = known.get(`${entry.repository}@${entry.commit}`)
            if (same) return { ...same, group, digest: entry.manifestDigest }
            const older = last.find(item => item.repository === entry.repository)
            if (++reads > mostReads) return older
            try {
              const manifest = JSON.parse(decode(await read(at(entry, 'haku-extension.json'), 256 * 1024, entry.manifestDigest)))
              const item = describeExtension(manifest, group, entry)
              return { ...item, logo: item.logo && `/catalog/${item.slug}.png`, digest: entry.manifestDigest }
            } catch (error) {
              console.error(String(error))
              return older
            }
          }),
        )
        return items.filter(item => item !== undefined)
      } catch (error) {
        console.error(String(error))
        return last
      }
    }),
  )
  const list = [...fromBuild.filter(item => item.group === 'Built in'), ...groups.flat()]
  // Two can't share an address: the first, so Haku's own, keeps it.
  return list.filter((item, index) => list.findIndex(other => other.slug === item.slug) === index)
}

let kept: Kept | undefined
/** When a reading began. Requests can't share its promise: Cloudflare stops one that waits for another's. */
let began = 0
const cache = () => (globalThis as any).caches?.default as Cache | undefined
/** Forgets everything, for tests. */
export const forget = () => {
  kept = undefined
  began = 0
}

/** Every extension there is now: at most an hour old, and older only while it is being read again or GitHub is down. */
export async function current(env: Env, url: URL, context: Context): Promise<Listed[]> {
  const key = new URL('/catalog/live?site=' + env.VERSION?.id, url).href
  if (!kept || Date.now() > kept.time + hour) {
    const stored = (await (await cache()?.match(key))?.json().catch(() => undefined)) as Kept | undefined
    if (stored && stored.time > (kept?.time ?? 0)) kept = stored
  }
  if (kept && Date.now() < kept.time + hour) return kept.list
  // One request at a time reads them again. The others keep to the older list, once there is one.
  if (kept && Date.now() < began + 60_000) return kept.list
  began = Date.now()
  const reading = (async () => {
    const fromBuild = await built(env, url),
      list = await readCatalogs(kept?.list ?? fromBuild, fromBuild)
    kept = { time: Date.now(), list }
    await cache()?.put(key, Response.json(kept, { headers: { 'Cache-Control': 'public, max-age=604800' } }))
    return list
  })()
  context.waitUntil(reading.catch(error => console.error(String(error))))
  if (kept) return kept.list
  // Nobody waits long for GitHub: the build's list is there.
  return Promise.race([reading, new Promise<never>((_, late) => setTimeout(late, 3000))]).catch(() => built(env, url))
}

/**
 * The drawings of the icons a release names, from a file with one `name drawing` line for each icon, sorted. Only the
 * lines on the way are decoded: a Worker has little time to work, and the file is over 4 MB.
 */
export function drawingsIn(file: Uint8Array, words: Iterable<string>) {
  const found: Record<string, unknown> = {},
    encoder = new TextEncoder(),
    decoder = new TextDecoder()
  const [space, line] = [32, 10]
  for (const word of words) {
    const name = encoder.encode(word + ' ')
    let low = 0,
      high = file.length
    while (low < high) {
      let start = (low + high) >> 1
      while (start > low && file[start - 1] !== line) start--
      let same = 0
      while (same < name.length && file[start + same] === name[same]) same++
      if (same === name.length) {
        found[word] = JSON.parse(decoder.decode(file.subarray(start + same, file.indexOf(line, start))))
        break
      }
      // The space that ends a name sorts before every letter.
      if ((file[start + same] ?? space) < name[same]!) low = file.indexOf(line, start) + 1
      else high = start
    }
  }
  return found
}

/** A release's widgets, as the build keeps them. */
async function widgetsOf(item: Listed, env: Env, url: URL) {
  const manifest = JSON.parse(decode(await read(at(item, 'haku-extension.json'), 256 * 1024, item.digest)))
  const files: { kind: 'widgets' | 'capabilities'; path: string; sha256: string }[] = (['widgets', 'capabilities'] as const).flatMap(kind =>
    (manifest[kind] ?? []).map((file: any) => ({ ...file, kind })),
  )
  if (files.length > mostReads) throw new Error(item.slug + ' has too many files')
  const parts = await Promise.all(
    files.map(async ({ kind, path, sha256 }) => [kind, JSON.parse(decode(await read(at(item, path), 1024 * 1024, sha256)))] as const),
  )
  const widgets = Object.fromEntries(parts.filter(([kind]) => kind === 'widgets').map(([, widget]) => [widget.key, widget]))
  const capabilities = Object.fromEntries(
    parts.filter(([kind]) => kind === 'capabilities').map(([, file]) => [file.name ?? file.key ?? file.id, file.contract ?? file]),
  )
  const words = new Set(JSON.stringify(widgets).match(/[a-z0-9_]+/g))
  return { widgets, capabilities, icons: drawingsIn(new Uint8Array(await (await asset(env, url, '/catalog/icons.txt')).arrayBuffer()), words) }
}

/** A release never changes, so what is made from it is kept. */
async function keep(request: Request, item: Listed, context: Context, make: () => Promise<Response>) {
  const key = new URL(new URL(request.url).pathname + '?commit=' + item.commit, request.url).href
  const before = await cache()?.match(key)
  if (before) return before
  const response = await make()
  context.waitUntil(cache()?.put(key, response.clone()) ?? Promise.resolve())
  return response
}
const forADay = { 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' }
export async function answer(request: Request, env: Env, context: Context): Promise<Response> {
  const url = new URL(request.url)
  const [, slug, kind] = /^\/(?:extensions|catalog)\/([a-z0-9][a-z0-9.-]*?)(\.json|\.png)?$/.exec(url.pathname) ?? []
  if (url.pathname.startsWith('/extensions/_')) return asset(env, url, '/not-an-extension')
  if (!slug) return env.ASSETS.fetch(request)
  const list = await current(env, url, context)
  if (url.pathname === '/catalog/index.json') {
    const shown = list.map(({ digest: _, ...item }) => item)
    return Response.json(shown, { headers: { 'Cache-Control': 'public, max-age=300' } })
  }
  const item = list.find(item => item.slug === slug)
  if (url.pathname.startsWith('/extensions/')) {
    // Blocked, or taken out of the catalog.
    if (!item) return asset(env, url, '/not-an-extension')
    const page = await env.ASSETS.fetch(request)
    if (page.status !== 404) return page
    const template = await (await asset(env, url, '/extensions/_new')).text()
    return new Response(pageOf(template, item), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } })
  }
  if (!item) return env.ASSETS.fetch(request)
  const before = (await built(env, url)).find(other => other.slug === slug)
  if (before?.commit === item.commit) return env.ASSETS.fetch(request)
  try {
    if (kind === '.json')
      return await keep(request, item, context, async () => Response.json(await widgetsOf(item, env, url), { headers: forADay }))
    return await keep(request, item, context, async () => {
      const { iconFile } = JSON.parse(decode(await read(at(item, 'haku-extension.json'), 256 * 1024, item.digest)))
      return new Response(await read(at(item, iconFile.path), 512 * 1024, iconFile.sha256), { headers: { ...forADay, 'Content-Type': 'image/png' } })
    })
  } catch (error) {
    // The older release from the build, if there is one.
    console.error(String(error))
    return env.ASSETS.fetch(request)
  }
}

export default { fetch: answer }
