import { randomInt, randomUUID } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import {
  displayRequestCodeAlphabet, displayRequestCodeLength,
  type V1DisplayRequest, type V1DisplayRequestApprove, type V1DisplayRequestCheckIn, type V1ScreenClient, type V1ScreenReport, type V1Configuration,
} from '@haku/contracts'
import { noticeStudio } from '../studio/changes.ts'
import { V1Problem } from '../../problem.ts'
import { digestToken, isOpaqueToken, opaqueToken } from '../identity/sessions.ts'
import { lockSpace } from '../spaces/store.ts'
import { calibrateDraft } from './screen.ts'
import { createDisplay, readDisplay } from './store.ts'

// Device-first pairing (HAK-405, doc 01 in P-HAK-13). A browser at /display asks to be added and shows a short code;
// the Owner approves that code in Studio; the browser that holds the request's secret then claims its pairing. The
// code on the screen grants nothing by itself, like a TV sign-in code.

/** At most this many screens wait at once, whoever asks: creating a request needs no sign-in. */
export const maximumWaitingRequests = 20
/** How often a waiting screen checks in. A request ends a minute after its screen last did. */
export const checkInSeconds = 3
const codeMinutes = 10
const liveSeconds = 60
/** An approval nobody collects lapses, and the screen starts over. */
const claimMinutes = 2

type Row = {
  id: string; code: string; codeExpiresAt: Date; screen: V1ScreenReport; client: V1ScreenClient
  state: 'waiting' | 'approved' | 'denied'; displayId: string | null; createdAt: Date; lastSeenAt: Date
}
const columns = `id, code, code_expires_at AS "codeExpiresAt", screen, client, state, display_id AS "displayId",
  created_at AS "createdAt", last_seen_at AS "lastSeenAt"`
const live = `last_seen_at > statement_timestamp() - interval '${liveSeconds} seconds'
  AND NOT (state = 'approved' AND approved_at <= statement_timestamp() - interval '${claimMinutes} minutes')`

function ended() {
  return new V1Problem(410, 'DISPLAY_REQUEST_ENDED', 'Gone')
}

function notFound() {
  return new V1Problem(404, 'DISPLAY_REQUEST_NOT_FOUND', 'Not Found')
}

export function newCode() {
  let code = ''
  for (let index = 0; index < displayRequestCodeLength; index++) code += displayRequestCodeAlphabet[randomInt(displayRequestCodeAlphabet.length)]
  return code
}

/** The tray's and overview's short reading of a browser: "Chrome 131" on "Android 14", and where it asked from. */
export function describeClient(userAgent: string | undefined, address: string): V1ScreenClient {
  const agent = userAgent ?? ''
  const version = (pattern: RegExp) => agent.match(pattern)?.[1]?.split('.')[0]
  const browser = /Edg\//.test(agent) ? `Edge ${version(/Edg\/([\d.]+)/)}`
    : /Firefox\//.test(agent) ? `Firefox ${version(/Firefox\/([\d.]+)/)}`
      : /SamsungBrowser\//.test(agent) ? `Samsung Internet ${version(/SamsungBrowser\/([\d.]+)/)}`
        : /(?:Chrome|CriOS)\//.test(agent) ? `${/Chromium\//.test(agent) ? 'Chromium' : 'Chrome'} ${version(/(?:Chrome|CriOS)\/([\d.]+)/)}`
          : /Safari\//.test(agent) && /Version\//.test(agent) ? `Safari ${version(/Version\/([\d.]+)/)}`
            : 'Browser'
  const os = /iPad/.test(agent) ? 'iPadOS'
    : /iPhone/.test(agent) ? 'iOS'
      : /Android/.test(agent) ? `Android${agent.match(/Android ([\d]+)/) ? ' ' + agent.match(/Android ([\d]+)/)![1] : ''}`
        : /CrOS/.test(agent) ? 'ChromeOS'
          : /Windows/.test(agent) ? 'Windows'
            // iPadOS asks for desktop pages as a Mac; a touch screen is the only tell, and the server can't see it.
            : /Mac OS X|Macintosh/.test(agent) ? 'macOS'
              : /Linux|X11/.test(agent) ? 'Linux'
                : 'Unknown'
  return { browser: browser.replace(/ undefined$/, ''), os, address: address.slice(0, 64) || 'unknown' }
}

/** Ends requests whose screen went away, and approvals nobody collected. */
async function sweep(db: Pick<PoolClient, 'query'>) {
  await db.query(`DELETE FROM haku_v1.display_requests WHERE NOT (${live})`)
}

async function insertWithFreshCode<T>(attempt: (code: string) => Promise<T>) {
  for (let tries = 0; ; tries++) {
    try { return await attempt(newCode()) } catch (error) {
      // About 887 million codes for at most 20 live requests: a clash is rare, and a new draw settles it.
      if ((error as { code?: string }).code !== '23505' || tries >= 4) throw error
    }
  }
}

export async function createDisplayRequest(db: PoolClient, screen: V1ScreenReport, client: V1ScreenClient) {
  // One at a time, so the cap holds.
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['haku_v1.display_requests'])
  await sweep(db)
  const { rows: [{ waiting }] } = await db.query<{ waiting: number }>('SELECT count(*)::integer AS waiting FROM haku_v1.display_requests')
  if (waiting >= maximumWaitingRequests) throw new V1Problem(429, 'TOO_MANY_DISPLAY_REQUESTS', 'Too Many Requests', 60)
  const id = randomUUID()
  const secret = opaqueToken()
  const row = await insertWithFreshCode(async code => {
    await db.query('SAVEPOINT fresh_code')
    try {
      const { rows: [inserted] } = await db.query<{ code: string; codeExpiresAt: Date }>(`
        INSERT INTO haku_v1.display_requests (id, secret_digest, code, code_expires_at, screen, client)
        VALUES ($1, $2, $3, statement_timestamp() + interval '${codeMinutes} minutes', $4, $5)
        RETURNING code, code_expires_at AS "codeExpiresAt"
      `, [id, digestToken(secret), code, screen, client])
      await db.query('RELEASE SAVEPOINT fresh_code')
      return inserted!
    } catch (error) {
      await db.query('ROLLBACK TO SAVEPOINT fresh_code')
      throw error
    }
  })
  return { id, secret, code: row.code, codeExpiresAt: row.codeExpiresAt.toISOString(), checkInSeconds }
}

async function requestBySecret(db: Pick<PoolClient, 'query'>, secret: string | undefined, lock = false) {
  if (!isOpaqueToken(secret)) throw ended()
  const { rows: [row] } = await db.query<Row>(`
    SELECT ${columns} FROM haku_v1.display_requests WHERE secret_digest = $1 AND ${live} ${lock ? 'FOR UPDATE' : ''}
  `, [digestToken(secret)])
  if (!row) throw ended()
  return row
}

/** The screen's check-in: keeps its request alive, turns its code over when due, and says whether it was approved. */
export async function checkInDisplayRequest(db: PoolClient, secret: string | undefined): Promise<V1DisplayRequestCheckIn> {
  const row = await requestBySecret(db, secret, true)
  if (row.state === 'approved') {
    await db.query('UPDATE haku_v1.display_requests SET last_seen_at = statement_timestamp() WHERE id = $1', [row.id])
    const { rows: [display] } = await db.query<{ name: string }>(
      'SELECT name FROM haku_v1.displays WHERE id = $1 AND NOT archived', [row.displayId],
    )
    if (!display) throw ended()
    return { state: 'approved', displayId: row.displayId!, displayName: display.name }
  }
  if (row.state === 'denied') return { state: 'denied' }
  const rotate = row.codeExpiresAt.getTime() <= Date.now()
  const next = rotate ? await insertWithFreshCode(async code => {
    await db.query('SAVEPOINT fresh_code')
    try {
      const { rows: [updated] } = await db.query<{ code: string; codeExpiresAt: Date }>(`
        UPDATE haku_v1.display_requests SET code = $2, code_expires_at = statement_timestamp() + interval '${codeMinutes} minutes',
          last_seen_at = statement_timestamp()
        WHERE id = $1 RETURNING code, code_expires_at AS "codeExpiresAt"
      `, [row.id, code])
      await db.query('RELEASE SAVEPOINT fresh_code')
      return updated!
    } catch (error) {
      await db.query('ROLLBACK TO SAVEPOINT fresh_code')
      throw error
    }
  }) : (await db.query<{ code: string; codeExpiresAt: Date }>(`
    UPDATE haku_v1.display_requests SET last_seen_at = statement_timestamp() WHERE id = $1
    RETURNING code, code_expires_at AS "codeExpiresAt"
  `, [row.id])).rows[0]!
  // The tray and the add dialog show the code, so they hear when it turns over.
  if (rotate) noticeStudio(db, { topic: 'displayRequests', ids: [row.id], audience: 'owner' })
  return { state: 'waiting', code: next.code, codeExpiresAt: next.codeExpiresAt.toISOString() }
}

/**
 * The approved screen collects its pairing: the display's previous pairing, if any, is revoked and a new one is
 * minted for this browser, exactly as a pairing link did. The request is then gone.
 */
export async function claimDisplayRequest(db: PoolClient, secret: string | undefined) {
  const row = await requestBySecret(db, secret, true)
  if (row.state !== 'approved') throw new V1Problem(409, 'DISPLAY_REQUEST_NOT_APPROVED', 'Conflict')
  const { rows: [location] } = await db.query<{ space_id: string }>(
    'SELECT space_id FROM haku_v1.displays WHERE id = $1 AND NOT archived', [row.displayId],
  )
  if (!location) throw ended()
  await lockSpace(db, location.space_id)
  const { rows: [display] } = await db.query<{ activeRevisionId: string | null; displayName: string }>(
    'SELECT active_revision_id AS "activeRevisionId", name AS "displayName" FROM haku_v1.displays WHERE id = $1 AND NOT archived',
    [row.displayId],
  )
  if (!display) throw ended()
  await db.query('UPDATE haku_v1.display_pairings SET revoked_at = clock_timestamp() WHERE display_id = $1 AND revoked_at IS NULL', [row.displayId])
  const pairingId = randomUUID()
  const token = opaqueToken()
  await db.query(`
    INSERT INTO haku_v1.display_pairings (id, display_id, token_digest, client) VALUES ($1, $2, $3, $4)
  `, [pairingId, row.displayId, digestToken(token), row.client])
  await db.query('DELETE FROM haku_v1.display_requests WHERE id = $1', [row.id])
  return {
    token, requestId: row.id, code: row.code,
    session: { pairingId, displayId: row.displayId!, displayName: display.displayName, activeRevisionId: display.activeRevisionId },
  }
}

function toRequest(row: Row): V1DisplayRequest {
  return {
    id: row.id, code: row.code, screen: row.screen, client: row.client,
    createdAt: row.createdAt.toISOString(), lastSeenAt: row.lastSeenAt.toISOString(),
  }
}

/** Every screen waiting to be added, newest first, with its code so the tray can show it. */
export async function listDisplayRequests(db: Pick<PoolClient, 'query'> | Pool) {
  const { rows } = await db.query<Row>(`
    SELECT ${columns} FROM haku_v1.display_requests WHERE state = 'waiting' AND ${live} ORDER BY created_at DESC, id LIMIT ${maximumWaitingRequests}
  `)
  return rows.map(toRequest)
}

/** Approves the screen showing this code, as a new display (sized from the screen's report) or onto an existing one. */
export async function approveDisplayRequest(db: PoolClient, accountId: string, input: V1DisplayRequestApprove) {
  const { rows: [row] } = await db.query<Row>(`
    SELECT ${columns} FROM haku_v1.display_requests WHERE code = $1 AND state = 'waiting' AND ${live} FOR UPDATE
  `, [input.code])
  if (!row) throw notFound()
  let displayId: string
  let created = false
  if (input.target.kind === 'new') {
    const display = await createDisplay(db, accountId, input.target.spaceId, input.target.name,
      { widthCssPx: row.screen.widthCssPx, heightCssPx: row.screen.heightCssPx })
    displayId = display.id
    created = true
  } else {
    displayId = (await readDisplay(db, accountId, input.target.displayId)).id
  }
  // A display made without a screen takes this screen's size, so the screen needs no calibrating after it's added.
  let calibrated = false
  if (!created) {
    const { rows: [draft] } = await db.query<{ document: V1Configuration }>('SELECT document FROM haku_v1.display_drafts WHERE display_id = $1', [displayId])
    if (draft && !draft.document.profiles.landscape && !draft.document.profiles.portrait) {
      try {
        await calibrateDraft(db, displayId, { widthCssPx: row.screen.widthCssPx, heightCssPx: row.screen.heightCssPx })
        calibrated = true
      } catch (error) {
        // A screen too small for any grid keeps no size; it can still be calibrated from its settings page.
        if (!(error instanceof V1Problem)) throw error
      }
    }
  }
  await db.query(`
    UPDATE haku_v1.display_requests SET state = 'approved', display_id = $2, approved_at = statement_timestamp() WHERE id = $1
  `, [row.id, displayId])
  return { requestId: row.id, displayId, created, calibrated, spaceId: input.target.kind === 'new' ? input.target.spaceId : null }
}

export async function denyDisplayRequest(db: PoolClient, requestId: string) {
  const result = await db.query(`
    UPDATE haku_v1.display_requests SET state = 'denied' WHERE id = $1 AND state = 'waiting' AND ${live}
  `, [requestId])
  if (result.rowCount !== 1) throw notFound()
}
