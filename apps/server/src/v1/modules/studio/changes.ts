import type { V1StudioTopic } from '@haku/contracts'
import { afterCommit } from '../../database.ts'
import type { IntegrationChange } from '../integrations/lifecycle.ts'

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

/**
 * A connection's state changed: its status, settings, catalog or availability. Only the Owner sees connections, but
 * every Space picks from their resources. Value reports alone don't come here: they are too frequent to refetch for.
 */
export function integrationNotices(integrationId: string, change: IntegrationChange = { kind: 'state' }): StudioNotice[] {
  if (change.kind !== 'state') return []
  return [{ topic: 'integration', ids: [integrationId], audience: owner }, { topic: 'resources', ids: [] }]
}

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
  // Resource targets are [integration, resource]; integration targets are [integration].
  if ((action.startsWith('integration.') || action.startsWith('resource.')) && first) notices.push(...integrationNotices(first))
  if (['account.', 'invitation.', 'membership.', 'owner.'].some(prefix => action.startsWith(prefix))) {
    notices.push({ topic: 'people', ids: [], audience: owner })
  }
  if (action.startsWith('space.') && first) notices.push({ topic: 'space', ids: [first] })
  return notices
}

const valueListeners = new Set<(resourceIds: string[]) => void>()

/**
 * New reports arrived for some resources (HAK-426). Studio tabs watching a Space send their values, at most once a
 * second per Space. Resources are shared by every Space, so the notice names no Space.
 */
export function noticeStudioValues(resourceIds: string[]) {
  if (!resourceIds.length) return
  for (const listen of valueListeners) listen(resourceIds)
}

export function subscribeStudioValues(listen: (resourceIds: string[]) => void) {
  valueListeners.add(listen)
  return () => { valueListeners.delete(listen) }
}
