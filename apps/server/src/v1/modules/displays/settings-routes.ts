import {
  v1DisplaySettingsWriteSchema, v1HouseholdDefaultsSchema, v1HouseholdFormatsSchema, v1HouseholdLocationSchema, v1HouseholdTimeZoneWriteSchema, v1LocalSettingsImportSchema, v1SettingsPinWriteSchema, v1ViewportSchema, v1CalibrationRequestSchema,
} from '@haku/contracts'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { validate } from '../../http.ts'
import { requireOwner, requireSession } from '../identity/http.ts'
import { calibrateDraft } from './screen.ts'
import { noticeStudio } from '../studio/changes.ts'
import { refreshHouseholdFollowers, serveHouseholdFollowers } from './household-followers.ts'
import { readHouseholdDefaultsDocument, saveHouseholdDefaults } from './household-defaults.ts'
import { auditedChange, humanAudit, recordAudit, type AuditActor } from '../operations/audit.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { displayCookie, readDisplaySession } from './pairings.ts'
import {
  importLocalSettings, readDisplaySettings, readHousehold, readRuntimeSettings, reportViewport, saveDisplaySettings,
  saveHouseholdFormats, saveHouseholdLocation, saveHouseholdTimeZone, saveRuntimeSettings, setSettingsPin,
} from './settings.ts'

/** Room for a background of 500 photos chosen one by one. */
const settingsBytes = 256 * 1024
const displayParams = z.strictObject({ displayId: z.uuid().toLowerCase() })

/** Display settings (ADR-030), the settings PIN (ADR-029) and the household location for sunrise and sunset (ADR-027). */
export function registerDisplaySettingsRoutes(app: FastifyInstance, pool: Pool, changes: RuntimeChanges) {
  // Connections adding, enabling or retiring resources can change the household's defaults (HAK-473).
  const followers = serveHouseholdFollowers(pool, ids => { for (const id of ids) changes.emit('display', id) })
  app.addHook('onClose', async () => { followers.stop(); await followers.idle() })

  app.get('/api/v1/displays/:displayId/settings', async request => {
    const actor = await requireSession(pool, request)
    const { displayId } = validate(displayParams, request.params)
    return inV1Transaction(pool, db => readDisplaySettings(db, actor.id, displayId))
  })

  app.put('/api/v1/displays/:displayId/settings', { bodyLimit: settingsBytes }, async request => {
    const actor = await requireSession(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const { expectedVersion, settings } = validate(v1DisplaySettingsWriteSchema, request.body)
    const saved = await auditedChange(pool, humanAudit(actor, request.id), 'display.settings', [displayId],
      db => saveDisplaySettings(db, actor.id, displayId, expectedVersion, settings))
    changes.emit('display', displayId)
    return saved
  })

  app.put('/api/v1/displays/:displayId/settings/pin', { bodyLimit: 1024 }, async request => {
    const owner = await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const { pin } = validate(v1SettingsPinWriteSchema, request.body)
    const saved = await auditedChange(pool, humanAudit(owner, request.id), 'display.pin.set', [displayId],
      db => setSettingsPin(db, owner.id, displayId, pin))
    changes.emit('display', displayId)
    return saved
  })

  app.delete('/api/v1/displays/:displayId/settings/pin', async request => {
    const owner = await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const saved = await auditedChange(pool, humanAudit(owner, request.id), 'display.pin.clear', [displayId],
      db => setSettingsPin(db, owner.id, displayId, null))
    changes.emit('display', displayId)
    return saved
  })

  app.get('/api/v1/household', async request => {
    await requireSession(pool, request)
    return readHousehold(pool)
  })

  app.put('/api/v1/household/location', { bodyLimit: 2048 }, async request => {
    const owner = await requireOwner(pool, request)
    const location = validate(v1HouseholdLocationSchema, request.body)
    const saved = await auditedChange(pool, humanAudit(owner, request.id), 'household.location.set', [],
      db => saveHouseholdLocation(db, location))
    changes.emit('household', '')
    return saved
  })

  app.put('/api/v1/household/time-zone', { bodyLimit: 1024 }, async request => {
    const owner = await requireOwner(pool, request)
    const { timeZone } = validate(v1HouseholdTimeZoneWriteSchema, request.body)
    const saved = await auditedChange(pool, humanAudit(owner, request.id), 'household.timezone.set', [],
      db => saveHouseholdTimeZone(db, timeZone))
    changes.emit('household', '')
    return saved
  })

  app.put('/api/v1/household/formats', { bodyLimit: 1024 }, async request => {
    const owner = await requireOwner(pool, request)
    const formats = validate(v1HouseholdFormatsSchema, request.body)
    const saved = await auditedChange(pool, humanAudit(owner, request.id), 'household.formats.set', [],
      db => saveHouseholdFormats(db, formats))
    changes.emit('household', '')
    return saved
  })

  app.get('/api/v1/household/defaults', async request => {
    await requireSession(pool, request)
    return readHouseholdDefaultsDocument(pool)
  })

  app.put('/api/v1/household/defaults', { bodyLimit: 65536 }, async request => {
    const owner = await requireOwner(pool, request)
    const defaults = validate(v1HouseholdDefaultsSchema, request.body)
    const saved = await auditedChange(pool, humanAudit(owner, request.id), 'household.defaults.set', [],
      db => saveHouseholdDefaults(db, defaults))
    noticeStudio(null, { topic: 'household', ids: [] })
    // Displays whose widgets follow the household publish again with the new defaults (HAK-473). A transaction of its
    // own, so the household row is never held while Spaces and connections are locked.
    const republished = await inV1Transaction(pool, refreshHouseholdFollowers)
    for (const id of republished) changes.emit('display', id)
    return saved
  })

  app.delete('/api/v1/household/location', async request => {
    const owner = await requireOwner(pool, request)
    const saved = await auditedChange(pool, humanAudit(owner, request.id), 'household.location.clear', [],
      db => saveHouseholdLocation(db, null))
    changes.emit('household', '')
    return saved
  })

  // The paired display's own routes. Changing a setting needs a connection; the display caches the result (ADR-030).
  app.get('/api/v1/runtime/settings', async request => {
    const session = await readDisplaySession(pool, request.cookies[displayCookie])
    return inV1Transaction(pool, db => readRuntimeSettings(db, session.displayId))
  })

  app.put('/api/v1/runtime/settings', { bodyLimit: settingsBytes }, async request => {
    const session = await readDisplaySession(pool, request.cookies[displayCookie])
    const { expectedVersion, settings } = validate(v1DisplaySettingsWriteSchema, request.body)
    const saved = await auditedChange(pool, pairingAudit(session.pairingId, request.id), 'display.settings', [session.displayId],
      db => saveRuntimeSettings(db, session.displayId, expectedVersion, settings))
    changes.emit('display', session.displayId)
    return saved
  })

  app.post('/api/v1/runtime/settings/import', { bodyLimit: 1024 }, async request => {
    const session = await readDisplaySession(pool, request.cookies[displayCookie])
    const local = validate(v1LocalSettingsImportSchema, request.body)
    const { imported, settings } = await inV1Transaction(pool, async db => {
      const result = await importLocalSettings(db, session.displayId, local)
      if (result.imported) await recordAudit(db, pairingAudit(session.pairingId, request.id), 'display.settings.import', [session.displayId])
      return result
    })
    if (imported) changes.emit('display', session.displayId)
    return settings
  })

  // Calibration (ADR-028): the display's measured screen becomes the draft's grid for that orientation; a new shape
  // switches the display to it unless the request keeps both layouts.
  app.post('/api/v1/runtime/calibration', { bodyLimit: 1024 }, async (request) => {
    const session = await readDisplaySession(pool, request.cookies[displayCookie])
    const { layouts, ...screen } = validate(v1CalibrationRequestSchema, request.body)
    const result = await inV1Transaction(pool, async db => {
      await reportViewport(db, session.displayId, screen)
      const calibrated = await calibrateDraft(db, session.displayId, screen, layouts)
      await recordAudit(db, pairingAudit(session.pairingId, request.id), 'display.calibrate', [session.displayId])
      return calibrated
    })
    changes.emit('display', session.displayId)
    return result
  })

  app.post('/api/v1/runtime/viewport', { bodyLimit: 1024 }, async (request, reply) => {
    const session = await readDisplaySession(pool, request.cookies[displayCookie])
    const viewport = validate(v1ViewportSchema, request.body)
    await inV1Transaction(pool, db => reportViewport(db, session.displayId, viewport))
    return reply.code(204).send()
  })
}

function pairingAudit(pairingId: string, requestId: string): AuditActor {
  return { actorType: 'pairing', actorId: pairingId, requestId }
}
