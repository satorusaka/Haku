import { v1RuntimeSnapshotSchema } from '@haku/contracts'
import type { V1RuntimeSnapshot as V1RuntimeSnapshot } from '@haku/contracts'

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


type Identity = { displayId: string; pairingId: string; displayName?: string }
type StoredDisplay = Identity & { snapshot?: V1RuntimeSnapshot }
// A display only keeps widget format 1 pages; anything saved by an older display fails to parse and is ignored.
const access = createCacheAccess('haku-display-v1')

/**
 * What a display restarting offline draws: the last reports, faded as stale, and no actions. An input still waiting
 * for its first report won't get one while offline, so it shows unavailable rather than a skeleton.
 */
function offlineSnapshot(snapshot: V1RuntimeSnapshot): V1RuntimeSnapshot {
  return {
    ...snapshot, navigation: null,
    widgets: snapshot.widgets.map(widget => ({
      instanceId: widget.instanceId, availableActions: [],
      inputs: Object.fromEntries(Object.entries(widget.inputs).map(([key, input]) =>
        [key, input.availability === 'ready' ? { ...input, availability: 'stale' as const }
          : input.availability === 'loading' ? { availability: 'unavailable' as const, value: null, receivedAt: null } : input])),
    })),
  }
}

export async function loadV1Display(displayId: string) {
  const record: StoredDisplay | undefined = await access('readonly', store => store.get('active'))
  if (record?.displayId !== displayId || typeof record.pairingId !== 'string') return
  const snapshot = v1RuntimeSnapshotSchema.safeParse(record.snapshot)
  if (!snapshot.success) return
  return { pairingId: record.pairingId, displayName: record.displayName, snapshot: offlineSnapshot(snapshot.data) }
}

export async function identifyV1Display(identity: Identity) {
  await access('readwrite', store => {
    const request: IDBRequest<StoredDisplay | undefined> = store.get('active')
    request.onsuccess = () => {
      if (request.result?.pairingId !== identity.pairingId || request.result.displayId !== identity.displayId) {
        store.put(identity, 'active')
      } else if (identity.displayName && request.result.displayName !== identity.displayName) {
        store.put({ ...request.result, displayName: identity.displayName }, 'active')
      }
    }
    return request
  })
}

export async function saveV1Display(identity: Identity, snapshot: V1RuntimeSnapshot) {
  await access('readwrite', store => {
    const request: IDBRequest<StoredDisplay | undefined> = store.get('active')
    request.onsuccess = () => {
      if (request.result?.pairingId === identity.pairingId && request.result.displayId === identity.displayId) {
        store.put({ ...identity, snapshot: offlineSnapshot(snapshot) }, 'active')
      }
    }
    return request
  })
}

export async function clearV1Display(pairingId?: string, keepIdentity = false) {
  if (!pairingId) {
    await access('readwrite', store => store.delete('active'))
    return
  }
  await access('readwrite', store => {
    const request: IDBRequest<StoredDisplay | undefined> = store.get('active')
    request.onsuccess = () => {
      if (request.result?.pairingId !== pairingId) return
      if (keepIdentity) store.put({ pairingId, displayId: request.result.displayId } satisfies StoredDisplay, 'active')
      else store.delete('active')
    }
    return request
  })
}

/** The display this browser last showed, for starting offline: the one URL (/display) no longer names it. */
export async function cachedDisplayId() {
  const record: StoredDisplay | undefined = await access('readonly', store => store.get('active'))
  return typeof record?.displayId === 'string' && typeof record.pairingId === 'string' ? record.displayId : undefined
}
