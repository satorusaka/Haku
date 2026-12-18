import type { V1StudioTopic } from '@haku/contracts'
import { afterCommit } from '../../database.ts'

// What the Studio live connection hears about (HAK-423, doc 00 in P-HAK-16). Writers call noticeStudio with the
// database handle they wrote through: inside a transaction the notice waits for COMMIT and is dropped on ROLLBACK.
// The bus lives in this process, like the display stream; several processes would move it to LISTEN/NOTIFY.
//
// Display, Space and household changes that the display stream already hears (runtime/changes.ts) reach Studio from
// there, so writers don't announce those twice.

export type StudioNotice = {
  topic: V1StudioTopic
  /** What changed. Empty means anything under the topic. */
  ids: string[]
  /** Who may hear it: everyone who can see the ids (default), the Owner only, or one account. */
  audience?: 'owner' | { accountId: string }
}

const listeners = new Set<(notices: StudioNotice[]) => void>()

export function noticeStudio(db: object | null, ...notices: StudioNotice[]) {
  if (!notices.length || !listeners.size) return
  const send = () => { for (const listen of listeners) listen(notices) }
  if (db) afterCommit(db, send)
  else send()
}

export function subscribeStudio(listen: (notices: StudioNotice[]) => void) {
  listeners.add(listen)
  return () => { listeners.delete(listen) }
}

const rechecks = new Set<() => void>()

/**
 * Someone signed out, lost a session or an account, or had their Spaces changed: every Studio connection checks its
 * session and access now instead of at its next heartbeat.
 */
export function recheckStudioAccess(db: object | null) {
  const run = () => { for (const recheck of rechecks) recheck() }
  if (db) afterCommit(db, run)
  else run()
}

export function subscribeStudioRechecks(recheck: () => void) {
  rechecks.add(recheck)
  return () => { rechecks.delete(recheck) }
}

/** Audited changes after which sessions or access may differ. */
const accessActions = new Set(['account.disable', 'account.enable', 'account.password', 'account.oidc.unlink', 'membership.assign', 'membership.remove', 'space.archive'])
export const changesAccess = (action: string) => accessActions.has(action)

type AuditAction = string
const owner = 'owner' as const

/** The topics an audited change touches, besides Activity itself. Target order follows each action's audit call. */
export function auditNotices(action: AuditAction, targetIds: string[]): StudioNotice[] {
  const notices: StudioNotice[] = [{ topic: 'activity', ids: targetIds, audience: owner }]
  const [first] = targetIds
  if (action === 'display.request' || action === 'display.request.approve' || action === 'display.request.deny') {
    notices.push({ topic: 'displayRequests', ids: [], audience: owner }, { topic: 'notifications', ids: [], audience: owner })
  }
  if ((action === 'pairing.claim' || action === 'pairing.revoke' || action === 'pairing.unpair') && first) {
    notices.push({ topic: 'screen', ids: [first], audience: owner }, { topic: 'notifications', ids: [first] })
  }
  if (action === 'display.create' || action === 'display.move' || action === 'display.archive') {
    notices.push({ topic: 'displays', ids: [] })
  }
  if (action.startsWith('display.') && !action.startsWith('display.request') && first) {
    notices.push({ topic: 'display', ids: [first] })
  }
  return notices
}
