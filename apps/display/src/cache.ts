import { publishedDisplaySchema, widgetStateSchema } from '@haku/contracts'
import type { DisplayView } from './revisionSync.ts'

export type SavedDisplay = DisplayView & { pairingId: string }
type StoredDisplay = { displayId: string; pairingId: string; view?: DisplayView }

export function createCacheAccess(databaseName: string) {
  let connection: Promise<IDBDatabase> | undefined
  return async function access<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1)
      request.onupgradeneeded = () => request.result.createObjectStore('display')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const db = await connection
    return new Promise((resolve, reject) => {
      const tx = db.transaction('display', mode)
      const request = action(tx.objectStore('display'))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
    })
  }
}

const access = createCacheAccess('haku-display')

export async function loadDisplay(displayId: string): Promise<SavedDisplay | undefined> {
  const record: StoredDisplay | undefined = await access('readonly', (store) => store.get('active'))
  if (!record?.view || record.displayId !== displayId || typeof record.pairingId !== 'string') return
  const config = publishedDisplaySchema.safeParse(record.view.config)
  if (!config.success || config.data.displayId !== displayId) return
  const widgets = Array.isArray(record.view.widgets) ? record.view.widgets.flatMap((entry) => {
    const result = widgetStateSchema.safeParse(entry)
    return result.success ? [result.data] : []
  }) : []
  return { pairingId: record.pairingId, config: config.data, widgets }
}

export async function identifyDisplay(displayId: string, pairingId: string) {
  await access('readwrite', (store) => {
    const read = store.get('active')
    read.onsuccess = () => {
      if (read.result?.pairingId !== pairingId || read.result?.displayId !== displayId) {
        store.put({ pairingId, displayId } satisfies StoredDisplay, 'active')
      }
    }
    return read
  })
}

export function retainReports(view: DisplayView, previous: DisplayView | undefined): DisplayView {
  if (view.config.revisionId !== previous?.config.revisionId) return view
  const lastReports = new Map(previous.widgets.map(({ instanceId, light }) => [instanceId, light.report]))
  const widgets = view.widgets.map((state) => {
    const report = lastReports.get(state.instanceId)
    if (state.light.report || !report) return state
    return { ...state, light: { availability: 'stale' as const, report }, powerAllowed: false }
  })
  return { ...view, widgets }
}

export async function saveDisplay(pairingId: string, view: DisplayView) {
  const ids = new Set(view.config.config.pages.flatMap((page) => page.widgets.map(({ id }) => id)))
  const widgets = view.widgets.filter(({ instanceId }) => ids.has(instanceId))
  await access('readwrite', (store) => {
    const read = store.get('active')
    read.onsuccess = () => {
      if (read.result?.pairingId === pairingId && read.result?.displayId === view.config.displayId) {
        const record: StoredDisplay = {
          displayId: view.config.displayId, pairingId, view: retainReports({ config: view.config, widgets }, read.result.view),
        }
        store.put(record, 'active')
      }
    }
    return read
  })
}

export async function clearDisplay(pairingId?: string, keepIdentity = false) {
  await access('readwrite', (store) => {
    if (!pairingId) return store.delete('active')
    const read = store.get('active')
    read.onsuccess = () => {
      if (read.result?.pairingId !== pairingId) return
      if (keepIdentity) store.put({ displayId: read.result.displayId, pairingId } satisfies StoredDisplay, 'active')
      else store.delete('active')
    }
    return read
  })
}
