import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeContext, RuntimePhoto, RuntimePhotoCollection, RuntimePhotoPick, RuntimeResponse } from 'haku-sdk/runtime'
import { library } from './capability.ts'

type Settings = { address: string; sharedAlbums: boolean }
type Context = RuntimeContext<Settings>
type Asset = {
  id: string; type: string; visibility: string; isTrashed: boolean; isOffline: boolean; localDateTime: string; width: number | null; height: number | null
  exifInfo?: { city?: string | null; state?: string | null; country?: string | null }; people?: { name: string | null; isHidden: boolean }[]
}
type Found = { assets: { items: Asset[]; nextPage: string | null } }
type Album = { id: string; albumName: string; albumThumbnailAssetId: string | null; assetCount: number; endDate?: string }

const permissions = ['album.read', 'asset.read', 'asset.view', 'person.read', 'memory.read', 'tag.read']
/** The most collections and photos Haku takes in one page. */
const pageSize = 200
const peopleAtOnce = 100
/** Haku lets a module make 4 requests at once. */
const together = 4
/** All photos is a random few hundred, new each hour: a whole library is far more than a display gets through. */
const randomPages = 3
/** Chosen photos are read one by one. Haku allows 300 requests in a burst and then 10 a second, so later pages wait. */
const chosenAtOnce = 100
const chosenBurst = 200
const chosenPauseMs = 9_000
const readsPerCall = 10
/** What a display may show: no videos, and nothing archived, hidden or locked away. */
const shown = { type: 'IMAGE', visibility: 'timeline' }

const server = (ctx: Context) => ctx.settings.address.includes('://') ? ctx.settings.address : `http://${ctx.settings.address}`
const list = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]!
const turnOn = (ctx: Context, names: string[]) => ctx.keyRejected(`Turn on ${list(names)} for this key.`)

async function send(ctx: Context, path: string, body?: object) {
  return ctx.fetch(new URL(`/api${path}`, server(ctx)), {
    headers: { 'x-api-key': ctx.secret('apiKey'), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  })
}
async function read<T>(ctx: Context, response: RuntimeResponse) {
  if (response.ok) return response.json<T>()
  if (response.status === 401) throw ctx.keyRejected('Immich doesn’t know this key.')
  if (response.status === 403) {
    const permission = /permission: ([\w.]+)/.exec(await response.text())?.[1]
    if (permission) throw turnOn(ctx, [permission])
  }
  throw new Error(`Immich answered ${response.status}.`)
}
const ask = async <T>(ctx: Context, path: string, body?: object) => read<T>(ctx, await send(ctx, path, body))
/** One thing by its id. Immich answers 400 for one that was deleted or is no longer shared. */
async function look<T>(ctx: Context, path: string) {
  const response = await send(ctx, path)
  return response.status === 400 || response.status === 404 ? undefined : read<T>(ctx, response)
}
/** Something the key may not be allowed to see, which photos don't need: undefined then. */
async function allowed<T>(ctx: Context, path: string, body?: object) {
  const response = await send(ctx, path, body)
  return response.status === 403 ? undefined : read<T>(ctx, response)
}
const find = async (ctx: Context, filter: object, page: number, size = pageSize) =>
  (await ask<Found>(ctx, '/search/metadata', { ...filter, ...shown, page, size })).assets

async function checkServer(ctx: Context) {
  const response = await ctx.fetch(new URL('/api/server/version', server(ctx)))
  const location = response.headers.location
  if (response.status >= 300 && response.status < 400 && location) {
    throw new Error(`This address forwards to another. Use ${new URL(location, server(ctx)).origin} instead.`)
  }
  if (response.status >= 500) throw new Error(`Immich answered ${response.status}.`)
  const version = response.ok ? await response.json<{ major?: number; minor?: number; patch?: number }>().catch(() => undefined) : undefined
  if (typeof version?.major !== 'number') throw new Error('There’s no Immich server at this address.')
  // Before 3, searching a shared album leaves out the photos other people added.
  if (version.major < 3) throw new Error(`Haku needs Immich 3 or later. This server has ${version.major}.${version.minor}.${version.patch}.`)
  return `${version.major}.${version.minor}.${version.patch}`
}

const image = (ctx: Context, path: string) => ({ url: `${new URL(server(ctx)).origin}/api${path}`, headers: { 'x-api-key': ctx.secret('apiKey') } })
/** Immich's `preview` is 1440 pixels on its short side. `fullsize` often leads to the original, which needs asset.download. */
const picture = (ctx: Context, id: string, size: 'thumbnail' | 'preview') => image(ctx, `/assets/${id}/thumbnail?size=${size}`)
const showable = (asset: Asset): asset is Asset & { width: number; height: number } =>
  asset.type === 'IMAGE' && asset.visibility === 'timeline' && !asset.isTrashed && !asset.isOffline && Boolean(asset.width && asset.height)

/** The clock where the photo was taken. Immich marks it as UTC, which it isn't. */
const takenAt = ({ localDateTime }: Asset) => localDateTime.replace(/(Z|[+-]\d\d:\d\d)$/, '')
const thumbnails = (ctx: Context, assets: Asset[]) => assets.filter(showable)
  .map(asset => ({ id: asset.id, width: asset.width, height: asset.height, takenAt: takenAt(asset), image: picture(ctx, asset.id, 'thumbnail') }))
function photos(ctx: Context, assets: Asset[], album?: string): RuntimePhoto[] {
  return assets.filter(showable).map(asset => {
    const { id, width, height, exifInfo, people = [] } = asset
    const place = exifInfo?.city || exifInfo?.state || exifInfo?.country
    const names = people.flatMap(({ name, isHidden }) => name && !isHidden ? [name.slice(0, 120)] : []).slice(0, 20)
    return {
      id, width, height, image: picture(ctx, id, 'preview'), takenAt: takenAt(asset),
      ...(place ? { place: place.slice(0, 200) } : {}), ...(album ? { album: album.slice(0, 200) } : {}), ...(names.length ? { people: names } : {}),
    }
  })
}

async function onThisDay(ctx: Context, today: string) {
  const memories = await ask<{ type: string; assets: Asset[] }[]>(ctx, `/memories?for=${today}`)
  return memories.filter(({ type }) => type === 'on_this_day').flatMap(({ assets }) => assets)
}

async function libraryCollections(ctx: Context, today: string): Promise<RuntimePhotoCollection[]> {
  const [favourites, memories, all] = await Promise.all([find(ctx, { isFavorite: true }, 1, 1), onThisDay(ctx, today), find(ctx, {}, 1, 1)])
  const entry = (kind: string, label: string, assets: Asset[]) => {
    const cover = assets.find(showable)
    return { group: 'Library', kind, label, path: kind, ...(cover ? { thumbnail: picture(ctx, cover.id, 'thumbnail') } : {}) }
  }
  return [entry('favourites', 'Favourites', favourites.items), entry('on-this-day', 'On this day', memories), entry('all', 'All photos', all.items)]
}
async function albumCollections(ctx: Context): Promise<RuntimePhotoCollection[]> {
  const albums = await ask<Album[]>(ctx, `/albums${ctx.settings.sharedAlbums ? '' : '?isOwned=true'}`)
  return albums.filter(({ assetCount }) => assetCount > 0).sort((a, b) => (b.endDate ?? '').localeCompare(a.endDate ?? ''))
    .map(({ id, albumName, albumThumbnailAssetId, assetCount }) => ({
      group: 'Albums', kind: 'album', id, label: albumName.trim().slice(0, 120) || 'Untitled album', count: assetCount, path: `album/${id}`,
      ...(albumThumbnailAssetId ? { thumbnail: picture(ctx, albumThumbnailAssetId, 'thumbnail') } : {}),
    }))
}
async function tagCollections(ctx: Context): Promise<RuntimePhotoCollection[]> {
  const tags = await ask<{ id: string; value: string }[]>(ctx, '/tags')
  return tags.sort((a, b) => a.value.localeCompare(b.value)).map(({ id, value }) => ({ group: 'Tags', kind: 'tag', id, label: value.slice(0, 120), path: `tag/${id}` }))
}

/** Everything the Owner can pick, a page at a time. The cursor is the section and how far into it. */
async function top(ctx: Context, cursor: string | null, today: string) {
  const collections = cursor ? [] : await libraryCollections(ctx, today)
  let [section, at] = cursor ? [cursor.split(':')[0]!, Number(cursor.split(':')[1])] : ['albums', 0]
  while (true) {
    const room = pageSize - collections.length
    if (section === 'people') {
      if (room < peopleAtOnce) return { collections, next: `people:${at}` }
      const { people, hasNextPage } = await ask<{ people: { id: string; name: string | null }[]; hasNextPage?: boolean }>(ctx, `/people?withHidden=false&size=${peopleAtOnce}&page=${at}`)
      const named = people.filter(({ name }) => name?.trim())
      collections.push(...named.map(({ id, name }) => ({ group: 'People', kind: 'person', id, label: name!.trim().slice(0, 120), path: `person/${id}`, thumbnail: image(ctx, `/people/${id}/thumbnail`) })))
      // People without a name come last.
      if (hasNextPage && named.length === people.length) at++
      else [section, at] = ['tags', 0]
      continue
    }
    const items = await (section === 'albums' ? albumCollections(ctx) : tagCollections(ctx))
    collections.push(...items.slice(at, at + room))
    if (items.length > at + room) return { collections, next: `${section}:${at + room}` }
    if (section === 'tags') return { collections, next: null }
    ;[section, at] = ['people', 1]
  }
}

/** People with a name, which come before the rest. */
async function namedPeople(ctx: Context) {
  for (let page = 1, total = 0; ; page++) {
    const { people, hasNextPage } = await ask<{ people: { name: string | null }[]; hasNextPage?: boolean }>(ctx, `/people?withHidden=false&size=${peopleAtOnce}&page=${page}`)
    const named = people.filter(({ name }) => name?.trim()).length
    total += named
    if (!hasNextPage || named < people.length) return total
  }
}
/** The first day of the month `back` months before this one, where the household is. */
function monthStart(today: string, back: number) {
  const [year = 0, month = 0] = today.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 10)
}
/** Photos taken in each of the last twelve months, this month last. */
async function takenByMonth(ctx: Context) {
  const today = ctx.time.date(ctx.now())
  const starts = Array.from({ length: 13 }, (_, index) => monthStart(today, 11 - index))
  const months: { start: string; count: number }[] = []
  for (let index = 0; index < 12; index += together) {
    months.push(...await Promise.all(starts.slice(index, Math.min(index + together, 12)).map(async (start, at) => ({
      start, count: (await ask<{ total: number }>(ctx, '/search/statistics', { ...shown, takenAfter: ctx.time.midnight(start), takenBefore: ctx.time.midnight(starts[index + at + 1]!) })).total,
    }))))
  }
  return months
}
const terabyte = 1e12
/** The account's counts, and the disk when the key may see it. */
async function libraryReport(ctx: Context) {
  const nothing = { photos: null, videos: null, albums: null, people: null, month: null, year: null, early: [], late: [] }
  const [assets, storage, user] = await Promise.all([
    allowed<{ images: number; videos: number }>(ctx, '/assets/statistics?visibility=timeline&isTrashed=false'),
    allowed<{ diskAvailableRaw: number; diskUsagePercentage: number }>(ctx, '/server/storage'), allowed<{ name: string | null }>(ctx, '/users/me'),
  ])
  const free = storage?.diskAvailableRaw
  const rest = {
    owner: user?.name?.trim().slice(0, 80) || null,
    free: free === undefined ? null : free >= terabyte ? Math.round(free / 1e11) / 10 : Math.round(free / 1e9),
    freeUnit: free === undefined ? null : free >= terabyte ? 'TB' : 'GB', usedShare: storage?.diskUsagePercentage ?? null,
  }
  if (!assets) return { needs: 'asset.statistics', ...nothing, ...rest }
  const [albums, people] = await Promise.all([albumCollections(ctx), namedPeople(ctx)])
  const months = await takenByMonth(ctx)
  const most = Math.max(1, ...months.map(({ count }) => count)), year = months[11]!.start.slice(0, 4)
  const bars = months.map(({ start, count }) => ({ label: 'JFMAMJJASOND'[Number(start.slice(5, 7)) - 1]!, count, share: count / most }))
  return {
    needs: null, ...rest, photos: assets.images, videos: assets.videos, albums: albums.length, people,
    month: months[11]!.count, year: months.reduce((sum, { start, count }) => start.startsWith(year) ? sum + count : sum, 0),
    early: bars.slice(0, 6), late: bars.slice(6),
  }
}

const filters: Record<string, (id: string) => object> = {
  favourites: () => ({ isFavorite: true }), all: () => ({}), album: id => ({ albumIds: [id] }), person: id => ({ personIds: [id] }), tag: id => ({ tagIds: [id] }),
}
const owners: Record<string, string> = { album: 'albums', person: 'people', tag: 'tags' }

/** One page of a collection, or undefined when the collection is gone. */
async function collectionPage(ctx: Context, { kind, id = '' }: RuntimePhotoPick, page: number, today: string): Promise<{ photos: RuntimePhoto[]; more: boolean } | undefined> {
  if (kind === 'on-this-day') return { photos: photos(ctx, await onThisDay(ctx, today)), more: false }
  if (kind === 'all') {
    const assets = await ask<Asset[]>(ctx, '/search/random', { ...shown, size: pageSize, withExif: true, withPeople: true })
    return { photos: photos(ctx, assets), more: assets.length === pageSize && page < randomPages }
  }
  let album: string | undefined
  if (owners[kind]) {
    const owner = await look<{ albumName?: string }>(ctx, `/${owners[kind]}/${encodeURIComponent(id)}`)
    if (!owner) return undefined
    album = owner.albumName
  }
  const { items, nextPage } = await find(ctx, { ...filters[kind]!(id), withExif: true, withPeople: true }, page)
  return { photos: photos(ctx, items, album), more: nextPage !== null }
}

/** Chosen photos, a hundred at a time. */
async function chosenPage(ctx: Context, picks: RuntimePhotoPick[], start: number) {
  if (start >= chosenBurst) await new Promise(resolve => setTimeout(resolve, chosenPauseMs))
  const some = picks.slice(start, start + chosenAtOnce)
  const assets: (Asset | undefined)[] = []
  for (let index = 0; index < some.length; index += together) {
    assets.push(...await Promise.all(some.slice(index, index + together).map(({ id = '' }) => look<Asset>(ctx, `/assets/${encodeURIComponent(id)}`))))
  }
  return {
    photos: photos(ctx, assets.filter(asset => asset !== undefined)), missing: some.filter((_, index) => !assets[index] || !showable(assets[index])),
    next: start + chosenAtOnce < picks.length ? String(start + chosenAtOnce) : null,
  }
}

export const { identify, catalog, refresh, browse, search, resolve } = defineRuntimeModule<Settings>({
  identify: async ctx => `Immich ${await checkServer(ctx)}`,
  // Checks the address and the key while the Owner is adding them. Photos need every permission here; the library's counts
  // need more, and its widgets say so, so a key made for photos keeps working.
  async catalog(ctx) {
    await checkServer(ctx)
    const { permissions: given } = await ask<{ permissions: string[] }>(ctx, '/api-keys/me')
    const missing = given.includes('all') ? [] : permissions.filter(name => !given.includes(name))
    if (missing.length) throw turnOn(ctx, missing)
    return [{ key: 'library', label: 'Photo library', icon: 'photo_library', capabilities: [library.name] }]
  },
  async refresh(ctx, keys) {
    if (!keys.includes('library')) return []
    return [{ key: 'library', capability: library.name, value: await libraryReport(ctx) }]
  },

  async browse(ctx, { path, cursor, today }) {
    if (path === null) return top(ctx, cursor, today)
    if (path === 'on-this-day') return { photos: thumbnails(ctx, await onThisDay(ctx, today)), next: null }
    const [kind = '', id = ''] = path.split('/')
    const filter = filters[kind]?.(id)
    if (!filter) throw new Error('This collection isn’t one of Immich’s.')
    const { items, nextPage } = await find(ctx, filter, Number(cursor ?? 1))
    return { photos: thumbnails(ctx, items), next: nextPage }
  },

  async search(ctx, { query, cursor }) {
    const response = await send(ctx, '/search/smart', { query, ...shown, page: Number(cursor ?? 1), size: pageSize })
    if (response.status === 400 && /not enabled/.test(await response.text())) throw new Error('Turn on Smart Search in Immich to search photos.')
    const { assets } = await read<Found>(ctx, response)
    return { photos: thumbnails(ctx, assets.items), next: assets.nextPage }
  },

  async resolve(ctx, { picks, cursor, today }) {
    if (picks[0]?.kind === 'photo') return chosenPage(ctx, picks, Number(cursor ?? 0))
    const answer: { photos: RuntimePhoto[]; missing: RuntimePhotoPick[] } = { photos: [], missing: [] }
    let [index = 0, page = 1] = cursor ? cursor.split(':').map(Number) : []
    // Small collections share an answer, so many picks don't take many calls.
    for (let reads = 0; reads < readsPerCall && answer.photos.length < pageSize && index < picks.length; reads++) {
      const found = await collectionPage(ctx, picks[index]!, page, today)
      if (found) answer.photos.push(...found.photos)
      else answer.missing.push(picks[index]!)
      if (found?.more) page++
      else { index++; page = 1 }
    }
    return { ...answer, next: index < picks.length ? `${index}:${page}` : null }
  },
})
