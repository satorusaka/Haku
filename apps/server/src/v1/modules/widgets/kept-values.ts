import type { PoolClient } from 'pg'

/**
 * What an Owner chose for a setting or input that a test build's widget no longer has (HAK-618). A build made halfway
 * through an edit would otherwise lose it for good. It goes back when a later build, or the published version they
 * return to, has the setting or input again.
 */
export type KeptValue = {
  /** The placed widget's id, with a complication's slot after a slash. */
  item: string
  kind: 'setting' | 'binding'
  key: string
  value: unknown
  /** The input a binding was chosen for. */
  input: InputKind | null
}
type InputKind = { capability: string; multiple: boolean }
type Place = 'published' | 'draft'

export const inputKind = (input: { capability: string; multiple?: unknown } | undefined): InputKind | null =>
  input ? { capability: input.capability, multiple: Boolean(input.multiple) } : null
export const sameInput = (a: InputKind | null, b: InputKind | null) =>
  a !== null && b !== null && a.capability === b.capability && a.multiple === b.multiple

export async function readKeptValues(db: PoolClient, displayId: string, place: Place) {
  return (await db.query<KeptValue>(`
    SELECT item, kind, key, value, input FROM haku_v1.extension_kept_values WHERE display_id = $1 AND place = $2 ORDER BY item, kind, key
  `, [displayId, place])).rows
}

/** Forgets what is back in place, or has been chosen anew, and keeps what was just dropped. */
export async function updateKeptValues(db: PoolClient, extensionId: string, displayId: string, place: Place, settled: KeptValue[], dropped: KeptValue[]) {
  for (const { item, kind, key } of settled) {
    await db.query('DELETE FROM haku_v1.extension_kept_values WHERE display_id = $1 AND place = $2 AND item = $3 AND kind = $4 AND key = $5',
      [displayId, place, item, kind, key])
  }
  for (const { item, kind, key, value, input } of dropped) {
    await db.query(`
      INSERT INTO haku_v1.extension_kept_values (extension_id, display_id, place, item, kind, key, value, input) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (display_id, place, item, kind, key) DO UPDATE SET value = EXCLUDED.value, input = EXCLUDED.input
    `, [extensionId, displayId, place, item, kind, key, JSON.stringify(value), input && JSON.stringify(input)])
  }
}

export async function forgetKeptValues(db: PoolClient, extensionId: string) {
  await db.query('DELETE FROM haku_v1.extension_kept_values WHERE extension_id = $1', [extensionId])
}
