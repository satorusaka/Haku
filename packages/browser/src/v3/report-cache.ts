// The display's last-known v3 reports (doc 30, HAK-283). Each binding's last report and when it was received survive a
// reload or reboot, so a display that starts without the server draws its last data, faded as stale (doc 27), rather
// than a loading skeleton. A skeleton shows only for a binding with nothing cached.

/** What the cache keeps per binding. `capability` guards against a binding id reused for a different kind of device. */
export type CachedReport = { capability: string; report: Record<string, unknown>; asOf: string }

type CacheableResource = {
  id: string
  capability: string
  report: Record<string, unknown> | null
  availability: string
  asOf?: string
}

/** The entries to save from live resources: only reports the host has confirmed as ready, stamped when received. */
export function cacheEntries(resources: Record<string, CacheableResource>, now: number): Record<string, CachedReport> {
  const entries: Record<string, CachedReport> = {}
  for (const resource of Object.values(resources)) {
    if (resource.availability !== 'ready' || !resource.report) continue
    entries[resource.id] = { capability: resource.capability, report: resource.report, asOf: resource.asOf ?? new Date(now).toISOString() }
  }
  return entries
}

/**
 * Fill a binding that has no report yet from the cache, as stale with its cached `asOf`. A binding with a report keeps
 * it; one with nothing cached (or cached for another capability) stays as it is, so it loads with a skeleton.
 */
export function withCachedReports<T extends CacheableResource>(resources: Record<string, T>, cached: Record<string, CachedReport>): Record<string, T> {
  return Object.fromEntries(Object.entries(resources).map(([alias, resource]) => {
    const entry = Object.hasOwn(cached, resource.id) ? cached[resource.id] : undefined
    if (resource.report || !entry || entry.capability !== resource.capability) return [alias, resource]
    return [alias, { ...resource, report: entry.report, asOf: entry.asOf, availability: resource.availability === 'unavailable' ? 'unavailable' : 'stale' }]
  }))
}

/** Everything as last confirmed, faded as stale: for drawing before (or without) the server. */
export function offlineResources<T extends CacheableResource>(resources: Record<string, T>, cached: Record<string, CachedReport>): Record<string, T> {
  const stripped = Object.fromEntries(Object.entries(resources).map(([alias, resource]) =>
    [alias, { ...resource, report: null, availability: 'loading', actions: [] }])) as Record<string, T>
  return withCachedReports(stripped, cached)
}

/** An IndexedDB store of the last report per binding, plus one keyed record for whatever the host needs to restart. */
export function reportCache(databaseName = 'haku-display-v3') {
  let connection: Promise<IDBDatabase> | undefined
  async function access<T>(store: 'reports' | 'state', mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
    connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('reports')
        request.result.createObjectStore('state')
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const db = await connection
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode)
      const request = action(tx.objectStore(store))
      tx.oncomplete = () => resolve(request ? request.result : undefined)
      tx.onabort = () => reject(tx.error)
    })
  }
  return {
    /** The cached reports for these bindings (missing ones are left out). */
    async load(ids: string[]): Promise<Record<string, CachedReport>> {
      const found: Record<string, CachedReport> = {}
      await access('reports', 'readonly', store => {
        for (const id of new Set(ids)) {
          const request: IDBRequest<CachedReport | undefined> = store.get(id)
          request.onsuccess = () => { if (isCached(request.result)) found[id] = request.result }
        }
      })
      return found
    },
    /** Keep the ready reports among these resources. A storage failure never stops a live render. */
    async save(resources: Record<string, CacheableResource>, now = Date.now()) {
      const entries = cacheEntries(resources, now)
      if (!Object.keys(entries).length) return
      await access('reports', 'readwrite', store => {
        for (const [id, entry] of Object.entries(entries)) store.put(entry, id)
      }).catch(() => undefined)
    },
    get: <T>(key: string) => access<T>('state', 'readonly', store => store.get(key)).catch(() => undefined),
    set: (key: string, value: unknown) => access('state', 'readwrite', store => { store.put(value, key) }).catch(() => undefined),
    /** Forget everything, for a revoked or reset display. */
    clear: () => Promise.all([access('reports', 'readwrite', store => { store.clear() }), access('state', 'readwrite', store => { store.clear() })]),
  }
}
export type ReportCache = ReturnType<typeof reportCache>

function isCached(value: unknown): value is CachedReport {
  const entry = value as CachedReport | undefined
  return !!entry && typeof entry.capability === 'string' && typeof entry.asOf === 'string' && !!entry.report && typeof entry.report === 'object'
}
